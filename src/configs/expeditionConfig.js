// Fixed versioned, deterministic route generator. Same unsigned seed and
// built-in arena produce the same points/encounters, independent of daily.
export const EXPEDITION_VERSION=1;
export const EXPEDITION_MAX_SEED=0xffffffff;
const uint32=n=>Number.isSafeInteger(n)&&n>=0&&n<=EXPEDITION_MAX_SEED;
export function parseExpeditionSeed(value, random=Math.random){
  if(value===undefined||value===null||value===''){
    const n=Number(random());
    return Number.isFinite(n)?Math.max(0,Math.min(EXPEDITION_MAX_SEED,Math.floor(n*0x100000000))):0;
  }
  if(typeof value==='string'&&!/^\d{1,10}$/.test(value))throw new RangeError('Seed экспедиции: целое число от 0 до 4294967295.');
  if(!['number','string'].includes(typeof value)||!uint32(Number(value)))throw new RangeError('Seed экспедиции: целое число от 0 до 4294967295.');
  return Number(value);
}
function routeRandom(seed,mapId){
  let state=(seed^0x9e3779b9)>>>0;
  for(const char of `expedition/v${EXPEDITION_VERSION}/${mapId}`)state=Math.imul(state^char.codePointAt(0),0x01000193)>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=Math.imul(state^state>>>15,state|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const shuffled=(items,random)=>{
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
};
const freezeDeep=object=>{
  for(const value of Object.values(object))if(value&&typeof value==='object')freezeDeep(value);
  return Object.freeze(object);
};
const guardians=['night-overseer','foundry-titan','frost-archon','orbital-leviathan'];

export function createExpeditionPlan(rawSeed,mapId){
  const seed=parseExpeditionSeed(rawSeed),random=routeRandom(seed,mapId);
  // All existing built-in maps have at least five validated objective points.
  // Never synthesize world coordinates that could intersect geometry.
  const [survey,entryA,entryB,taskA,taskB]=shuffled([0,1,2,3,4],random);
  const fragments=shuffled([survey,taskA,taskB],random);
  const exits=shuffled([survey,entryA,entryB],random);
  const roster=shuffled(['trooper','hunter','relay','prism-scout','bulwark'],random);
  const guardian=guardians[Math.floor(random()*guardians.length)];
  return freezeDeep({
    version:EXPEDITION_VERSION,seed,mapId,surveyPoint:survey,
    branches:[
      {id:'archive',name:'АРХИВ',description:'Собрать три осколка сигнала, затем удержать канал эвакуации. Без стража.',entryPoint:entryA,task:'collect',points:fragments,extractionPoint:exits[0],extractSeconds:18,guardian:null,reward:950},
      {id:'resonance',name:'РЕЗОНАНС',description:'Удержать узел, пройти испытание Стража и эвакуироваться. Дополнительная награда.',entryPoint:entryB,task:'hold',points:[taskB],extractionPoint:exits[1],extractSeconds:14,guardian,guardianPoint:taskA,reward:1800},
    ],
    roster,
    pressure:Math.floor(random()*3), // seeded pacing tier, bounded and transparent
  });
}
