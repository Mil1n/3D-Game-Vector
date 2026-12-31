import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {CAMPAIGN_CHAPTERS,CAMPAIGN_EPILOGUE,isCampaignComplete,isCampaignChapterUnlocked,advanceCampaignProgress} from '../src/configs/campaignConfigs.js';
import {createModeInfo} from '../src/configs/modeConfigs.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';
import {EventBus} from '../src/core/EventBus.js';
import {RunDirector} from '../src/systems/RunDirector.js';
import { UIManager } from '../src/ui/UIManager.js';
import {createDefaultProfile,migrateProfile} from '../src/core/SaveManager.js';
import {applyRunProgression} from '../src/core/runProgression.js';

const legacy=['signal','heartbeat','archive','horizon'];
const idle={isDown:()=>false};
const interact={isDown:(x)=>x==='interact'};
const noop=()=>{};

function directorHarness(chapterId='breach'){
  const info=createModeInfo({mode:'story',chapterId});
  const map=resolveMapConfig(info.mapId);
  const closed=map.shifts.doors.closedY;
  const gate={states:[{position:{y:closed}},{position:{y:closed-8}}],state:0};
  const bus=new EventBus(),events=[],spawned=[],active=new Map();
  for(const name of ['director:ended','director:story','director:announcement'])bus.on(name,payload=>events.push({name,payload}));
  const player={health:100,maxHealth:100,armor:0,position:new THREE.Vector3(),heal:noop,addArmor:noop,setAnomaly:noop};
  const enemies={
    get activeCount(){return active.size;},get eliteAlive(){return [...active.values()].some(e=>e.elite);},
    spawn(type,position,options){
      const e={id:'enemy-'+(spawned.length+1),type,position:position?.clone(),healthScale:options?.healthScale,elite:['warden','night-overseer','foundry-titan','frost-archon','orbital-leviathan'].includes(type)};
      spawned.push(e);active.set(e.id,e);return e;
    },spawnPickup:noop,
  };
  const arena={mapId:info.mapId,mapConfig:map,objectivePoints:map.central.objectives.map(p=>new THREE.Vector3(...p.position)),shiftElements:{doors:[gate]},hasLineOfSight:()=>true,beginShift:noop,applyShift:()=>{gate.state=1;return true;}};
  const scene=new THREE.Scene();
  const director=new RunDirector({scene,eventBus:bus,arena,player,enemySystem:enemies,effects:{spawnShiftPulse:noop},weaponSystem:{modifiers:{},getState:()=>({id:'demo',name:'Demo'}),getAccuracy:()=>0,addAmmo:noop},upgradeSystem:{rollChoices:()=>[],getActive:()=>[],onKill:()=>0},random:()=>.9,
    runConfig:{maxDurationSeconds:900,phases:['escalation','shift','hunt','final'].map(id=>({id,start:0}))}});
  director.reset({modeInfo:info});director.start();
  return {director,scene,bus,events,spawned,active,player,arena,gate,kill(id){const e=active.get(id);if(e){active.delete(id);bus.emit('enemy:killed',{...e,score:100});}}};
}

test('legacy chapter order and completed saves are preserved; the new finale unlocks without replaying old chapters',()=>{
  assert.deepEqual(CAMPAIGN_CHAPTERS.slice(0,4).map(c=>c.id),legacy);
  const profile=createDefaultProfile();profile.progression.campaignCompleted=legacy;
  const migrated=migrateProfile(profile);
  assert.deepEqual(migrated.progression.campaignCompleted,legacy);
  assert.equal(isCampaignComplete(legacy),false);
  assert.equal(isCampaignChapterUnlocked('breach',legacy),true);
  assert.equal(isCampaignChapterUnlocked('breach',legacy.slice(0,3)),false);
  const completed=advanceCampaignProgress(legacy,'breach');
  assert.equal(isCampaignComplete(completed),true);
  assert.deepEqual(CAMPAIGN_CHAPTERS.map(c=>c.cinematic.length),[3,3,3,3,3]);
  assert.equal(CAMPAIGN_EPILOGUE.length,3);
  const result=applyRunProgression(migrated,{victory:true,runId:'finale-1',score:4200,duration:600},
    {modeInfo:createModeInfo({mode:'story',chapterId:'breach'})});
  assert.equal(result.accepted,true);
  assert.equal(isCampaignComplete(result.profile.progression.campaignCompleted),true);
});

