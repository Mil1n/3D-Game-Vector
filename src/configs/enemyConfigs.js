const deepFreeze = (value) => {
  Object.freeze(value);
  Object.values(value).forEach((child) => {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) deepFreeze(child);
  });
  return value;
};

const CLASSIC = {
  trooper: {
    id: 'trooper',
    name: 'Контурный стрелок',
    role: 'ranged',
    description: 'Держит среднюю дистанцию и атакует короткими очередями.',
    health: 72,
    maxHealth: 72,
    shield: 0,
    speed: 4.1,
    acceleration: 12,
    turnSpeed: 6,
    radius: 0.42,
    height: 1.7,
    sightRange: 34,
    hearingRange: 18,
    fieldOfView: 115,
    perception: { distance: 34, fov: 115, memory: 4.5 },
    memoryDuration: 4.5,
    preferredRange: 18,
    retreatRange: 7,
    attackRange: 30,
    damage: 9,
    attackCooldown: 0.72,
    burstCount: 3,
    burstInterval: 0.12,
    telegraphTime: 0.2,
    accuracy: 0.72,
    projectileSpeed: 48,
    staggerThreshold: 26,
    spawnCost: 2,
    score: 100,
    experience: 18,
    color: '#ffad45',
  },
  hunter: {
    id: 'hunter',
    name: 'Фазовый охотник',
    role: 'flanker',
    description: 'Обходит игрока, быстро сближается и телеграфирует удар парными клинками.',
    health: 118,
    maxHealth: 118,
    shield: 20,
    speed: 5.8,
    acceleration: 18,
    turnSpeed: 8,
    radius: 0.5,
    height: 1.45,
    sightRange: 38,
    hearingRange: 24,
    fieldOfView: 145,
    perception: { distance: 38, fov: 145, memory: 7 },
    memoryDuration: 7,
    preferredRange: 7,
    retreatRange: 2.2,
    attackRange: 13,
    damage: 24,
    attackCooldown: 1.8,
    burstCount: 1,
    burstInterval: 0,
    telegraphTime: 0.62,
    accuracy: 0.9,
    projectileSpeed: 0,
    staggerThreshold: 42,
    spawnCost: 4,
    score: 260,
    experience: 42,
    color: '#ca69ff',
  },
  warden: {
    id: 'warden',
    name: 'Страж Разлома',
    role: 'elite',
    description: 'Многофазовый хранитель со щитом, веером энергетических сфер и опасными зонами.',
    health: 920,
    maxHealth: 920,
    shield: 280,
    speed: 3.65,
    acceleration: 10,
    turnSpeed: 4.2,
    radius: 0.9,
    height: 2.8,
    sightRange: 52,
    hearingRange: 44,
    fieldOfView: 170,
    perception: { distance: 52, fov: 170, memory: 12 },
    memoryDuration: 12,
    preferredRange: 16,
    retreatRange: 6,
    attackRange: 44,
    damage: 30,
    attackCooldown: 2.2,
    burstCount: 5,
    burstInterval: 0.14,
    telegraphTime: 0.85,
    accuracy: 0.82,
    projectileSpeed: 36,
    hazardRadius: 5.5,
    hazardDamage: 18,
    hazardDuration: 4.5,
    phaseThresholds: [0.66, 0.33],
    staggerThreshold: 110,
    spawnCost: 18,
    score: 3000,
    experience: 400,
    color: '#f34c8f',
  },
};

