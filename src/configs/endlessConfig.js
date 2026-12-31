// THE BREACH / Endless Director: all wave blueprints are pure, seed-addressed
// and bounded. No geometry, save schema, or gameplay randomness is mutated.
export const ENDLESS_VERSION=1;
export const ENDLESS_BOSSES=Object.freeze(['night-overseer','foundry-titan','frost-archon','orbital-leviathan']);
export const ENDLESS_MAX_ALIVE=6;
export const ENDLESS_MAX_ROSTER=12;
export const ENDLESS_REST_SECONDS=5;

export function parseEndlessSeed(value,random=Math.random){
  if(value===undefined||value===null||value===''){
    const n=Number(random());
    return Number.isFinite(n)?Math.max(0,Math.min(0xffffffff,Math.floor(n*0x100000000))):0;
  }
  if(typeof value==='string'&&!/^\d{1,10}$/.test(value))throw new RangeError('Код натиска: целое число от 0 до 4294967295.');
  if(!['number','string'].includes(typeof value)||!Number.isSafeInteger(Number(value))||Number(value)<0||Number(value)>0xffffffff)throw new RangeError('Код натиска: целое число от 0 до 4294967295.');
  return Number(value);
}
const frozen=(record)=>Object.freeze(record);
export const ENDLESS_CONTRACTS=frozen({
  recovery:frozen({id:'recovery',name:'Резервный контур',glyph:'+',rarity:'common',description:'Спокойное усиление. Получите +15 здоровья и +15 брони сразу; следующий раунд без дополнительного риска.'}),
  sprint:frozen({id:'sprint',name:'Контур скорости',glyph:'⌛',rarity:'rare',description:'В следующей волне очистите сектор за указанное время. +1 противник (не более 12 всего); бонусные очки за успех.',bonus:'time',count:1}),
  flawless:frozen({id:'flawless',name:'Контур защиты',glyph:'◇',rarity:'epic',description:'Не получайте урон в следующей волне. Здоровье обычных роботов +12%; бонусные очки за успех.',bonus:'damage',health:1.12}),
  signal:frozen({id:'signal',name:'Контур сигнала',glyph:'◉',rarity:'rare',description:'Активируйте бирюзовый узел клавишей E и зачистите волну. +1 противник (не более 12 всего); бонусные очки за успех.',bonus:'signal',count:1}),
});
const STYLES=frozen([
  frozen({id:'patrol',name:'Патруль',roster:['trooper','hunter','sentinel','trooper'],health:1,count:0}),
  frozen({id:'swarm',name:'Рой',roster:['skitter','hunter','skitter','trooper'],health:1,count:1,anomaly:'kineticSurge'}),
  frozen({id:'armor',name:'Тяжёлый контур',roster:['sentinel','trooper','bulwark','hunter'],health:1.09,count:0}),
  frozen({id:'network',name:'Связанные мехи',roster:['relay','trooper','prism-scout','sentinel','hunter'],health:1,count:1}),
  frozen({id:'mass',name:'Разреженная масса',roster:['hunter','trooper','sentinel','skitter'],health:1,count:0,anomaly:'lowGravity'}),
]);
function randomFor(seed,map,number,stream){
  let state=(Number(seed)>>>0)^0x6ab57f21;
  for(const char of `endless/v${ENDLESS_VERSION}/${map}/${number}/${stream}`)state=Math.imul(state^char.codePointAt(0),0x01000193)>>>0;
  return ()=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=Math.imul(state^state>>>15,state|1);t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const pick=(items,random)=>items[Math.floor(random()*items.length)];
export function makeEndlessOffers(seed,map,wave,upgrades=[]){
  const random=randomFor(seed,map,wave,'offers');
  const risk=['sprint','flawless','signal'];
  risk.splice(Math.floor(random()*risk.length),1);
  return ['recovery',...risk].map((id,index)=>{
    const contract=ENDLESS_CONTRACTS[id],upgrade=upgrades[index];
    const plan=createEndlessWave({seed,mapId:map,wave,contractId:id});
    const forecast=[`${plan.queue.length} целей`,plan.boss?'Страж':'',plan.bonus?.kind==='time'?`${plan.bonus.seconds} с`:'',plan.bonus?`+${plan.bonus.score} очк.`:''].filter(Boolean).join(' · ');
    return { ...contract,forecast,id:`endless:${wave}:${id}`,kind:'endless-contract',contractId:id,upgradeId:upgrade?.id??null,
      description:contract.description+(upgrade? ` Модуль до конца забега: ${upgrade.name}. ${upgrade.description??''}`:'') };
  });
}
export function createEndlessWave({seed,mapId,wave,contractId=null}){
  const round=Math.max(1,Math.min(Number.MAX_SAFE_INTEGER,Number.isSafeInteger(wave)?wave:1));
  const random=randomFor(seed,mapId,round,'wave');
  const contract=Object.hasOwn(ENDLESS_CONTRACTS,contractId)?ENDLESS_CONTRACTS[contractId]:null;
  const boss=round%5===0 ? ENDLESS_BOSSES[(round/5-1)%ENDLESS_BOSSES.length] : null;
  const style=round===1 ? STYLES[0] : pick(STYLES.filter(item=>item.id!=='network'||round>=4),random);
  const roster=style.roster.filter(type=>round>=3||['trooper','hunter','sentinel'].includes(type));
  const count=Math.min(ENDLESS_MAX_ROSTER,3+Math.min(round,ENDLESS_MAX_ROSTER)+style.count+(contract?.count??0));
  const queue=Array.from({length:count},()=>pick(roster.length?roster:['trooper','hunter'],random));
  if(boss)queue[queue.length-1]=boss;
  const ordinaryHealth=Math.min(1.7,(1+Math.min(0.5,(round-1)*.025))*style.health*(contract?.health??1));
  const bossHealth=1+Math.min(.24,Math.floor((round-1)/5)*.045);
  // A small optional introductory bonus, then player-chosen contracts.
  const bonusKind=contract?.bonus??(round===1?'precision':null);
  const score=Math.min(2200,400+Math.min(round,30)*45+(bonusKind==='damage'?180:bonusKind==='signal'?100:0));
  const bonus=bonusKind?frozen({kind:bonusKind,score,
    ...(bonusKind==='time'?{seconds:(boss?80:34)+queue.length*3}:{}),
    ...(bonusKind==='precision'?{headshots:1}:{}),
    ...(bonusKind==='signal'?{pointIndex:Math.floor(random()*5),seconds:1.2}:{}),
  }):null;
  return frozen({wave:round,style:style.name,styleId:style.id,anomaly:style.anomaly??null,boss,queue:frozen(queue),ordinaryHealth,bossHealth,bonus,
    contractName:contract?.name??'Пробная волна'});
}
