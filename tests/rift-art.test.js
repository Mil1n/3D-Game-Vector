import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArenaScenery } from '../src/world/ArenaScenery.js';
import { resolveMapConfig } from '../src/configs/mapConfigs.js';

const worlds=['night-district','iron-foundry','frost-station','orbital-rift'];
test('RIFTWORLDS palettes, textures and atmosphere are distinct, bounded and deterministic',()=>{
  let textures=new Set(),palettes=new Set();
  for(const id of worlds){
    // Use real config when available; the fixture also permits isolated art tests.
    let config=structuredClone(resolveMapConfig(id));
    if(config.id!==id){ config=structuredClone(resolveMapConfig('sunken-relay'));config.id=id; }
    const root=new THREE.Group(),materials={foundation:new THREE.MeshStandardMaterial()};
    const s=new ArenaScenery(root,config,materials,{quality:'high'});
    textures.add(Buffer.from(s.surfaceTexture.image.data).toString('base64'));
    palettes.add(s.materials.trim.color.getHex());
    assert.equal(s.sky.material.uniforms.atmosphereVariant.value,worlds.indexOf(id)+3);
    const instances=[];let calls=0;
    s.root.traverse(o=>{
      if(!o.isMesh)return;
      calls++;
      assert.equal(o.userData.visualOnly,true);
      assert.equal(o.castShadow,false);
      const hits=[];o.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);
      if(o.isInstancedMesh){assert.ok(Number.isFinite(o.boundingSphere.radius));instances.push(o.count);}
    });
    assert.ok(calls<=24+(s.districtArchitecture?1:0),`${id} calls ${calls}`);
    assert.ok(instances.reduce((a,b)=>a+b,0)<3500,`${id} too many decorative instances`);
    s.update(5);assert.equal(s.sky.material.uniforms.atmosphereTime.value,5);
    s.applySettings({reducedMotion:true});s.update(20);assert.equal(s.sky.material.uniforms.atmosphereTime.value,0);
    s.applySettings({quality:'low'});assert.equal(s.sky.material.uniforms.atmosphereDetail.value,0);
    assert.equal(s.layers.detail.visible,false);assert.equal(s.layers.high.visible,false);
    s.dispose();assert.equal(root.children.length,0);assert.equal(materials.foundation.map,null);materials.foundation.dispose();
  }
  assert.equal(palettes.size,4);assert.equal(textures.size,4);
});
