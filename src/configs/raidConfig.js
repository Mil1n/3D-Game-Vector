import { parseExpeditionSeed } from './expeditionConfig.js';

export const RAID_MAP_ID='night-city';
export const RAID_REQUIRED_RESOURCES=8;
export const RAID_REQUIRED_CACHES=3;
export const RAID_TIME_LIMIT=900;
export const RAID_VERSION=1;
export function parseRaidSeed(value,random=Math.random){
  try{return parseExpeditionSeed(value,random);}catch{throw new RangeError('Код вылазки: целое число от 0 до 4294967295.');}
}
const transmissions=[
  {speaker:'Лира',text:'На этой панели остались голоса смены. Они не исчезли — городской Архив помнит их.'},
  {speaker:'Нокс',text:'Это последняя запись смотрителя. Он оставил запасной канал, чтобы город мог однажды проснуться.'},
  {speaker:'Кай',text:'В блоке сохранились чужие координаты. Возьмём память с собой, а не только ресурсы.'},
  {speaker:'Лира',text:'Даже после Разлома городу нужен кто-то, кто помнит его историю.'},
];
function rng(seed){
  let state=(seed^0xadccf21b)>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=Math.imul(state^state>>>15,state|1);t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const deepFreeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    for(const child of Object.values(value))deepFreeze(child);Object.freeze(value);
  }
  return value;
};
function markers(value,min,max){
  if(!Array.isArray(value)||value.length<min||value.length>max)throw new Error('Вылазка: неверный набор точек карты.');
  const ids=new Set();
  return value.map(marker=>{
    if(typeof marker?.id!=='string'||!marker.id||ids.has(marker.id)||typeof marker.name!=='string'||!Array.isArray(marker.position)||marker.position.length!==3||!marker.position.every(Number.isFinite))throw new Error('Вылазка: неверная точка карты.');
    ids.add(marker.id);
    return {id:marker.id,name:marker.name,position:[...marker.position]};
  });
}
export function createRaidPlan(rawSeed,mapConfig){
  if(mapConfig?.id!==RAID_MAP_ID)throw new RangeError('Вылазка доступна только в Ночном городе.');
  const seed=parseRaidSeed(rawSeed),random=rng(seed);
  const caches=markers(mapConfig.raid?.caches,6,16).map(marker=>({...marker,value:2+Math.floor(random()*3)}));
  const artifacts=markers(mapConfig.raid?.artifacts,2,8).map((marker,index)=>({...marker,transmission:{...transmissions[index%transmissions.length]}}));
  const exits=markers(mapConfig.raid?.exits,2,4);
  const allIds=[...caches,...artifacts,...exits].map(m=>m.id);
  if(new Set(allIds).size!==allIds.length)throw new Error('Вылазка: повтор идентификаторов.');
  const roster=['trooper','hunter','sentinel','skitter','relay','prism-scout','bulwark'];
  // Seeded starting offset / pressure produce a repeatable encounter palette;
  // the actual run also depends on which locations the player chooses.
  const shift=Math.floor(random()*roster.length);
  return deepFreeze({version:RAID_VERSION,seed,mapId:RAID_MAP_ID,caches,artifacts,exits,required:RAID_REQUIRED_RESOURCES,requiredCaches:RAID_REQUIRED_CACHES,totalValue:caches.reduce((sum,c)=>sum+c.value,0),roster:[...roster.slice(shift),...roster.slice(0,shift)],pressure:Math.floor(random()*3)});
}
