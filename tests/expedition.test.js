import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { RunDirector } from '../src/systems/RunDirector.js';
import { createModeInfo, getDailyChallenge } from '../src/configs/modeConfigs.js';
import { createExpeditionPlan, parseExpeditionSeed } from '../src/configs/expeditionConfig.js';
import { resolveMapConfig, MAP_ORDER } from '../src/configs/mapConfigs.js';

const idle={isDown:()=>false};
const interact={isDown:action=>action==='interact'};
const noop=()=>{};
function harness(seed=42,mapId='night-district',choices=[]){
  const info=createModeInfo({mode:'expedition',mapId,expeditionSeed:seed});
  const map=resolveMapConfig(info.mapId);
  const scene=new THREE.Scene(),eventBus=new EventBus(),active=new Map(),spawned=[],events=[];
  const player={health:100,maxHealth:100,position:new THREE.Vector3(),heal:noop,setAnomaly:noop};
  for(const name of ['director:ended','director:expedition','director:hud','director:upgrade-request'])eventBus.on(name,payload=>events.push({name,payload}));
  const enemies={
    get activeCount(){return active.size;},get eliteAlive(){return [...active.values()].some(e=>e.elite);},
    spawn(type,position){const enemy={id:'enemy-'+(spawned.length+1),type,position:position?.clone?.()??null,elite:/overseer|titan|archon|leviathan/.test(type)};active.set(enemy.id,enemy);spawned.push(enemy);return enemy;},
    spawnPickup:noop,
  };
  const arena={mapId:info.mapId,mapConfig:map,objectivePoints:Array.from({length:5},(_,i)=>new THREE.Vector3(i*12,0,0))};
  const d=new RunDirector({scene,eventBus,player,arena,enemySystem:enemies,effects:{spawnExplosion:noop,spawnShiftPulse:noop},weaponSystem:{modifiers:{},getState:()=>({id:'demo',name:'Demo'}),getAccuracy:()=>0,addAmmo:noop},upgradeSystem:{rollChoices:()=>choices,apply:()=>true,getActive:()=>[],onKill:()=>0}});
  d.reset({modeInfo:info});d.start();
  function kill(id){
    const enemy=active.get(id);if(enemy){active.delete(id);eventBus.emit('enemy:killed',{...enemy,score:100});}
  }
  return {d,info,scene,player,events,spawned,active,kill,eventBus};
}
function activateSurvey(h){
  h.player.position.copy(h.d.objective.position);
  h.d.update(1.6,interact);
  assert.equal(h.d.expeditionStage,'route');
}
function choose(h,id){
  const branch=h.d.objective.choices.find(branch=>branch.id===id);
  h.player.position.copy(branch.position);h.d.update(1.25,interact);
  assert.equal(h.d.expeditionBranch.id,id);
  assert.equal(h.d.expeditionStage,'task');
}
function extract(h){
  assert.equal(h.d.expeditionStage,'extract');
  assert.equal(h.d.objective.type,'extract');
  h.player.position.copy(h.d.objective.position);h.d.update(h.d.objective.duration+0.01,idle);
  return h.events.find(event=>event.name==='director:ended').payload;
}
test('expedition unsigned seed accepts exact decimal, pins reproducible route, varies route and preserves daily',()=>{
  assert.equal(parseExpeditionSeed('4294967295'),4294967295);
  assert.equal(parseExpeditionSeed('0'),0);
  assert.equal(parseExpeditionSeed(undefined,()=>.5),2147483648);
  for(const bad of ['-1','1e9','1.2','4294967296','x',' 2','__proto__',-1,2.1,NaN,true])assert.throws(()=>parseExpeditionSeed(bad));
  const first=createModeInfo({mode:'expedition',mapId:'night-district',expeditionSeed:'9'});
  assert.deepEqual(first,createModeInfo({mode:'expedition',mapId:'night-district',expeditionSeed:9}));
  assert.equal(first.campaignProgress,false);assert.equal(first.combat,true);
  const plans=new Set(Array.from({length:30},(_,seed)=>JSON.stringify(createExpeditionPlan(seed,'night-district').branches)));
  assert.ok(plans.size>20);
  assert.ok(['null-grid','sky-foundry','sunken-relay'].includes(getDailyChallenge('2026-12-31').mapId));
  for(const mapId of MAP_ORDER){
    const plan=createExpeditionPlan(23,mapId);
    assert.ok(Object.isFrozen(plan.branches[0].points));
    assert.notEqual(plan.branches[0].entryPoint,plan.branches[1].entryPoint);
    assert.equal(new Set(plan.branches[0].points).size,3);
    for(const point of [plan.surveyPoint,...plan.branches.flatMap(b=>[b.entryPoint,...b.points,b.extractionPoint,b.guardianPoint].filter(v=>v!==undefined))])assert.ok(point>=0&&point<5);
  }
});
test('archive route requires physical E selection, resets hold on departure, collects three real shards and extracts',t=>{
  const h=harness();const d=h.d;t.after(()=>d.dispose());
  h.player.position.copy(d.objective.position).add(new THREE.Vector3(0,8,0));d.update(2,interact);
  assert.equal(d.expeditionStage,'survey');
  activateSurvey(h);
  assert.equal(d.expeditionChoiceVisual.visible,true);
  assert.notDeepEqual(d.objectiveVisual.position.toArray(),d.expeditionChoiceVisual.position.toArray());
  h.player.position.copy(d.objective.choices[0].position);d.update(.7,interact);
  assert.ok(d.objective.progress>0);
  h.player.position.copy(d.objective.choices[1].position);d.update(.7,interact);
  assert.equal(d.expeditionStage,'route');
  h.player.position.y+=8;d.update(.2,interact);assert.equal(d.objective.progress,0);
  choose(h,'archive');
  assert.equal(d.expeditionChoiceVisual.visible,false);
  assert.equal(d.objective.type,'collect');assert.ok(d.fragments.every(f=>f.visible));
  for(const fragment of d.fragments){h.player.position.copy(fragment.position);d.update(.05,idle);}
  assert.equal(h.spawned.some(e=>e.elite),false);
  assert.equal(d.expeditionStage,'extract');
  const end=extract(h);
  assert.equal(end.victory,true);assert.equal(end.stats.expeditionBranch,'archive');assert.equal(end.stats.expeditionCompleted,4);
  assert.equal(end.stats.expeditionSeed,42);assert.equal(end.stats.xp,0);assert.equal(end.stats.recordEligible,true);
});
test('resonance route holds real zone, pauses at reward selection, requires exact seeded guardian and different extraction',t=>{
  const h=harness(42,'iron-foundry',[{id:'sample'}]);const d=h.d;t.after(()=>d.dispose());
  activateSurvey(h);choose(h,'resonance');
  assert.equal(d.objective.type,'hold');
  const target=d.objective.position.clone();h.player.position.copy(target);
  d.update(d.objective.duration+0.01,idle);
  assert.equal(d.pendingUpgrade,true);
  const elapsed=d.matchTime;d.update(2,idle);assert.equal(d.matchTime,elapsed);
  assert.equal(d.selectUpgrade('sample'),true);
  assert.equal(d.expeditionStage,'guardian');
  const guardian=h.spawned.find(e=>e.elite);assert.equal(guardian.type,h.info.expeditionPlan.branches[1].guardian);
  h.eventBus.emit('enemy:killed',{id:'forged',elite:true});d.update(.1,idle);
  assert.equal(d.expeditionStage,'guardian');
  h.kill(guardian.id);d.update(.1,idle);
  const end=extract(h);
  assert.equal(end.stats.expeditionBranch,'resonance');assert.equal(end.stats.expeditionCompleted,5);assert.equal(end.victory,true);
});
test('same explicit seed produces same actual initial encounters and branch positions on independent attempts',t=>{
  const a=harness(123),b=harness(123);t.after(()=>{a.d.dispose();b.d.dispose();});
  assert.deepEqual(a.spawned.map(e=>e.type),b.spawned.map(e=>e.type));
  activateSurvey(a);activateSurvey(b);
  assert.deepEqual(a.d.objective.choices.map(e=>e.position.toArray()),b.d.objective.choices.map(e=>e.position.toArray()));
  assert.deepEqual(a.info.expeditionPlan,b.info.expeditionPlan);
  a.d.forceCompleteObjective();assert.equal(a.d.recordEligible,false);assert.equal(a.d.expeditionStage,'route');
  a.d.player.health=0;a.d.update(.1,idle);
  const end=a.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,false);assert.equal(end.stats.expeditionBranch,null);assert.equal(end.stats.expeditionCompleted,1);
  assert.equal(a.d.expeditionChoiceVisual.visible,false);
});
