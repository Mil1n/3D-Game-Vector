import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WeaponSystem } from '../src/combat/WeaponSystem.js';
import { ORNAMENT_CATALOG, DEFAULT_ORNAMENTS, sanitizeWeaponOrnaments } from '../src/configs/ornamentConfigs.js';
import { WEAPON_ORDER } from '../src/configs/weaponConfigs.js';
import { VIEWMODEL_LAYER } from '../src/visuals/modelArt.js';
const create=()=>new WeaponSystem({camera:new THREE.PerspectiveCamera(),scene:new THREE.Scene(),eventBus:{emit(){}},audioManager:{playUI(){},playWeapon(){}},effects:{spawnTracer(){},spawnMuzzle(){},spawnImpact(){},spawnExplosion(){}},arena:null,player:null,random:()=>.5});
const materialState=model=>model.userData.materials.map(m=>[m.name,m.color.getHexString(),m.emissive?.getHexString(),m.roughness,m.metalness,m.customProgramCacheKey()]);
const input=(pressed=[],held=[])=>({wasPressed:id=>pressed.includes(id),isDown:id=>held.includes(id)});

test('closed cosmetic catalog sanitizes invalid and partial values independently',()=>{
 assert.deepEqual(sanitizeWeaponOrnaments({emblem:'bad',accent:'ice',extra:123}),{emblem:'none',accent:'ice'});
 assert.deepEqual(sanitizeWeaponOrnaments(null),DEFAULT_ORNAMENTS);
 assert.deepEqual(sanitizeWeaponOrnaments({emblem:'__proto__',accent:'constructor'}),DEFAULT_ORNAMENTS);
 assert.equal(ORNAMENT_CATALOG.emblem.length,5);assert.equal(ORNAMENT_CATALOG.accent.length,5);
});

test('125 cosmetic combinations preserve mesh references, animation parts and exact skin baseline',()=>{
 const system=create();
 for(const id of WEAPON_ORDER){
  const model=system.models.get(id);const original=materialState(model);const baseline=[...model.children];const rig=model.userData.motionParts;
  for(const emblem of ORNAMENT_CATALOG.emblem)for(const accent of ORNAMENT_CATALOG.accent){
   assert.equal(system.setWeaponOrnaments(id,{emblem:emblem.id,accent:accent.id}),true);
   assert.deepEqual(system.getWeaponOrnaments(id),{emblem:emblem.id,accent:accent.id});
   assert.equal(model.userData.motionParts,rig);assert.deepEqual(model.children.filter(mesh=>!mesh.userData.visualOnly),baseline);
   const art=model.userData.ornamentVisual;
   if(emblem.id==='none')assert.equal(art,undefined);
   else {
    assert.equal(art.meshes.length,2);
    for(const mesh of art.meshes){const hits=[];mesh.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);assert.equal(mesh.layers.mask,1<<VIEWMODEL_LAYER);assert.ok(mesh.geometry.attributes.position.count>0);}
   }
  }
  system.setWeaponOrnaments(id,DEFAULT_ORNAMENTS);assert.deepEqual(materialState(model),original);
  system.setWeaponSkin(id,'aurora-zero');const painted=materialState(model);
  system.setWeaponOrnaments(id,{emblem:'orbit',accent:'amber'});
  system.setWeaponSkin(id,'contract-atlas');assert.equal(system.getWeaponOrnaments(id).accent,'amber');
  system.setWeaponSkin(id,'aurora-zero');system.setWeaponOrnaments(id,DEFAULT_ORNAMENTS);assert.deepEqual(materialState(model),painted);
  system.setWeaponSkin(id,'default');assert.deepEqual(materialState(model),original);
 }
 assert.equal(system.setWeaponOrnaments('unknown',{emblem:'crown',accent:'ice'}),false);system.dispose();
});

test('inspect key only alters a temporary visual pose; pressing aim/reload/switch/fire cancels instantly',()=>{
 const system=create();system.setEnabled(true);system.currentModel.userData.equipAmount=0;system.animateModel(0,{snap:true});
 const baseline=system.currentModel.rotation.y;const ammo=system.currentAmmo.magazine;
 system.update(.1,input(['inspect']));system.update(.56,input());
 assert.ok(system.getInspectState().active);assert.ok(Math.abs(system.currentModel.rotation.y-baseline)>.5);
 assert.equal(system.currentAmmo.magazine,ammo);assert.equal(system.shotsFired,0);assert.equal(system.cooldown,0);
 system.update(.016,input([],['aim']));assert.equal(system.getInspectState().active,false);
 system.adsAmount=0;assert.ok(system.inspectWeapon());system.switchTo(1);assert.equal(system.getInspectState().active,false);
 system.cooldown=0;system.currentAmmo.magazine--;assert.ok(system.inspectWeapon());assert.ok(system.startReload());assert.equal(system.getInspectState().active,false);
 system.finishReload();system.cooldown=0;assert.ok(system.inspectWeapon());assert.ok(system.tryFire(false));assert.equal(system.getInspectState().active,false);
 system.setInspectReducedMotion(true);assert.ok(system.inspectWeapon());assert.equal(system.getInspectState().active,false);system.dispose();
});
