import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAMPAIGN_CHAPTERS, getCampaignChapter, getNextCampaignChapter, normalizeCampaignProgress, isCampaignChapterUnlocked, advanceCampaignProgress } from '../src/configs/campaignConfigs.js';
import { createModeInfo, getDailyChallenge } from '../src/configs/modeConfigs.js';
import { resolveMapConfig } from '../src/configs/mapConfigs.js';
import { RunDirector } from '../src/systems/RunDirector.js';
import { registerWorkshopMap, formatWorkshopLevel, WORKSHOP_ID } from '../src/world/workshopMap.js';
import { EventBus } from '../src/core/EventBus.js';

const idle = { isDown: () => false };
const interact = { isDown: action => action === 'interact' };
const noop = () => {};
function makeDirector(info, mapConfig = null) {
  const events = [], active = new Map(), spawned = [];
  const bus = new EventBus();
  for (const name of ['director:ended', 'director:story', 'director:hud']) bus.on(name, payload => events.push({name, payload}));
  const player = { health: 100, maxHealth: 100, armor: 40, position: new THREE.Vector3(), heal: noop, addArmor: noop, setAnomaly: noop };
  const enemies = {
    get activeCount() { return active.size; },
    get eliteAlive() { return [...active.values()].some(e => e.elite); },
    spawn(type) {
      const enemy = { id: 'enemy-'+(spawned.length + 1), type, elite: ['warden','night-overseer','foundry-titan','frost-archon','orbital-leviathan'].includes(type) };
      active.set(enemy.id, enemy); spawned.push(enemy); return enemy;
    },
    spawnPickup: noop,
  };
  const arena = { mapId: info.mapId, mapConfig: mapConfig ?? resolveMapConfig(info.mapId), objectivePoints: Array.from({length: 5}, (_, i) => new THREE.Vector3(i*4,0,0)), beginShift: noop, applyShift: ()=>true };
  const director = new RunDirector({ scene:new THREE.Scene(), eventBus:bus, arena, player, enemySystem:enemies,
    weaponSystem:{modifiers:{},addAmmo:noop,getState:()=>({id:'demo',name:'Demo'}),getAccuracy:()=>0},
    upgradeSystem:{getActive:()=>[],rollChoices:()=>[],onKill:()=>0},effects:{spawnShiftPulse:noop,spawnExplosion:noop},random:()=>.9,
    runConfig:{maxDurationSeconds:900,phases:[{id:'escalation',start:0},{id:'shift',start:0},{id:'hunt',start:0},{id:'final',start:0}]} });
  director.reset({modeInfo:info}); director.start();
  function kill(id) {
    const enemy = active.get(id);
    if (!enemy) return;
    active.delete(id); bus.emit('enemy:killed',{ ...enemy,score:100 });
  }
  return {director,player,events,active,spawned,kill,bus};
}

test('campaign chapters are fixed and contiguous unlocks cannot be skipped', () => {
  const ids = CAMPAIGN_CHAPTERS.map(c=>c.id);
  assert.deepEqual(normalizeCampaignProgress(['heartbeat','unknown','horizon']),[]);
  assert.equal(isCampaignChapterUnlocked(ids[0],[]),true);
  assert.equal(isCampaignChapterUnlocked(ids[1],[]),false);
  assert.deepEqual(advanceCampaignProgress([],ids[2]),[]);
  let progress=[];
  for (const [index,chapter] of CAMPAIGN_CHAPTERS.entries()) {
    const info=createModeInfo({mode:'story',chapterId:chapter.id,mapId:'null-grid',scenarioId:'classic'});
    assert.equal(info.mapId,chapter.mapId);
    assert.equal(info.scenarioId,chapter.scenarioId);
    assert.equal(info.chapterNumber,index+1);
    assert.equal(info.campaignProgress,false);
    assert.equal(getCampaignChapter(chapter.id),chapter);
    assert.equal(getNextCampaignChapter(chapter.id),CAMPAIGN_CHAPTERS[index+1]??null);
    progress=advanceCampaignProgress(progress,chapter.id);
    assert.deepEqual(progress,ids.slice(0,index+1));
    assert.deepEqual(advanceCampaignProgress(progress,chapter.id),progress);
  }
  assert.equal(getCampaignChapter('__proto__'),null);
  assert.ok(['null-grid','sky-foundry','sunken-relay'].includes(getDailyChallenge('2026-12-31').mapId));
});

