import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProfile, validateProfile, SaveManager } from '../src/core/SaveManager.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { beginArmoryRun, cancelArmoryRun, settleArmoryRun, getArmoryState, applyArmoryAction } from '../src/core/armoryEconomy.js';
import { getContractState, normalizeContracts, CONTRACT_MILESTONES } from '../src/core/contracts.js';
import { SKIN_CATALOG, CONTRACT_SKIN_CATALOG, ARCHIVE_SKIN_CATALOG, ALL_SKIN_BY_ID } from '../src/configs/skinConfigs.js';
import { createWeaponModel } from '../src/combat/WeaponSystem.js';
import { WEAPON_CONFIGS } from '../src/configs/weaponConfigs.js';
import { applyWeaponSkin } from '../src/visuals/weaponSkins.js';

const day='2026-12-30';
const mode=createModeInfo({mode:'run',mapId:'night-district'});
const eligible=(ticket,kills,extra={})=>({...ticket,economyRunId:ticket.id,economyEligible:true,economyKills:kills,kills,duration:20,victory:false,recordEligible:true,score:400,...extra});
const state=(profile,now=day)=>getContractState(profile,{now});
function run(profile,kills,{info=mode,now=day,...extra}={}) {
  const started=beginArmoryRun(profile,info);
  assert.ok(started.id);
  const ticket={...info,id:started.id};
  return {...settleArmoryRun(started.profile,eligible(ticket,kills,extra),info,{now}),ticket,started};
}

test('migration initializes contract progress without spending, rewards, or rewriting prior balances',()=>{
  let original=createDefaultProfile();
  original.progression.armory={earned:100,spent:60,owned:[SKIN_CATALOG[0].id],equipped:{carbine:SKIN_CATALOG[0].id}};
  original.stats.kills=1234;
  original=validateProfile(original);
  assert.equal(getArmoryState(original).coins,40);
  assert.equal(getArmoryState(original).equipped.carbine,SKIN_CATALOG[0].id);
  assert.equal(original.stats.kills,1234);
  assert.deepEqual(state(original).stats,{kills:0,runs:0,wins:0,modes:[]});
  assert.equal(state(original).seals,0);
  assert.equal(getArmoryState(original).items.length,SKIN_CATALOG.length+CONTRACT_SKIN_CATALOG.length+ARCHIVE_SKIN_CATALOG.length);
  assert.equal(getArmoryState(original).caseOdds.length,SKIN_CATALOG.length-1);
});

test('one-use tickets count verified kills not inflated score, daily progress and permanent reward are auto-settled once',()=>{
  let profile=createDefaultProfile();
  const daily=state(profile).daily;
  const first=run(profile,daily[0].target,{kills:daily[0].target+999});
  assert.equal(first.coinsAwarded,daily[0].target);
  assert.equal(state(first.profile).stats.kills,daily[0].target);
  assert.ok(first.contractsAwarded.some(item=>item.id==='daily-kills'));
  let current=first.profile;
  const replay=settleArmoryRun(current,eligible(first.ticket,999),mode,{now:day});
  assert.equal(replay.coinsAwarded,0); assert.deepEqual(replay.contractsAwarded,[]);
  assert.equal(state(replay.profile).stats.runs,1);
  // Satisfy all tasks on this deterministic day without assuming the rotation.
  for(let i=0;i<3;i++) {
    const info=i===0?createModeInfo({mode:'survival',mapId:'night-district'}):mode;
    current=run(current,10,{info,victory:true}).profile;
  }
  assert.equal(state(current).seals,3);
  assert.ok(state(current).daily.every(item=>item.complete));
  assert.ok(getArmoryState(current).owned.includes('contract-daybreak'));
  const further=run(current,40,{victory:true});
  assert.equal(state(further.profile).seals,3);
  assert.equal(further.contractsAwarded.filter(item=>item.kind==='daily').length,0);
  assert.equal(getArmoryState(further.profile).coins,state(further.profile).stats.kills);
});

test('UTC turnover clears only daily progress; rollback cannot re-award older daily seals',()=>{
  const first=run(createDefaultProfile(),100,{victory:true});
  const tomorrow='2026-12-31';
  const display=state(first.profile,tomorrow);
  assert.equal(display.day,tomorrow);
  assert.ok(display.daily.every(item=>item.progress===0));
  assert.equal(display.stats.kills,100);
  const next=run(first.profile,100,{now:tomorrow,victory:true});
  const currentSeals=state(next.profile,tomorrow).seals;
  assert.ok(currentSeals>state(first.profile).seals);
  const rollback=run(next.profile,100,{now:day,victory:true});
  assert.equal(state(rollback.profile,day).clockBlocked,true);
  assert.equal(state(rollback.profile,day).seals,currentSeals);
  assert.equal(state(rollback.profile,day).stats.kills,300);
  assert.equal(rollback.contractsAwarded.filter(item=>item.kind==='daily').length,0);
  assert.equal(state(rollback.profile,tomorrow).clockBlocked,false);
});