// Fictional game archetypes share the established rig/animation contracts, while
// appearance, timing, phase sequence and feedback remain variant-specific.
const variant=(base,id,fields)=>({...CLASSIC[base],...fields,id,archetype:base,maxHealth:fields.health});
const elite=(id,fields)=>variant('warden',id,fields);
export const ENEMY_CONFIGS=deepFreeze({
  ...CLASSIC,
  sentinel:variant('trooper','sentinel',{
    name:'Зеркальный дозор',description:'Бронированный робот с щитом; заметно заряжает одиночный фазовый импульс.',
    role:'ranged',health:132,shield:65,speed:3.1,preferredRange:15,
    damage:14,accuracy:.8,spawnCost:3,score:190,experience:28,color:'#56e1d5',
    rift:{burst:1,windup:.64,rest:1.75,visual:'sentinel'},
    breach:{recharge:28,charges:2,windup:1.35,rest:7},
  }),
  skitter:variant('hunter','skitter',{
    name:'Искровой скиталец',description:'Лёгкий прыгучий мех; после короткой телеграфируемой атаки отступает.',
    health:76,shield:0,speed:7.1,acceleration:21,damage:16,spawnCost:3,score:180,
    radius:.43,experience:30,color:'#f9e454',rift:{windup:.27,rest:.68,visual:'skitter'},
  }),
  relay:variant('trooper','relay',{
    name:'Мех-ретранслятор',description:'Поддерживает соседние щиты короткими, прерываемыми зарядами.',
    role:'support',health:88,shield:18,speed:3.75,damage:5,spawnCost:3,score:210,experience:32,color:'#72ffc2',
    rift:{burst:1,windup:.50,rest:2.1,visual:'relay'}, evolution:{ability:'repair',windup:1.0,range:9,rest:7,charges:3},
  }),
  'prism-scout':variant('hunter','prism-scout',{
    name:'Призматический разведчик',description:'Быстрый сканер; сообщает только увиденные позиции ближайшим роботам.',
    role:'scout',health:60,shield:0,speed:6.5,damage:12,spawnCost:2,score:140,experience:23,color:'#72bdff',
    rift:{windup:.46,rest:1.05,visual:'prism'}, evolution:{ability:'signal',windup:.72,range:14,rest:5,charges:5},
  }),
  bulwark:variant('trooper','bulwark',{
    name:'Призматический бастион',description:'Создаёт временную видимую оболочку для соседних дронов; сам остаётся уязвим.',
    role:'guardian',health:145,shield:42,speed:2.9,damage:10,spawnCost:4,score:260,experience:40,color:'#ffca76',
    rift:{burst:1,windup:.80,rest:1.9,visual:'bulwark'}, evolution:{ability:'ward',windup:1.1,range:8,rest:8,charges:3},
  }),
  'night-overseer':elite('night-overseer',{
    name:'Ночной Архонт',description:'Неоновый страж мегаполиса; меняет ритм сфер и фазовых зон.',
    health:1050,shield:310,damage:27,spawnCost:19,score:3350,color:'#40e5ff',
    rift:{visual:'night',pattern:['orbVolley','orbVolley','hazard'],windup:.55,hazardWindup:1.05,rest:1.35,count:[5,6,7],radius:[3.0,3.3,3.7],hazardDuration:3.4,hazardColor:'#409fff'},
  }),
  'foundry-titan':elite('foundry-titan',{
    name:'Литейный Титан',description:'Тяжёлый реакторный хранитель; широкие медленные импульсы и горячие зоны.',
    health:1260,shield:360,speed:2.9,damage:32,spawnCost:20,score:3800,color:'#ff8a36',
    rift:{visual:'foundry',pattern:['hazard','orbVolley','hazard'],windup:.88,hazardWindup:1.3,rest:1.9,count:[4,5,6],radius:[3.8,4.2,4.6],hazardDuration:4.1,hazardColor:'#ffb13c'},
  }),
  'frost-archon':elite('frost-archon',{
    name:'Криоархонт',description:'Кристаллический хранитель; дольше удерживает ледяные поля и телеграфирует их холодным светом.',
    health:1120,shield:390,damage:24,spawnCost:19,score:3500,color:'#9af6ff',
    rift:{visual:'frost',pattern:['orbVolley','hazard','hazard'],windup:.7,hazardWindup:1.4,rest:1.6,count:[5,5,7],radius:[3.5,3.8,4.1],hazardDuration:5.0,hazardColor:'#8ae5ff'},
  }),
  'orbital-leviathan':elite('orbital-leviathan',{
    name:'Орбитальный Левиафан',description:'Кольцевой фазовый мех; частые узкие импульсы и пульсирующие гравитационные поля.',
    health:1170,shield:300,speed:3.85,damage:28,spawnCost:20,score:3750,color:'#b9a2ff',
    rift:{visual:'orbital',pattern:['orbVolley','hazard','orbVolley','orbVolley'],windup:.45,hazardWindup:.88,rest:1.12,count:[6,7,8],radius:[2.8,3.2,3.5],hazardDuration:3.1,hazardColor:'#bb8bff'},
  }),
});
// Expedition stages are intentionally separate from the classic attack tables.
// Pulse warnings lock to a visible deck; a break opens a counterplay window.
export const EXPEDITION_BOSS_STAGES=deepFreeze({
  warden:[['orbVolley'],['hazard','orbVolley'],['breach','orbVolley','hazard']],
  'night-overseer':[['orbVolley','orbVolley'],['hazard','orbVolley'],['breach','orbVolley','orbVolley']],
  'foundry-titan':[['hazard','orbVolley'],['breach','hazard'],['hazard','breach','orbVolley']],
  'frost-archon':[['orbVolley','hazard'],['hazard','breach'],['breach','hazard','hazard']],
  'orbital-leviathan':[['orbVolley','orbVolley'],['orbVolley','breach'],['breach','orbVolley','hazard','orbVolley']],
});
// THE BREACH uses fixed, fictional phase-field layouts: every damaging
// surface is previewed before arming and its pattern never follows the player.
// A single cast has one shared damage cadence, even if its regions overlap.
export const BREACH_BOSS_SIGNATURES=deepFreeze({
  warden:{
    name:'Разлом ядра',hint:'Покиньте светящийся круг или прервите заряд',pattern:'single',shape:'disk',
    radius:3.4,windup:1.8,recovery:2.1,duration:1.6,damage:16,interrupt:85,color:'#f34c8f',
    stages:[['orbVolley','signature'],['hazard','signature','orbVolley'],['signature','orbVolley','hazard']],
  },
  'night-overseer':{
    name:'Двойное эхо',hint:'Между двумя областями остаётся свободный проход',pattern:'split',shape:'disk',
    radius:2.5,windup:1.85,recovery:2.2,duration:1.55,damage:15,interrupt:75,color:'#40e5ff',
    stages:[['orbVolley','signature'],['signature','orbVolley','hazard'],['signature','orbVolley','signature','hazard']],
  },
  'foundry-titan':{
    name:'Кольцо горна',hint:'Центр и пространство за внешним кольцом безопасны',pattern:'single',shape:'annulus',
    radius:6,windup:2.1,recovery:2.6,duration:1.8,damage:18,interrupt:105,color:'#ff8a36',
    stages:[['hazard','signature'],['signature','hazard','orbVolley'],['signature','hazard','signature','orbVolley']],
  },
  'frost-archon':{
    name:'Ледяное созвездие',hint:'Не наступайте в отмеченные кристаллические области',pattern:'triad',shape:'disk',
    radius:2.35,windup:2.15,recovery:2.35,duration:2.25,damage:14,interrupt:90,color:'#9af6ff',
    stages:[['orbVolley','signature'],['signature','hazard','orbVolley'],['signature','hazard','signature']],
  },
  'orbital-leviathan':{
    name:'Орбитальный контур',hint:'Кольцо возникает вокруг хранителя; уходите за внешний край',pattern:'orbital',shape:'annulus',
    radius:7,windup:1.95,recovery:2.15,duration:1.6,damage:16,interrupt:85,color:'#b9a2ff',
    stages:[['orbVolley','signature'],['signature','orbVolley','hazard'],['orbVolley','signature','signature','hazard']],
  },
});
export const BREACH_SIGNATURES_BY_PHASE=deepFreeze(Object.fromEntries(
  Object.entries(BREACH_BOSS_SIGNATURES).map(([id,signature])=>[id,signature.stages]),
));

export const BOSS_FOR_MAP=deepFreeze({
  'night-district':'night-overseer','iron-foundry':'foundry-titan','frost-station':'frost-archon','orbital-rift':'orbital-leviathan',
});
export const enemyArchetype=type=>ENEMY_CONFIGS[type]?.archetype ?? type;
export const isEliteEnemy=type=>enemyArchetype(type)==='warden';
export default ENEMY_CONFIGS;
