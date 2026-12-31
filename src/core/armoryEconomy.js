import { SKIN_CATALOG } from '../configs/skinConfigs.js';
import { MAP_ORDER } from '../configs/mapConfigs.js';
import { getCampaignChapter } from '../configs/campaignConfigs.js';
import { SCENARIO_CONFIGS, getDailyChallenge } from '../configs/modeConfigs.js';
import { WEAPON_ORDER } from '../configs/weaponConfigs.js';

export const CASE_PRICE = 50;
export const DEFAULT_SKIN = 'default';
const VALID_MODES = new Set(['run', 'normal', 'survival', 'daily', 'story', 'boss-rush', 'endless']);
const DIFFICULTIES = new Set(['easy', 'normal', 'hard']);
const VALID_SKINS = new Map(SKIN_CATALOG.map(skin => [skin.id, skin]));
const count = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
const safeText = v => typeof v === 'string' && v.length <= 120 ? v : '';
const TICKET = /^[a-f0-9]{32}$/;
const validTicket = v => typeof v === 'string' && TICKET.test(v);

function runIdentity(info = {}) {
  if (!info || typeof info !== 'object') return null;
  const rawMode = info.mode;
  if (!VALID_MODES.has(rawMode) || info.combat === false || info.recordEligible === false) return null;
  const mode = rawMode === 'normal' ? 'run' : rawMode;
  const mapId = safeText(info.mapId);
  const difficulty = safeText(info.difficulty);
  if (!MAP_ORDER.includes(mapId) || !DIFFICULTIES.has(difficulty)) return null;
  const dailyDate = safeText(info.dailyDate ?? info.dailyKey);
  const chapterId = safeText(info.chapterId);
  const scenarioId=safeText(info.scenarioId);
  if (!Object.hasOwn(SCENARIO_CONFIGS,scenarioId)) return null;
  if (mode === 'daily') {
    try {
      const expected=getDailyChallenge(dailyDate);
      if(expected.mapId!==mapId||expected.difficulty!==difficulty||expected.scenarioId!==scenarioId)return null;
    } catch { return null; }
  }
  if (mode === 'story') {
    const chapter=getCampaignChapter(chapterId);
    if(!chapter||chapter.mapId!==mapId||chapter.scenarioId!==scenarioId)return null;
  }
  return { mode, mapId, difficulty, scenarioId, dailyDate, chapterId };
}
function activeRun(value) {
  const identity = runIdentity(value);
  return identity && validTicket(value?.id) ? { ...identity, id:value.id } : null;
}

export function normalizeArmory(value = {}) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const earned = count(input.earned);
  const spent = Math.min(earned, count(input.spent));
  const owned = Array.isArray(input.owned) ? [...new Set(input.owned.filter(id => VALID_SKINS.has(id)))] : [];
  const equipped = Object.fromEntries(WEAPON_ORDER.map(scope => {
    const id = input.equipped?.[scope];
    return [scope, owned.includes(id) ? id : DEFAULT_SKIN];
  }));
  return { version:1, coins:earned-spent, earned, spent, owned, equipped, activeRun:activeRun(input.activeRun) };
}

export function getArmoryState(profile = {}) {
  const state = normalizeArmory(profile.progression?.armory);
  const unowned = SKIN_CATALOG.filter(skin => !state.owned.includes(skin.id));
  const chance = unowned.length ? 1/unowned.length : 0;
  return {
    coins:state.coins, earned:state.earned, spent:state.spent,
    owned:[...state.owned], equipped:{...state.equipped},
    items:SKIN_CATALOG.map(skin => ({...skin, owned:state.owned.includes(skin.id), caseChance:state.owned.includes(skin.id)?0:chance})),
    casePrice:CASE_PRICE,
    caseOdds:unowned.map(({id,name,rarity})=>({id,name,rarity,chance})),
    collectionComplete:unowned.length===0,
  };
}

function withArmory(profile, state) {
  return {...profile, progression:{...(profile.progression??{}),armory:state}};
}

