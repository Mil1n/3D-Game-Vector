import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDefaultProfile, validateProfile, SaveManager } from '../src/core/SaveManager.js';
import { beginArmoryRun, applyArmoryAction, getArmoryState, normalizeArmory, settleArmoryRun, cancelArmoryRun } from '../src/core/armoryEconomy.js';
import { applyRunProgression } from '../src/core/runProgression.js';
import { ARCHIVE_SKIN_CATALOG, SKIN_CATALOG } from '../src/configs/skinConfigs.js';
import { ARCHIVE_MILESTONES, normalizeOperatorArchive } from '../src/core/operatorArchive.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { MAP_ORDER } from '../src/configs/mapConfigs.js';
import { ArmoryView } from '../src/ui/ArmoryView.js';
import { getProgressionView } from '../src/configs/progressionConfig.js';
import { createWeaponModel } from '../src/combat/WeaponSystem.js';
import { WEAPON_CONFIGS } from '../src/configs/weaponConfigs.js';
import { applyWeaponSkin } from '../src/visuals/weaponSkins.js';
let ticketCounter=0;
function session(profile,opts,fields={}){
 const info=createModeInfo(opts);
 const begin=beginArmoryRun(profile,info,{newTicket:()=>String(++ticketCounter).padStart(32,'0')});
 const result={...info,economyRunId:begin.id,economyEligible:true,economyKills:10,kills:10,duration:20,victory:true,recordEligible:true,score:400,...fields};
 const end=settleArmoryRun(begin.profile,result,info);
 return {info,result,begin,end,profile:end.profile};
}
test('distinct map clears earn only their milestone-exclusive finishes; repetitions, failed attempts, stale tickets and debug do not progress',()=>{
 let profile=createDefaultProfile();
 const out=session(profile,{mode:'run',mapId:MAP_ORDER[0]});
 profile=out.profile;
 assert.deepEqual(getArmoryState(profile).archive.maps,[MAP_ORDER[0]]);
 for(const f of [{victory:false},{economyKills:0},{recordEligible:false},{economyEligible:false}]){
   profile=session(profile,{mode:'run',mapId:MAP_ORDER[1]},f).profile;
 }
 assert.deepEqual(getArmoryState(profile).archive.maps,[MAP_ORDER[0]]);
 profile=session(profile,{mode:'run',mapId:MAP_ORDER[0]}).profile;
 assert.deepEqual(getArmoryState(profile).archive.maps,[MAP_ORDER[0]]);
 assert.equal(settleArmoryRun(profile,out.result,out.info).profile,profile);
 let first;
 for(const mapId of MAP_ORDER.slice(1)){
   const result=session(profile,{mode:'run',mapId});profile=result.profile;
   if(result.end.contractsAwarded.some(x=>x.kind==='archive'&&x.id==='pathfinder'))first=result;
 }
 assert.ok(first);assert.equal(getArmoryState(first.profile).archive.completed,1);
 const state=getArmoryState(profile);
 assert.equal(state.archive.maps.length,MAP_ORDER.length);
 assert.ok(state.owned.includes('breach-pathfinder'));assert.ok(state.owned.includes('breach-atlas'));
 assert.equal(state.caseRemaining,20);
 assert.ok(state.caseOdds.every(x=>!x.id.startsWith('breach-')&&!x.id.startsWith('contract-')));
 assert.equal(applyArmoryAction(profile,{type:'purchase',skinId:'breach-eternity'}).reason,'exclusive-skin');
 const equipped=applyArmoryAction(profile,{type:'equip',scope:'carbine',skinId:'breach-atlas'});
 assert.equal(equipped.ok,true);assert.equal(equipped.state.coins,state.coins);
 const migrated=getArmoryState(validateProfile(equipped.profile));assert.equal(migrated.equipped.carbine,'breach-atlas');
});
test('both expedition branches, boss arena and endless waves have independent bounded evidence',()=>{
 let profile=createDefaultProfile();
 profile=session(profile,{mode:'expedition',mapId:'night-district',expeditionSeed:42},{expeditionBranch:'archive',expeditionCompleted:3}).profile;
 assert.equal(getArmoryState(profile).archive.branches.length,0);
 profile=session(profile,{mode:'expedition',mapId:'night-district',expeditionSeed:42},{expeditionBranch:'archive',expeditionCompleted:4}).profile;
 profile=session(profile,{mode:'expedition',mapId:'night-district',expeditionSeed:43},{expeditionBranch:'resonance',expeditionCompleted:5}).profile;
 assert.ok(getArmoryState(profile).owned.includes('breach-resonance'));
 profile=session(profile,{mode:'boss-rush',mapId:'night-district'},{victory:false,roundsCompleted:4,economyKills:4}).profile;
 assert.ok(!getArmoryState(profile).owned.includes('breach-warden'));
 profile=session(profile,{mode:'boss-rush',mapId:'night-district'},{victory:true,roundsCompleted:4,economyKills:4}).profile;
 assert.ok(getArmoryState(profile).owned.includes('breach-warden'));
 profile=session(profile,{mode:'endless',mapId:'night-district'},{victory:false,roundsCompleted:50,kills:8,economyKills:8}).profile;
 assert.equal(getArmoryState(profile).archive.endlessRounds,8);
 profile=session(profile,{mode:'endless',mapId:'night-district'},{victory:false,roundsCompleted:10}).profile;
 assert.ok(getArmoryState(profile).owned.includes('breach-overload'));
 profile=session(profile,{mode:'endless',mapId:'night-district'},{victory:false,roundsCompleted:20,economyKills:20,kills:20}).profile;
 assert.ok(getArmoryState(profile).owned.includes('breach-eternity'));
});
test('existing raid extractions award retroactively; invalid imported IDs and forged reward ownership do not bypass requirements',()=>{
 const state=normalizeArmory({owned:['breach-eternity','breach-extractor'],equipped:{rail:'breach-eternity'},archive:{maps:['__proto__',...MAP_ORDER.slice(0,1)],branches:['constructor'],endlessRounds:Infinity,bossRounds:-2},raidInventory:{runs:3,extractions:15},earned:50,spent:12});
 assert.equal(state.coins,38);assert.equal(state.equipped.rail,'default');
 assert.ok(state.owned.includes('breach-extractor'));assert.ok(!state.owned.includes('breach-eternity'));
 assert.deepEqual(state.archive,normalizeOperatorArchive({maps:[MAP_ORDER[0]]}));
 assert.equal(getArmoryState({progression:{armory:state}}).archive.extractions,3);
});
test('new rewards display progress and real art, never increase the coin-shop catalogue or enter cases',()=>{
 const state=getArmoryState(createDefaultProfile());
 assert.equal(state.items.length,SKIN_CATALOG.length+7+ARCHIVE_SKIN_CATALOG.length);
 assert.equal(ARCHIVE_SKIN_CATALOG.length,7);assert.equal(ARCHIVE_MILESTONES.length,7);
 const view=new ArmoryView({state});view.tab='rewards';
 const html=view.markup();assert.match(html,/THE BREACH · Досье оператора/);assert.match(html,/Победы на 3 разных картах/);
 assert.equal(view.perform('purchase','breach-eternity'),false);
 for(const skin of ARCHIVE_SKIN_CATALOG)assert.match(html,new RegExp('skin-gallery/'+skin.id+'\\.webp'));
 const next=view.state.archive.milestones.find(x=>x.id==='pathfinder');assert.equal(next.progress,0);
 assert.equal(getProgressionView(createDefaultProfile()).armory.archive.completed,0);
});
test('all seven exclusive finishes are rendered originals; reset preserves material and model state',()=>{
 const model=createWeaponModel(WEAPON_CONFIGS.carbine);
 for(const skin of ARCHIVE_SKIN_CATALOG){
   const image=readFileSync(new URL('../public/skin-gallery/'+skin.id+'.webp',import.meta.url));
   assert.equal(image.toString('ascii',0,4),'RIFF');assert.equal(image.toString('ascii',8,12),'WEBP');assert.ok(image.length>3000,skin.id);
   assert.ok(applyWeaponSkin(model,skin.id),skin.id);
   assert.equal(model.userData.materials.find(m=>m.name==='weapon-shell').color.getHexString(),skin.color.slice(1));
 }
 assert.ok(applyWeaponSkin(model,'default'));
});
test('run-progression transaction and reload preserve archive, wallet and equip; rejected replay gives no reward',async()=>{
 const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 const save=new SaveManager({indexedDB:null,storage});await save.load();
 let result,info;
 for(const m of MAP_ORDER.slice(0,3)){
   info=createModeInfo({mode:'run',mapId:m});const id=await save.beginEconomyRun(info);
   result={...info,economyRunId:id,economyEligible:true,recordEligible:true,score:200,victory:true,duration:20,kills:3,economyKills:3,runId:'new-'+m};
   const end=await save.recordModeResult(info,result);
   assert.equal(end.coinsAwarded,3);
 }
 assert.equal(save.getArmoryState().archive.completed,1);
 assert.equal((await save.equipSkin('carbine','breach-pathfinder')).ok,true);
 const replay=await save.recordModeResult(info,result);
 assert.equal(replay.coinsAwarded,0);assert.equal(replay.contractsAwarded.length,0);
 const reload=new SaveManager({indexedDB:null,storage});await reload.load();
 assert.equal(reload.getArmoryState().coins,9);assert.equal(reload.getArmoryState().equipped.carbine,'breach-pathfinder');
 assert.equal(reload.getArmoryState().archive.completed,1);
});
