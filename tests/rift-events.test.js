import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RiftEvents,RIFT_PROFILES } from '../src/systems/RiftEvents.js';
import { RunDirector } from '../src/systems/RunDirector.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
const map=(id='night-district')=>({id,name:'Тест',rift:{secrets:[{id:'secret',name:'Vault',position:[4,0,0]}],districts:[{name:'Central',position:[0,0,0]}]}});
test('four maps have distinct event descriptions and bosses, deterministic bounded event windows',()=>{
 const names=new Set();
 for(const id of Object.keys(RIFT_PROFILES)){
  const player={position:new THREE.Vector3(0,1,0)},modifiers=[],rewards=[];
  const ev=new RiftEvents({scene:new THREE.Scene(),player,onModifier:m=>modifiers.push(m),onReward:r=>rewards.push(r)});
  ev.reset({mapConfig:map(id),combat:true,random:()=>0});
  ev.update(17);assert.equal(ev.snapshot().eventName,null);
  ev.update(1);const first=ev.snapshot();assert.ok(first.remaining>=12);names.add(first.eventName);
  ev.suspend();assert.equal(modifiers.at(-1),null);ev.update(50);assert.equal(ev.snapshot().remaining,first.remaining);
  ev.resume();assert.ok(modifiers.at(-1));ev.update(30);assert.equal(ev.snapshot().eventName,null); assert.equal(modifiers.at(-1),null);
  ev.update(21);assert.notEqual(ev.snapshot().eventName,first.eventName);
  ev.stop();assert.equal(modifiers.at(-1),null);assert.equal(ev.snapshot().eventName,null);
  ev.dispose();
 }
 assert.equal(names.size,4);assert.equal(new Set(Object.values(RIFT_PROFILES).map(x=>x.boss)).size,4);
});
test('secrets require accessible location, grant once, combo needs different actions and cooldown, training does not reward',()=>{
 let allowed=false;const player={position:new THREE.Vector3(4,1,0)},rewards=[];
 const ev=new RiftEvents({scene:new THREE.Scene(),player,onReward:r=>rewards.push(r),canDiscover:()=>allowed});
 ev.reset({mapConfig:map(),combat:true,random:()=>0});ev.update(.1);assert.equal(ev.snapshot().discovered,0);
 allowed=true;ev.update(.2);ev.update(.2);assert.equal(ev.snapshot().discovered,1);assert.deepEqual(rewards,['secret']);
 ev.traversal('dash');ev.traversal('dash');ev.traversal('slide');assert.equal(ev.snapshot().combo,0);
 ev.traversal('double');assert.equal(ev.snapshot().combo,1);assert.equal(rewards.at(-1),'combo');
 ev.traversal('dash');ev.traversal('slide');ev.traversal('double');assert.equal(ev.snapshot().combo,1);
 ev.reset({mapConfig:map(),combat:false});ev.update(.1);ev.traversal('dash');ev.update(100);assert.equal(ev.snapshot().discovered,1);assert.equal(ev.snapshot().eventName,null);assert.deepEqual(rewards,['secret','combo']);
 ev.reset({mapConfig:{id:'null-grid'},combat:true});assert.equal(ev.snapshot(),null);
 ev.dispose();
});
test('director uses map boss, extended time budget, movement modifier combination and pause/reset cleanup',()=>{
 const player={position:new THREE.Vector3(0,1,0),health:100,maxHealth:100,anomaly:null,setAnomaly(a){this.anomaly=a;}},spawns=[];
 const weaponSystem={modifiers:{},getState:()=>({}),getAccuracy:()=>0,addAmmo(){}};
 const arena={mapId:'orbital-rift',mapConfig:map('orbital-rift'),objectivePoints:Array.from({length:5},()=>new THREE.Vector3())};
 const director=new RunDirector({scene:new THREE.Scene(),arena,player,weaponSystem,enemySystem:{spawn:type=>spawns.push(type),activeCount:0,eliteAlive:true},upgradeSystem:{getActive:()=>[]},random:()=>0});
 director.reset({modeInfo:createModeInfo({mapId:'orbital-rift'})});director.start();director.beginHunt();assert.ok(spawns.includes('orbital-leviathan'));assert.ok(director.maxDurationSeconds>600);
 director.setAnomaly({id:'a',gravityScale:.8,speedScale:1.1});director.riftEvents.update(18);assert.ok(player.anomaly.gravityScale<.8);
 director.suspendRiftEvents();assert.equal(player.anomaly.gravityScale,.8);
 director.resumeRiftEvents();assert.ok(player.anomaly.gravityScale<.8);
 director.stopRiftEvents();assert.equal(player.anomaly,null);
 director.dispose();
});

test('actual vault doors prevent discovery until the physical supply shift opens them',async()=>{
 const {Arena}=await import('../src/world/Arena.js');
 const CANNON=await import('cannon-es');
 for(const id of Object.keys(RIFT_PROFILES)){
  const scene=new THREE.Scene();const world=new CANNON.World();
  const arena=new Arena({scene,mapId:id,scenery:false}).build(world);
  const secret=arena.mapConfig.rift.secrets[0];
  const player={position:new THREE.Vector3(secret.position[0],secret.position[1]+1.05,secret.position[2]),health:100,maxHealth:100,setAnomaly(){}};
  const director=new RunDirector({scene,arena,player,weaponSystem:{modifiers:{},getState:()=>({}),getAccuracy:()=>0},enemySystem:{spawn(){},activeCount:0},upgradeSystem:{getActive:()=>[]},random:()=>0});
  director.reset({modeInfo:createModeInfo({mapId:id,mode:'practice'})});director.start();director.riftEvents.update(.1);
  assert.equal(director.riftEvents.snapshot().discovered,0,id);
  assert.equal(arena.applyShift('supply',player.position)!==false,true,id);
  director.riftEvents.update(.1);
  assert.equal(director.riftEvents.snapshot().discovered,1,id);
  director.dispose();arena.dispose();
 }
});
