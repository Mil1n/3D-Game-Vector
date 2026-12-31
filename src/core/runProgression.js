import { settleArmoryRun } from './armoryEconomy.js';
import { advanceCampaignProgress, isCampaignChapterUnlocked, getCampaignChapter } from '../configs/campaignConfigs.js';
import {
  PROGRESSION_CONFIG, RUN_MODES, cosmeticUnlocks, isBetterRun, levelFromExperience,
  normalizeDailyKey, normalizeProgressionDetails, normalizeRunEntry, normalizeRunMode,
} from '../configs/progressionConfig.js';

const clone = (value) => JSON.parse(JSON.stringify(value ?? {}));
const amount = (value) => {
  const number = typeof value === 'string' || typeof value === 'number' ? Number(value) : 0;
  return Number.isFinite(number) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, number)) : 0;
};
const int = (value) => Math.floor(amount(value));
const sum = (a, b) => amount(amount(a) + amount(b));

// Keep the original in-game achievement catalog compatible. Additional
// entries track only completion, mode variety and the local journal.
export const ACHIEVEMENTS = Object.freeze([
  { id: 'first_contact', name: 'ПЕРВЫЙ КОНТАКТ', description: 'Уничтожить первого противника.', normalOnly: true, test: ({ lifetime }) => lifetime.kills >= 1 },
  { id: 'precision_loop', name: 'ТОЧНАЯ ПЕТЛЯ', description: 'Сделать 8 попаданий в голову за один прогон.', normalOnly: true, test: ({ run }) => run.headshots >= 8 },
  { id: 'warden_down', name: 'СЛОМАННЫЙ СТРАЖ', description: 'Победить Стража Разлома.', normalOnly: true, test: ({ victory }) => victory },
  { id: 'clean_extraction', name: 'ЧИСТАЯ ЭВАКУАЦИЯ', description: 'Победить, получив не более 75 единиц урона.', normalOnly: true, test: ({ victory, run }) => victory && run.damageTaken <= 75 },
  { id: 'adaptive', name: 'АДАПТИВНЫЙ ВЕКТОР', description: 'Завершить прогон минимум с тремя улучшениями.', normalOnly: true, test: ({ run }) => run.upgrades.length >= 3 },
  { id: 'velocity', name: 'СКОРОСТЬ НУЛЯ', description: 'Эвакуироваться быстрее чем за 6 минут.', normalOnly: true, test: ({ victory, run }) => victory && run.duration > 0 && run.duration < 360 },
  { id: 'journal_started', name: 'ПЕРВАЯ ЗАПИСЬ', description: 'Сохранить первый результат в журнале прогонов.', test: ({ progression }) => progression.runHistory.length >= 1 },
  { id: 'journal_five', name: 'ЛЕТОПИСЬ НУЛЯ', description: 'Записать пять результатов в локальном журнале.', test: ({ progression }) => RUN_MODES.reduce((n, mode) => n + progression.modeStats[mode].runs, 0) >= 5 },
  { id: 'trial_complete', name: 'МАРШРУТ ЗАВЕРШЁН', description: 'Завершить испытание на время.', test: ({ progression }) => progression.personalBests.trial?.victory === true },
  { id: 'mode_explorer', name: 'ИССЛЕДОВАТЕЛЬ РЕЖИМОВ', description: 'Записать результаты в трёх разных режимах.', test: ({ progression }) => RUN_MODES.filter((mode) => progression.modeStats[mode].runs > 0).length >= 3 },
  { id: 'daily_record', name: 'ПЕРВЫЙ ДЕНЬ', description: 'Записать результат ежедневного задания.', test: ({ progression }) => progression.dailyResults.length >= 1 },
  { id: 'expedition_first', name: 'ЗА ГОРИЗОНТОМ', description: 'Успешно завершить первую экспедицию.', test: ({ progression }) => progression.modeStats.expedition?.wins >= 1 },
  { id: 'expedition_veteran', name: 'КАРТОГРАФ', description: 'Успешно завершить пять экспедиций.', test: ({ progression }) => progression.modeStats.expedition?.wins >= 5 },
  { id: 'raid_first', name: 'ВОЗВРАЩЕНИЕ', description: 'Успешно эвакуироваться из городского рейда.', test: ({ progression }) => progression.armory?.raidInventory?.extractions >= 1 },
  { id: 'raid_research', name: 'АРХИВАРИУС', description: 'Вывезти 50 единиц ресурсов из рейдов.', test: ({ progression }) => progression.armory?.raidInventory?.banked >= 50 },
  { id: 'daily_rhythm', name: 'РИТМ НУЛЯ', description: 'Записать результаты в три разные даты.', test: ({ progression }) => progression.dailyResults.length >= 3 },
].map(Object.freeze));

