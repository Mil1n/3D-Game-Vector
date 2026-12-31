// Local, optional class loadouts. Points are derived from canonical profile
// level at match start, never saved as spendable currency. Respec is menu-only.
export const CLASS_ORDER = Object.freeze(['runner', 'sentinel', 'medic']);
export const CLASS_DEFINITIONS = Object.freeze({
  runner: Object.freeze({id:'runner', name:'Фантом', role:'Мобильность', color:'#65f2ff',
    description:'Быстрее в движении, контролирует инерцию.',
    passive:'Спринт +8%, манёвренность в воздухе +18%.',
    ability:'Импульс', abilityDescription:'Ускорение движения на 22% на 3 сек.',
    cooldown:14, duration:3}),
  sentinel: Object.freeze({id:'sentinel', name:'Бастион', role:'Защита', color:'#ffce82',
    description:'Гасит повреждения искусственным щитом.',
    passive:'Броня поглощает на 8 п.п. больше обычного урона.',
    ability:'Энергощит', abilityDescription:'Восстановить 30 брони и усилить её поглощение на 4 сек.',
    cooldown:20, duration:4}),
  medic: Object.freeze({id:'medic', name:'Реген', role:'Восстановление', color:'#83ffb9',
    description:'Полевой специалист по восстановлению.',
    passive:'Обычное лечение эффективнее на 15%.',
    ability:'Регенерация', abilityDescription:'Постепенно восстановить до 30 здоровья за 5 сек.',
    cooldown:22, duration:5}),
});
const skill = (id,classId,name,description,level,requires=null) => Object.freeze({id,classId,name,description,level,requires,cost:1});
export const CLASS_SKILLS = Object.freeze([
  skill('runner-flow','runner','Поток','Спринт ещё на 6% быстрее.',2),
  skill('runner-recharge','runner','Быстрая зарядка','Заряд импульса на 20% быстрее.',2),
  skill('runner-overflow','runner','Разгон','Импульс длится ещё на 2 секунды.',4,'runner-flow'),
  skill('runner-gyro','runner','Гироскоп','Управление в воздухе ещё на 15 п.п. эффективнее.',6,'runner-flow'),
  skill('runner-dash','runner','Короткий цикл','Рывок перезаряжается на 15% быстрее.',8,'runner-recharge'),
  skill('runner-surge','runner','Сверхпоток','Активный импульс даёт ускорение +30% вместо +22%.',12,'runner-overflow'),
  skill('sentinel-plating','sentinel','Панцирь','Начальная броня +15.',2),
  skill('sentinel-recharge','sentinel','Конденсатор','Заряд энергощита на 20% быстрее.',2),
  skill('sentinel-reserve','sentinel','Резерв','Энергощит восстанавливает ещё 15 брони.',4,'sentinel-plating'),
  skill('sentinel-fortress','sentinel','Крепость','Максимальный запас брони и начальная броня +15.',6,'sentinel-plating'),
  skill('sentinel-field','sentinel','Устойчивое поле','Энергощит работает ещё 2 секунды.',8,'sentinel-recharge'),
  skill('sentinel-lattice','sentinel','Решётка','Пассивное поглощение бронёй ещё на 5 п.п. больше.',12,'sentinel-reserve'),
  skill('medic-supplies','medic','Точный синтез','Обычное лечение ещё эффективнее (+10 п.п.).',2),
  skill('medic-recharge','medic','Биокатализатор','Заряд регенерации на 20% быстрее.',2),
  skill('medic-renewal','medic','Вторая волна','Регенерация восстанавливает ещё 15 здоровья.',4,'medic-supplies'),
  skill('medic-vitality','medic','Ресурс','Максимальное и начальное здоровье +15.',6,'medic-supplies'),
  skill('medic-catalyst','medic','Цикл синтеза','Дополнительно сокращает перезарядку способности на 10% от текущей.',8,'medic-recharge'),
  skill('medic-resilience','medic','Живучесть','Обычное лечение дополнительно эффективнее на 15 п.п.',12,'medic-renewal'),
]);
export const DEFAULT_CLASS_LOADOUT = Object.freeze({classId:'runner',skillIds:Object.freeze([])});

export function classSkillBudget(level=1) {
  const numeric = Number(level);
  if (!Number.isFinite(numeric)) return 0;
  return numeric>=12?4:numeric>=6?3:numeric>=4?2:numeric>=2?1:0;
}

export function normalizeClassLoadout(loadout={}, level=1) {
  const classId = CLASS_ORDER.includes(loadout?.classId) ? loadout.classId : DEFAULT_CLASS_LOADOUT.classId;
  // Canonical definition order admits prerequisites before successors, with
  // duplicates, foreign skills and over-budget/locked skills ignored.
  const budget = classSkillBudget(level);
  const requested = new Set(Array.isArray(loadout?.skillIds) ? loadout.skillIds.slice(0,32) : []);
  const skillIds = [];
  for (const entry of CLASS_SKILLS) {
    if (skillIds.length >= budget) break;
    if (entry.classId !== classId || !requested.has(entry.id) || Number(level) < entry.level) continue;
    if (entry.requires && !skillIds.includes(entry.requires)) continue;
    skillIds.push(entry.id);
  }
  return {classId, skillIds};
}

export function canUseClassLoadout(modeInfo={}, mapConfig={}) {
  return ['story','expedition','raid'].includes(modeInfo?.mode) || (modeInfo?.mode === 'practice' && Boolean(mapConfig?.rift || mapConfig?.custom));
}
