import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {MAP_ORDER,MAP_CONFIGS} from '../src/configs/mapConfigs.js';
import {Arena} from '../src/world/Arena.js';
import {PlayerController} from '../src/player/PlayerController.js';

const idle={isDown:()=>false,wasPressed:()=>false,getAxis:()=>0,consumeLook:()=>({x:0,y:0})};
const walk={...idle,isDown:a=>a==='forward',getAxis:(n,p)=>Number(p==='forward')-Number(n==='forward')};
const create=id=>{
  const world=new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)});
  return {world,arena:new Arena({mapId:id,scenery:false}).build(world)};
};
const tick=(arena,world,player=null,input=idle)=>{
  player?.fixedUpdate(input,1/60);
  arena.fixedUpdatePlatforms(1/60);
  world.step(1/60);
};
test('Overdrive interiors are roofed and passable through opposite portals on all four RIFT maps',()=>{
  for(const id of MAP_ORDER.slice(3,7)){
    const {arena,world}=create(id);
    const m=MAP_CONFIGS[id];
    assert.equal(m.rift.interiors.length,2);
    assert.equal(m.rift.undercrofts.length,2);
    for(const room of m.rift.interiors){
      const [x,,z]=room.position,half=room.size[2]/2;
      const underRoof=arena.raycastWorld(new THREE.Vector3(x,1.05,z),new THREE.Vector3(0,1,0),room.size[1]+1);
      assert.equal(underRoof.hit,true,id+' actual interior roof');
      assert.ok(arena.waypoints.some(n=>n.id===room.id+'_INDOOR'));
      assert.ok(arena.navigationEdges.some(e=>e.a===room.id+'_INDOOR'||e.b===room.id+'_INDOOR'));
      for(const sign of [-1,1]){
        const player=new PlayerController({world,spawn:new THREE.Vector3(x,1.05,z+sign*(half+1.6))});
        player.setLook(sign===1?0:Math.PI,0);
        for(let i=0;i<240;i++){
          tick(arena,world,player,walk);
          if(sign*(player.position.z-z)<-half-1)break;
        }
        assert.ok(sign*(player.position.z-z)<-half-1,id+' '+room.id+' through both portals');
        assert.ok(Math.abs(player.position.y-.9)<.17);
        player.dispose();
      }
    }
    const archive=m.rift.secrets[0].position;
    assert.ok(arena.raycastWorld(new THREE.Vector3(archive[0],1,archive[2]),new THREE.Vector3(0,1,0),8).hit,id+' covered vault');
    arena.dispose();
    assert.equal(world.bodies.length,0);
  }
});
test('all eight lifts carry a real player from ground onto a roof, reset and follow physics visuals',()=>{
  for(const id of MAP_ORDER.slice(3,7)){
    const {arena,world}=create(id);
    for(const platform of arena.platforms){
      arena.reset();
      const {config,body,mesh}=platform,[x,,z]=config.position;
      assert.equal(body.type,CANNON.Body.KINEMATIC);
      const player=new PlayerController({world,spawn:new THREE.Vector3(x,1.05,z)});
      for(let i=0;i<Math.ceil((config.dwellSeconds+config.travelSeconds)*60);i++)tick(arena,world,player);
      arena.update(1/60);
      assert.ok(Math.abs(body.position.y+config.size[1]/2-config.topY)<.06);
      assert.ok(Math.abs(mesh.position.y-body.position.y)<1e-8);
      assert.ok(Math.abs(player.position.y-config.topY-.9)<.15,id+' player rides lift');
      player.setLook(x<0?-Math.PI/2:Math.PI/2,0);
      for(let i=0;i<75;i++)tick(arena,world,player,walk);
      assert.ok(Math.abs(player.position.x)<Math.abs(x)-5,id+' exit onto roof');
      assert.ok(Math.abs(player.position.y-config.topY-.9)<.22,id+' remains on roof');
      player.dispose();
      arena.reset();
      assert.equal(body.velocity.y,0);
      assert.ok(Math.abs(body.position.y+config.size[1]/2-.05)<1e-8);
    }
    arena.dispose();assert.equal(world.bodies.length,0);
  }
});
test('descents halt for actors under the deck, then resume on clearance; classics have no lifts',()=>{
  const {arena,world}=create('night-district'),p=arena.platforms[0],c=p.config;
  for(let i=0;i<Math.ceil((c.dwellSeconds+c.travelSeconds)*60);i++)tick(arena,world);
  const player=new PlayerController({world,spawn:new THREE.Vector3(c.position[0],1.05,c.position[2])});
  for(let i=0;i<600;i++){
    tick(arena,world,player);
    if(p.blocked)break;
  }
  assert.equal(p.blocked,true);
  const stalled=p.body.position.y;
  for(let i=0;i<60;i++)tick(arena,world,player);
  assert.ok(Math.abs(stalled-p.body.position.y)<1e-8);
  assert.ok(Math.abs(player.position.y-.9)<.15,'no crushing or teleporting');
  player.dispose();
  for(let i=0;i<60;i++)tick(arena,world);
  assert.equal(p.blocked,false);
  assert.ok(p.body.position.y<stalled-.4);
  arena.setMap('null-grid',{rebuild:true});
  assert.equal(arena.platforms.length,0);
  assert.equal(world.bodies.length,arena.staticBodies.length);
  arena.dispose();assert.equal(world.bodies.length,0);
});
