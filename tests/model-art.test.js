import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WEAPON_CONFIGS, WEAPON_ORDER } from '../src/configs/weaponConfigs.js';
import { ENEMY_CONFIGS } from '../src/configs/enemyConfigs.js';
import { createWeaponModel } from '../src/combat/WeaponSystem.js';
import { makeEnemyVisual, disposeEnemyVisual } from '../src/combat/enemyVisuals.js';
import { pickupArt, sculptedBox, profileShell, VIEWMODEL_LAYER } from '../src/visuals/modelArt.js';
import { SceneManager } from '../src/core/SceneManager.js';

const finiteGeometry=(g)=>{
  assert.ok(g.attributes.position.count>0);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(g.attributes.normal.array.every(Number.isFinite));
  if(g.attributes.color)assert.equal(g.attributes.color.count,g.attributes.position.count);
  g.computeBoundingBox();assert.ok(!g.boundingBox.isEmpty());
};
test('clipped decorative panels and the five profiled art shells fit the configured visual envelope',()=>{
  const sizes=[ [.23,.20,.64], [.36,.31,.58], [.14,.1,.19], [1,1,1]];
  for(const size of sizes){
    const g=sculptedBox(size,{normalize:true,panel:true});finiteGeometry(g);
    const box=g.boundingBox;assert.ok(box.min.toArray().every(n=>n>=-.501));assert.ok(box.max.toArray().every(n=>n<=.501));g.dispose();
  }
  for(const id of WEAPON_ORDER){const g=profileShell(sizes[0],id);finiteGeometry(g);assert.ok(g.boundingBox.min.toArray().every(n=>n>=-.501));assert.ok(g.boundingBox.max.toArray().every(n=>n<=.501));g.dispose();}
});

test('all five visual rigs use unique art palettes and a depth-correct dedicated render layer',()=>{
  const palette=new Set();
  for(const id of WEAPON_ORDER){
    const root=createWeaponModel(WEAPON_CONFIGS[id]);const materials=root.userData.materials;const geometry=new Set();
    assert.ok(root.userData.artDirection.includes('CHROMA'));
    palette.add(materials.find(m=>m.name==='weapon-shell').color.getHex());
    root.traverse(o=>{if(!o.isMesh)return;finiteGeometry(o.geometry);geometry.add(o.geometry);
      assert.equal(o.layers.mask,1<<VIEWMODEL_LAYER);assert.equal(o.material.depthTest,true);assert.equal(o.material.depthWrite,true);
    });
    assert.ok(root.userData.partCount<=30);
    assert.ok([...geometry].some(g=>g.name.startsWith('ART_PROFILE_')));
    geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  }
  assert.equal(palette.size,5);
});

test('three enemy art rigs preserve original registered hit proxies and decorate with no raycast interference',()=>{
  for(const [id,config] of Object.entries(ENEMY_CONFIGS)){
    const {root,hitMeshes}=makeEnemyVisual(id,config);
    const parts=root.userData.visualParts;
    assert.equal(parts.visualRoot.position.y,-1);
    assert.equal(parts.body.material.visible,false);
    assert.ok(parts.body.children.some(o=>o.userData.visualOnly));
    for(const o of hitMeshes)assert.ok(['body','head','limb'].includes(o.userData.hitZone));
    let art=0,rendered=0;
    root.traverse(o=>{if(!o.isMesh)return;finiteGeometry(o.geometry);
      if(o.material.visible!==false)rendered++;
      if(o.userData.visualOnly){art+=o.userData.sourcePieces??1;const hits=[];o.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);}
    });
    assert.ok(art>=8);
    assert.ok(rendered<=40,`${id} too many rendered pieces: ${rendered}`);
    disposeEnemyVisual(root);
  }
});
test('health, armour and ammo use different silhouettes with bounded geometry',()=>{
  const keys=['health','armor','ammo'];const geos=keys.map(pickupArt);
  for(const g of geos){finiteGeometry(g);assert.ok(g.boundingBox.getSize(new THREE.Vector3()).length()<1.5);}
  assert.equal(new Set(geos.map(g=>g.attributes.position.count)).size,3);
  geos.forEach(g=>g.dispose());
});

test('render passes retain original scene/background, restore renderer state and skip hidden first-person rigs',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
  scene.add(camera);scene.background=new THREE.Color(0x102030);const bg=scene.background;
  const rig=new THREE.Group();rig.userData.artDirection='CHROMA';camera.add(rig);
  const calls=[];
  const renderer={autoClear:true,shadowMap:{autoUpdate:true},info:{reset(){calls.push('reset')},render:{calls:0,triangles:0},memory:{geometries:0,textures:0}},
    render(s,c){calls.push([c.layers.mask,s.background===bg,this.autoClear,this.shadowMap.autoUpdate]);},
    clearDepth(){calls.push('depth');}
  };
  const manager=Object.assign(Object.create(SceneManager.prototype),{renderer,scene,camera,lights:{cyan:{},magenta:{}},_elapsed:0,_frameAccumulator:0,_frameSamples:0,stats:{}});
  manager.render(.016);
  assert.deepEqual(calls,['reset',[1,true,true,true],'depth',[1<<VIEWMODEL_LAYER,false,false,false]]);
  assert.equal(scene.background,bg);assert.equal(camera.layers.mask,1);assert.equal(renderer.autoClear,true);assert.equal(renderer.shadowMap.autoUpdate,true);
  rig.visible=false;calls.length=0;manager.render(.016);assert.deepEqual(calls,['reset',[1,true,true,true]]);
});
