import { normalizeModelCustomizations } from '../core/modelCustomizations.js';
import { normalizeArmory, getArmoryState } from '../core/armoryEconomy.js';
import { MAP_ORDER } from './mapConfigs.js';
import { normalizeClassLoadout } from './classConfigs.js';
import { normalizeCampaignProgress, getCampaignChapter } from './campaignConfigs.js';

export const PROGRESSION_CONFIG = Object.freeze({
  experienceScale: 260,
  maxLevel: 100,
  historyLimit: 40,
  dailyLimit: 60,
  recentRunIdLimit: 256,
  masterySelectionLimit: 3,
});

export const RUN_MODES = Object.freeze(['normal', 'trial', 'survival', 'daily', 'story', 'boss-rush', 'endless', 'expedition', 'raid']);
const safeNumber = (value, limit = Number.MAX_SAFE_INTEGER) => {
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : 0;
  return Number.isFinite(number) ? Math.min(limit, Math.max(0, number)) : 0;
};
const count = (value) => Math.floor(safeNumber(value));
const safeText = (value, max = 80) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const unique = (value) => Array.isArray(value) ? [...new Set(value.filter((entry) => typeof entry === 'string' && entry.length && entry.length <= 120))] : [];

export function levelFromExperience(experience) {
  const numericExperience = Number(experience);
  const safeExperience = Number.isFinite(numericExperience) ? Math.max(0, numericExperience) : 0;
  const level = 1 + Math.floor(Math.sqrt(safeExperience / PROGRESSION_CONFIG.experienceScale));
  return Math.min(PROGRESSION_CONFIG.maxLevel, level);
}

export function normalizeRunMode(mode) {
  if (mode == null || mode === '' || mode === 'run' || mode === 'tutorial') return 'normal';
  return RUN_MODES.includes(mode) ? mode : 'practice';
}

