import { resolveMapConfig } from '../configs/mapConfigs.js';
import { createModeInfo } from '../configs/modeConfigs.js';
import { createRaidPlan } from '../configs/raidConfig.js';

const integer = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const uint32 = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
const limit = (n,add) => Math.min(Number.MAX_SAFE_INTEGER,integer(n)+integer(add));
let fixedCatalog;
const catalog = () => {try{return fixedCatalog??=createRaidPlan(0,resolveMapConfig('night-city')).artifacts;}catch{return [];}};
const artifactIds = values => {
  const valid=new Set(catalog().map(a=>a.id));
  return [...new Set((Array.isArray(values)?values:[]).filter(id=>valid.has(id)))];
};
const validAt = at => typeof at==='string' && at.length<=40 && Number.isFinite(Date.parse(at)) ? new Date(at).toISOString() : null;
export function normalizeRaidInventory(value={}) {
  const row=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const runs=integer(row.runs),extractions=Math.min(runs,integer(row.extractions));
  const history=(Array.isArray(row.history)?row.history:[]).slice(0,40).filter(r=>r&&uint32(r.seed)&&typeof r.extracted==='boolean').slice(0,20).map(r=>({
    seed:r.seed,extracted:r.extracted,banked:r.extracted?Math.min(100,integer(r.banked)):0,
    artifactIds:r.extracted?artifactIds(r.artifactIds):[],at:validAt(r.at),
  }));
  return {version:1,banked:integer(row.banked),artifacts:artifactIds(row.artifacts),runs,extractions,history};
}
export function getRaidInventory(profile={}) {
  const data=normalizeRaidInventory(profile?.progression?.armory?.raidInventory);
  const known=new Map(catalog().map(a=>[a.id,a]));
  return {...data,artifacts:data.artifacts.map(id=>{
    const a=known.get(id);return {id,name:a.name,description:a.description??a.transmission?.text??a.detail??'Фрагмент архива'};
  })};
}
// One-use ticket eligibility is established by armoryEconomy, in the same
// transaction. Rebuild the seeded plan and never trust an arbitrary bank total.
export function settleRaidInventory(value,result,identity,{now=new Date().toISOString()}={}) {
  const state=normalizeRaidInventory(value);
  const none={state,bankedAwarded:0,artifactsAwarded:[],accepted:false};
  if(identity?.mode!=='raid'||!uint32(identity.seed)||result?.raidSeed!==identity.seed)return none;
  let plan;try {plan=createModeInfo({mode:'raid',raidSeed:identity.seed,difficulty:identity.difficulty}).raidPlan;}catch{return none;}
  if(!plan||!Array.isArray(plan.caches)||!Array.isArray(plan.artifacts)||!Array.isArray(plan.exits))return none;
  const ids=result.raidCacheIds;
  const artifacts=result.raidArtifactIds;
  if(!Array.isArray(ids)||ids.length>plan.caches.length||new Set(ids).size!==ids.length||!Array.isArray(artifacts)||artifacts.length>plan.artifacts.length||new Set(artifacts).size!==artifacts.length)return none;
  const valid=new Map(plan.caches.map(c=>[c.id,c.value]));
  const known=new Set(plan.artifacts.map(a=>a.id));
  if(!ids.every(id=>valid.has(id))||!artifacts.every(id=>known.has(id)))return none;
  const total=ids.reduce((n,id)=>n+valid.get(id),0);
  if(!Number.isSafeInteger(total)||total>100||result.raidCarried!==total||result.raidCachesCollected!==ids.length)return none;
  const extracted=result.victory===true&&result.raidExtracted===true;
  if(extracted){
    if(ids.length<plan.requiredCaches||total<plan.required||result.raidBanked!==total||!plan.exits.some(e=>e.id===result.raidExitId))return none;
  } else if(result.victory!==false||result.raidExtracted!==false||result.raidBanked!==0)return none;
  const bankedAwarded=extracted?Math.min(Number.MAX_SAFE_INTEGER-state.banked,total):0;
  const artifactsAwarded=extracted?artifacts.filter(id=>!state.artifacts.includes(id)):[];
  state.runs=limit(state.runs,1);state.extractions=limit(state.extractions,Number(extracted));
  state.banked+=bankedAwarded;
  state.artifacts=artifactIds([...state.artifacts,...artifactsAwarded]);
  state.history=[{seed:identity.seed,extracted,banked:bankedAwarded,artifactIds:extracted?artifactIds(artifacts):[],at:validAt(now instanceof Date?now.toISOString():now)},...state.history].slice(0,20);
  return {state,bankedAwarded,artifactsAwarded,accepted:true};
}