test('practice, debug, invalid, cancelled, zero-confirmation and mismatched runs grant no contract progression',()=>{
  const profile=createDefaultProfile();
  for(const extra of [{economyEligible:false},{recordEligible:false},{duration:0},{victory:undefined},{economyKills:0},{economyKills:undefined},{economyKills:-1},{economyKills:2.5}]){
    const ended=run(profile,100,extra);
    assert.deepEqual(state(ended.profile).stats,{kills:0,runs:0,wins:0,modes:[]});
    assert.equal(state(ended.profile).seals,0);
    assert.deepEqual(ended.contractsAwarded,[]);
  }
  const started=beginArmoryRun(profile,mode);
  const cancelled=cancelArmoryRun(started.profile,started.id);
  assert.deepEqual(settleArmoryRun(cancelled,eligible({...mode,id:started.id},100),mode,{now:day}).contractsAwarded,[]);
  for(const invalidMode of ['practice','tutorial','trial']){
    assert.equal(beginArmoryRun(profile,createModeInfo({mode:invalidMode})).id,null);
  }
  const mismatched=settleArmoryRun(started.profile,eligible({...mode,id:started.id},100),{...mode,mapId:'null-grid'},{now:day});
  assert.equal(mismatched.coinsAwarded,0);
  assert.deepEqual(mismatched.contractsAwarded,[]);
});

test('exclusive finishes cannot be bought or drawn; completion earns permanent owner/equip only; actual shaders render each distinct finish',()=>{
  const funded=run(createDefaultProfile(),120);
  assert.ok(funded.contractsAwarded.some(item=>item.rewardSkinId==='contract-vanguard'));
  const state0=getArmoryState(funded.profile);
  assert.ok(state0.owned.includes('contract-vanguard'));
  assert.ok(state0.caseOdds.every(item=>!item.id.startsWith('contract-')));
  assert.equal(state0.caseOdds.length,SKIN_CATALOG.length);
  for(const reward of CONTRACT_SKIN_CATALOG){
    assert.equal(reward.price,null);
    assert.equal(reward.exclusive,true);
    assert.ok(ALL_SKIN_BY_ID[reward.id]);
    assert.equal(applyArmoryAction(funded.profile,{type:'purchase',skinId:reward.id}).reason,'exclusive-skin');
    assert.equal(state0.items.find(item=>item.id===reward.id).caseChance,0);
    const model=createWeaponModel(WEAPON_CONFIGS.carbine);
    assert.ok(applyWeaponSkin(model,reward.id));
    assert.equal(model.userData.materials.find(m=>m.name==='weapon-shell').color.getHexString(),reward.color.slice(1));
    assert.ok(applyWeaponSkin(model,'default'));
    const geometries=new Set();model.traverse(o=>{if(o.geometry)geometries.add(o.geometry);});geometries.forEach(g=>g.dispose());model.userData.materials.forEach(m=>m.dispose());
  }
  assert.equal(new Set(CONTRACT_SKIN_CATALOG.map(s=>s.pattern)).size,CONTRACT_SKIN_CATALOG.length);
  assert.equal(new Set(CONTRACT_MILESTONES.map(m=>m.rewardSkinId)).size,CONTRACT_SKIN_CATALOG.length);
  const equipped=applyArmoryAction(funded.profile,{type:'equip',scope:'carbine',skinId:'contract-vanguard'});
  assert.equal(equipped.ok,true);
  assert.equal(equipped.state.equipped.carbine,'contract-vanguard');
  assert.equal(equipped.state.coins,state0.coins);
  assert.equal(applyArmoryAction(equipped.profile,{type:'equip',scope:'rail',skinId:'contract-eternal'}).reason,'not-owned');
});