function normalizedAchievements(value) {
  const seen = new Set(), output = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const item = typeof entry === 'string' ? { id: entry } : entry;
    if (!item || typeof item.id !== 'string' || !item.id.length || item.id.length > 120 || seen.has(item.id)) continue;
    seen.add(item.id);
    // Never persist evaluator functions or unbounded imported metadata.
    output.push({ id: item.id, ...(typeof item.name === 'string' ? { name: item.name.slice(0, 120) } : {}),
      ...(typeof item.description === 'string' ? { description: item.description.slice(0, 300) } : {}),
      ...(typeof item.unlockedAt === 'string' ? { unlockedAt: item.unlockedAt.slice(0, 40) } : {}) });
    if (output.length >= 512) break;
  }
  return output;
}

export function getAchievementCatalog(profile = {}) {
  const unlocked = new Set(normalizedAchievements(profile.achievements ?? profile.progression?.achievements).map(({ id }) => id));
  return ACHIEVEMENTS.map(({ normalOnly: _normalOnly, test: _test, ...item }) => ({ ...item, unlocked: unlocked.has(item.id) }));
}

function increaseStats(previous = {}, run, stats) {
  const wins = sum(Math.max(int(previous.wins), int(previous.victories)), Number(run.victory));
  const duration = sum(previous.playTimeSeconds ?? previous.totalPlayTime, run.duration);
  return {
    ...previous,
    runs: sum(previous.runs, 1), wins, victories: wins, defeats: sum(previous.defeats, Number(!run.victory)),
    kills: sum(previous.kills, int(stats.kills)), deaths: sum(previous.deaths, int(stats.deaths)),
    headshots: sum(previous.headshots, int(stats.headshots)), shotsFired: sum(previous.shotsFired, int(stats.shotsFired)),
    shotsHit: sum(previous.shotsHit, int(stats.shotsHit)), damageTaken: sum(previous.damageTaken, stats.damageTaken),
    bestCombo: Math.max(int(previous.bestCombo), int(stats.bestCombo)),
    totalScore: sum(previous.totalScore, run.score), bestScore: Math.max(int(previous.bestScore), run.score),
    playTimeSeconds: duration, totalPlayTime: duration,
  };
}

function addAchievements(profile, progression, run, stats, now) {
  const previous = normalizedAchievements(profile.achievements ?? profile.progression?.achievements);
  const known = new Set(previous.map((item) => item.id));
  const unlocked = [];
  const context = {
    victory: run.victory, lifetime: profile.stats ?? {}, progression,
    run: { ...run, headshots: int(stats.headshots), damageTaken: amount(stats.damageTaken), upgrades: Array.isArray(stats.upgrades) ? stats.upgrades : [] },
  };
  for (const definition of ACHIEVEMENTS) {
    if (known.has(definition.id) || definition.normalOnly && run.mode !== 'normal' || !definition.test(context)) continue;
    const { test: _test, normalOnly: _normalOnly, ...metadata } = definition;
    known.add(definition.id);
    unlocked.push({ ...metadata, unlockedAt: now });
  }
  if (run.mode === 'normal') {
    for (const item of normalizedAchievements(stats.achievements)) {
      if (known.has(item.id)) continue;
      known.add(item.id);
      unlocked.push(item);
    }
  }
  return { entries: [...previous, ...unlocked].slice(0, 512), unlocked };
}

/**
 * One mutation for every completed result, independent of persistence or UI.
 * Normal mode retains canonical campaign statistics. Trial/survival/daily
 * have their own journal and records. Practice is excluded entirely.
 */
