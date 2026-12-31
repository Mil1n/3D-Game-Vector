// THE BREACH endgame dossier. This ledger records only bounded accomplishments.
// The armory's one-use settlement ticket is the authority for new entries;
// no purchase/claim endpoint, monetary value, random roll or external server.
import { MAP_ORDER } from '../configs/mapConfigs.js';
const BRANCHES=Object.freeze(['archive','resonance']);
const count=(n,max=1000000)=>Number.isSafeInteger(n)&&n>=0?Math.min(max,n):0;
const catalogue=(id,name,description,target,metric,skinId,reward)=>Object.freeze({id,name,description,target,metric,skinId,reward});
export const ARCHIVE_MILESTONES=Object.freeze([
  catalogue('pathfinder','Картограф','Одержите победу в подтверждённом бою на 3 разных картах.',3,'maps','breach-pathfinder','Пыль звёзд'),
  catalogue('atlas','Мастер миров','Одержите победу в подтверждённом бою на каждой из восьми карт.',MAP_ORDER.length,'maps','breach-atlas','Сердце комплекса'),
  catalogue('branches','Два пути','Завершите экспедицию по обеим веткам: Архив и Резонанс.',2,'branches','breach-resonance','Двойной резонанс'),
  catalogue('extractor','Возвращение','Успешно эвакуируйтесь с добычей из Night City трижды.',3,'extractions','breach-extractor','Городской призрак'),
  catalogue('bossmaster','Укротитель хранителей','Завершите арену боссов победой, пройдя минимум четыре раунда.',4,'bossRounds','breach-warden','Печать хранителя'),
  catalogue('endless-10','За гранью','Завершите 10 последовательных раундов Натиска в одном сеансе.',10,'endlessRounds','breach-overload','Перегрузка'),
  catalogue('endless-20','Легенда бесконечности','Завершите 20 последовательных раундов Натиска в одном сеансе.',20,'endlessRounds','breach-eternity','Абсолют'),
]);

export function normalizeOperatorArchive(value={}){
  const row=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  return {version:1,
    maps:MAP_ORDER.filter(id=>Array.isArray(row.maps)&&row.maps.includes(id)),
    branches:BRANCHES.filter(id=>Array.isArray(row.branches)&&row.branches.includes(id)),
    bossRounds:count(row.bossRounds),endlessRounds:count(row.endlessRounds)};
}
function metric(state,raid,kind){
  if(kind==='maps'||kind==='branches')return state[kind].length;
  if(kind==='extractions')return Math.min(count(raid?.runs),count(raid?.extractions));
  return state[kind]??0;
}
export function archiveUnlockedSkinIds(value,raid={}){
  const state=normalizeOperatorArchive(value);
  return ARCHIVE_MILESTONES.filter(x=>metric(state,raid,x.metric)>=x.target).map(x=>x.skinId);
}
export function getOperatorArchiveState(value,raid={}){
  const state=normalizeOperatorArchive(value);
  const items=ARCHIVE_MILESTONES.map(item=>{
    const progress=Math.min(item.target,metric(state,raid,item.metric));
    return {...item,progress,complete:progress>=item.target};
  });
  return {...state,extractions:metric(state,raid,'extractions'),milestones:items,completed:items.filter(x=>x.complete).length};
}
/** Called only after a verified combat settlement; callers must not pass raw
 * UI events. Winnings count by distinct map/branch rather than repetitions.
 * Round claims are conservatively bounded by unique actor defeats. */
export function settleOperatorArchive(value,{identity,result,verified=0}={}){
  const state=normalizeOperatorArchive(value);
  if(!identity||!MAP_ORDER.includes(identity.mapId)||verified<=0||!Number.isSafeInteger(verified)||typeof result?.victory!=='boolean')return state;
  const mode=identity.mode;
  if(result.victory&&['run','daily','story','boss-rush','expedition','raid'].includes(mode))state.maps=MAP_ORDER.filter(id=>id===identity.mapId||state.maps.includes(id));
  if(mode==='expedition'&&result.victory&&BRANCHES.includes(result.expeditionBranch)
    &&count(result.expeditionCompleted)>= (result.expeditionBranch==='resonance'?5:4)){
    state.branches=BRANCHES.filter(id=>id===result.expeditionBranch||state.branches.includes(id));
  }
  const rounds=Math.min(count(result.roundsCompleted),verified);
  if(mode==='boss-rush'&&result.victory&&rounds>=4)state.bossRounds=Math.max(state.bossRounds,rounds);
  if(mode==='endless')state.endlessRounds=Math.max(state.endlessRounds,rounds);
  return state;
}
