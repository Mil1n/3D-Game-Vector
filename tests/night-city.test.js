import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {Arena} from '../src/world/Arena.js';
import {PlayerController} from '../src/player/PlayerController.js';
import {MAP_CONFIGS,MAP_ORDER} from '../src/configs/mapConfigs.js';

const map=MAP_CONFIGS['night-city'];
const idle={isDown:()=>false,wasPressed:()=>false,getAxis:()=>0,consumeLook:()=>({x:0,y:0})};
const walk={...idle,isDown:a=>a==='forward',getAxis:(n,p)=>Number(p==='forward')-Number(n==='forward')};
function create(){
  const world=new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)}),arena=new Arena({mapId:map.id,scenery:false}).build(world);
  const tick=(p,input=walk)=>{p.fixedUpdate(input,1/60);arena.fixedUpdatePlatforms(1/60);world.step(1/60);};
  return {arena,world,tick};
}
function walkTo(actor,point,tick,limit=2200){
  const dir=point.clone().sub(actor.position).setY(0).normalize();
  actor.setLook(Math.atan2(-dir.x,-dir.z),0);
  let progress=-Infinity;
  for(let i=0;i<limit;i++){tick(actor);progress=actor.position.clone().sub(point).dot(dir);if(progress>=-.2)break;}
  assert.ok(progress>=-.2,'path '+actor.position.toArray()+' -> '+point.toArray());
  assert.ok(Math.abs(actor.position.y-point.y)<.48,'destination height');
}
test('Night City is the eighth map; full connected navigation and supported objectives both shift phases',()=>{
  assert.equal(MAP_ORDER.at(-1),map.id);
  assert.equal(map.city.buildings.length,6);
  assert.equal(map.rift.roofCount,4);
  assert.equal(map.rift.area,224*188);
  const {arena,world}=create();
  assert.ok(arena.waypoints.length>=500);
  const nodes=new Map(arena.waypoints.map(n=>[n.id,n.position]));
  const adjacency=new Map(arena.waypoints.map(n=>[n.id,[]]));
  for(const {a,b} of arena.navigationEdges){assert.ok(adjacency.has(a)&&adjacency.has(b));adjacency.get(a).push(b);adjacency.get(b).push(a);}
  const queue=[arena.waypoints[0].id],seen=new Set(queue);
  while(queue.length)for(const to of adjacency.get(queue.shift()))if(!seen.has(to)){seen.add(to);queue.push(to);}
  assert.equal(seen.size,arena.waypoints.length);
  for(let phase=0;phase<2;phase++){
    for(const point of [...arena.spawnPoints,...arena.enemySpawnPoints,...nodes.values()]){
      const floor=arena.getSurfaceHeight(point,{currentY:point.y,above:1.55,below:2.5});
      assert.ok(floor!==null&&Math.abs(point.y-floor-1.05)<.35,'unsupported node '+point.toArray());
    }
    for(const {a,b} of arena.navigationEdges)assert.ok(arena.hasLineOfSight(nodes.get(a),nodes.get(b)),a+' -> '+b);
    const goals=[...map.raid.caches,...map.raid.artifacts,...map.raid.exits];
    for(const goal of goals){
      const p=new THREE.Vector3().fromArray(goal.position).add(new THREE.Vector3(0,1.05,0));
      assert.ok(Math.abs(arena.getSurfaceHeight(p,{currentY:p.y,above:1,below:2.2}))<.04,'Raid goal supported '+goal.id);
      for(let angle=0;angle<Math.PI*2;angle+=Math.PI/8)assert.equal(arena.raycastWorld(p,new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)),1).hit,false,goal.id+' clear');
    }
    const secret=map.rift.secrets[0].position,origin=new THREE.Vector3(secret[0],1,secret[2]+8);
    assert.equal(arena.raycastWorld(origin,new THREE.Vector3(0,0,-1),7).hit,phase===0);
    arena.applyShift('all');
  }
  arena.dispose();assert.equal(world.bodies.length,0);
});
test('all six building interiors physically pass through both ground doors',()=>{
  const {arena,world,tick}=create();
  for(const building of map.city.buildings){
    const [x,,z]=building.position,half=building.size[2]/2;
    for(const sign of [-1,1]){
      const p=new PlayerController({world,spawn:new THREE.Vector3(x,1.05,z+sign*(half+1.6))});
      try{walkTo(p,new THREE.Vector3(x,.9,z-sign*(half+1.2)),tick,520);}
      finally{p.dispose();}
    }
  }
  arena.dispose();
});
test('four buildings support real ascent to both floors, upper balconies and two crossed skybridges',()=>{
  const {arena,world,tick}=create(),nodes=new Map(arena.waypoints.map(n=>[n.id,n.position]));
  for(const b of map.city.buildings.filter(b=>b.floors.length===3)){
    const key=b.id,foot=nodes.get(key+'_a0'),outer=nodes.get(key+'_upperOuter');
    const dir=outer.clone().sub(foot).setY(0).normalize();
    const p=new PlayerController({world,spawn:foot.clone().addScaledVector(dir,-1.3)});
    try{
      for(const suffix of ['upperOuter','upper','portal','balcony','turn','b0','roofEntry','roof'])walkTo(p,nodes.get(key+'_'+suffix),tick);
    }finally{p.dispose();}
  }
  for(const [a,b] of [['HOTEL','OFFICE'],['ARCADE','RESIDENCE']]){
    const p=new PlayerController({world,spawn:nodes.get(a+'_roof').clone()});
    try{walkTo(p,nodes.get(b+'_roof'),tick);}
    finally{p.dispose();}
  }
  arena.dispose();
});
test('each of four city lifts carries a physical player to roof and exposes a usable exit',()=>{
  const {arena,world,tick}=create();
  assert.equal(arena.platforms.length,4);
  for(const platform of arena.platforms){
    arena.reset();
    const c=platform.config,[x,,z]=c.position,p=new PlayerController({world,spawn:new THREE.Vector3(x,1.05,z)});
    try{
      for(let i=0;i<Math.ceil((c.dwellSeconds+c.travelSeconds)*60);i++)tick(p,idle);
      assert.ok(Math.abs(p.position.y-c.topY-.9)<.18);
      const target=new THREE.Vector3(x-Math.sign(x)*8,c.topY+.9,z);
      walkTo(p,target,tick,100);
      assert.ok(Math.abs(p.position.x)<Math.abs(x)-7);
    }finally{p.dispose();}
  }
  arena.setMap('null-grid',{rebuild:true});assert.equal(arena.platforms.length,0);
  arena.dispose();assert.equal(world.bodies.length,0);
});
