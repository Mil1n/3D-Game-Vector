import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ENDLESS_CONTRACTS, ENDLESS_BOSSES, ENDLESS_MAX_ALIVE, ENDLESS_MAX_ROSTER, createEndlessWave, makeEndlessOffers, parseEndlessSeed } from '../src/configs/endlessConfig.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { MAP_ORDER, resolveMapConfig } from '../src/configs/mapConfigs.js';
import { ENEMY_CONFIGS } from '../src/configs/enemyConfigs.js';
import { RunDirector } from '../src/systems/RunDirector.js';
import { EventBus } from '../src/core/EventBus.js';
import { Game } from '../src/core/Game.js';

const idle={isDown:()=>false};
const interact={isDown:action=>action==='interact'};
const noop=()=>{};

function harness(seed=42,upgrades=[]){
  const bus=new EventBus(),active=new Map(),spawned=[],applied=[],health=[],armor=[],events=[];
  for(const name of ['director:ended','director:upgrade-request','director:hud','director:interact','director:announcement'])bus.on(name,payload=>events.push({name,payload}));
  const player={health:100,maxHealth:100,armor:50,position:new THREE.Vector3(),heal(n){health.push(n)},addArmor(n){armor.push(n)},setAnomaly(a){this.anomaly=a}};
  const info=createModeInfo({mode:'endless',mapId:'null-grid',endlessSeed:seed});
  const map=resolveMapConfig(info.mapId);
  const enemies={
    get activeCount(){return active.size;},
    spawn(type,pos,options={}){
      const enemy={id:'test-'+(spawned.length+1),type,elite:ENDLESS_BOSSES.includes(type),options};
      spawned.push(enemy);active.set(enemy.id,enemy);return enemy;
    },
  };
  const director=new RunDirector({
    scene:new THREE.Scene(),eventBus:bus,player,arena:{mapId:info.mapId,mapConfig:map,objectivePoints:Array.from({length:5},(_,i)=>new THREE.Vector3(i*8,0,0))},
    enemySystem:enemies,effects:{spawnExplosion:noop},upgradeSystem:{rollChoices:()=>upgrades,getActive:()=>[],apply(id){applied.push(id);return true;},onKill:()=>0},
    weaponSystem:{modifiers:{},getState:()=>({}),getAccuracy:()=>0,addAmmo:noop},random:()=>.47,
  });
  const start=()=>{director.reset({modeInfo:info});director.start();};
  start();
  function kill(id,headshot=false){
    const enemy=active.get(id);if(!enemy)return;
    active.delete(id);bus.emit('enemy:killed',{...enemy,headshot,score:100});
  }
  function clear(headshot=false){
    let guard=20;
    while(!director.pendingUpgrade&&director.running&&guard--){
      assert.ok(active.size<=ENDLESS_MAX_ALIVE);
      for(const id of [...active.keys()])kill(id,headshot);
      director.update(.1,idle);
    }
    assert.ok(guard>=0,'real wave clear reached an interlude');
  }
  function choose(id){
    const option=director.endlessOffers.find(o=>o.contractId===id);
    assert.ok(option,`contract ${id} offered`);
    assert.equal(director.selectUpgrade(option.id),true);
    director.update(5.1,idle);
  }
  return {director,info,player,active,spawned,events,applied,health,armor,bus,kill,clear,choose,start};
}

test('endless plans are deterministic, variety and caps survive thousands of random-access waves',()=>{
  let styles=new Set(),anomalies=new Set(),rosters=new Set();
  for(const id of MAP_ORDER){
    for(let n=1;n<500;n++){
      const contractId=['recovery','sprint','signal','flawless'][n%4];
      const input={seed:123,mapId:id,wave:n,contractId};
      const a=createEndlessWave(input),b=createEndlessWave(input);
      assert.deepEqual(a,b);assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.queue));
      assert.ok(a.queue.length>=4&&a.queue.length<=ENDLESS_MAX_ROSTER);
      assert.ok(a.queue.every(enemy=>Object.hasOwn(ENEMY_CONFIGS,enemy)));
      assert.ok(a.ordinaryHealth>=1&&a.ordinaryHealth<=1.7);
      assert.ok(a.bossHealth>=1&&a.bossHealth<=1.24);
      if(n%5===0)assert.equal(a.queue.at(-1),ENDLESS_BOSSES[(n/5-1)%ENDLESS_BOSSES.length]);
      else assert.ok(!a.queue.some(enemy=>ENDLESS_BOSSES.includes(enemy)));
      styles.add(a.styleId);anomalies.add(a.anomaly);rosters.add(a.queue.join(','));
    }
  }
  assert.ok(styles.size>=5&&anomalies.has('lowGravity')&&anomalies.has('kineticSurge')&&rosters.size>300);
  assert.notDeepEqual(createEndlessWave({seed:11,mapId:'null-grid',wave:7}),createEndlessWave({seed:12,mapId:'null-grid',wave:7}));
  assert.equal(parseEndlessSeed('4294967295'),4294967295);
  for(const input of [-1,'bad',{},Infinity,4294967296,'1.2'])assert.throws(()=>parseEndlessSeed(input),RangeError);
  const invalid=createEndlessWave({seed:0,mapId:'null-grid',wave:2,contractId:'__proto__'});
  assert.equal(invalid.bonus,null);
});

