import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProfile, validateProfile } from '../src/core/SaveManager.js';
import { applyRunProgression } from '../src/core/runProgression.js';
import { createModeInfo } from '../src/configs/modeConfigs.js';
import { beginArmoryRun,settleArmoryRun } from '../src/core/armoryEconomy.js';
import { getRaidInventory } from '../src/core/raidInventory.js';
import { normalizeModelCustomizations } from '../src/core/modelCustomizations.js';

const info=createModeInfo({mode:'raid',raidSeed:72,difficulty:'normal'});
const plan=info.raidPlan;
function fixture(profile,number=1,victory=true) {
 const id=number.toString(16).padStart(32,'0');
 const caches=plan.caches.slice(0,4);const total=caches.reduce((s,c)=>s+c.value,0);
 const start=beginArmoryRun(profile,info,{newTicket:()=>id});
 assert.equal(start.id,id);
 const result={mode:'raid',mapId:'night-city',difficulty:'normal',raidSeed:72,seed:72,raidCacheIds:caches.map(c=>c.id),raidArtifactIds:[plan.artifacts[0].id],raidCarried:total,raidBanked:victory?total:0,raidCachesCollected:caches.length,raidExtracted:victory,raidExitId:victory?plan.exits[0].id:null,scenarioId:'classic',runId:'raid-test-'+number,duration:70,score:400,kills:4,economyKills:4,economyEligible:true,economyRunId:id,victory};
 return {profile:start.profile,result,total};
}
const now='2026-12-31T06:21:00Z';
test('valid raid banks exact resources once, preserves wallet and earlier profiles, stores artifacts and separate record',()=>{
 const old=validateProfile({...createDefaultProfile(),totalXp:650,progression:{armory:{earned:85,spent:50,owned:['carbon-vein'],equipped:{carbine:'carbon-vein'}}}});
 old.progression.modelCustomizations=normalizeModelCustomizations({rail:{emblem:'crown',accent:'ice'}});
 const f=fixture(old);
 const a=applyRunProgression(f.profile,f.result,{modeInfo:info,now});
 assert.equal(a.accepted,true);assert.equal(a.coinsAwarded,4);assert.equal(a.raidBankedAwarded,f.total);
 const inventory=getRaidInventory(a.profile);assert.equal(inventory.banked,f.total);assert.equal(inventory.artifacts[0].id,plan.artifacts[0].id);assert.equal(inventory.runs,1);assert.equal(inventory.extractions,1);
 assert.equal(a.profile.totalXp,650);assert.deepEqual(a.profile.stats,old.stats);assert.equal(a.profile.progression.armory.equipped.carbine,'carbon-vein');assert.equal(a.profile.progression.armory.coins,39);
 assert.equal(a.profile.progression.modelCustomizations.rail.emblem,'crown');assert.equal(a.profile.progression.personalBests.raid.seed,72);
 const duplicate=applyRunProgression(a.profile,f.result,{modeInfo:info,now});assert.equal(duplicate.raidBankedAwarded??0,0);assert.equal(getRaidInventory(duplicate.profile).banked,f.total);
 const lose=fixture(a.profile,2,false);const b=applyRunProgression(lose.profile,lose.result,{modeInfo:info,now});
 assert.equal(b.accepted,true);assert.equal(getRaidInventory(b.profile).banked,f.total);assert.equal(getRaidInventory(b.profile).runs,2);assert.equal(getRaidInventory(b.profile).extractions,1);assert.equal(getRaidInventory(b.profile).history[0].banked,0);
 assert.equal(validateProfile(b.profile).progression.modelCustomizations.rail.accent,'ice');
});
test('forged raid bank/duplicate or unknown caches, wrong seed, invalid exit and debug never credit resources',()=>{
 for(const patch of [{raidBanked:99},{raidCacheIds:[plan.caches[0].id,plan.caches[0].id]},{raidArtifactIds:['malicious']},{raidSeed:123},{raidExitId:'bogus'},{economyEligible:false}]){
  const f=fixture(createDefaultProfile());const a=settleArmoryRun(f.profile,{...f.result,...patch},info,{now});
  assert.equal(getRaidInventory(a.profile).banked,0);assert.equal(a.raidBankedAwarded??0,0);
  assert.equal(a.profile.progression.armory.activeRun,null);
 }
});
test('profile normalization strips invalid decorations and retains independent original and contract skins',()=>{
 const c=normalizeModelCustomizations({carbine:{emblem:'<script>',accent:'ice'},unknown:{emblem:'crown',accent:'mint'},rail:{emblem:'orbit',accent:'skin'}});
 assert.equal(c.carbine.emblem,'none');assert.equal(c.carbine.accent,'ice');assert.equal(c.rail.emblem,'orbit');assert.equal(Object.keys(c).length,5);
});
