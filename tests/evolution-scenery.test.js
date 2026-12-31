import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {ArenaScenery} from '../src/world/ArenaScenery.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';
import {exteriorLandmarkGuard} from '../src/visuals/evolutionScenery.js';

const worlds=['night-district','iron-foundry','frost-station','orbital-rift'];
test('EVOLUTION landmarks are distinct, bounded outside all playable foundations and batched',()=>{
  const names=new Set();
  for(const id of worlds){
    const config=resolveMapConfig(id);assert.equal(config.id,id);
    const root=new THREE.Group(),s=new ArenaScenery(root,config,{foundation:new THREE.MeshStandardMaterial()},{quality:'high'});
    names.add(s.landmarkName);
    assert.ok(s.landmarkBounds.length>=25);
    const [w,,d]=config.foundation.size;
    for(const {min,max} of s.landmarkBounds)assert.ok(min[0]>w/2+1.5||max[0]<-w/2-1.5||min[2]>d/2+1.5||max[2]<-d/2-1.5);
    let count=0;s.root.traverse(o=>{if(o.isMesh){count++;assert.equal(o.castShadow,false);assert.equal(o.userData.visualOnly,true);}});
    assert.ok(s.districtArchitecture?.mesh.userData.visualOnly);
    assert.ok(count<=25,`${id} draw-call limit: ${count}`);
    const mesh=s.ambientTransit.mesh,a=mesh.instanceMatrix.array.slice();
    s.update(5);assert.notDeepEqual(mesh.instanceMatrix.array,a);
    s.applySettings({reducedMotion:true});const frozen=mesh.instanceMatrix.array.slice();
    s.update(12);assert.deepEqual(mesh.instanceMatrix.array,frozen);
    for(let i=0;i<mesh.count;i++){
      const m=new THREE.Matrix4();mesh.getMatrixAt(i,m);
      const p=new THREE.Vector3().setFromMatrixPosition(m);
      assert.ok(p.z<-d/2-8);
    }
    s.applySettings({quality:'low'});assert.equal(mesh.parent.visible,false);
    if(s.facadeFinish)assert.equal(s.materials.facade.map,null);
    let disposed=0;mesh.geometry.addEventListener('dispose',()=>disposed++);
    s.dispose();assert.equal(disposed,1);assert.equal(root.children.length,0);
  }
  assert.equal(names.size,4);
});

test('exterior guard accounts for transformed geometry extents, not only center position',()=>{
  const guard=exteriorLandmarkGuard(resolveMapConfig('night-district')),geo=new THREE.BoxGeometry(1,1,1);
  assert.equal(guard(geo,[0,20,-72],[8,8,8],[0,Math.PI/4,0]),null);
  assert.ok(guard(geo,[0,20,-104],[8,8,8],[0,Math.PI/4,0]));
  geo.dispose();
});