test('three interlude cards disclose actual next-wave forecast with stable distinct choices',()=>{
  const module={id:'sample',name:'Модуль',description:'Эффект'};
  const a=makeEndlessOffers(7,'null-grid',8,[module]),b=makeEndlessOffers(7,'null-grid',8,[module]);
  assert.deepEqual(a,b);assert.equal(a.length,3);assert.equal(a[0].contractId,'recovery');
  assert.equal(new Set(a.map(o=>o.contractId)).size,3);
  assert.equal(a[0].upgradeId,'sample');assert.ok(a[0].description.includes('Модуль'));
  for(const option of a){
    const plan=createEndlessWave({seed:7,mapId:'null-grid',wave:8,contractId:option.contractId});
    assert.ok(option.forecast.includes(String(plan.queue.length)));
    if(plan.bonus)assert.ok(option.forecast.includes(String(plan.bonus.score)));
  }
});

test('interlude choices pause time, apply only the exact offered upgrade once, preserve wave and score telemetry',t=>{
  const h=harness(22,[{id:'sample',name:'Модуль'}]);const d=h.director;t.after(()=>d.dispose());
  h.bus.emit('enemy:killed',{id:'forged',headshot:true,score:1000});
  assert.equal(d.stats.kills,0);
  h.clear(true);
  assert.equal(d.roundsCompleted,1);assert.equal(d.endlessBonusCount,1);
  assert.ok(d.endlessBonusScore>0);
  const at=d.matchTime;d.update(500,idle);assert.equal(d.matchTime,at);
  const offered=d.endlessOffers[0];
  assert.equal(d.selectUpgrade('endless:9:recovery'),false);
  assert.equal(d.selectUpgrade(offered.id),true);
  assert.equal(d.selectUpgrade(offered.id),false);
  assert.deepEqual(h.applied,['sample']);
  assert.ok(h.health.includes(15)&&h.armor.includes(15));
  d.update(5.1,idle);
  assert.equal(d.wave,2);
  assert.equal(d.endlessRound.plan.contractName,ENDLESS_CONTRACTS.recovery.name);
  assert.equal(d.getStats().endlessSeed,22);
  h.player.health=0;d.update(.1,idle);
  const end=h.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,false);assert.equal(end.stats.xp,0);assert.equal(end.stats.roundsCompleted,1);
  h.start();
  assert.equal(d.endlessBonusScore,0);assert.equal(d.roundsCompleted,0);assert.equal(d.endlessOffers.length,0);
});

function seedFor(contractId){
  for(let seed=0;seed<100;seed++)if(makeEndlessOffers(seed,'null-grid',2).some(o=>o.contractId===contractId))return seed;
  throw Error('missing test seed');
}

test('signal bonus requires a real held interaction near the validated objective before clear, awards once and hides marker',t=>{
  const h=harness(seedFor('signal')),d=h.director;t.after(()=>d.dispose());h.clear(false);
  assert.equal(d.endlessBonusCount,0);
  h.choose('signal');
  assert.equal(d.objective.endlessSignalActive,true);
  assert.equal(d.objectiveVisual.visible,true);
  h.player.position.copy(d.objective.position).add(new THREE.Vector3(100,0,0));
  d.update(5,interact);assert.equal(d.endlessRound.signalCaptured,false);
  h.player.position.copy(d.objective.position);
  d.update(.6,interact);assert.equal(d.endlessRound.signalCaptured,false);
  d.update(.7,interact);assert.equal(d.endlessRound.signalCaptured,true);
  assert.equal(d.objectiveVisual.visible,false);
  h.clear(false);assert.equal(d.endlessBonusCount,1);
  const paid=d.endlessBonusScore;
  d.update(10,idle);assert.equal(d.endlessBonusScore,paid);
});

test('optional time and damage objectives can fail without blocking the next wave',t=>{
  for(const id of ['sprint','flawless']){
    const h=harness(seedFor(id));const d=h.director;t.after(()=>d.dispose());
    h.clear(false);h.choose(id);
    if(id==='sprint')d.update(d.endlessRound.plan.bonus.seconds+1,idle);
    else h.bus.emit('player:damaged',{healthDamage:1});
    h.clear(false);
    assert.equal(d.roundsCompleted,2);assert.equal(d.endlessBonusCount,0);
    h.choose('recovery');assert.equal(d.wave,3);
  }
});

test('endless mode preserves seeded route on retry independently of daily and expedition',async()=>{
  const info=createModeInfo({mode:'endless',difficulty:'hard',endlessSeed:555});
  const options=[];
  await Game.prototype.restartMatch.call({matchModeInfo:info,matchDifficulty:'hard',matchMapId:info.mapId,startMatch:async o=>options.push(o)});
  assert.equal(options[0].endlessSeed,555);
  assert.deepEqual(createModeInfo(options[0]),info);
});
