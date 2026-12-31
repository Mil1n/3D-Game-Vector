import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {Arena} from '../src/world/Arena.js';
import {PlayerController} from '../src/player/PlayerController.js';
import {MAP_ORDER} from '../src/configs/mapConfigs.js';

const walk={isDown:a=>a==='forward',wasPressed:()=>false,getAxis:(n,p)=>Number(p==='forward')-Number(n==='forward'),consumeLook:()=>({x:0,y:0})};
const ramps=arena=>arena.staticBodies.filter(b=>b.userData.ramp||(b.userData.shiftKind==='bridge'&&b.position.y>0&&Math.abs(b.quaternion.x)+Math.abs(b.quaternion.z)>.05));

test('all eight maps retain clear ramp travel volume in both shift phases',()=>{
  let checked=0;
  for(const id of MAP_ORDER){
    const arena=new Arena({mapId:id,scenery:false}).build(new CANNON.World());
    for(let phase=0;phase<2;phase++){
      for(const ramp of ramps(arena)){
        checked++;
        const half=ramp.shapes[0].halfExtents,point=new CANNON.Vec3(),local=new CANNON.Vec3();
        // Sweep width and actor-height volume, not just the center ray:
        // this catches pillars passing through the side of a platform.
        for(let z=-half.z;z<=half.z+.1;z+=.4)for(let x=-half.x+.6;x<=half.x-.6;x+=.5)for(const y of [half.y+.25,half.y+1,half.y+1.6]){
          ramp.pointToWorldFrame(new CANNON.Vec3(x,y,z),point);
          for(const collider of arena.staticBodies){
            if(collider===ramp||(!collider.userData.arenaWall&&!collider.userData.shiftKind))continue;
            const h=collider.shapes[0].halfExtents;
            if(!h)continue;
            collider.pointToLocalFrame(point,local);
            assert.ok(!(Math.abs(local.x)<h.x+.4&&Math.abs(local.y)<h.y&&Math.abs(local.z)<h.z+.4),id+' / phase '+phase+' / '+ramp.name+' obstructed by '+collider.name);
          }
        }
      }
      arena.applyShift('all');
    }
    arena.dispose();
  }
  assert.ok(checked>=80);
});

test('both classic radial arenas: player physically walks every ramp and active phase bridge uphill and downhill',()=>{
  let checked=0;
  for(const id of ['null-grid','sky-foundry']){
    const world=new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)}),arena=new Arena({mapId:id,scenery:false}).build(world);
    for(let phase=0;phase<2;phase++){
      for(const ramp of ramps(arena)){
        const half=ramp.shapes[0].halfExtents,ends=[-1,1].map(sign=>{
          const p=new CANNON.Vec3();
          ramp.pointToWorldFrame(new CANNON.Vec3(0,half.y,sign*half.z),p);
          return new THREE.Vector3(p.x,p.y,p.z);
        });
        for(let direction=0;direction<2;direction++){
          checked++;
          const p=ends[direction],q=ends[1-direction],dir=q.clone().sub(p).setY(0).normalize();
          const start=p.clone().add(new THREE.Vector3(0,1.05,0)).addScaledVector(dir,-1.3);
          const target=q.clone().add(new THREE.Vector3(0,.9,0)).addScaledVector(dir,.65);
          const actor=new PlayerController({world,spawn:start});
          actor.setLook(Math.atan2(-dir.x,-dir.z),0);
          let progress=-Infinity;
          for(let i=0;i<420;i++){
            actor.fixedUpdate(walk,1/60);
            arena.fixedUpdatePlatforms(1/60);
            world.step(1/60);
            progress=actor.position.clone().sub(target).dot(dir);
            if(progress>=0)break;
          }
          assert.ok(progress>=0&&Math.abs(actor.position.y-target.y)<.65,id+' / phase '+phase+' / '+ramp.name+' / '+direction+' failed to reach opposite ring: '+progress+' y '+actor.position.y+' expected '+target.y);
          actor.dispose();
        }
      }
      arena.applyShift('all');
    }
    arena.dispose();
    assert.equal(world.bodies.length,0);
  }
  assert.equal(checked,96);
});

test('phase bridge shift never retracts occupied inclined ends or raises through a player',()=>{
  for(const id of ['null-grid','sky-foundry']){
    const arena=new Arena({mapId:id,scenery:false}).build(new CANNON.World());
    for(let i=0;i<arena.shiftElements.bridge.length;i++)for(const sign of [-1,1]){
      arena.reset();
      const record=arena.shiftElements.bridge[i];
      if(record.body.position.y<0)arena.applyShift('bridge');
      const state=record.states[record.state],old=record.state;
      const player=new THREE.Vector3(0,state.scale.y/2+.92,sign*(state.scale.z/2-.5)).applyQuaternion(state.quaternion).add(state.position);
      arena.applyShift('bridge',player);
      assert.equal(record.state,old,id+' does not remove occupied bridge end');
      arena.applyShift('bridge'); // no occupant: bridge retracts
      assert.notEqual(record.state,old);
      arena.applyShift('bridge',player);
      assert.notEqual(record.state,old,id+' does not raise bridge into player');
    }
    arena.dispose();
  }
});
