// EVOLUTION: local progression. Every increment comes from one previously
// validated combat settlement. Daily stamps and career cosmetics are awarded
// automatically; there is neither currency spending nor a claim endpoint.
export const CONTRACT_MODES = Object.freeze(['run','survival','daily','story','boss-rush','endless','expedition','raid']);
const LIMIT = Number.MAX_SAFE_INTEGER;
const count = n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : 0;
const add = (a,b) => Math.min(LIMIT,count(a)+count(b));
const dayKey = value => {
  if(typeof value==='string' && !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value))return null;
  if(!(value instanceof Date) && typeof value!=='string')return null;
  const parsed=value instanceof Date?value:new Date(value);
  if(!Number.isFinite(parsed.getTime()))return null;
  const key=parsed.toISOString().slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && (typeof value!=='string' || value.slice(0,10)===key)?key:null;
};
const modes = input => Array.isArray(input)?CONTRACT_MODES.filter(id=>input.includes(id)):[];
const milestone=(id,name,description,target,metric,rewardSkinId,rewardText)=>Object.freeze({id,name,description,target,metric,rewardSkinId,rewardText});
export const CONTRACT_MILESTONES = Object.freeze([
  milestone('stamp-3','Первые печати','Получите 3 печати за ежедневные контракты.',3,'seals','contract-daybreak','Облик «Рассвет дозора»'),
  milestone('stamp-10','Звёздный график','Получите 10 печатей за ежедневные контракты.',10,'seals','contract-starpulse','Облик «Звёздный импульс»'),
  milestone('stamp-25','Вечная вахта','Получите 25 печатей за ежедневные контракты.',25,'seals','contract-eternal','Облик «Вечная вахта»'),
  milestone('career-kills','Авангард','Уничтожьте 120 подтверждённых противников в допустимых завершённых боях.',120,'kills','contract-vanguard','Облик «Авангард»'),
  milestone('career-wins','Командир','Одержите 5 побед в допустимых завершённых боях.',5,'wins','contract-crown','Облик «Корона Стража»'),
  milestone('career-runs','Хроника','Завершите 15 боёв минимум с одним подтверждённым противником.',15,'runs','contract-strider','Облик «Хроника разлома»'),
  milestone('career-modes','Картограф','Завершите бои с подтверждённым противником в 5 разных боевых режимах.',5,'modes','contract-atlas','Облик «Атлас»'),
]);
const metric = (state, name) => name==='seals'?state.seals:name==='modes'?state.stats.modes.length:state.stats[name]??0;
const unlocked = (state, item) => metric(state,item.metric)>=item.target;