test('Night City finale requires two actual distinct guardian IDs, physical objectives and extraction',t=>{
  const h=directorHarness(),d=h.director;t.after(()=>d.dispose());
  h.player.position.copy(d.objective.position);d.update(1.5,interact);
  assert.equal(d.phase,'escalation');
  const expected=[1,4,5].map(i=>h.arena.objectivePoints[i].clone().add(new THREE.Vector3(0,.8,0)));
  for(const [index,fragment] of d.fragments.entries()){
    assert.ok(fragment.position.distanceTo(expected[index])<.13);
    h.player.position.copy(fragment.position);d.update(.05,idle);
  }
  assert.equal(d.phase,'shift');
  d.update(5.1,idle);d.update(1.3,idle);
  assert.equal(d.phase,'hunt');
  assert.deepEqual(h.spawned.filter(e=>e.elite).map(e=>[e.type,e.position.toArray()]),[['night-overseer',h.arena.objectivePoints[6].toArray()]]);
  const first=h.spawned.find(e=>e.elite);
  h.bus.emit('enemy:killed',{id:'forged',elite:true});d.update(.1,idle);
  assert.equal(d.storyGuardiansCompleted,0);
  h.kill(first.id);d.update(.1,idle);
  assert.equal(d.storyGuardiansCompleted,1);assert.equal(d.phase,'hunt');
  d.update(2,idle);assert.equal(h.spawned.filter(e=>e.elite).length,1);
  d.update(.6,idle);
  const second=h.spawned.filter(e=>e.elite)[1];
  assert.equal(second.type,'warden');assert.deepEqual(second.position.toArray(),h.arena.objectivePoints[7].toArray());
  h.bus.emit('enemy:killed',{...first});d.update(.1,idle);
  assert.equal(d.storyGuardiansCompleted,1);
  assert.equal(d.phase,'hunt');
  h.kill(second.id);d.update(.1,idle);
  assert.equal(d.phase,'final');assert.equal(d.storyGuardiansCompleted,2);
  h.player.position.copy(d.objective.position);
  d.update(40,idle);
  const end=h.events.find(e=>e.name==='director:ended').payload;
  assert.equal(end.victory,true);assert.equal(end.stats.storyGuardiansCompleted,2);assert.equal(end.stats.storyGuardiansTotal,2);
  assert.deepEqual(h.events.filter(e=>e.name==='director:story').map(e=>e.payload.phase),['recon','escalation','shift','hunt','guardian','final','complete']);
});

test('optional archive requires a real open gate, sight and reach; it reveals its recording once and does not gate the story',t=>{
  const h=directorHarness(),d=h.director;t.after(()=>d.dispose());
  h.player.position.copy(d.storyArchive.point).add(new THREE.Vector3(0,1,0));
  d.update(.1,idle);assert.equal(d.storyEvidenceFound,false);
  h.gate.state=1;h.arena.hasLineOfSight=()=>false;
  d.update(.1,idle);assert.equal(d.storyEvidenceFound,false);
  h.arena.hasLineOfSight=()=>true;
  d.update(.1,idle);assert.equal(d.storyEvidenceFound,true);assert.equal(d.getStats().storyEvidence,true);
  const score=d.stats.score;
  d.update(.1,idle);assert.equal(d.stats.score,score);
  assert.equal(h.events.filter(e=>e.name==='director:story'&&e.payload.phase==='archive-found').length,1);
  assert.equal(d.phase,'recon');
  d.reset({modeInfo:createModeInfo({mode:'story',chapterId:'breach'})});
  assert.equal(d.storyEvidenceFound,false);
});

test('briefing pages expose actual scene controls and lock ending on incomplete saves',()=>{
  const ui=Object.create(UIManager.prototype);
  ui.profile={progression:{campaignCompleted:legacy}};
  ui._hideHud=noop;ui._ensureInit=noop;ui._showScreen=(markup,view)=>{ui.markup=markup;ui.activeView=view;};
  ui.showCampaign();assert.match(ui.markup,/5 завершено/);
  ui.showStoryBriefing('breach');assert.match(ui.markup,/1 \/ 3/);assert.match(ui.markup,/data-action="story-next"/);assert.match(ui.markup,/Пропустить брифинг/);
  ui._stepStoryCinematic(1);assert.match(ui.markup,/2 \/ 3/);assert.match(ui.markup,/data-speaker="nox"/);
  ui._stepStoryCinematic(1);assert.match(ui.markup,/3 \/ 3/);assert.match(ui.markup,/Начать миссию/);assert.match(ui.markup,/ДОПОЛНИТЕЛЬНО/);
  ui._stepStoryCinematic(-1);assert.match(ui.markup,/2 \/ 3/);
  const previous=ui.markup;ui.showStoryEpilogue();assert.equal(ui.markup,previous);
  ui.profile.progression.campaignCompleted=[...legacy,'breach'];
  ui.showStoryEpilogue();assert.match(ui.markup,/ЭПИЛОГ/);ui._stepStoryCinematic(1);ui._stepStoryCinematic(1);assert.match(ui.markup,/ИСТОРИЯ ЗАВЕРШЕНА/);
});