export function normalizeDailyKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function normalizeTimestamp(value) {
  if (typeof value !== 'string' || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function normalizeRunEntry(value = {}, modeHint) {
  const mode = normalizeRunMode(modeHint ?? value.mode);
  const dailyKey = mode === 'daily' ? normalizeDailyKey(value.dailyKey ?? value.dailyDate) : null;
  return {
    id: safeText(value.id ?? value.runId, 120) || null,
    mode, score: count(value.score), duration: safeNumber(value.duration ?? value.playTimeSeconds, 31_536_000),
    victory: value.victory === true, at: normalizeTimestamp(value.at ?? value.completedAt),
    xpEarned: mode === 'normal' ? count(value.xpEarned ?? value.xp ?? value.experience) : 0,
    mapId: safeText(value.mapId), difficulty: safeText(value.difficulty),
    dailyKey, dailyDate: dailyKey,
    seed: typeof value.seed === 'number' && Number.isFinite(value.seed) ? value.seed : safeText(value.seed, 120) || null,
    scenarioId: safeText(value.scenarioId), wave: count(value.wave),
    chapterId: mode === 'story' && getCampaignChapter(value.chapterId)?.id === value.chapterId ? value.chapterId : null,
    roundsCompleted: count(value.roundsCompleted),
    ...(mode==='raid'?{raidBanked:Math.min(100,count(value.raidBanked)),raidExtracted:value.raidExtracted===true,raidCachesCollected:Math.min(25,count(value.raidCachesCollected))}:{}),
    ...(mode==='expedition'?{expeditionBranch:['archive','resonance'].includes(value.expeditionBranch)?value.expeditionBranch:null,expeditionCompleted:Math.min(5,count(value.expeditionCompleted))}:{}),
    checkpointsCompleted: count(value.checkpointsCompleted), checkpointCount: count(value.checkpointCount),
  };
}

// A timed trial only qualifies after a positive-duration completion. Other
// modes use score first, then completion, then a smaller positive duration.
// A complete tie retains the existing record and timestamp.
export function isBetterRun(candidate, previous, mode = candidate?.mode) {
  if (!candidate || !RUN_MODES.includes(mode)) return false;
  if (mode === 'trial') {
    if (!candidate.victory || candidate.duration <= 0) return false;
    if (!previous?.victory || previous.duration <= 0) return true;
    if (candidate.duration !== previous.duration) return candidate.duration < previous.duration;
    return candidate.score > previous.score;
  }
  if (!previous) return true;
  if (['boss-rush','endless'].includes(mode) && candidate.roundsCompleted !== previous.roundsCompleted) return candidate.roundsCompleted > previous.roundsCompleted;
  if (candidate.score !== previous.score) return candidate.score > previous.score;
  if (candidate.victory !== previous.victory) return candidate.victory;
  if (candidate.duration > 0 && previous.duration <= 0) return true;
  if (candidate.duration > 0 && previous.duration > 0 && candidate.duration !== previous.duration) return candidate.duration < previous.duration;
  return false;
}

export const COSMETIC_CATALOG = Object.freeze([
  { id: 'theme-null', kind: 'theme', name: 'Нулевая решётка', color: '#64f4ff', accent: '#ff48c7', level: 1, description: 'Классическое оформление меню.' },
  { id: 'theme-amber', kind: 'theme', name: 'Янтарный контур', color: '#ffc36b', accent: '#ff875e', level: 2, description: 'Тёплый акцент оформления.' },
  { id: 'theme-magenta', kind: 'theme', name: 'Магента', color: '#ff70d3', accent: '#bc8cff', level: 3, description: 'Неоновый фиолетовый акцент.' },
  { id: 'theme-ice', kind: 'theme', name: 'Ледяной спектр', color: '#a8d7ff', accent: '#64f4ff', level: 5, description: 'Холодное контрастное оформление.' },
  { id: 'theme-rift', kind: 'theme', name: 'Орбитальный разлом', color: '#b8a7ff', accent: '#72e4f2', level: 4, description: 'Фиолетовый спектр RIFTWORLDS.' },
  { id: 'theme-verdant', kind: 'theme', name: 'Неоновый город', color: '#83ffc9', accent: '#6fcbfa', level: 6, description: 'Мятный неон ночного мегаполиса.' },
  { id: 'theme-phantom', kind: 'theme', name: 'Фантом', color: '#65f2ff', accent: '#7fa7e8', level: 2, description: 'Холодная броня мобильного оператора.' },
  { id: 'theme-bastion', kind: 'theme', name: 'Бастион', color: '#ffce82', accent: '#f0845b', level: 3, description: 'Янтарная керамическая броня.' },
  { id: 'theme-regen', kind: 'theme', name: 'Реген', color: '#83ffb9', accent: '#7dc5c6', level: 4, description: 'Мятный костюм восстановления.' },
  { id: 'reticle-vector', kind: 'reticle', name: 'Вектор', color: '#f5ffff', accent: '#64f4ff', level: 1, description: 'Стандартный цвет указателя.' },
  { id: 'crosshair-cyan', kind: 'reticle', name: 'Циан', color: '#64f4ff', accent: '#64f4ff', level: 1, description: 'Косметический цвет указателя.' },
  { id: 'crosshair-amber', kind: 'reticle', name: 'Янтарь', color: '#ffd36e', accent: '#ffd36e', level: 2, description: 'Косметический цвет указателя.' },
  { id: 'crosshair-magenta', kind: 'reticle', name: 'Магента', color: '#ff70d3', accent: '#ff70d3', level: 3, description: 'Косметический цвет указателя.' },
  { id: 'crosshair-white', kind: 'reticle', name: 'Белый', color: '#ffffff', accent: '#ffffff', level: 4, description: 'Косметический цвет указателя.' },
].map(Object.freeze));

const DEFAULT_LOADOUT = Object.freeze({ theme: 'theme-null', reticle: 'reticle-vector' });

export const MASTERY_CATALOG = Object.freeze([
  { id: 'cadet-mark', name: 'Кадет', description: 'Знак в профиле. Только оформление.', requirement: 'Открыт сразу', prerequisites: [], eligible: () => true },
  { id: 'journal-mark', name: 'Летописец', description: 'Знак за опыт прохождения. Только оформление.', requirement: '3 обычных прогона', prerequisites: ['cadet-mark'], eligible: ({ stats }) => stats.normal.runs >= 3 },
  { id: 'trail-mark', name: 'Путник', description: 'Знак разнообразия режимов. Только оформление.', requirement: 'Завершить испытание или выживание', prerequisites: ['journal-mark'], eligible: ({ stats }) => stats.trial.wins + stats.survival.wins >= 1 },
  { id: 'daily-mark', name: 'Ритм Нуля', description: 'Знак за ежедневные задания. Только оформление.', requirement: 'Записать результат в 3 разные даты', prerequisites: ['trail-mark'], eligible: ({ daily }) => daily.length >= 3 },
].map((node) => Object.freeze({ ...node, prerequisites: Object.freeze(node.prerequisites) })));

export function cosmeticUnlocks(profile = {}, level = levelFromExperience(profile.totalXp ?? profile.progression?.totalExperience)) {
  const existing = new Set([...unique(profile.unlocks?.cosmetics), ...unique(profile.progression?.unlockedCosmetics)]);
  for (const item of COSMETIC_CATALOG) if (level >= item.level) existing.add(item.id);
  // Retain already-earned legacy presentation assets. This is not a new mechanic.
  return [...existing];
}

function cosmeticsWithState(profile, level, loadout) {
  const unlocked = new Set(cosmeticUnlocks(profile, level));
  return COSMETIC_CATALOG.map((item) => ({
    ...item, requirement: item.level === 1 ? 'Открыт сразу' : `Уровень ${item.level}`,
    unlocked: unlocked.has(item.id), selected: loadout[item.kind] === item.id,
  }));
}

function masteryWithState(stats, daily, source) {
  // Unlock state is derived from persisted milestones, not from an arbitrary
  // requested selection or stale imported flag. Conditions are monotonic.
  const known = new Set();
  for (const node of MASTERY_CATALOG) {
    if (node.prerequisites.every((id) => known.has(id)) && node.eligible({ stats, daily })) known.add(node.id);
  }
  const unlocked = MASTERY_CATALOG.filter((node) => known.has(node.id)).map((node) => node.id);
  const selected = unique(source?.selected).filter((id) => known.has(id)).slice(0, PROGRESSION_CONFIG.masterySelectionLimit);
  return { unlocked, selected };
}

function masteriesWithState(mastery) {
  return MASTERY_CATALOG.map(({ eligible: _eligible, ...node }) => ({
    ...node, prerequisites: [...node.prerequisites], unlocked: mastery.unlocked.includes(node.id), selected: mastery.selected.includes(node.id),
  }));
}

function normalizeHistory(value) {
  const output = [], ids = new Set(), dates = new Set();
  for (const item of Array.isArray(value) ? value.slice(0, PROGRESSION_CONFIG.historyLimit * 4) : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = normalizeRunEntry(item);
    if (!RUN_MODES.includes(entry.mode) || entry.mode === 'daily' && !entry.dailyKey || entry.id && ids.has(entry.id)) continue;
    if (entry.mode === 'daily') {
      if (dates.has(entry.dailyKey)) continue;
      dates.add(entry.dailyKey);
    }
    if (entry.id) ids.add(entry.id);
    output.push(entry);
    if (output.length >= PROGRESSION_CONFIG.historyLimit) break;
  }
  return output;
}

function normalizeDailyResults(value) {
  const byDate = new Map();
  const items = Array.isArray(value) ? value.slice(0, PROGRESSION_CONFIG.dailyLimit * 4) : [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = normalizeRunEntry(item, 'daily');
    if (entry.dailyKey && isBetterRun(entry, byDate.get(entry.dailyKey), 'daily')) byDate.set(entry.dailyKey, entry);
  }
  return [...byDate.values()].sort((a, b) => b.dailyKey.localeCompare(a.dailyKey));
}

function normalizeModeStats(value, profile, personalBests, history) {
  return Object.fromEntries(RUN_MODES.map((mode) => {
    const row = mode === 'normal' ? {
      runs: profile.stats?.runs, wins: Math.max(count(profile.stats?.wins), count(profile.stats?.victories)),
      bestScore: Math.max(count(profile.bestScore), count(profile.stats?.bestScore)),
      totalDuration: profile.stats?.playTimeSeconds ?? profile.stats?.totalPlayTime,
    } : value?.[mode] ?? {};
    const runs = count(row.runs), wins = Math.min(runs, count(row.wins));
    const candidates = [...history.filter((entry) => entry.mode === mode), personalBests[mode]].filter(Boolean);
    const oldDuration = safeNumber(value?.[mode]?.bestDuration);
    const durations = candidates.filter((entry) => ['survival','endless'].includes(mode) || entry.victory).map((entry) => entry.duration).filter((duration) => duration > 0);
    if (oldDuration > 0) durations.push(oldDuration);
    const bestDuration = durations.length ? (['survival','endless'].includes(mode) ? Math.max(...durations) : Math.min(...durations)) : 0;
    return [mode, { runs, wins, bestScore: Math.max(count(row.bestScore), personalBests[mode]?.score ?? 0), totalDuration: safeNumber(row.totalDuration), bestDuration }];
  }));
}

/** Normalize additive profile data from legacy schemas and imported profiles. */
export function normalizeProgressionDetails(profile = {}) {
  const source = profile.progression ?? {};
  const level = levelFromExperience(profile.totalXp ?? source.totalExperience);
  const unlocked = new Set(cosmeticUnlocks(profile, level));
  const loadout = Object.fromEntries(Object.entries(DEFAULT_LOADOUT).map(([kind, fallback]) => {
    const selection = source.loadout?.[kind];
    return [kind, COSMETIC_CATALOG.some((item) => item.id === selection && item.kind === kind && unlocked.has(selection)) ? selection : fallback];
  }));
  const runHistory = normalizeHistory(source.runHistory);
  const allDaily = normalizeDailyResults(source.dailyResults);
  // If a previous save retained an old daily result only in recent history, recover it.
  for (const item of runHistory.filter((entry) => entry.mode === 'daily')) {
    const index = allDaily.findIndex((entry) => entry.dailyKey === item.dailyKey);
    if (index < 0) allDaily.push(item);
    else if (isBetterRun(item, allDaily[index], 'daily')) allDaily[index] = item;
  }
  allDaily.sort((a, b) => b.dailyKey.localeCompare(a.dailyKey));
  const dailyResults = allDaily.slice(0, PROGRESSION_CONFIG.dailyLimit);
  const discarded = allDaily.slice(PROGRESSION_CONFIG.dailyLimit).map((entry) => entry.dailyKey);
  const dailyCutoff = [normalizeDailyKey(source.dailyCutoff), ...discarded].filter(Boolean).sort().at(-1) ?? null;
  const personalBests = Object.fromEntries(RUN_MODES.map((mode) => {
    const value = source.personalBests?.[mode];
    const entry = value && typeof value === 'object' && !Array.isArray(value) ? normalizeRunEntry(value, mode) : null;
    return [mode, entry && (mode !== 'daily' || entry.dailyKey) && isBetterRun(entry, null, mode) ? entry : null];
  }));
  const legacyBest = Math.max(count(profile.bestScore), count(profile.stats?.bestScore));
  if (legacyBest > (personalBests.normal?.score ?? 0)) personalBests.normal = normalizeRunEntry({ score: legacyBest }, 'normal');
  for (const candidate of [...runHistory, ...dailyResults]) {
    if (isBetterRun(candidate, personalBests[candidate.mode], candidate.mode)) personalBests[candidate.mode] = candidate;
  }
  const mapBests = Object.fromEntries(MAP_ORDER.map(id => [id, Object.fromEntries(RUN_MODES.map(mode => {
    const row=source.mapBests?.[id]?.[mode];
    const entry=row && typeof row==='object' && !Array.isArray(row) ? normalizeRunEntry(row,mode) : null;
    return [mode,entry?.mapId===id && (mode!=='daily'||entry.dailyKey) && isBetterRun(entry,null,mode) ? entry : null];
  }))]));
  for(const candidate of [...runHistory,...dailyResults,...Object.values(personalBests)].filter(Boolean)){
    if(Object.hasOwn(mapBests,candidate.mapId) && isBetterRun(candidate,mapBests[candidate.mapId][candidate.mode],candidate.mode))mapBests[candidate.mapId][candidate.mode]=candidate;
  }
  const modeStats = normalizeModeStats(source.modeStats, profile, personalBests, runHistory);
  const mastery = masteryWithState(modeStats, dailyResults, source.mastery);
  const seenRunIds = [...new Set([...unique(source.seenRunIds), ...runHistory.map((entry) => entry.id).filter(Boolean)])].slice(0, PROGRESSION_CONFIG.recentRunIdLimit);
  return { modelCustomizations:normalizeModelCustomizations(source.modelCustomizations), armory:normalizeArmory(source.armory), loadout, mastery, runHistory, personalBests, mapBests, dailyResults, modeStats, seenRunIds, dailyCutoff, campaignCompleted: normalizeCampaignProgress(source.campaignCompleted), classLoadout: normalizeClassLoadout(source.classLoadout,level) };
}

export function getCosmeticCatalog(profile = {}) {
  const details = normalizeProgressionDetails(profile);
  return cosmeticsWithState(profile, levelFromExperience(profile.totalXp ?? profile.progression?.totalExperience), details.loadout);
}

export function getMasteryCatalog(profile = {}) {
  return masteriesWithState(normalizeProgressionDetails(profile).mastery);
}

export function getProgressionView(profile = {}) {
  const details = normalizeProgressionDetails(profile);
  const totalXp = count(profile.totalXp ?? profile.progression?.totalExperience);
  const level = levelFromExperience(totalXp);
  const previous = (level - 1) ** 2 * PROGRESSION_CONFIG.experienceScale;
  const nextLevelExperience = level < PROGRESSION_CONFIG.maxLevel ? level ** 2 * PROGRESSION_CONFIG.experienceScale : null;
  const levelProgress = nextLevelExperience === null ? 100 : Math.min(100, Math.max(0, (totalXp - previous) / (nextLevelExperience - previous) * 100));
  return {
    level, totalXp, nextLevelExperience, experienceToNext: nextLevelExperience === null ? 0 : Math.max(0, nextLevelExperience - totalXp),
    levelProgress, armory:getArmoryState(profile), loadout: details.loadout, mastery: details.mastery,
    runHistory: details.runHistory, personalBests: details.personalBests, mapBests: details.mapBests, dailyResults: details.dailyResults,
    modeStats: details.modeStats, campaignCompleted: details.campaignCompleted, classLoadout: details.classLoadout, cosmetics: cosmeticsWithState(profile, level, details.loadout), masteryCatalog: masteriesWithState(details.mastery),
  };
}