export function applyRunProgression(current, result = {}, { now = new Date().toISOString(), modeInfo = {} } = {}) {
  let profile = clone(current);
  const mode = normalizeRunMode(modeInfo.mode ?? result.mode);
  const dailyKey = normalizeDailyKey(modeInfo.dailyDate ?? modeInfo.dailyKey ?? result.dailyKey ?? result.dailyDate);
  const run = normalizeRunEntry({
    ...result, mode, dailyKey, id: modeInfo.runId ?? result.runId ?? result.id,
    chapterId: modeInfo.chapterId ?? result.chapterId, roundsCompleted: result.roundsCompleted,
    mapId: modeInfo.mapId ?? result.mapId, difficulty: modeInfo.difficulty ?? result.difficulty,
    scenarioId: modeInfo.scenarioId ?? result.scenarioId, seed: modeInfo.seed ?? result.seed,
    at: now, xpEarned: result.xp ?? result.experience ?? result.xpEarned ?? 0,
  }, mode);
  const details = normalizeProgressionDetails(profile);
  const resultEnvelope = { profile, mode, summary: { ...run, xpEarned: 0 }, newBest: false, unlocked: [], accepted: false, duplicate: false, xpAwarded: 0, coinsAwarded:0, contractsAwarded:[] };
  const rejected = (extra = {}) => ({ ...resultEnvelope, ...extra, profile:settleArmoryRun(profile,result,modeInfo,{accepted:false,now}).profile });
  if (result.recordEligible === false || modeInfo.recordEligible === false || mode === 'practice' || mode === 'daily' && !run.dailyKey || mode === 'trial' && run.victory && run.duration <= 0) return rejected();
  if (mode === 'story' && (!run.chapterId || !isCampaignChapterUnlocked(run.chapterId, details.campaignCompleted) || getCampaignChapter(run.chapterId)?.mapId !== run.mapId)) return rejected();
  if (run.id && details.seenRunIds.includes(run.id)) return rejected({duplicate:true});

  const existingDaily = mode === 'daily' ? details.dailyResults.find((entry) => entry.dailyKey === run.dailyKey) : null;
  // Dates discarded because of the rolling storage bound cannot re-enter as
  // new results, even if a stale browser or a manipulated clock replays them.
  if (mode === 'daily' && !existingDaily && details.dailyCutoff && run.dailyKey <= details.dailyCutoff) {
    return rejected({duplicate:true});
  }
  const settled=settleArmoryRun(profile,result,modeInfo,{now});
  profile=settled.profile;
  if(mode==='raid'&&!settled.raidAccepted)return {...resultEnvelope,profile,coinsAwarded:settled.coinsAwarded??0};
  // Reuse the same mutation's settled wallet instead of overwriting it with
  // the pre-run normalized snapshot while applying stats/history.
  details.armory=profile.progression?.armory ?? details.armory;
  const dailyRetry = !!existingDaily;
  const improvedDaily = !dailyRetry || isBetterRun(run, existingDaily, 'daily');
  if (run.id) details.seenRunIds = [run.id, ...details.seenRunIds.filter((id) => id !== run.id)].slice(0, PROGRESSION_CONFIG.recentRunIdLimit);
  const previousBest = details.personalBests[mode];
  const better = improvedDaily && isBetterRun(run, previousBest, mode);
  if (better) details.personalBests[mode] = run;
  if(improvedDaily && Object.hasOwn(details.mapBests,run.mapId) && isBetterRun(run,details.mapBests[run.mapId][mode],mode)){
    details.mapBests[run.mapId][mode]=run;
  }


  if (mode === 'daily' && improvedDaily) {
    const rows = [run, ...details.dailyResults.filter((entry) => entry.dailyKey !== run.dailyKey)].sort((a, b) => b.dailyKey.localeCompare(a.dailyKey));
    const discarded = rows.slice(PROGRESSION_CONFIG.dailyLimit).map((entry) => entry.dailyKey);
    details.dailyCutoff = [details.dailyCutoff, ...discarded].filter(Boolean).sort().at(-1) ?? null;
    details.dailyResults = rows.slice(0, PROGRESSION_CONFIG.dailyLimit);
  }
  if (mode === 'story' && run.victory) details.campaignCompleted = advanceCampaignProgress(details.campaignCompleted, run.chapterId);
  if (!dailyRetry) {
    details.runHistory = [run, ...details.runHistory].slice(0, PROGRESSION_CONFIG.historyLimit);
    const existing = details.modeStats[mode];
    details.modeStats[mode] = {
      runs: sum(existing.runs, 1), wins: sum(existing.wins, Number(run.victory)),
      bestScore: mode === 'trial' ? Math.max(existing.bestScore, details.personalBests.trial?.score ?? 0) : Math.max(existing.bestScore, run.score),
      totalDuration: sum(existing.totalDuration, run.duration),
      bestDuration: ['survival','endless'].includes(mode) ? Math.max(existing.bestDuration, run.duration) :
        run.victory && run.duration > 0 ? (existing.bestDuration > 0 ? Math.min(existing.bestDuration, run.duration) : run.duration) : existing.bestDuration,
    };
  } else if (improvedDaily) {
    // Retry updates in place, never adds another history entry or counts XP.
    details.runHistory = details.runHistory.map((entry) => entry.mode === 'daily' && entry.dailyKey === run.dailyKey ? run : entry);
    const old = details.modeStats.daily;
    details.modeStats.daily = {
      ...old, wins: Math.min(old.runs, Math.max(0, old.wins + Number(run.victory) - Number(existingDaily.victory))),
      bestScore: Math.max(old.bestScore, run.score),
      bestDuration: run.victory && run.duration > 0 ? (old.bestDuration > 0 ? Math.min(old.bestDuration, run.duration) : run.duration) : old.bestDuration,
    };
  }

  if (mode === 'normal') {
    const oldStats = profile.stats ?? {};
    profile.stats = increaseStats({ ...oldStats, bestScore: Math.max(int(profile.bestScore), int(oldStats.bestScore)) }, run, result);
    profile.bestScore = profile.stats.bestScore;
    profile.totalXp = sum(profile.totalXp ?? profile.progression?.totalExperience, run.xpEarned);
    profile.level = levelFromExperience(profile.totalXp);
  } else {
    // Preserve canonical aliases even for plain old profile objects used by tests.
    profile.stats ??= {};
    profile.bestScore = Math.max(int(profile.bestScore), int(profile.stats.bestScore));
    profile.totalXp = int(profile.totalXp ?? profile.progression?.totalExperience);
    profile.level = levelFromExperience(profile.totalXp);
  }
  profile.lastPlayed = now;
  profile.unlocks = { ...(profile.unlocks ?? {}), weapons: profile.unlocks?.weapons ?? profile.progression?.unlockedWeapons ?? [], cosmetics: cosmeticUnlocks(profile, profile.level) };
  // Preserve the original cosmetic milestone; it does not change mechanics.
  if (mode === 'normal' && profile.level >= 4 && !profile.unlocks.cosmetics.includes('weapon-graphite')) profile.unlocks.cosmetics.push('weapon-graphite');
  profile.progression = {
    ...(profile.progression ?? {}), ...details,
    level: profile.level, totalExperience: profile.totalXp, bestScore: profile.bestScore,
    unlockedWeapons: [...profile.unlocks.weapons], unlockedCosmetics: [...profile.unlocks.cosmetics],
  };
  // Re-evaluate the monotonic mastery tree after the new result, and repair
  // mode totals / score aliases using the same profile normalization rules.
  Object.assign(profile.progression, normalizeProgressionDetails(profile));
  const { entries, unlocked } = addAchievements(profile, profile.progression, run, result, now);
  profile.achievements = entries;
  profile.progression.achievements = clone(entries);
  return {
    profile, mode, summary: run, newBest: better && (mode === 'trial' || !!previousBest || run.score > 0 || run.victory),
    unlocked, coinsAwarded:settled.coinsAwarded, contractsAwarded:settled.contractsAwarded??[], raidBankedAwarded:settled.raidBankedAwarded??0,raidArtifactsAwarded:settled.raidArtifactsAwarded??[], accepted: !dailyRetry || improvedDaily, duplicate: dailyRetry, xpAwarded: mode === 'normal' ? run.xpEarned : 0,
  };
}
