import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';
import {makeRingArt,ringBoundary} from '../src/visuals/ringArt.js';
import {rampDecorationClearance} from '../src/world/ArenaScenery.js';

const TAU=Math.PI*2;
test('classic ring art emits one planar continuous top, matched to original rectangle boundary',()=>{
  for(const id of ['null-grid','sky-foundry'])for(const ring of resolveMapConfig(id).rings){
    const material=new THREE.MeshStandardMaterial(),mesh=makeRingArt(ring,material);
    const geometry=mesh.geometry,positions=geometry.attributes.position,uvs=geometry.attributes.uv,normals=geometry.attributes.normal;
    assert.equal(mesh.material,material);assert.equal(mesh.userData.visualOnly,true);
    assert.ok(geometry.index.count<15000);
    assert.equal(geometry.boundingBox.max.y,Math.fround(ring.top));
    const points=ringBoundary(ring);
    assert.ok(points.length>=ring.segments*8);
    for(const sample of points){
      for(const r of [sample.inner,sample.outer]){
        const supported=Array.from({length:ring.segments},(_,i)=>(ring.angleOffset??0)+i/ring.segments*TAU).some(c=>{
          const x=r*Math.cos(sample.angle-c)-ring.radius;
          const z=r*Math.sin(sample.angle-c);
          return Math.abs(x)<=ring.width/2+1e-5 && Math.abs(z)<=TAU*ring.radius/ring.segments*1.06/2+1e-5;
        });
        assert.ok(supported,`${id} ring ${ring.radius} point outside physical geometry`);
      }
    }
    for(let i=0;i<positions.count;i+=16){
      for(let j=0;j<4;j++){
        assert.ok(Math.abs(normals.getY(i+j)-1)<1e-6);
        assert.ok(Math.abs(uvs.getX(i+j)-positions.getX(i+j)/24)<1e-6);
        assert.ok(Math.abs(uvs.getY(i+j)-positions.getZ(i+j)/24)<1e-6);
      }
    }
    geometry.dispose();material.dispose();
  }
});

test('legacy ramp decoration guard skips original obstructing Sky Foundry pillar and protects configured slope',()=>{
  const config=resolveMapConfig('sky-foundry');
  const clear=rampDecorationClearance(new THREE.Group(),config);
  // The original first pillar visibly pierced the ramp in the user's view.
  const a=-.08;
  assert.equal(clear([Math.cos(a)*19,3.75,Math.sin(a)*19],[1.8,9.5,1.8],-a),false);
  assert.equal(clear([0,2,-50],[1,3,1],0),true);
  const c={connections:[],geometryBoxes:[{name:'RAMP',surface:true,position:[0,2,0],size:[4,.7,10],rotation:[.3,0,0]}]};
  const f=rampDecorationClearance(new THREE.Group(),c);
  assert.equal(f([0,2,0],[.1,3,.1],0),false);
  assert.equal(f([8,2,0],[1,3,1],0),true);
});
