import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProfile } from '../src/core/SaveManager.js';
import { applyRunProgression } from '../src/core/runProgression.js';
import { normalizeProgressionDetails } from '../src/configs/progressionConfig.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { Game } from '../src/core/Game.js';
import { GAME_STATES } from '../src/core/GameStateManager.js';

test('story unlocks are atomic, contiguous, retry-safe and separate from legacy statistics',()=>{
 let profile=createDefaultProfile();
 const old=structuredClone(profile.stats);
 const story=(chapterId,runId,opts={})=>applyRunProgression(profile,{score:1500,xp:500,duration:350,victory:true,runId,...opts},{modeInfo:createModeInfo({mode:'story',chapterId})});
 assert.equal(story('heartbeat','locked').accepted,false);
 assert.equal(story('signal','debug',{recordEligible:false}).accepted,false);
 assert.equal(story('signal','wrong',{mapId:'null-grid'}).accepted,true,'mode metadata pins chapter map');
 let result=story('signal','signal-01');assert.ok(result.accepted);profile=result.profile;
 assert.deepEqual(profile.progression.campaignCompleted,['signal']);
 assert.equal(profile.totalXp,0);assert.deepEqual(profile.stats,old);
 assert.equal(story('signal','signal-01').duplicate,true);
 assert.equal(story('archive','locked-2').accepted,false);
 result=story('heartbeat','defeat',{victory:false});assert.ok(result.accepted);profile=result.profile;
 assert.deepEqual(profile.progression.campaignCompleted,['signal']);
 profile=story('heartbeat','heartbeat-01').profile;
 assert.deepEqual(profile.progression.campaignCompleted,['signal','heartbeat']);
 assert.equal(profile.progression.modeStats.story.runs,3);
 assert.deepEqual(profile.stats,old);
});

test('round records rank completed rounds before score and never mutate standard XP',()=>{
 let profile=createDefaultProfile();
 const old=structuredClone(profile.stats);
 for(const [mode,rounds,score,id] of [['endless',3,3000,'a'],['endless',4,2500,'b'],['boss-rush',4,6000,'c']]){
  profile=applyRunProgression(profile,{score,duration:70,roundsCompleted:rounds,wave:rounds+1,runId:id,victory:mode==='boss-rush',xp:500},{modeInfo:createModeInfo({mode})}).profile;
 }
 assert.equal(profile.progression.personalBests.endless.roundsCompleted,4);
 assert.equal(profile.progression.personalBests.endless.score,2500);
 assert.equal(profile.progression.personalBests['boss-rush'].roundsCompleted,4);
 assert.deepEqual(profile.stats,old);assert.equal(profile.totalXp,0);
});

test('imported profile cannot select unknown or locked class skills or skip campaign chapters',()=>{
 const p=createDefaultProfile();p.progression.campaignCompleted=['signal','archive','fake'];p.progression.classLoadout={classId:'sentinel',skillIds:['runner-flow','sentinel-reserve','sentinel-plating']};
 const detail=normalizeProgressionDetails(p);
 assert.deepEqual(detail.campaignCompleted,['signal']);
 assert.deepEqual(detail.classLoadout,{classId:'sentinel',skillIds:[]});
 p.totalXp=2400;
 assert.deepEqual(normalizeProgressionDetails(p).classLoadout.skillIds,['sentinel-plating','sentinel-reserve']);
});

test('adaptive resolution uses sustained load and slow recovery, leaving saved settings untouched',()=>{
 const scales=[],toasts=[];
 const settings={graphics:{fpsLimit:60,particles:'high',adaptiveResolution:true}};
 const game={settings:{get(k,fallback){return k.split('.').reduce((a,b)=>a?.[b],settings)??fallback;}},state:{state:GAME_STATES.PLAYING},effects:{quality:'high'},ui:{showToast(t){toasts.push(t);}},sceneManager:{setAdaptiveResolution(n){scales.push(n);}},lowFpsTime:0,highFpsTime:0,adaptiveQualityReduced:false,adaptiveScale:1};
 for(let i=0;i<9;i++) Game.prototype.updateAdaptiveQuality.call(game,1,29);
 assert.deepEqual(scales,[.85]);assert.equal(game.effects.quality,'low');
 for(let i=0;i<9;i++) Game.prototype.updateAdaptiveQuality.call(game,1,28);
 assert.deepEqual(scales,[.85,.72]);assert.equal(toasts.length,1);
 for(let i=0;i<21;i++) Game.prototype.updateAdaptiveQuality.call(game,1,60);
 assert.deepEqual(scales,[.85,.72,.85]);
 for(let i=0;i<21;i++) Game.prototype.updateAdaptiveQuality.call(game,1,60);
 assert.deepEqual(scales,[.85,.72,.85,1]);assert.equal(settings.graphics.particles,'high');
 settings.graphics.adaptiveResolution=false;
 for(let i=0;i<15;i++) Game.prototype.updateAdaptiveQuality.call(game,1,20);
 assert.deepEqual(scales,[.85,.72,.85,1]);
});
