import test from 'node:test';
import assert from 'node:assert/strict';
import { SaveManager, createDefaultProfile, validateProfile } from '../src/core/SaveManager.js';
import { applyRunProgression } from '../src/core/runProgression.js';
import { AchievementSystem } from '../src/systems/AchievementSystem.js';
import { applyArmoryAction, beginArmoryRun, cancelArmoryRun, getArmoryState, normalizeArmory, CASE_PRICE } from '../src/core/armoryEconomy.js';
import { SKIN_CATALOG } from '../src/configs/skinConfigs.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { WEAPON_ORDER } from '../src/configs/weaponConfigs.js';

const mode=createModeInfo({mode:'run',mapId:'night-district'});
const result=(info,id,kills,extra={})=>({...info,economyRunId:id,economyEligible:true,kills,duration:20,victory:false,recordEligible:true,score:400,...extra});
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
const makeSave=shared=>new SaveManager({indexedDB:null,storage:shared??storage()});
function funded(kills) {
 const begin=beginArmoryRun(createDefaultProfile(),mode);
 return applyRunProgression(begin.profile,result(mode,begin.id,kills)).profile;
}

test('legacy migration starts wallet at zero; all old stats and cosmetic choices remain intact',()=>{
  const profile=createDefaultProfile();delete profile.progression.armory;
  profile.stats.kills=900;profile.stats.runs=12;profile.totalXp=4000;
  profile.progression.loadout.theme='theme-amber';
  const restored=validateProfile(profile);
  assert.equal(restored.stats.kills,900);assert.equal(restored.totalXp,4000);
  assert.equal(restored.progression.loadout.theme,'theme-amber');
  assert.equal(getArmoryState(restored).coins,0);
  assert.deepEqual(restored.progression.armory.equipped,Object.fromEntries(WEAPON_ORDER.map(id=>[id,'default'])));
});

test('one committed combat kill earns exactly one coin; 50 coins buy one case with no duplicates',()=>{
  const profile=funded(50);assert.equal(getArmoryState(profile).coins,CASE_PRICE);
  const state=getArmoryState(profile);assert.equal(state.caseOdds.length,SKIN_CATALOG.length);
  assert.ok(state.caseOdds.every(item=>item.chance===1/SKIN_CATALOG.length));
  const open=applyArmoryAction(profile,{type:'case'},{drawIndex:n=>n-1});
  assert.equal(open.ok,true);assert.equal(open.skin.id,SKIN_CATALOG.at(-1).id);
  assert.equal(open.state.coins,0);assert.equal(open.state.spent,50);
  assert.equal(open.state.caseOdds.length,SKIN_CATALOG.length-1);
  assert.ok(open.state.caseOdds.every(item=>item.id!==open.skin.id&&item.chance===1/(SKIN_CATALOG.length-1)));
  assert.equal(applyArmoryAction(open.profile,{type:'case'}).reason,'insufficient-coins');
});

test('direct purchase exact fixed price unlocks across slots; equip validates ownership and scope',()=>{
  const [first,other]=SKIN_CATALOG;
  const profile=funded(first.price+10);
  const purchased=applyArmoryAction(profile,{type:'purchase',skinId:first.id});
  assert.equal(purchased.ok,true);assert.equal(purchased.state.coins,10);
  assert.equal(applyArmoryAction(purchased.profile,{type:'purchase',skinId:first.id}).reason,'already-owned');
  assert.equal(applyArmoryAction(purchased.profile,{type:'purchase',skinId:'constructor'}).reason,'invalid-skin');
  assert.equal(applyArmoryAction(purchased.profile,{type:'equip',scope:'__proto__',skinId:first.id}).reason,'invalid-scope');
  assert.equal(applyArmoryAction(purchased.profile,{type:'equip',scope:'carbine',skinId:other.id}).reason,'not-owned');
  let next=purchased;
  for(const scope of WEAPON_ORDER){next=applyArmoryAction(next.profile,{type:'equip',scope,skinId:first.id});assert.equal(next.ok,true);}
  assert.deepEqual(Object.values(next.state.equipped),WEAPON_ORDER.map(()=>first.id));
  const clear=applyArmoryAction(next.profile,{type:'equip',scope:'rail',skinId:'default'});
  assert.equal(clear.state.equipped.rail,'default');assert.equal(clear.state.equipped.nova,first.id);assert.equal(clear.state.coins,10);
});

