import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {EventBus} from '../src/core/EventBus.js';
import {RunDirector} from '../src/systems/RunDirector.js';
import {createModeInfo,getDailyChallenge} from '../src/configs/modeConfigs.js';
import {createRaidPlan,parseRaidSeed,RAID_REQUIRED_CACHES,RAID_REQUIRED_RESOURCES} from '../src/configs/raidConfig.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';
import {Arena} from '../src/world/Arena.js';

const noop=()=>{},idle={isDown:()=>false},interact={isDown:a=>a==='interact'};
function harness(seed=42,arenaOverride=null){
  const info=createModeInfo({mode:'raid',raidSeed:seed});
  const events=[],spawned=[],scene=new THREE.Scene(),eventBus=new EventBus();
  const player={health:100,maxHealth:100,position:new THREE.Vector3(0,1,85),heal:noop,setAnomaly:noop};
  for(const name of ['director:ended','director:raid','director:story','director:interact'])eventBus.on(name,payload=>events.push({name,payload}));
  let hasLOS=true;
  const arena=arenaOverride??{mapId:info.mapId,mapConfig:resolveMapConfig(info.mapId),objectivePoints:[],hasLineOfSight:()=>hasLOS};
  const enemies={get activeCount(){return spawned.length;},spawn(type){spawned.push(type);return {id:'enemy-'+spawned.length};},spawnPickup:noop};
  const d=new RunDirector({scene,eventBus,arena,player,enemySystem:enemies,effects:{spawnExplosion:noop,spawnShiftPulse:noop},weaponSystem:{modifiers:{},getState:()=>({id:'demo',name:'Demo'}),getAccuracy:()=>0,addAmmo:noop},upgradeSystem:{rollChoices:()=>[],getActive:()=>[],onKill:()=>0}});
  d.reset({modeInfo:info});d.start();
  function take(marker,dt=1.2){
    player.position.copy(marker.position).add(new THREE.Vector3(0,1,0));d.update(dt,interact);
  }
  return {d,info,scene,player,events,spawned,take,setLOS:value=>{hasLOS=value;}};
}
function loadMinimum(h){
  const caches=h.d.raidMarkers.filter(m=>m.type==='cache').sort((a,b)=>b.value-a.value);
  for(const cache of caches){
    h.take(cache);if(h.d.raidCanExtract())break;
  }
}
function result(h){return h.events.find(event=>event.name==='director:ended').payload;}
test('raid seed produces six exact map caches, bounded values, stable story and an independent plan',()=>{
  const map=resolveMapConfig('night-city');
  const first=createModeInfo({mode:'raid',mapId:'null-grid',raidSeed:'42'});
  assert.equal(first.mapId,'night-city');assert.equal(first.seed,42);
  assert.equal(first.campaignProgress,false);assert.equal(first.combat,true);
  assert.deepEqual(first,createModeInfo({mode:'raid',raidSeed:42}));
  assert.deepEqual(first.raidPlan,createRaidPlan(42,map));
  assert.equal(first.raidPlan.caches.length,6);assert.ok(first.raidPlan.caches.every(c=>c.value>=2&&c.value<=4));
  assert.equal(first.raidPlan.required,8);assert.equal(first.raidPlan.requiredCaches,3);
  assert.ok(Object.isFrozen(first.raidPlan.caches[0].position));
  assert.equal(new Set(first.raidPlan.artifacts.map(a=>a.id)).size,2);
  assert.equal(first.raidPlan.exits.length,2);
  assert.notDeepEqual(first.raidPlan.caches.map(c=>c.value),createRaidPlan(43,map).caches.map(c=>c.value));
  assert.deepEqual(first.raidPlan.artifacts,createRaidPlan(43,map).artifacts);
  assert.equal(parseRaidSeed('0'),0);assert.throws(()=>parseRaidSeed('-1'));
  assert.ok(['null-grid','sky-foundry','sunken-relay'].includes(getDailyChallenge('2026-12-31').mapId));
});
test('cache requires actual proximity, height, line of sight and uninterrupted E; no duplicate collection',t=>{
  const h=harness(),d=h.d;t.after(()=>d.dispose());
  const cache=d.raidMarkers.find(m=>m.type==='cache'),exit=d.raidMarkers.find(m=>m.type==='exit');
  assert.equal(exit.active,false);h.take(exit,5);assert.equal(d.raidExtracted,false);
  h.player.position.copy(cache.position).add(new THREE.Vector3(0,9,0));d.update(2,interact);assert.equal(d.raidCarried,0);
  h.setLOS(false);h.take(cache,2);assert.equal(d.raidCarried,0);
  h.setLOS(true);h.take(cache,.8);assert.equal(d.raidCarried,0);
  h.player.position.x+=10;d.update(.1,interact);
  h.take(cache,.8);assert.equal(d.raidCarried,0);
  h.take(cache,.4);assert.equal(d.raidCarried,cache.value);
  h.take(cache,2);assert.equal(d.raidCarried,cache.value);assert.deepEqual(d.raidCacheIds,[cache.id]);
  assert.equal(cache.active,false);assert.equal(cache.visible,false);
});
test('minimum resources unlock both exits, optional exploration remains available, extraction banks exact carried amount',t=>{
  const h=harness(),d=h.d;t.after(()=>d.dispose());
  loadMinimum(h);assert.ok(d.raidCanExtract());assert.ok(d.raidCacheIds.length>=RAID_REQUIRED_CACHES);assert.ok(d.raidCarried>=RAID_REQUIRED_RESOURCES);
  const exits=d.raidMarkers.filter(m=>m.type==='exit');assert.ok(exits.every(m=>m.visible&&m.active));
  const artifact=d.raidMarkers.find(m=>m.type==='artifact');
  assert.equal(artifact.visible,false);h.take(artifact);assert.deepEqual(d.raidArtifactIds,[artifact.id]);assert.equal(d.raidTransmissions.length,1);
  // Start then interrupt extraction; it must not bank on proximity alone.
  h.take(exits[1],2);assert.equal(d.raidStage,'extracting');assert.equal(d.raidBanked,0);
  h.player.position.x+=15;d.update(.1,interact);assert.equal(d.raidStage,'exits-open');
  h.take(exits[1],2);assert.equal(d.raidBanked,0);
  const expected=d.raidCarried;h.take(exits[1],2.1);
  const end=result(h);
  assert.equal(end.victory,true);assert.equal(end.stats.raidExtracted,true);assert.equal(end.stats.raidBanked,expected);
  assert.equal(end.stats.raidExitId,exits[1].id);assert.deepEqual(end.stats.raidArtifactIds,[artifact.id]);
  assert.equal(end.stats.xp,0);assert.ok(end.stats.raid.debrief.includes('записи'));
  assert.ok(d.raidMarkers.every(m=>!m.visible));
});
test('defeat, timeout and fake victory never bank carried resources or artifacts; reset removes markers',t=>{
  const a=harness(),b=harness(),c=harness();t.after(()=>{a.d.dispose();b.d.dispose();c.d.dispose();});
  loadMinimum(a);const old=a.d.raidMarkers.map(m=>m.visual);
  a.player.health=0;a.d.update(.1,idle);
  assert.equal(result(a).victory,false);assert.equal(result(a).stats.raidBanked,0);assert.ok(result(a).stats.raidCarried>0);
  assert.equal(result(a).stats.raidExtracted,false);
  a.d.reset({modeInfo:createModeInfo({mode:'run',mapId:'null-grid'})});
  assert.equal(a.d.raidMarkers.length,0);assert.ok(old.every(visual=>!a.scene.children.includes(visual)));
  loadMinimum(b);b.d.update(901,idle);assert.equal(result(b).victory,false);assert.equal(result(b).stats.raidBanked,0);
  loadMinimum(c);c.d.forceCompleteObjective();assert.equal(c.d.recordEligible,false);c.d.end(true);
  assert.equal(result(c).victory,false);assert.equal(result(c).stats.raidBanked,0);
});
test('full exploration has distinct debrief and all ten real map markers are ground-supported',t=>{
  const world=new CANNON.World(),arena=new Arena({mapId:'night-city',scenery:false}).build(world);
  const h=harness(13,arena);t.after(()=>{h.d.dispose();arena.dispose();});
  for(const marker of h.d.raidMarkers){
    const from=marker.position.clone().add(new THREE.Vector3(0,2,0));
    const hit=arena.raycastWorld(from,new THREE.Vector3(0,-1,0),3);
    assert.ok(hit.hit,marker.id+' has real ground support');
    const y=hit.point?.y??hit.hitPointWorld?.y;
    if(Number.isFinite(y))assert.ok(Math.abs(y-marker.position.y)<.2,marker.id+' floor height');
  }
  for(const cache of h.d.raidMarkers.filter(m=>m.type==='cache'))h.take(cache);
  assert.equal(h.d.raidCarried,h.info.raidPlan.totalValue);
  const exit=h.d.raidMarkers.find(m=>m.type==='exit');h.take(exit,4.1);
  const end=result(h);assert.equal(end.victory,true);assert.ok(end.stats.raid.debrief.includes('Весь ресурсный маршрут'));
});