test('expedition requires bounded uint32 seed, and a mismatch consumes ticket without reward',()=>{
  const profile=createDefaultProfile();
  const info=createModeInfo({mode:'expedition',mapId:'night-district',expeditionSeed:42});
  const started=beginArmoryRun(profile,info);
  assert.ok(started.id);
  assert.equal(started.profile.progression.armory.activeRun.seed,42);
  const mismatch={...info,seed:43,expeditionSeed:43};
  const invalid=settleArmoryRun(started.profile,eligible({...mismatch,id:started.id},100),mismatch,{now:day});
  assert.equal(invalid.coinsAwarded,0);
  assert.deepEqual(invalid.contractsAwarded,[]);
  assert.equal(invalid.profile.progression.armory.activeRun,null);
  for(const seed of [-1,0x100000000,1.5,'42',Number.NaN]){
    assert.equal(beginArmoryRun(profile,{...info,seed,expeditionSeed:seed}).id,null);
  }
  assert.equal(beginArmoryRun(profile,{...info,seed:0,expeditionSeed:0}).profile.progression.armory.activeRun.seed,0);
  const valid=run(profile,30,{info});
  assert.equal(valid.coinsAwarded,30);
  assert.deepEqual(state(valid.profile).stats.modes,['expedition']);
});

test('durable settlement persists through SaveManager export/import; import clears pending ticket and cannot duplicate rewards',async()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const save=new SaveManager({indexedDB:null,storage});
  await save.load();
  const id=await save.beginEconomyRun(mode);
  const result=eligible({...mode,id},150,{victory:true});
  await save.recordModeResult(mode,result);
  const persisted=save.getProfile();
  assert.equal(getArmoryState(persisted).owned.includes('contract-vanguard'),true);
  assert.equal(state(persisted).stats.kills,150);
  const pending=await save.beginEconomyRun(mode);
  const json=save.exportProfile();
  await save.importProfile(json);
  assert.equal(getArmoryState(save.getProfile()).owned.includes('contract-vanguard'),true);
  assert.equal(state(save.getProfile()).stats.kills,150);
  const replay=await save.recordModeResult(mode,result);
  assert.equal(replay.coinsAwarded,0);
  const resurrect=await save.recordModeResult(mode,eligible({...mode,id:pending},150));
  assert.equal(resurrect.coinsAwarded,0);
  assert.equal(state(save.getProfile()).stats.kills,150);
  const other=new SaveManager({indexedDB:null,storage});
  await other.load();
  assert.equal(state(other.getProfile()).stats.kills,150);
  assert.equal(getArmoryState(other.getProfile()).owned.includes('contract-vanguard'),true);
});

test('malformed imported contract values and forged exclusive ownership are normalized safely',()=>{
  const p=createDefaultProfile();
  p.progression.armory={earned:25,spent:10,owned:['contract-crown',SKIN_CATALOG[1].id],equipped:{carbine:'contract-crown'},contracts:{seals:-1,stats:{kills:3,runs:Infinity,wins:999,modes:['constructor','expedition','expedition']},daily:{day:'2026-02-31',kills:50}}};
  const validated=validateProfile(p);
  assert.equal(getArmoryState(validated).coins,15);
  assert.deepEqual(getArmoryState(validated).owned,[SKIN_CATALOG[1].id]);
  assert.equal(getArmoryState(validated).equipped.carbine,'default');
  assert.deepEqual(normalizeContracts(validated.progression.armory.contracts),{version:1,seals:0,stats:{kills:3,runs:0,wins:0,modes:[]},daily:{day:null,kills:0,runs:0,wins:0,modes:[]}});
});

test('all seven long-term and stamp milestone rewards are granted exactly once across many distinct legitimate settlements',()=>{
  let profile=createDefaultProfile();
  const awards=[];
  const infos=['run','survival','boss-rush','endless','expedition'].map(mode=>createModeInfo({mode,mapId:'night-district',expeditionSeed:42}));
  let total=0;
  for(let i=0;i<10;i++){
    const now=new Date(Date.UTC(2027,0,i+1)).toISOString();
    for(let j=0;j<3;j++){
      const end=run(profile,35,{info:infos[(i+j)%infos.length],now,victory:true});
      total+=35;awards.push(...end.contractsAwarded);profile=end.profile;
    }
  }
  const normalized=getArmoryState(profile);
  assert.equal(normalized.coins,total);
  assert.equal(normalized.owned.filter(id=>id.startsWith('contract-')).length,7);
  assert.equal(normalized.caseOdds.length,SKIN_CATALOG.length);
  assert.equal(awards.filter(award=>award.kind==='daily').length,30);
  const milestones=awards.filter(award=>award.kind==='milestone');
  assert.equal(milestones.length,7);
  assert.equal(new Set(milestones.map(award=>award.rewardSkinId)).size,7);
  assert.ok(state(profile,'2027-01-10').milestones.every(m=>m.complete));
  const later=run(profile,100,{now:'2027-01-10',victory:true});
  assert.equal(later.contractsAwarded.length,0);
});
