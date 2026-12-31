import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ArenaScenery} from '../src/world/ArenaScenery.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';

test('OVERDRIVE texture-only environment finishes respect quality and restore material settings',()=>{
  let textures=new Set();
  for(const id of ['night-district','iron-foundry','frost-station','orbital-rift']){
    const config=structuredClone(resolveMapConfig(id));assert.equal(config.id,id);
    const root=new THREE.Group(),m=new THREE.MeshStandardMaterial({roughness:.8,metalness:.2});
    const s=new ArenaScenery(root,config,{foundation:m},{quality:'low'});
    assert.equal(m.envMap,null);assert.equal(m.normalMap,null);assert.equal(m.roughnessMap,null);assert.equal(m.roughness,.8);
    s.applySettings({quality:'medium'});
    textures.add(Buffer.from(m.envMap.image.data).toString('base64'));
    assert.equal(m.envMap,s.overdriveProbe);assert.equal(m.roughnessMap,s.foundationFinish.roughnessMap);
    assert.equal(m.normalMap,null);assert.ok(m.roughness<.8);
    s.applySettings({quality:'high'});
    assert.equal(m.normalMap,s.foundationFinish.normalMap);
    const captured=m.normalMap;let disposed=0;
    captured.addEventListener('dispose',()=>disposed++);
    s.applySettings({quality:'low'});assert.equal(m.normalMap,null);assert.equal(m.envMap,null);assert.equal(m.roughness,.8);
    s.applySettings({quality:'high'});
    s.dispose();assert.equal(disposed,1);
    assert.equal(m.roughness,.8);assert.equal(m.metalness,.2);assert.equal(m.envMap,null);assert.equal(m.normalMap,null);
    assert.equal(m.roughnessMap,null);assert.equal(m.normalScale.x,1);assert.equal(m.map,null);
  }
  assert.equal(textures.size,4);
});

test('classic arena does not receive OVERDRIVE reflection or surface maps',()=>{
  const m=new THREE.MeshStandardMaterial();
  const s=new ArenaScenery(new THREE.Group(),resolveMapConfig('null-grid'),{foundation:m},{quality:'high'});
  assert.equal(s.overdriveBindings,undefined);assert.equal(m.envMap,null);assert.equal(m.normalMap,null);
  s.dispose();
});
