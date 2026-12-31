import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {MAP_ORDER,MAP_CONFIGS} from '../src/configs/mapConfigs.js';
import {WORLD_EVENT_PROFILES,getWorldWeather} from '../src/configs/worldEventProfiles.js';
import {RiftEvents,RIFT_PROFILES} from '../src/systems/RiftEvents.js';
import {RunDirector} from '../src/systems/RunDirector.js';
import {createModeInfo,modeRandom} from '../src/configs/modeConfigs.js';
import {SceneManager} from '../src/core/SceneManager.js';
import {Arena} from '../src/world/Arena.js';

test('all eight worlds have bounded, authored weather transitions and distinct voluntary event contracts',()=>{
 const names=new Set();
 assert.deepEqual(Object.keys(WORLD_EVENT_PROFILES).sort(),[...MAP_ORDER].sort());
 for(const id of MAP_ORDER){
  const profile=WORLD_EVENT_PROFILES[id];
  assert.equal(profile.weather.length,3);assert.equal(profile.events.length,2);
  assert.notEqual(getWorldWeather(id,0).label,getWorldWeather(id,42).label);
  const a=getWorldWeather(id,36,13),b=getWorldWeather(id,36,13);
  assert.deepEqual(a,b);assert.ok(a.weather>=0&&a.weather<=.8);
  assert.ok(a.light>=.9&&a.light<=1.13);
  const pre=getWorldWeather(id,41.9999,7),post=getWorldWeather(id,42,7);
  assert.ok(Math.abs(pre.weather-post.weather)<1e-5);
  assert.ok(Math.abs(pre.light-post.light)<1e-5);
  assert.equal(pre.color,post.color);
  for(const event of profile.events){
   assert.ok(event.duration>=24&&event.duration<=30);
   assert.ok(event.goal.target>=1&&event.goal.target<=60);
   names.add(event.name);
  }
 }
 assert.equal(names.size,16);
 assert.equal(getWorldWeather('custom',5),null);
});

test('world cache requires valid target, physical reach and awards exactly once; pause and retry clean up',()=>{
 const player={position:new THREE.Vector3(0,1.05,0)},rewards=[],announcements=[];
 let reachable=false;
 const target=new THREE.Vector3(9,1.05,0),scene=new THREE.Scene();
 const events=new RiftEvents({scene,player,eventBus:{emit:(name,v)=>announcements.push([name,v])},
   onReward:c=>rewards.push(c),getEventTargets:()=>[target],canReachEventTarget:()=>reachable});
 events.reset({mapConfig:MAP_CONFIGS['night-city'],combat:true,worldEvents:true,random:()=>0,weatherSeed:4});
 events.update(17.9);assert.equal(events.snapshot().eventName,null);
 events.update(.2);assert.equal(events.current.goal.type,'route');
 assert.equal(events.goalMarker.visible,true);
 assert.match(events.snapshot().eventGoal,/9 м/);assert.equal(rewards.length,0);
 player.position.copy(target);
 events.update(.1);assert.equal(rewards.length,0);
 events.suspend();const time=events.time;reachable=true;
 events.update(40);assert.equal(events.time,time);assert.equal(events.goalMarker.visible,false);
 events.resume();events.update(.1);assert.equal(events.snapshot().completedEvents,1);assert.deepEqual(rewards,['armor']);
 events.update(.1);assert.equal(rewards.length,1);assert.equal(events.goalMarker.visible,false);
 assert.ok(announcements.some(([,v])=>v.title==='КОНТУР ВЫПОЛНЕН'));
 events.stop();events.reset({mapConfig:MAP_CONFIGS['night-city'],combat:false,worldEvents:true});
 events.update(100);assert.equal(events.snapshot().completedEvents,0);assert.equal(events.snapshot().eventName,null);assert.ok(events.snapshot().weather);
 events.dispose();assert.equal(scene.children.length,0);
});

test('blocked route falls back to actual motion; teleports and duplicate actions do not satisfy contracts',()=>{
 const p={position:new THREE.Vector3(0,1,0)}, rewards=[];
 const ev=new RiftEvents({scene:new THREE.Scene(),player:p,getEventTargets:()=>[],onReward:v=>rewards.push(v)});
 ev.reset({mapConfig:MAP_CONFIGS['null-grid'],combat:true,worldEvents:true,random:()=>0});
 ev.update(18);assert.equal(ev.current.goal.type,'motion');assert.equal(ev.goalMarker.visible,false);
 p.position.x=100;ev.update(.1);assert.equal(ev.current.goal.progress,0);
 for(let i=0;i<35;i++){p.position.x+=1;ev.update(.1);}
 assert.equal(ev.current.goal.complete,true);assert.deepEqual(rewards,['ammo']);
 ev.reset({mapConfig:MAP_CONFIGS['frost-station'],combat:true,worldEvents:true,random:()=>.999});
 ev.update(18);assert.equal(ev.current.goal.type,'actions');
 ev.traversal('slide');ev.traversal('slide');assert.equal(ev.current.goal.progress,1);
 ev.traversal('dash');assert.equal(ev.current.goal.complete,true);assert.deepEqual(rewards,['ammo','armor']);
 ev.dispose();
});

