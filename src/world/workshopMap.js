import { WIDTH, HEIGHT, START, FINISH, sampleTrack, blankTrack, decodeTrack, stepCell } from '../ui/TrackWorkshop.js';

export const WORKSHOP_ID = 'workshop-custom';
export const WORKSHOP_KEY = 'vector-workshop-level-v1';
export const CELL_SIZE = 6;
export const TILE = Object.freeze({ floor: 0, wall: 1, checkpoint: 2, cover: 3 });
export const MAX_CHECKPOINTS = 12;
const SHAPE = WIDTH * HEIGHT;
const keys = new Set(['version', 'name', 'cells']);
const palette = {
  foundation:0x273b4c, floor:0x516f83,elevated:0x6a8fa0, trim:0x4abeb4,trimEmissive:0x1d8d85,
  structure:0x345166,cover:0x8c6b96,coverEmissive:0x682b73,bridge:0x4e8c99,bridgeEmissive:0x0d9097,
  door:0x836742,doorEmissive:0xb45c10,spire:0x78628b,spireEmissive:0x6b44b5,
  objective:0xc79542,objectiveEmissive:0xffb743,hologram:0x52e6ea,hologramEmissive:0x20b2b8,
};
export const formatWorkshopLevel = (cells = sampleTrack(), name = 'Контур 01') => validateWorkshopLevel({version:1,name,cells});
export function validateWorkshopLevel(input){
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== keys.size || !Object.keys(input).every(k=>keys.has(k)) || input.version !== 1) throw Error('Неверный формат уровня.');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 60 || /[\x00-\x1f\x7f]/.test(input.name)) throw Error('Название должно содержать 1–60 символов.');
  const cells=input.cells;
  if (!Array.isArray(cells)||cells.length!==SHAPE||Array.from(cells).some(n=>![0,1,2,3].includes(n))||cells[START]!==0||cells[FINISH]!==0||cells.filter(n=>n===2).length>MAX_CHECKPOINTS) throw Error('Недопустимая сетка 12×8 (до 12 контрольных точек).');
  return {version:1,name:input.name.trim(),cells:[...cells]};
}
export function encodeWorkshopLevel(level){return JSON.stringify(validateWorkshopLevel(level));}
export function decodeWorkshopLevel(raw){
  if(typeof raw!=='string'||raw.length>2048)throw Error('Слишком длинный или неверный код.');
  if(raw.startsWith('VECTOR-TRACK/1:'))return formatWorkshopLevel(decodeTrack(raw),'Импорт трассы');
  let parsed;
  try { parsed=JSON.parse(raw); } catch {throw Error('Не удалось прочитать JSON уровня.');}
  return validateWorkshopLevel(parsed);
}
export function workshopLink(level,location){
  const u=new URL(location.href);u.hash='workshop='+encodeURIComponent(encodeWorkshopLevel(level));return u.href;
}
export function readWorkshopHash(hash){
  if(typeof hash!=='string'||!hash.startsWith('#workshop='))return null;
  if(hash.length>6500)throw Error('Слишком длинная ссылка уровня.');
  try{return decodeWorkshopLevel(decodeURIComponent(hash.slice(10)));}catch{throw Error('Не удалось прочитать уровень из ссылки.');}
}
export function workshopAudit(raw){
  const {cells}=validateWorkshopLevel(raw);
  const isFree=i=>cells[i]===0||cells[i]===2;
  const visited=new Set([START]);const q=[START];
  for(let n=0;n<q.length;n++)for(const d of ['up','down','left','right']){
    const i=stepCell(q[n],d);
    if(isFree(i)&&!visited.has(i)){visited.add(i);q.push(i);}
  }
  const checkpoints=cells.flatMap((v,i)=>v===2?[i]:[]);
  return {ok:visited.has(FINISH)&&checkpoints.every(i=>visited.has(i)), checkpoints:checkpoints.length, reached:visited.size, walls:cells.filter(v=>v===1).length, cover:cells.filter(v=>v===3).length};
}
const position=(i,y=.05)=>[(i%WIDTH-(WIDTH-1)/2)*CELL_SIZE,y,(Math.floor(i/WIDTH)-(HEIGHT-1)/2)*CELL_SIZE];
const deepFreeze=o=>{for(const child of Object.values(o))if(child&&typeof child==='object'&&!Object.isFrozen(child))deepFreeze(child);return Object.freeze(o);};
export function compileWorkshopMap(raw){
  const level=validateWorkshopLevel(raw);const audit=workshopAudit(level);
  if(!audit.ok)throw Error('Соедините старт, финиш и все контрольные точки свободным проходом.');
  const cells=level.cells,w=WIDTH*CELL_SIZE,d=HEIGHT*CELL_SIZE;
  const points=[{id:'workshop-start',position:position(START),type:'start'},...cells.flatMap((v,i)=>v===2?[{id:'workshop-'+i,position:position(i),type:'checkpoint'}]:[]),{id:'workshop-finish',position:position(FINISH),type:'finish'}];
  const box=(name,size,p,material='structure',role='wall')=>({name,size,position:p,material,role,wall:true});
  const geometryBoxes=[
    box('WORKSHOP_NORTH',[w+.8,7,.8],[0,3.55,-d/2-.4],'structure','boundary'),
    box('WORKSHOP_SOUTH',[w+.8,7,.8],[0,3.55,d/2+.4],'structure','boundary'),
    box('WORKSHOP_WEST',[.8,7,d],[ -w/2-.4,3.55,0],'structure','boundary'),
    box('WORKSHOP_EAST',[.8,7,d],[w/2+.4,3.55,0],'structure','boundary'),
    ...cells.flatMap((v,i)=>v===1?[box('WORKSHOP_WALL_'+i,[CELL_SIZE,7,CELL_SIZE],position(i,3.55))]:v===3?[box('WORKSHOP_COVER_'+i,[4.6,1.3,4.6],position(i,.70),'cover','cover')]:[]),
  ];
  const free=cells.flatMap((v,i)=>v===0||v===2?[i]:[]);
  const freeSet=new Set(free);
  const edges=free.flatMap(i=>['right','down'].flatMap(dir=>{const j=stepCell(i,dir);return j!==i&&freeSet.has(j)?[['cell-'+i,'cell-'+j]]:[];}));
  return deepFreeze({id:WORKSHOP_ID,custom:true,name:level.name,shortName:'WORKSHOP',description:'Пользовательская тренировочная трасса без наград кампании.',palette:{...palette},bounds:{radius:Math.hypot(w/2,d/2),minY:-1.1,maxY:15},
    foundation:{shape:'box',size:[w,1,d],depth:1,y:-.45,glowRadius:0,boundary:{count:0}},
    rings:[],connections:[],sectors:{count:0,names:[],radius:0,pillarBands:[],coverBands:[],beacon:{}},geometryBoxes,
    central:{position:[0,0],objectives:points.slice(1).map(p=>({position:p.position}))},
    shifts:{bridges:{entries:[]},doors:{count:0},cover:{count:0}},traversal:{launchPads:[],speedBoosters:[]},hazards:{zones:[]},explosives:[],
    spawns:{player:[position(START,1.05)],enemyBands:[],enemyPoints:[]},
    navigation:{nodes:free.map(i=>({id:'cell-'+i,sector:0,position:position(i,1.05)})),edges},workshop:{points,level,checkpointCount:points.length-1,spawnYaw:freeSet.has(1)?-Math.PI/2:Math.PI}
  });
}
let current = null;
export function registerWorkshopMap(level){current=compileWorkshopMap(level);return current;}
export function getWorkshopMap(){return current;}
export function blankWorkshopLevel(){return formatWorkshopLevel(blankTrack(),'Новая трасса');}
