import { parseEndlessSeed } from './endlessConfig.js';
import { createRaidPlan, parseRaidSeed, RAID_MAP_ID } from './raidConfig.js';
import { createExpeditionPlan, parseExpeditionSeed } from './expeditionConfig.js';
import { CAMPAIGN_CHAPTERS, getCampaignChapter } from './campaignConfigs.js';
import { WORKSHOP_ID } from '../world/workshopMap.js';
import { DEFAULT_MAP_ID, MAP_ORDER, resolveMapConfig, resolveMapId } from './mapConfigs.js';

// Mode configuration is independent of the renderer and save layer. Daily
// parameters only depend on an explicit UTC date and this versioned pool.
export const MODE_CONFIGS = Object.freeze({
  run: Object.freeze({ label: 'Прогон', title: 'ПРОГОН // РАЗЛОМ', description: 'Фазовые задачи, Сдвиг и эвакуация.', combat: true, campaignProgress: true }),
  tutorial: Object.freeze({ label: 'Обучение', title: 'ОБУЧЕНИЕ // ПРОТОКОЛ', description: 'Освойте базовые действия на исходном маршруте.', combat: true, campaignProgress: true }),
  practice: Object.freeze({ label: 'Тренировка', title: 'СВОБОДНАЯ ТРЕНИРОВКА', description: 'Исследуйте арену в своём темпе: без противников, урона и наград кампании.', combat: false, campaignProgress: false }),
  trial: Object.freeze({ label: 'На время', title: 'ФАЗОВЫЙ МАРШРУТ', description: 'Пройдите пять контрольных точек по порядку. Учитывается активное время, без противников.', combat: false, campaignProgress: false }),
  survival: Object.freeze({ label: 'Выживание', title: 'БЕСКОНЕЧНЫЙ ЦИКЛ', description: 'Переживайте волны до окончания попытки. Отдельный рекорд времени и очков.', combat: true, campaignProgress: false }),
  story: Object.freeze({ label: 'Кампания', title: 'ИСТОРИЯ // THE BREACH', description: 'Пять связанных глав, интерактивные брифинги, скрытые записи и финальная операция.', combat: true, campaignProgress: false }),
  'boss-rush': Object.freeze({ label: 'Боссы', title: 'АРЕНА // ЧЕТЫРЕ СТРАЖА', description: 'Четыре разных стража по одному, с короткой передышкой и восстановлением между раундами.', combat: true, campaignProgress: false }),
  endless: Object.freeze({ label: 'Натиск', title: 'НАТИСК // БЕЗ ПРЕДЕЛА', description: 'Составы волн меняются по коду натиска. Каждый пятый раунд — страж; между волнами выбирайте модуль и контур следующего испытания.', combat: true, campaignProgress: false }),
  expedition: Object.freeze({ label: 'Экспедиция', title: 'ЭКСПЕДИЦИЯ // РАЗВИЛКА', description: 'Seed маршрута определяет расстановку узлов, состав встреч и Стража. Выберите Архив или Резонанс прямо на арене и доберитесь до эвакуации.', combat: true, campaignProgress: false }),
  raid: Object.freeze({ label: 'Вылазка', title: 'ВЫЛАЗКА // НОЧНОЙ ГОРОД', description: 'Ищите ресурсные тайники и записи Архива. После минимальной загрузки можно покинуть город или продолжить поиск; всё переносимое сохраняется только при эвакуации.', combat: true, campaignProgress: false }),
  daily: Object.freeze({ label: 'Челлендж дня', title: 'ДНЕВНОЙ РАЗЛОМ', description: 'Общий сценарий, карта, сложность и seed на текущую дату UTC. Локальные результаты.', combat: true, campaignProgress: false }),
});
export const MODE_ORDER = Object.freeze(['run', 'tutorial', 'practice', 'trial', 'survival', 'daily', 'story', 'boss-rush', 'endless', 'expedition', 'raid']);
export const TRIAL_CHECKPOINT_COUNT = 5;
export const SURVIVAL_WAVE_SECONDS = 60;

