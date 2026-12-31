// THE BREACH: authored ambient conditions and optional world contracts.
// Conditions are purely visual; optional contracts only award resources and
// temporary bounded movement buffs. No new colliders or untelegraphed hazards.
const calm=(label,color,light,weather=0)=>Object.freeze({label,color,light,weather});
const event=(id,name,detail,duration,goal,reward,modifier={})=>Object.freeze({id,name,detail,duration,goal:Object.freeze(goal),reward,...modifier});
const route=(target=1)=>({type:'route',target});
const motion=target=>({type:'motion',target});
const actions=target=>({type:'actions',target});
const profiles={
 'null-grid': {
  kind:3, weather:[calm('Ясный контур',0x6593b2,1.04,.04),calm('Фазовый туман',0x8dbdc7,.92,.44),calm('Световой прилив',0x8ba9e8,1.1,.22)],
  events:[
   event('grid-node','СЕТЕВОЙ РЕТРАНСЛЯТОР','Найдите мятный маркер передачи и подтвердите сигнал.',26,route(),'ammo'),
   event('grid-run','РАЗГОН КОНТУРА','Пройдите заданную дистанцию до завершения импульса.',24,motion(42),'armor',{speedScale:1.10,dashScale:.88}),
  ],
 },
 'sky-foundry': {
  kind:2, weather:[calm('Солнечное окно',0xc18a6b,1.08,.06),calm('Горячая пыль',0xb9724a,.94,.52),calm('Остывание сплава',0x7d8ca6,1.0,.22)],
  events:[
   event('foundry-crane','СЕРВИСНЫЙ ТЕРМИНАЛ','Достаньте пакет снабжения у мятного терминала.',26,route(),'armor'),
   event('foundry-flow','ПОДАЧА ЭНЕРГИИ','Продвигайтесь по арене, пока открыт сервисный контур.',24,motion(46),'health',{speedScale:1.10,dashScale:.85}),
  ],
 },
 'sunken-relay': {
  kind:3, weather:[calm('Морской просвет',0x7caca2,1.06,.08),calm('Приливная дымка',0x699e9c,.91,.56),calm('Свет маяка',0x8acbc0,1.08,.24)],
  events:[
   event('relay-cache','АВАРИЙНЫЙ КОНТЕЙНЕР','Получите сигнал у мятного маркера на доступной площадке.',27,route(),'ammo'),
   event('relay-pulse','СЕТЬ ПОДЗАРЯДКИ','Пройдите заданную дистанцию по действующей линии.',24,motion(42),'health',{dashScale:.80,speedScale:1.08}),
  ],
 },
 'night-city': {
  kind:1, weather:[calm('Синий час',0x507eaa,1.0,.10),calm('Неоновый дождь',0x608c9d,.94,.65),calm('Тёплый рассвет',0xc99c7e,1.12,.10)],
  events:[
   event('city-signal','ГОРОДСКАЯ СТАНЦИЯ','Подойдите к доступной станции связи, отмеченной мятным светом.',30,route(),'armor'),
   event('city-run','НОЧНОЙ КУРЬЕР','Пройдите контрольную дистанцию по улицам, пока открыт канал.',28,motion(58),'ammo',{speedScale:1.10,dashScale:.85}),
  ],
 },
 'night-district': {
  kind:1, weather:[calm('Неоновая ночь',0x605ca0,1.00,.10),calm('Ливневой фронт',0x749bb7,.92,.70),calm('Сиреневый просвет',0x9b85b6,1.10,.15)],
  events:[
   event('district-station','ПРОТОКОЛ СВЕТОФОРА','Подтвердите временный сигнал на доступной площадке.',27,route(),'health'),
   event('district-route','МАРШРУТ СКВОЗЬ РАЗЛОМ','Совершите два различных паркур-манёвра до закрытия окна.',24,actions(2),'ammo',{dashScale:.74,speedScale:1.08}),
  ],
 },
 'iron-foundry': {
  kind:2, weather:[calm('Отблеск печей',0xbe845b,1.04,.13),calm('Пылевой поток',0xb9865a,.92,.54),calm('Цикл охлаждения',0x839ba5,1.08,.14)],
  events:[
   event('iron-terminal','АВАРИЙНОЕ ОХЛАЖДЕНИЕ','Дойдите до сервисной точки и получите резерв охлаждения.',27,route(),'armor'),
   event('iron-scan','ПЕРЕХОД МЕХАНИЗМОВ','Пройдите заданную дистанцию до закрытия сервисного окна.',26,motion(48),'ammo',{speedScale:1.10}),
  ],
 },
 'frost-station': {
  kind:4, weather:[calm('Полярное утро',0xb4dae6,1.06,.10),calm('Снежный фронт',0xc7e1ef,.93,.72),calm('Северное сияние',0x7bdac2,1.08,.24)],
  events:[
   event('frost-gate','ПОЛЕВАЯ КАПСУЛА','Доберитесь до доступной капсулы тепла и восстановите запас.',27,route(),'health'),
   event('frost-maneuver','ПОЛЯРНЫЙ СЛЕД','Два различных паркур-манёвра завершат проверку.',26,actions(2),'armor',{dashScale:.80,gravityScale:.92}),
  ],
 },
 'orbital-rift': {
  kind:3, weather:[calm('Орбитальная тень',0x7f88be,.96,.08),calm('Плазменные частицы',0x9b8bea,1.04,.48),calm('Свет планеты',0x96a6df,1.10,.22)],
  events:[
   event('orbit-packet','ПАКЕТ ТЕЛЕМЕТРИИ','Подтвердите сигнал на доступной точке станции.',28,route(),'ammo'),
   event('orbit-dash','ОРБИТАЛЬНАЯ ТРАССА','Совершите два различных паркур-манёвра в окне связи.',26,actions(2),'armor',{dashScale:.82,gravityScale:.92}),
  ],
 },
};
export const WORLD_EVENT_PROFILES=Object.freeze(Object.fromEntries(Object.entries(profiles).map(([id,p])=>[id,Object.freeze({...p,weather:Object.freeze(p.weather),events:Object.freeze(p.events)})])));

const mix=(a,b,t)=>a+(b-a)*t;
const mixColor=(a,b,t)=> {
 const r=Math.round(mix(a>>16&255,b>>16&255,t)),g=Math.round(mix(a>>8&255,b>>8&255,t)),bl=Math.round(mix(a&255,b&255,t));
 return (r<<16)|(g<<8)|bl;
};
export function getWorldWeather(mapId,activeTime=0,seed=0) {
 const p=WORLD_EVENT_PROFILES[mapId];if(!p)return null;
 const time=Number.isFinite(activeTime)?Math.max(0,activeTime):0;
 const offset=(Number(seed)>>>0)%p.weather.length;
 const cycle=Math.floor(time/42),index=(offset+cycle)%p.weather.length,local=time%42;
 const current=p.weather[index],next=p.weather[(index+1)%p.weather.length];
 const x=Math.max(0,Math.min(1,(local-34)/8)),t=x*x*(3-2*x);
 return {label:current.label,next:next.label,seconds:Math.ceil(42-local),time,kind:p.kind,
  color:mixColor(current.color,next.color,t),light:mix(current.light,next.light,t),weather:mix(current.weather,next.weather,t)};
}