test('story chapter carries actual objectives and sequential dialogue through an extraction',t=>{
  const h=makeDirector(createModeInfo({mode:'story',chapterId:'signal'}));
  const d=h.director; t.after(()=>d.dispose());
  h.player.position.copy(d.objective.position);
  d.update(1.5,interact);
  assert.equal(d.phase,'escalation');
  for(const fragment of d.fragments){h.player.position.copy(fragment.position);d.update(.05,idle);}
  assert.equal(d.phase,'shift');
  d.update(5.1,idle); d.update(1.3,idle);
  assert.equal(d.phase,'hunt');
  for(const target of h.active.values())if(target.elite)h.kill(target.id);
  d.update(.1,idle);
  assert.equal(d.phase,'final');
  h.player.position.copy(d.objective.position);
  d.update(40,idle);
  assert.deepEqual(h.events.filter(e=>e.name==='director:story').map(e=>e.payload.phase),['recon','escalation','shift','hunt','final','complete']);
  const end=h.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,true);
  assert.equal(end.stats.chapterId,'signal');
  assert.equal(end.stats.recordEligible,true);
  assert.equal(end.stats.xp,0);
});

test('boss rush waits for exactly four spawned bosses and debounces forged/duplicate kill events',t=>{
  const h=makeDirector(createModeInfo({mode:'boss-rush'})); const d=h.director;
  t.after(()=>d.dispose());
  assert.equal(d.wave,1);
  h.bus.emit('enemy:killed',{id:'forged',elite:true}); d.update(.1,idle);
  assert.equal(d.roundsCompleted,0);
  for(let round=1;round<=4;round++){
    assert.equal(h.active.size,1);
    const enemy=[...h.active.values()][0];
    h.kill(enemy.id); h.bus.emit('enemy:killed',enemy); d.update(.1,idle);
    assert.equal(d.roundsCompleted,round);
    if(round<4){assert.equal(h.active.size,0);d.update(4,idle);assert.equal(d.wave,round);d.update(1.1,idle);assert.equal(d.wave,round+1);}
  }
  assert.deepEqual(h.spawned.map(e=>e.type),['night-overseer','foundry-titan','frost-archon','orbital-leviathan']);
  assert.equal(d.getStats().kills,4);
  assert.equal(h.events.filter(e=>e.name==='director:ended').length,1);
  assert.equal(h.events.find(e=>e.name==='director:ended').payload.victory,true);
});

test('endless rounds require real clear, replenish bounded roster, and preserve best wave on loss',t=>{
  const h=makeDirector(createModeInfo({mode:'endless'}));const d=h.director;
  t.after(()=>d.dispose());
  d.update(100,idle);assert.equal(d.wave,1);assert.equal(d.roundsCompleted,0);
  for(let round=1;round<=10;round++){
    let guard=20;
    while(d.roundsCompleted<round&&guard--){
      assert.ok(h.active.size<=6);
      for(const id of [...h.active.keys()])h.kill(id);
      d.update(.1,idle);
    }
    assert.equal(d.roundsCompleted,round);
    assert.equal(d.pendingUpgrade,true);
    assert.equal(d.endlessOffers.length,3);
    assert.equal(d.selectUpgrade('forged'),false);
    assert.equal(d.selectUpgrade(d.endlessOffers[0].id),true);
    d.update(5.1,idle);
  }
  assert.equal(d.wave,11);
  assert.ok(h.spawned.some(e=>e.type==='night-overseer'));
  assert.ok(h.spawned.some(e=>e.type==='foundry-titan'));
  h.player.health=0; d.update(.1,idle);
  const end=h.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,false);assert.equal(end.stats.roundsCompleted,10);assert.equal(end.stats.wave,11);
  assert.equal(end.stats.xp,0);
});

test('workshop practice is checkpoint-based but explicitly excluded from records',t=>{
  const map=registerWorkshopMap(formatWorkshopLevel());
  const info=createModeInfo({mode:'practice',mapId:WORKSHOP_ID});
  assert.equal(info.mapId,WORKSHOP_ID);
  assert.equal(info.checkpointCount,map.workshop.checkpointCount);
  assert.notEqual(createModeInfo({mode:'run',mapId:WORKSHOP_ID}).mapId,WORKSHOP_ID);
  assert.notEqual(createModeInfo({mode:'trial',mapId:WORKSHOP_ID}).mapId,WORKSHOP_ID);
  const h=makeDirector(info,map);const d=h.director;t.after(()=>d.dispose());
  assert.equal(d.objective.type,'checkpoint');
  for(let i=0;i<info.checkpointCount;i++){h.player.position.copy(d.objective.position);d.update(.1,idle);}
  const end=h.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,true);assert.equal(end.stats.recordEligible,false);assert.equal(h.spawned.length,0);
});

test('debug shortcut cannot unlock a story chapter',t=>{
  const h=makeDirector(createModeInfo({mode:'story'}));t.after(()=>h.director.dispose());
  h.director.forceCompleteObjective();assert.equal(h.director.recordEligible,false);
});