function secureTicket() {
  const bytes=new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues !== 'function') return null;
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function beginArmoryRun(profile, info, {newTicket=secureTicket} = {}) {
  const state=normalizeArmory(profile.progression?.armory);
  const identity=runIdentity(info);
  // A new run supersedes the last. Cancellation/finish never accepts an
  // old identifier, even after thousands of later runs or journal eviction.
  let id=null;
  try { if(identity) id=newTicket(); } catch {}
  if (!validTicket(id) || id === state.activeRun?.id) id=null;
  state.activeRun=id?{...identity,id}:null;
  return {profile:withArmory(profile,state),id};
}

export function cancelArmoryRun(profile,id) {
  const state=normalizeArmory(profile.progression?.armory);
  if (state.activeRun?.id !== id) return profile;
  state.activeRun=null;
  return withArmory(profile,state);
}

export function settleArmoryRun(profile,result,modeInfo={}, {accepted=true} = {}) {
  const state=normalizeArmory(profile.progression?.armory);
  const id=result?.economyRunId ?? modeInfo?.economyRunId;
  const ticket=state.activeRun;
  if (!ticket || !validTicket(id) || ticket.id !== id) return {profile,coinsAwarded:0};
  state.activeRun=null; // consume even if the run was debugged, aborted or invalid
  const identity=runIdentity({...result,...modeInfo});
  const matching=identity && Object.entries(identity).every(([key,v])=>ticket[key]===v);
  const eligible=accepted && matching && result.economyEligible===true
    && result.recordEligible!==false && modeInfo.recordEligible!==false
    && typeof result.victory==='boolean' && Number.isFinite(result.duration) && result.duration>0;
  const confirmed=result.economyKills===undefined ? count(result.kills) : Math.min(count(result.kills),count(result.economyKills));
  const coinsAwarded=eligible ? Math.min(confirmed,Number.MAX_SAFE_INTEGER-state.earned) : 0;
  state.earned += coinsAwarded;
  state.coins=state.earned-state.spent;
  return {profile:withArmory(profile,state),coinsAwarded};
}

// Rejection sampling produces an exact uniform integer, including catalog
// sizes not dividing 2^32. No Math.random fallbacks or hidden rarity weights.
function secureIndex(length) {
  if (!Number.isSafeInteger(length)||length<1||length>0x100000000||typeof globalThis.crypto?.getRandomValues!=='function') return null;
  const sample=new Uint32Array(1);
  const limit=Math.floor(0x100000000/length)*length;
  for(let attempt=0;attempt<64;attempt++){
    globalThis.crypto.getRandomValues(sample);
    if(sample[0]<limit)return sample[0]%length;
  }
  return null;
}

export function applyArmoryAction(profile,action,{drawIndex=secureIndex}={}) {
  const state=normalizeArmory(profile.progression?.armory);
  const failure=reason=>({ok:false,reason,profile,state:getArmoryState(profile)});
  let skin=null;
  if(action?.type==='purchase'){
    skin=VALID_SKINS.get(action.skinId);
    if(!skin)return failure('invalid-skin');
    if(state.owned.includes(skin.id))return failure('already-owned');
    if(state.coins<skin.price)return failure('insufficient-coins');
    state.spent+=skin.price; state.owned.push(skin.id);
  } else if(action?.type==='case'){
    const unowned=SKIN_CATALOG.filter(item=>!state.owned.includes(item.id));
    if(!unowned.length)return failure('collection-complete');
    if(state.coins<CASE_PRICE)return failure('insufficient-coins');
    let index;
    try{index=drawIndex(unowned.length);}catch{return failure('random-unavailable');}
    if(!Number.isInteger(index)||index<0||index>=unowned.length)return failure('random-unavailable');
    skin=unowned[index];state.spent+=CASE_PRICE;state.owned.push(skin.id);
  } else if(action?.type==='equip'){
    if(!WEAPON_ORDER.includes(action.scope))return failure('invalid-scope');
    if(action.skinId!==DEFAULT_SKIN&&!VALID_SKINS.has(action.skinId))return failure('invalid-skin');
    if(action.skinId!==DEFAULT_SKIN&&!state.owned.includes(action.skinId))return failure('not-owned');
    state.equipped[action.scope]=action.skinId;
  } else return failure('invalid-action');
  state.coins=state.earned-state.spent;
  const next=withArmory(profile,state);
  return {ok:true,profile:next,state:getArmoryState(next),...(skin?{skin:{...skin}}:{})};
}
