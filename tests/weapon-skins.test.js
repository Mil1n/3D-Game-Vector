import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_CONFIGS, WEAPON_ORDER } from '../src/configs/weaponConfigs.js';
import { SKIN_CATALOG, SKIN_BY_ID } from '../src/configs/skinConfigs.js';
import { createWeaponModel, WeaponSystem } from '../src/combat/WeaponSystem.js';
import { applyWeaponSkin } from '../src/visuals/weaponSkins.js';
const materialState = model => model.userData.materials.map(m => ({ name:m.name,color:m.color.getHex(),emissive:m.emissive?.getHex(),roughness:m.roughness,metalness:m.metalness,cache:m.customProgramCacheKey() }));
const dispose = model => {const meshes=new Set();model.traverse(o=>{if(o.geometry)meshes.add(o.geometry)});meshes.forEach(g=>g.dispose());model.userData.materials.forEach(m=>m.dispose());};

test('all twenty original finish catalog entries are unique, balanced by rarity, and have valid visual fields',()=>{
  assert.equal(SKIN_CATALOG.length,20);
  assert.equal(Object.keys(SKIN_BY_ID).length,20);
  const patterns=new Set();
  for(const rarity of ['common','rare','epic','legendary'])assert.equal(SKIN_CATALOG.filter(s=>s.rarity===rarity).length,5);
  for(const skin of SKIN_CATALOG){
    patterns.add(skin.pattern);
    for(const color of ['color','plate','dark','accent','patternColor'])assert.match(skin[color],/^#[0-9a-f]{6}$/i);
    if(skin.pattern>=20){assert.match(skin.secondaryColor,/^#[0-9a-f]{6}$/i);assert.equal(skin.series,'detail');}
    assert.ok(skin.roughness>=0&&skin.roughness<=1&&skin.metalness>=0&&skin.metalness<=1);
  }
  assert.equal(patterns.size,20);
});

test('all 100 combinations preserve per-model material references, geometry, animation, operator suit and exact default restore',()=>{
  for(const id of WEAPON_ORDER){
    const model=createWeaponModel(WEAPON_CONFIGS[id]);
    const initial=materialState(model), shapes=[], materials=[...model.userData.materials];
    model.traverse(o=>{if(o.geometry)shapes.push([o,o.geometry,o.material,o.position.clone(),o.quaternion.clone(),o.scale.clone()]);});
    const motion=model.userData.motionParts;
    for(const skin of SKIN_CATALOG){
      assert.equal(applyWeaponSkin(model,skin.id),true);
      assert.equal(model.userData.skinId,skin.id);
      assert.equal(model.userData.materials.find(m=>m.name==='weapon-shell').color.getHexString(),skin.color.slice(1));
      assert.equal(model.userData.materials.find(m=>m.name==='weapon-shell').customProgramCacheKey(),'vector-armory-surface-v1');
      assert.deepEqual(materialState(model).filter(m=>m.name.startsWith('operator-')),initial.filter(m=>m.name.startsWith('operator-')));
      assert.equal(model.userData.motionParts,motion);
      assert.deepEqual(model.userData.materials,materials);
    }
    for(const [object,geometry,material,position,rotation,scale] of shapes){
      assert.equal(object.geometry,geometry);assert.equal(object.material,material);assert.deepEqual(object.position,position);assert.ok(object.quaternion.equals(rotation));assert.deepEqual(object.scale,scale);
    }
    const beforeInvalid=materialState(model);assert.equal(applyWeaponSkin(model,'__proto__'),false);assert.deepEqual(materialState(model),beforeInvalid);
    assert.ok(applyWeaponSkin(model,'default'));assert.deepEqual(materialState(model),initial);
    dispose(model);
  }
});

test('equipped skin only affects requested model, with reliable per-model default and invalid ID behaviour',()=>{
  const models=new Map(WEAPON_ORDER.map(id=>[id,createWeaponModel(WEAPON_CONFIGS[id])]));
  const system=Object.assign(Object.create(WeaponSystem.prototype),{models});
  assert.equal(system.getWeaponSkin('carbine'),'default');
  assert.ok(system.setWeaponSkin('carbine','aurora-zero'));assert.equal(system.getWeaponSkin('carbine'),'aurora-zero');
  assert.equal(system.getWeaponSkin('rail'),'default');
  assert.equal(system.setWeaponSkin('not-a-model','aurora-zero'),false);
  assert.equal(system.setWeaponSkin('carbine','bad-id'),false);
  assert.ok(system.setWeaponSkin('carbine'));assert.equal(system.getWeaponSkin('carbine'),'default');
  models.forEach(dispose);
});

 test('DETAIL patterns extend to dark composite panels without leaking into legacy or contract skins',()=>{
   const model=createWeaponModel(WEAPON_CONFIGS.carbine);
   for(const old of ['aurora-zero','contract-atlas']){
     assert.equal(applyWeaponSkin(model,old),true);const baseline=materialState(model);
     assert.equal(applyWeaponSkin(model,'opal-nebula'),true);const dark=model.userData.materials.find(m=>m.name==='weapon-dark');
     assert.equal(dark.customProgramCacheKey(),'vector-armory-surface-v1');
     assert.equal(applyWeaponSkin(model,old),true);assert.deepEqual(materialState(model),baseline);
   }
   dispose(model);
 });