test('seeded event sequence is independent of geometry mutations, with no adjacent repeats',()=>{
 const collect=(accessible=false)=>{
  const ev=new RiftEvents({scene:new THREE.Scene(),player:{position:new THREE.Vector3()},getEventTargets:()=>accessible?[new THREE.Vector3(12,1.05,0)]:[]});
  ev.reset({mapConfig:MAP_CONFIGS['iron-foundry'],combat:true,worldEvents:true,random:modeRandom(77,'test-world')});
  const names=[];ev.update(18);
  for(let i=0;i<12;i++){
   names.push(ev.current.name);
   ev.update(ev.current.remaining+.1);ev.update(30);
  }
  ev.dispose();return names;
 };
 const names=collect();assert.deepEqual(names,collect());assert.deepEqual(names,collect(true));
 assert.equal(names.filter((v,i)=>i>0&&v===names[i-1]).length,0);
 assert.ok(new Set(names).size>=3);
 assert.equal(Object.keys(RIFT_PROFILES).length,4);
});

test('real map target selection uses an existing supported visible waypoint and leaves physical scene unchanged',()=>{
 let routes=0;
 for(const id of MAP_ORDER){
  const scene=new THREE.Scene(),world=new CANNON.World(),arena=new Arena({scene,mapId:id,scenery:false}).build(world);
  const p={position:arena.getSafePlayerSpawn().clone(),setAnomaly(){},health:100,maxHealth:100};
  const director=new RunDirector({scene,arena,player:p,weaponSystem:{modifiers:{},getState:()=>({}),getAccuracy:()=>0},enemySystem:{spawn(){},activeCount:0},upgradeSystem:{getActive:()=>[]},random:()=>0});
  director.reset({modeInfo:createModeInfo({mapId:id})});
  const count=world.bodies.length;
  const targets=director.getWorldEventTargets(p.position);
  for(const point of targets){
   routes++;
   assert.ok(arena.waypoints.some(n=>n.position.distanceToSquared(point)<1e-9));
   assert.ok(arena.hasLineOfSight(p.position,point));
   const y=arena.getSurfaceHeight(point,{currentY:point.y,above:1.1,below:2.3});
   assert.ok(Number.isFinite(y)&&Math.abs(point.y-y-1.05)<.75);
  }
  assert.equal(world.bodies.length,count);
  director.dispose();arena.dispose();
 }
 assert.ok(routes>0);
});

test('world presentation changes bounded light and sky only, freezes motion when requested and clears on menu',()=>{
 const scene=new THREE.Scene();scene.background=new THREE.Color();scene.fog=new THREE.Fog(0x172536,54,142);
 const camera=new THREE.PerspectiveCamera();
 const lights={hemisphere:new THREE.HemisphereLight(),key:new THREE.DirectionalLight(),fill:new THREE.DirectionalLight(),cyan:new THREE.PointLight(),magenta:new THREE.PointLight()};
 const uniform={breachKind:{value:0},breachWeather:{value:0},breachTint:{value:new THREE.Color()},breachTime:{value:0}};
 const sky=new THREE.Mesh(new THREE.SphereGeometry(),new THREE.ShaderMaterial({uniforms:uniform}));sky.name='ARENA_BACKGROUND';scene.add(sky);
 const manager=Object.assign(Object.create(SceneManager.prototype),{scene,camera,lights,settings:{far:180,fogNear:54,fogFar:142,clearColor:0x172536,reducedMotion:false}});
 manager.setMapPresentation(MAP_CONFIGS['sky-foundry']);
 const fog=[scene.fog.near,scene.fog.far],base=lights.key.intensity;
 manager.setWorldAtmosphere(getWorldWeather('sky-foundry',60));
 manager._applyWorldAtmosphere();
 const light=lights.key.intensity;
 manager._applyWorldAtmosphere();
 assert.equal(lights.key.intensity,light);
 assert.ok(light>=base*.9&&light<=base*1.13);
 assert.deepEqual([scene.fog.near,scene.fog.far],fog);
 assert.equal(uniform.breachTime.value,60);
 manager.settings.reducedMotion=true;manager._applyWorldAtmosphere();assert.equal(uniform.breachTime.value,0);
 manager.setWorldAtmosphere(null);
 assert.equal(uniform.breachKind.value,0);assert.equal(lights.key.intensity,base);
 sky.geometry.dispose();sky.material.dispose();
});