test('case collection exhausts in finite unique draws; invalid draw never spends',()=>{
  const profile=funded((SKIN_CATALOG.length+1)*50);
  const fail=applyArmoryAction(profile,{type:'case'},{drawIndex:()=>-1});
  assert.equal(fail.reason,'random-unavailable');assert.equal(fail.state.coins,getArmoryState(profile).coins);
  let current=profile;
  const owned=new Set();
  for(let i=0;i<SKIN_CATALOG.length;i++){
    const next=applyArmoryAction(current,{type:'case'},{drawIndex:()=>0});assert.equal(next.ok,true);
    assert.ok(!owned.has(next.skin.id));owned.add(next.skin.id);current=next.profile;
  }
  const done=getArmoryState(current);
  assert.equal(done.collectionComplete,true);assert.equal(done.caseOdds.length,0);assert.equal(done.coins,50);
  assert.equal(applyArmoryAction(current,{type:'case'}).reason,'collection-complete');
});

test('replays, mismatched modes, debug, tutorial, movement-only and cancelled attempts grant no coins',()=>{
  const first=beginArmoryRun(createDefaultProfile(),mode);
  const end=applyRunProgression(first.profile,result(mode,first.id,50));
  assert.equal(end.coinsAwarded,50);
  assert.equal(applyRunProgression(end.profile,result(mode,first.id,50)).coinsAwarded,0);
  const second=beginArmoryRun(end.profile,mode);
  assert.equal(applyRunProgression(second.profile,result(mode,first.id,1)).coinsAwarded,0);
  for(const change of [{economyEligible:false},{recordEligible:false},{mode:'tutorial'},{mapId:'null-grid'},{duration:0},{victory:undefined},{kills:-5},{kills:2.5}]){
    const rejected=applyRunProgression(second.profile,result(mode,second.id,500,change));
    assert.equal(rejected.coinsAwarded,0);assert.equal(getArmoryState(rejected.profile).coins,50);
    assert.equal(rejected.profile.progression.armory.activeRun,null);
  }
  const cancelled=cancelArmoryRun(second.profile,second.id);
  assert.equal(applyRunProgression(cancelled,result(mode,second.id,500)).coinsAwarded,0);
  for(const mode of ['practice','trial','tutorial']){
    const info=createModeInfo({mode});
    assert.equal(beginArmoryRun(end.profile,info).id,null);
  }
  // Old runs cease to be candidates regardless of how bounded the journal is.
  const newer=beginArmoryRun(second.profile,mode);
  assert.equal(applyRunProgression(newer.profile,result(mode,second.id,500)).coinsAwarded,0);
});

test('daily retries get coins for each distinct completed attempt but not duplicated result delivery',()=>{
  const info=createModeInfo({mode:'daily',dailyDate:'2026-12-30'});
  let ticket=beginArmoryRun(createDefaultProfile(),info);
  let end=applyRunProgression(ticket.profile,result(info,ticket.id,33),{modeInfo:info});
  assert.equal(end.coinsAwarded,33);
  ticket=beginArmoryRun(end.profile,info);
  end=applyRunProgression(ticket.profile,result(info,ticket.id,12,{score:100}),{modeInfo:info});
  assert.equal(end.coinsAwarded,12);assert.equal(end.duplicate,true);
  assert.equal(getArmoryState(end.profile).coins,45);
  assert.equal(applyRunProgression(end.profile,result(info,ticket.id,12),{modeInfo:info}).coinsAwarded,0);
});