// Variants reuse existing objectives and anomalies; they do not change the
// campaign's health, resources, phase gates or adversary behavior.
export const SCENARIO_CONFIGS = Object.freeze({
  classic: Object.freeze({ id: 'classic', name: 'Исходный вектор', description: 'Оригинальный маршрут с вариативностью фаз.', escalation: null, requiredAnomaly: null }),
  fragments: Object.freeze({ id: 'fragments', name: 'Рассеянный архив', description: 'Сбор осколков, затем приоритет Сдвига разреженной массы.', escalation: 'collect', requiredAnomaly: 'lowGravity' }),
  resonator: Object.freeze({ id: 'resonator', name: 'Резонансный контур', description: 'Стабилизация резонатора, затем приоритет кинетического Сдвига.', escalation: 'hold', requiredAnomaly: 'kineticSurge' }),
  supply: Object.freeze({ id: 'supply', name: 'Карман Архива', description: 'Сбор осколков, затем приоритет Сдвига снабжения.', escalation: 'collect', requiredAnomaly: 'supply' }),
});
export const SCENARIO_ORDER = Object.freeze(Object.keys(SCENARIO_CONFIGS));
const difficulties = Object.freeze(['easy', 'normal', 'hard']);
// Keep the initial pool stable when additional arenas are added in later versions.
const dayPool = Object.freeze(['null-grid', 'sky-foundry', 'sunken-relay'].filter((id) => MAP_ORDER.includes(id)));
const dailyScenarios = Object.freeze(['fragments', 'resonator', 'supply']);
const own = (record, key) => typeof key === 'string' && Object.hasOwn(record, key);

export function utcDate(date = new Date()) {
  const parsed = date instanceof Date ? date : (typeof date === 'string' ? new Date(date) : null);
  if (!parsed || !Number.isFinite(parsed.getTime())) throw new RangeError('Дата челленджа недействительна.');
  const key = parsed.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && date !== key)) {
    throw new RangeError('Дата челленджа недействительна.');
  }
  return key;
}

// FNV-1a, followed by Mulberry32. Both use integer operations for a stable
// sequence across runtimes and are intentionally not a security primitive.
export function modeSeed(value) {
  let result = 0x811c9dc5;
  for (const char of String(value)) result = Math.imul(result ^ char.codePointAt(0), 0x01000193) >>> 0;
  return result;
}
export function createModeRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function modeRandom(seed, stream) {
  return createModeRandom(modeSeed(`${Number(seed) >>> 0}:${stream}`));
}
function pick(values, random) {
  const value = Number(random());
  const index = Number.isFinite(value) ? Math.min(values.length - 1, Math.max(0, Math.floor(value * values.length))) : 0;
  return values[index];
}
function makeInfo(mode, { mapId, difficulty, dailyDate = null, seed = null, scenarioId = 'classic', chapter = null, expeditionPlan = null, raidPlan = null }) {
  const scenario = SCENARIO_CONFIGS[scenarioId];
  const resolved = resolveMapId(mapId);
  const custom = mode === 'practice' && resolved === WORKSHOP_ID;
  return Object.freeze({
    mode, ...MODE_CONFIGS[mode], mapId: resolved === WORKSHOP_ID && !custom ? DEFAULT_MAP_ID : resolved,
    difficulty: difficulties.includes(difficulty) ? difficulty : 'normal',
    dailyDate, seed, scenarioId, scenarioName: scenario.name, scenarioDescription: scenario.description,
    checkpointCount: custom ? resolveMapConfig(resolved).workshop.checkpointCount : mode === 'trial' ? TRIAL_CHECKPOINT_COUNT : 0,
    ...(custom ? { title:'КОНСТРУКТОР // ТЕСТ ТРАССЫ',description:'Пройдите контрольные точки и финиш. Результат не сохраняется.' } : {}),
    ...(raidPlan ? {raidPlan,raidSeed:seed,scenarioName:'Вылазка #'+seed,scenarioDescription:'Собрать ресурсы и выбрать выход. Потеря при неудаче.'} : {}),
    ...(expeditionPlan ? { expeditionPlan, expeditionSeed: seed, scenarioName: 'Маршрут #' + seed, scenarioDescription: 'Архив или Резонанс: выбор меняет задачи и эвакуацию.' } : {}),
    ...(chapter ? { chapterId: chapter.id, chapterTitle: chapter.title, chapterNumber: CAMPAIGN_CHAPTERS.indexOf(chapter) + 1, briefing: chapter.briefing } : {}),
  });
}