// Rotation is deterministic by UTC date, independent of browser timezone,
// reload, selected mode or random sources. IDs are stable logical slots.
function getDaily(day) {
  const offset=Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
  const turn=((offset%3)+3)%3;
  const kills=[18,25,32][turn];
  const runs=[2,2,3][turn];
  return [
    {id:'daily-kills',name:'Дозор',description:'Подтверждённые противники в завершённых боях.',target:kills,metric:'kills'},
    {id:'daily-runs',name:'На передовой',description:'Завершённые бои с хотя бы одним подтверждённым противником.',target:runs,metric:'runs'},
    turn===1
      ? {id:'daily-variety',name:'Разведка',description:'Разные режимы с завершённым боем и подтверждённым противником.',target:2,metric:'modes'}
      : {id:'daily-wins',name:'Победный сигнал',description:'Победа в завершённом бою с подтверждённым противником.',target:1,metric:'wins'},
  ];
}
function blankDay(day=null) {return {day,kills:0,runs:0,wins:0,modes:[]};}
export function normalizeContracts(value={}) {
  const source=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const day=dayKey(source.daily?.day);
  const kills=count(source.stats?.kills), runs=Math.min(kills,count(source.stats?.runs));
  const stats={kills,runs,wins:Math.min(runs,count(source.stats?.wins)),modes:modes(source.stats?.modes).slice(0,runs)};
  const dayKills=Math.min(32,count(source.daily?.kills)),dayRuns=Math.min(3,dayKills,count(source.daily?.runs));
  const daily=day?{
    day,kills:dayKills,runs:dayRuns,wins:Math.min(1,count(source.daily?.wins),dayRuns),modes:modes(source.daily?.modes).slice(0,dayRuns),
  }:blankDay();
  return {version:1,seals:count(source.seals),stats,daily};
}
export function contractUnlockedSkinIds(value) {
  const state=normalizeContracts(value);
  return CONTRACT_MILESTONES.filter(item=>unlocked(state,item)).map(item=>item.rewardSkinId);
}
function dailyMetric(state, name) {return name==='modes'?state.modes.length:state[name]??0;}
function dailyInfo(state,item) {
  const progress=Math.min(item.target,dailyMetric(state,item.metric));
  const complete=progress>=item.target;
  return {...item,progress,complete,rewardText:'1 печать'};
}
function milestoneInfo(state,item) {
  const progress=Math.min(item.target,metric(state,item.metric));
  return {...item,progress,complete:progress>=item.target};
}
export function getContractState(profile={}, {now=new Date()}={}) {
  const state=normalizeContracts(profile?.progression?.armory?.contracts);
  const utcDay=dayKey(now)??dayKey(new Date());
  // A backwards wall clock cannot reopen completed UTC dates. Read-only
  // displays never write/reset the ledger, and future dates remain blocked.
  const clockBlocked=Boolean(state.daily.day&&state.daily.day>utcDay);
  const day=clockBlocked?state.daily.day:utcDay;
  const daily=state.daily.day===day?state.daily:blankDay(day);
  return {day,utcDay,clockBlocked,seals:state.seals,
    stats:{...state.stats,modes:[...state.stats.modes]},
    daily:getDaily(day).map(item=>dailyInfo(daily,item)),
    milestones:CONTRACT_MILESTONES.map(item=>milestoneInfo(state,item)),
  };
}

/** Internal reducer. The caller must pass one validated armory-ticket settlement,
 * actual unique actor deaths, and a real boolean result. No direct UI calls.
 */
export function settleContracts(value,{mode,kills,victory,now=new Date()}={}) {
  const state=normalizeContracts(value);
  const awards=[];
  if(!CONTRACT_MODES.includes(mode)||!Number.isSafeInteger(kills)||kills<=0||typeof victory!=='boolean')return {state,awards};
  const previous=normalizeContracts(state);
  state.stats.kills=add(state.stats.kills,kills);
  state.stats.runs=add(state.stats.runs,1);
  state.stats.wins=add(state.stats.wins,Number(victory));
  state.stats.modes=modes([...state.stats.modes,mode]);
  const day=dayKey(now);
  if(day&&(!state.daily.day||state.daily.day<=day)){
    if(state.daily.day!==day)state.daily=blankDay(day);
    const tasks=getDaily(day);
    const before=tasks.map(item=>dailyMetric(state.daily,item.metric)>=item.target);
    state.daily.kills=Math.min(32,add(state.daily.kills,kills));
    state.daily.runs=Math.min(3,add(state.daily.runs,1));
    state.daily.wins=Math.min(1,add(state.daily.wins,Number(victory)));
    state.daily.modes=modes([...state.daily.modes,mode]).slice(0,3);
    for(let i=0;i<tasks.length;i++){
      const task=tasks[i];
      if(!before[i]&&dailyMetric(state.daily,task.metric)>=task.target){
        state.seals=add(state.seals,1);
        awards.push({...dailyInfo(state.daily,task),kind:'daily',day});
      }
    }
  }
  for(const item of CONTRACT_MILESTONES)if(!unlocked(previous,item)&&unlocked(state,item)){
    awards.push({...milestoneInfo(state,item),kind:'milestone'});
  }
  return {state,awards};
}