test('SaveManager and actual AchievementSystem pipeline atomically persist coins, purchases, and equip; stale manager cannot overspend',async()=>{
  const shared=storage(),a=makeSave(shared),b=makeSave(shared);
  await Promise.all([a.load(),b.load()]);
  const ticket=await a.beginEconomyRun(mode);
  const achievement=new AchievementSystem({saveManager:a});
  const end=await achievement.finishRun(false,result(mode,ticket,50));
  assert.equal(end.coinsAwarded,50);assert.equal(a.getArmoryState().coins,50);
  // Both tabs request the last 50 coins at once.
  const opens=await Promise.all([a.openCase(),b.openCase()]);
  assert.equal(opens.filter(x=>x.ok).length,1);assert.equal(opens.find(x=>!x.ok).reason,'insufficient-coins');
  const skin=opens.find(x=>x.ok).skin;
  const equip=await b.equipSkin('carbine',skin.id);
  assert.equal(equip.ok,true);
  const reload=makeSave(shared);await reload.load();
  assert.equal(reload.getArmoryState().coins,0);assert.equal(reload.getArmoryState().equipped.carbine,skin.id);
  const replay=await reload.recordModeResult(mode,result(mode,ticket,50));assert.equal(replay.coinsAwarded,0);
  const newTicket=await reload.beginEconomyRun(mode);
  const snapshot=reload.exportProfile();
  await reload.importProfile(snapshot);
  const resurrect=await reload.recordModeResult(mode,result(mode,newTicket,50));
  assert.equal(resurrect.coinsAwarded,0);
});

test('malformed wallet values and forged equipped ids normalize to safe finite state',()=>{
  const [one]=SKIN_CATALOG;
  const state=normalizeArmory({earned:100,spent:500,coins:900,owned:['__proto__',one.id,one.id],equipped:{carbine:'constructor',nova:one.id},activeRun:{id:'evil'}});
  assert.equal(state.coins,0);assert.equal(state.spent,100);assert.deepEqual(state.owned,[one.id]);assert.equal(state.equipped.carbine,'default');assert.equal(state.equipped.nova,one.id);assert.equal(state.activeRun,null);
});

test('confirmed unique actor deaths cap credits even when the score counter receives a duplicate',()=>{
 const ticket=beginArmoryRun(createDefaultProfile(),mode);
 const end=applyRunProgression(ticket.profile,result(mode,ticket.id,51,{economyKills:50}));
 assert.equal(end.coinsAwarded,50);
 assert.equal(getArmoryState(end.profile).coins,50);
 const replay=applyRunProgression(end.profile,result(mode,ticket.id,51,{economyKills:50}));
 assert.equal(replay.coinsAwarded,0);
 const next=beginArmoryRun(end.profile,mode);
 assert.equal(applyRunProgression(next.profile,result(mode,next.id,2,{economyKills:6})).coinsAwarded,2);
});

test('all supported completed combat modes award one coin per verified robot on defeat, including raid and daily', async()=>{
 const save=makeSave();
 await save.load();
 let expected=0;
 const scenarios=['run','survival','daily','story','boss-rush','endless','expedition','raid'];
 for(const [index,mode] of scenarios.entries()){
   const info=createModeInfo({mode,mapId:'night-district',dailyDate:'2026-12-30',expeditionSeed:42,raidSeed:72});
   const ticket=await save.beginEconomyRun(info);
   assert.equal(typeof ticket,'string',mode);
   const fields=mode==='raid'?{
     raidSeed:info.seed,raidCacheIds:[],raidArtifactIds:[],raidCarried:0,raidBanked:0,raidCachesCollected:0,raidExtracted:false,raidExitId:null,
   }:{};
   const actual=3+index;
   const stats=result(info,ticket,actual+1,{economyKills:actual,runId:'all-modes-'+mode,...fields});
   const outcome=await save.recordModeResult(info,stats);
   assert.equal(outcome.coinsAwarded,actual,mode);
   expected+=actual;
   assert.equal(save.getArmoryState().coins,expected,mode);
   assert.equal((await save.recordModeResult(info,stats)).coinsAwarded,0,mode+' replay');
   if(mode==='raid')assert.equal(outcome.raidBankedAwarded,0);
 }
 assert.equal(save.getArmoryState().earned,expected);
 assert.equal(save.getArmoryState().contracts.stats.kills,expected);
 for(const mode of ['practice','tutorial','trial']){
   const info=createModeInfo({mode});
   assert.equal(await save.beginEconomyRun(info),null,mode);
   const outcome=await save.recordModeResult(info,result(info,'a'.repeat(32),99,{economyKills:99}));
   assert.equal(outcome.coinsAwarded,0);
   assert.equal(save.getArmoryState().coins,expected);
 }
});