export function getDailyChallenge(date = new Date()) {
  const dailyDate = utcDate(date);
  const seed = modeSeed(`vector-null/daily/v1/${dailyDate}`);
  const random = modeRandom(seed, 'configuration');
  return makeInfo('daily', {
    dailyDate, seed,
    mapId: pick(dayPool.length ? dayPool : [DEFAULT_MAP_ID], random),
    difficulty: pick(difficulties, random),
    scenarioId: pick(dailyScenarios, random),
  });
}

export function createModeInfo({ mode = null, tutorial = false, mapId = DEFAULT_MAP_ID, difficulty = 'normal', dailyDate, scenarioId = 'classic', chapterId, expeditionSeed, raidSeed, endlessSeed } = {}, random = Math.random) {
  const selected = tutorial || mode === 'tutorial' ? 'tutorial' : own(MODE_CONFIGS, mode) ? mode : 'run';
  if (selected === 'daily') {
    // The menu always starts today's challenge; only a retry supplies a pinned UTC date.
    return getDailyChallenge(dailyDate ?? new Date());
  }
  if(selected==='raid'){
    const seed=parseRaidSeed(raidSeed,random);
    const map=resolveMapConfig(RAID_MAP_ID);
    return makeInfo(selected,{mapId:RAID_MAP_ID,difficulty,seed,raidPlan:createRaidPlan(seed,map)});
  }
  if (selected === 'expedition') {
    const seed=parseExpeditionSeed(expeditionSeed,random);
    const resolved=resolveMapId(mapId);
    const builtIn=MAP_ORDER.includes(resolved)?resolved:DEFAULT_MAP_ID;
    return makeInfo(selected,{mapId:builtIn,difficulty,seed,expeditionPlan:createExpeditionPlan(seed,builtIn)});
  }
  if (selected === 'endless') {
    const seed=parseEndlessSeed(endlessSeed,random);
    return makeInfo(selected,{mapId,difficulty,seed});
  }
  if (selected === 'story') {
    const chapter = getCampaignChapter(chapterId) ?? CAMPAIGN_CHAPTERS[0];
    return makeInfo(selected, { mapId: chapter.mapId, difficulty, scenarioId: chapter.scenarioId, chapter });
  }
  const variant = selected === 'run'
    ? scenarioId === 'random' ? pick(SCENARIO_ORDER, random) : own(SCENARIO_CONFIGS, scenarioId) ? scenarioId : 'classic'
    : 'classic';
  return makeInfo(selected, { mapId, difficulty, scenarioId: variant });
}

export function modeMetadata(info, { checkpointsCompleted = 0, wave = 0, roundsCompleted = 0, recordEligible = true } = {}) {
  const config = info ?? createModeInfo();
  return {
    mode: config.mode, modeLabel: config.label, modeTitle: config.title, scenarioId: config.scenarioId,
    scenarioName: config.scenarioName, dailyDate: config.dailyDate, seed: config.seed,
    mapId: config.mapId, difficulty: config.difficulty, checkpointsCompleted, checkpointCount: config.checkpointCount,
    wave, roundsCompleted, ...(config.raidPlan?{raidSeed:config.seed}:{}), ...(config.expeditionPlan ? {expeditionSeed:config.seed} : {}), ...(config.chapterId ? { chapterId: config.chapterId, chapterTitle: config.chapterTitle, chapterNumber: config.chapterNumber, briefing: config.briefing } : {}), campaignProgress: config.campaignProgress, recordEligible: Boolean(recordEligible),
  };
}
