import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ArenaScenery} from '../src/world/ArenaScenery.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';
import {cityPhaseAt} from '../src/visuals/cityArt.js';

test('city art fits real architectural boxes and keeps volumetric skyline outside the foundation',()=>{
  const config=resolveMapConfig('night-city');assert.equal(config.id,'night-city');
  const root=new THREE.Group(),material=new THREE.MeshStandardMaterial(),s=new ArenaScenery(root,config,{foundation:material},{quality:'high'});
  const data=s.cityArt;
  assert.ok(data.facades.covered.length>80);
  const names=new Set(config.geometryBoxes.map(box=>box.name));
  for(const face of data.facades.covered){
    assert.ok(names.has(face.name));
    assert.ok(face.depthOffset<.025);
  }
  assert.equal(data.facades.signs.length,2);
  assert.equal(data.streets.roadCount,config.city.roads.length);
  assert.ok(data.streets.mesh.geometry.index.count>0);
  assert.ok(data.streets.marks.geometry.index.count>0);
  const [w,,d]=config.foundation.size;
  assert.ok(s.cityExteriorBounds.length>80);
  for(const {min,max} of s.cityExteriorBounds)assert.ok(min[0]>w/2+1.5||max[0]<-w/2-1.5||min[2]>d/2+1.5||max[2]<-d/2-1.5);
  let count=0;s.root.traverse(o=>{if(o.isMesh){count++;assert.equal(o.castShadow,false);assert.equal(o.userData.visualOnly,true);const hits=[];o.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);}});
  assert.ok(count<=24,count);
  let disposed=0;data.facades.maps.map.addEventListener('dispose',()=>disposed++);
  s.dispose();assert.equal(disposed,1);assert.equal(root.children.length,0);material.dispose();
});

test('night city active-time atmosphere follows smooth cycle and respects low-quality and reduced-motion',()=>{
  assert.equal(cityPhaseAt(0).daylight,0);
  assert.equal(cityPhaseAt(120).daylight,1);
  assert.equal(cityPhaseAt(240).daylight,0);
  assert.equal(cityPhaseAt(120,true).daylight,0);
  const s=new ArenaScenery(new THREE.Group(),resolveMapConfig('night-city'),{},{quality:'high'});
  const state=s.cityArt.atmosphere,material=s.cityArt.facades.material;
  const night=material.emissiveIntensity;
  s.update(120);assert.equal(state.daylight,1);assert.equal(s.sky.material.uniforms.cityDaylight.value,1);
  assert.ok(material.emissiveIntensity<night);
  assert.ok(material.roughnessMap);
  s.applySettings({reducedMotion:true});s.update(80);
  assert.equal(state.time,0);assert.equal(state.daylight,0);
  s.applySettings({quality:'low',reducedMotion:false});s.update(120);
  assert.equal(state.daylight,0);assert.equal(material.roughnessMap,null);
  assert.equal(s.layers.high.visible,false);assert.equal(s.cityArt.streets.pavement.envMap,null);
  s.dispose();
});