test('conflicting mode or seed in result cannot be replaced by caller metadata to grant a wallet award',()=>{
 const info=createModeInfo({mode:'expedition',mapId:'night-district',expeditionSeed:42});
 for(const patch of [{mode:'tutorial'},{mapId:'null-grid'},{difficulty:'hard'},{expeditionSeed:43},{seed:43}]){
   const begin=beginArmoryRun(createDefaultProfile(),info);
   const out=applyRunProgression(begin.profile,result(info,begin.id,50,{economyKills:50,...patch}),{modeInfo:info});
   assert.equal(out.coinsAwarded,0);
   assert.equal(out.profile.progression.armory.activeRun,null);
 }
});

test('old balance-only armory backup migrates once while earned/spent ledger remains authoritative',()=>{
 const legacy=createDefaultProfile();
 legacy.progression.armory={coins:75,owned:['carbon-vein'],equipped:{rail:'carbon-vein'}};
 const migrated=validateProfile(legacy);
 assert.equal(getArmoryState(migrated).coins,75);
 assert.equal(getArmoryState(migrated).earned,75);
 assert.equal(getArmoryState(migrated).equipped.rail,'carbon-vein');
 const opened=applyArmoryAction(migrated,{type:'case'},{drawIndex:()=>0});
 assert.equal(opened.state.coins,25);
 const roundTrip=validateProfile(opened.profile);
 assert.equal(getArmoryState(roundTrip).coins,25);
 assert.equal(getArmoryState(roundTrip).coinsToCase,25);
 assert.equal(getArmoryState(roundTrip).caseAffordable,false);
 assert.equal(getArmoryState(roundTrip).shopOwned,2);
 assert.equal(getArmoryState(roundTrip).caseRemaining,SKIN_CATALOG.length-2);
 const malformed=normalizeArmory({coins:9999,earned:10,spent:3});
 assert.equal(malformed.coins,7);
});

test('expanded catalog preserves original finishes and has exact case odds for all 20 purchasable skins, excluding seven contract exclusives',()=>{
 const original=['carbon-vein','desert-echo','oxide','frostline','toxic-grid','sunset-drive','phantom-circuit','blood-moon','spectrum-shard','royal-forge','event-horizon','aurora-zero'];
 const fresh=getArmoryState(createDefaultProfile());
 assert.equal(fresh.shopCount,20);assert.equal(fresh.caseRemaining,20);assert.equal(fresh.items.length,34);
 assert.ok(original.every(id=>fresh.items.some(item=>item.id===id)));
 assert.ok(SKIN_CATALOG.every(item=>Number.isSafeInteger(item.price)&&item.price>=CASE_PRICE&&!item.exclusive));
 assert.ok(fresh.caseOdds.every(item=>item.chance===1/20&&!item.id.startsWith('contract-')));
 assert.equal(fresh.caseAffordable,false);assert.equal(fresh.coinsToCase,50);
 const legacy=createDefaultProfile();
 legacy.progression.armory={earned:1000,spent:600,owned:original,equipped:{rail:'aurora-zero'}};
 const migrated=getArmoryState(validateProfile(legacy));
 assert.equal(migrated.coins,400);assert.equal(migrated.shopOwned,12);assert.equal(migrated.caseRemaining,8);
 assert.equal(migrated.equipped.rail,'aurora-zero');assert.ok(migrated.caseOdds.every(item=>item.chance===1/8&&!original.includes(item.id)));
});
