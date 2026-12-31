import test from 'node:test';
import assert from 'node:assert/strict';
import { SaveManager, createDefaultProfile, validateProfile, SAVE_SCHEMA_VERSION } from '../src/core/SaveManager.js';
import { AchievementSystem } from '../src/systems/AchievementSystem.js';
import { EventBus } from '../src/core/EventBus.js';
import { applyRunProgression } from '../src/core/runProgression.js';
import {
  PROGRESSION_CONFIG, getProgressionView, getCosmeticCatalog, getMasteryCatalog,
  normalizeRunMode, normalizeDailyKey,
} from '../src/configs/progressionConfig.js';

const at = '2026-12-28T15:00:00.000Z';
function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
function manager(storage = memoryStorage(), eventBus = new EventBus()) { return new SaveManager({ indexedDB: null, storage, eventBus }); }
const info = (mode, runId, extra = {}) => ({ mode, runId, mapId: 'metro', difficulty: 'normal', ...extra });

function assertNoNormalProgress(profile) {
  assert.equal(profile.totalXp, 0);
  assert.equal(profile.stats.runs, 0);
  assert.equal(profile.stats.wins, 0);
  assert.equal(profile.bestScore, 0);
  assert.equal(profile.stats.totalScore, 0);
}

test('additive schema migration preserves older experience, score, settings, bindings and unlocked assets', () => {
  const veryOld = validateProfile({ schemaVersion: 0, xp: 1040, bestScore: 345, matchesPlayed: 7, wins: 3, totalKills: 9,
    settings: { sensitivity: 1.25, graphics: { quality: 'low' } }, keyBindings: { action: 'KeyP' },
    unlockedCosmetics: ['custom-legacy'], unlockedWeapons: ['rail'], achievements: ['legacy-achievement'] });
  assert.equal(veryOld.version, SAVE_SCHEMA_VERSION);
  assert.equal(veryOld.totalXp, 1040);
  assert.equal(veryOld.level, 3);
  assert.equal(veryOld.stats.runs, 7);
  assert.equal(veryOld.progression.modeStats.normal.runs, 7);
  assert.equal(veryOld.progression.personalBests.normal.score, 345);
  assert.equal(veryOld.progression.personalBests.normal.at, null);
  assert.equal(veryOld.progression.personalBests.trial, null);
  assert.deepEqual(veryOld.progression.runHistory, []);
  assert.deepEqual(veryOld.settings, { sensitivity: 1.25, graphics: { quality: 'low' } });
  assert.deepEqual(veryOld.bindings, { action: 'KeyP' });
  assert.ok(veryOld.unlocks.cosmetics.includes('custom-legacy'));
  assert.ok(veryOld.achievements.includes('legacy-achievement'));
  assert.deepEqual(veryOld.unlocks.weapons, ['rail']);
  const currentOlder = validateProfile({ version: 3, totalXp: 7, progression: { legacyPresentation: { marker: 'retained' } } });
  assert.deepEqual(currentOlder.progression.legacyPresentation, { marker: 'retained' });
  assert.deepEqual(currentOlder.progression.loadout, { theme:'theme-null', reticle:'reticle-vector' });
});

test('trial is timed: only a positive-duration completion records a best; faster wins regardless of score', async () => {
  const saves = manager(); await saves.load();
  const failed = await saves.recordModeResult(info('trial', 'trial-failed'), { score: 10000, duration: 9, victory: false, xp: 200 });
  assert.equal(failed.newBest, false);
  assert.equal(failed.profile.progression.personalBests.trial, null);
  const invalid = await saves.recordModeResult(info('trial', 'trial-invalid'), { duration: 0, victory: true });
  assert.equal(invalid.newBest, false);
  const first = await saves.recordModeResult(info('trial', 'trial-first'), { score: 300, duration: 22.75, victory: true, checkpointsCompleted: 3, checkpointCount: 3 });
  assert.equal(first.newBest, true);
  const fast = await saves.recordModeResult(info('trial', 'trial-fast', { scenarioId: 'practice-grid', mapId: 'atrium' }), { score: 120, duration: 17.5, victory: true });
  assert.equal(fast.newBest, true);
  assert.equal(fast.profile.progression.personalBests.trial.duration, 17.5);
  assert.equal(fast.profile.progression.personalBests.trial.score, 120);
  assert.equal(fast.profile.progression.personalBests.trial.mapId, 'atrium');
  assert.equal(fast.profile.progression.modeStats.trial.bestDuration, 17.5);
  const slow = await saves.recordModeResult(info('trial', 'trial-slow'), { score: 1000, duration: 30, victory: true });
  assert.equal(slow.newBest, false);
  assert.equal(slow.profile.progression.personalBests.trial.duration, 17.5);
  assertNoNormalProgress(slow.profile);
});

test('survival keeps independent high score and longest duration; practice never changes records', async () => {
  const saves = manager(); await saves.load();
  await saves.recordModeResult(info('survival', 'survive-high'), { score: 500, duration: 45, wave: 5, xp: 999, victory: false });
  const long = await saves.recordModeResult(info('survival', 'survive-long'), { score: 100, duration: 100, wave: 3, xp: 999, victory: false });
  const details = long.profile.progression;
  assert.equal(details.personalBests.survival.score, 500);
  assert.equal(details.personalBests.survival.duration, 45);
  assert.equal(details.personalBests.survival.wave, 5);
  assert.equal(details.modeStats.survival.bestDuration, 100);
  assert.equal(details.modeStats.survival.runs, 2);
  assert.equal(details.modeStats.survival.totalDuration, 145);
  const before = saves.getProfile().progression;
  const practice = await saves.recordModeResult(info('practice', 'practice-1'), { score: 999999, duration: 250, victory: true, xp: 900 });
  assert.equal(practice.accepted, false);
  assert.equal(practice.xpAwarded, 0);
  assert.deepEqual(practice.profile.progression, before);
  assertNoNormalProgress(practice.profile);
});

test('daily records unique UTC dates, retries replace only better result, never grant campaign XP', async () => {
  const saves = manager(); await saves.load();
  const first = await saves.recordModeResult(info('daily', 'daily1', { dailyDate: '2026-12-28', seed: 420 }), { score: 100, duration: 50, xp: 500, victory: false });
  assert.equal(first.accepted, true);
  assert.equal(first.profile.progression.dailyResults[0].dailyKey, '2026-12-28');
  const better = await saves.recordModeResult(info('daily', 'daily2', { dailyDate: '2026-12-28', seed: 420 }), { score: 150, duration: 60, xp: 500, victory: true });
  assert.equal(better.duplicate, true);
  assert.equal(better.accepted, true);
  assert.equal(better.profile.progression.dailyResults.length, 1);
  assert.equal(better.profile.progression.runHistory.length, 1);
  assert.equal(better.profile.progression.dailyResults[0].score, 150);
  assert.equal(better.profile.progression.dailyResults[0].seed, 420);
  assert.equal(better.profile.progression.personalBests.daily.score, 150);
  assert.equal(better.profile.progression.modeStats.daily.runs, 1);
  assert.equal(better.profile.progression.modeStats.daily.wins, 1);
  const worse = await saves.recordModeResult(info('daily', 'daily3', { dailyDate: '2026-12-28' }), { score: 90, duration: 1, victory: true });
  assert.equal(worse.accepted, false);
  assert.equal(worse.profile.progression.dailyResults[0].score, 150);
  const invalid = await saves.recordModeResult(info('daily', 'bad-date', { dailyDate: '2026-02-31' }), { score: 999, victory: true });
  assert.equal(invalid.accepted, false);
  const next = await saves.recordModeResult(info('daily', 'daily-next'), { dailyKey: '2026-12-29', score: 30, duration: 35, victory: false });
  assert.equal(next.profile.progression.dailyResults.length, 2);
  assert.equal(next.profile.progression.dailyResults[0].dailyDate, '2026-12-29');
  assert.equal(next.profile.progression.modeStats.daily.runs, 2);
  assertNoNormalProgress(next.profile);
});

test('normal duplicate run IDs never count twice, legacy recordRun and AchievementSystem aliases remain compatible', async () => {
  const saves = manager(); await saves.load();
  const system = new AchievementSystem({ saveManager: saves, eventBus: new EventBus() });
  await Promise.all([
    system.finishRun(false, { mode: 'run', runId: 'same', score: 70, xp: 15, kills: 2, duration: 10 }),
    saves.recordRun({ runId: 'same', score: 70, experience: 15, kills: 2, duration: 10 }),
  ]);
  let profile = saves.getProfile();
  assert.equal(profile.stats.runs, 1);
  assert.equal(profile.totalXp, 15);
  assert.equal(profile.progression.runHistory.length, 1);
  assert.equal(profile.progression.personalBests.normal.score, 70);
  assert.equal(profile.stats.deaths, 1);
  await saves.recordRun({ score: 100, kills: 1, deaths: 0 });
  profile = saves.getProfile();
  assert.equal(profile.stats.runs, 2);
  assert.equal(profile.stats.deaths, 1);
  assert.equal(profile.totalXp, 17);
  assert.equal(profile.totalXp, profile.progression.totalExperience);
  assert.equal(profile.bestScore, profile.stats.bestScore);
  assert.equal(profile.bestScore, 100);
  assert.equal(profile.achievements.filter((item) => item.id === 'first_contact').length, 1);
  assert.ok(profile.achievements.some((item) => item.id === 'journal_started'));
  assert.ok(system.getCatalog().every((item) => !Object.hasOwn(item, 'test')));
});

test('cosmetics are selected only after unlock, persist across reload/export/import, and never modify settings', async () => {
  const storage = memoryStorage(); const saves = manager(storage); await saves.load();
  await saves.updateProfile({ settings: { userPreference: 'preserve' }, bindings: { custom: 'KeyP' } });
  await assert.rejects(() => saves.selectCosmetic('theme', 'theme-magenta'), /недоступен/);
  await saves.updateProfile({ totalXp: 1040 });
  await assert.rejects(() => saves.selectCosmetic('theme', 'crosshair-amber'), /недоступен/);
  await saves.selectCosmetic('theme', 'theme-magenta');
  await saves.selectCosmetic('reticle', 'crosshair-amber');
  const reopened = manager(storage); const profile = await reopened.load();
  assert.deepEqual(profile.progression.loadout, { theme:'theme-magenta', reticle:'crosshair-amber' });
  assert.deepEqual(profile.settings, { userPreference: 'preserve' });
  assert.deepEqual(profile.bindings, { custom: 'KeyP' });
  const catalog = getCosmeticCatalog(profile);
  assert.equal(catalog.filter((item) => item.selected).length, 2);
  const imported = manager(); await imported.importProfile(reopened.exportProfile());
  assert.deepEqual(imported.getProfile().progression.loadout, profile.progression.loadout);
  const repaired = validateProfile({ version: 3, progression: { loadout: { theme:'theme-ice', reticle:'bad-value' } } });
  assert.deepEqual(repaired.progression.loadout, { theme:'theme-null', reticle:'reticle-vector' });
});

test('non-gameplay mastery badges follow prerequisites, selection limits and persistence', async () => {
  const saves = manager(); await saves.load();
  assert.deepEqual(saves.getProfile().progression.mastery.unlocked, ['cadet-mark']);
  await assert.rejects(() => saves.selectMastery('trail-mark'), /недоступен/);
  await saves.recordModeResult(info('trial', 'trial-done'), { duration: 25, victory: true });
  assert.deepEqual(saves.getProfile().progression.mastery.unlocked, ['cadet-mark']);
  for (let i=0; i<3; i++) await saves.recordRun({ runId:`normal-${i}`, score:20, experience:0 });
  assert.deepEqual(saves.getProfile().progression.mastery.unlocked, ['cadet-mark','journal-mark','trail-mark']);
  for (let i=0; i<3; i++) await saves.recordModeResult(info('daily', 'daily-'+i, { dailyDate:`2026-12-${25+i}` }), {score:10, victory:true});
  assert.ok(saves.getProfile().progression.mastery.unlocked.includes('daily-mark'));
  await saves.selectMastery('cadet-mark'); await saves.selectMastery('journal-mark'); await saves.selectMastery('trail-mark');
  await assert.rejects(() => saves.selectMastery('daily-mark'), /трёх/);
  await saves.selectMastery('journal-mark', false); await saves.selectMastery('daily-mark', true);
  const profile = saves.getProfile();
  assert.deepEqual(profile.progression.mastery.selected, ['cadet-mark','trail-mark','daily-mark']);
  assert.equal(profile.totalXp, 0);
  assert.deepEqual(profile.settings, {});
  assert.equal(getMasteryCatalog(profile).filter((node) => node.selected).length, 3);
  const fake = validateProfile({ version:3, progression:{ mastery:{ unlocked:['daily-mark'], selected:['daily-mark','cadet-mark'] } } });
  assert.deepEqual(fake.progression.mastery.unlocked, ['cadet-mark']);
  assert.deepEqual(fake.progression.mastery.selected, ['cadet-mark']);
});

test('rolling history and day records remain bounded; evicted daily dates cannot re-enter', () => {
  let profile = createDefaultProfile();
  for (let i=0; i<300; i++) profile = applyRunProgression(profile, { runId:`r${i}`, score:i, xp:1 }, { now:at }).profile;
  assert.equal(profile.progression.runHistory.length, PROGRESSION_CONFIG.historyLimit);
  assert.equal(profile.progression.seenRunIds.length, PROGRESSION_CONFIG.recentRunIdLimit);
  assert.equal(profile.progression.runHistory[0].score, 299);
  assert.equal(profile.totalXp, 300);
  const dates = Array.from({length:70}, (_,i) => new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
  for (let i=0; i<dates.length; i++) profile = applyRunProgression(profile, { mode:'daily', dailyKey:dates[i], runId:`d${i}`, score:i, xp:999 }, { now:at }).profile;
  assert.equal(profile.progression.dailyResults.length, PROGRESSION_CONFIG.dailyLimit);
  assert.equal(profile.progression.runHistory.length, PROGRESSION_CONFIG.historyLimit);
  assert.equal(profile.progression.dailyCutoff, dates[9]);
  assert.equal(profile.progression.modeStats.daily.runs, 70);
  const replay = applyRunProgression(profile, { mode:'daily', dailyKey:dates[0], runId:'stale-replay', score:99999 }, { now:at });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.accepted, false);
  assert.deepEqual(replay.profile, profile);
});

test('two concurrent managers on shared fallback storage retain both progress and settings without lost updates', async () => {
  const storage = memoryStorage(); const a = manager(storage), b = manager(storage);
  await Promise.all([a.load(), b.load()]);
  await Promise.all([
    a.recordRun({ runId:'shared-normal',score:40,experience:12 }),
    b.updateProfile({ settings:{ sensitivity:1.75 } }),
    a.recordModeResult(info('survival','shared-survive'), {score:60,duration:44}),
    b.recordRun({ runId:'another',score:50,experience:8 }),
    a.updateProfile({ bindings:{ jump:'KeyJ' } }),
  ]);
  const final = await manager(storage).load();
  assert.equal(final.totalXp, 20);
  assert.equal(final.stats.runs,2);
  assert.equal(final.progression.modeStats.survival.runs,1);
  assert.equal(final.settings.sensitivity,1.75);
  assert.equal(final.bindings.jump,'KeyJ');
});

test('quota failure keeps unpersisted progression in memory for subsequent mutations', async () => {
  const storage = { getItem:()=>null,setItem:()=>{throw new Error('quota');} };
  const saves = manager(storage); await saves.load();
  await saves.recordRun({ score:50,experience:2 });
  await saves.recordRun({ score:100,experience:5 });
  assert.equal(saves.getProfile().totalXp,7);
  assert.equal(saves.getProfile().stats.runs,2);
  assert.equal(saves.lastPersisted,false);
});

test('normalized view has bounded immutable-safe data, validates date and aliases, and reports level progress', () => {
  assert.equal(normalizeRunMode('run'),'normal');
  assert.equal(normalizeRunMode('tutorial'),'normal');
  assert.equal(normalizeRunMode('unknown'),'practice');
  assert.equal(normalizeDailyKey('2024-02-29'),'2024-02-29');
  assert.equal(normalizeDailyKey('2025-02-29'),null);
  assert.equal(normalizeDailyKey('2026-12-28T00:00:00Z'),null);
  const profile = validateProfile({ version:3,totalXp:130 });
  const view = getProgressionView(profile);
  assert.equal(view.nextLevelExperience,260);
  assert.equal(view.experienceToNext,130);
  assert.equal(view.levelProgress,50);
  view.loadout.theme='fake'; view.mastery.unlocked.push('fake');
  assert.equal(profile.progression.loadout.theme,'theme-null');
  assert.deepEqual(profile.progression.mastery.unlocked,['cadet-mark']);
  const max = getProgressionView({totalXp:2_548_260});
  assert.equal(max.level,100);
  assert.equal(max.levelProgress,100);
  assert.equal(max.nextLevelExperience,null);
});


test('debug / ineligible results and practice are rejected without touching persistence; reset clears selections safely', async () => {
  const storage = memoryStorage(); const saves = manager(storage); await saves.load();
  await saves.updateProfile({totalXp:1040,settings:{theme:'user-setting'}});
  await saves.selectCosmetic('theme','theme-magenta');
  await saves.selectCosmetic('reticle','crosshair-amber');
  await saves.selectMastery('cadet-mark');
  const before = saves.exportProfile();
  const stored = storage.getItem('vector-null:save:primary');
  const ineligible = await saves.recordModeResult(info('normal','debug-normal'), {recordEligible:false, score:99999, xp:9999, victory:true});
  assert.equal(ineligible.accepted,false); assert.equal(ineligible.xpAwarded,0); assert.equal(ineligible.summary.xpEarned,0);
  const survival = await saves.recordModeResult({...info('survival','debug-survival'),recordEligible:false}, {duration:100,score:999, victory:true});
  assert.equal(survival.accepted,false);
  const practice = await saves.recordModeResult(info('practice','no-save'), {score:100,xp:9999});
  assert.equal(practice.accepted,false);
  assert.equal(saves.exportProfile(),before);
  assert.equal(storage.getItem('vector-null:save:primary'),stored);
  const reset = await saves.reset();
  assert.deepEqual(reset.progression.loadout,{theme:'theme-null',reticle:'reticle-vector'});
  assert.deepEqual(reset.progression.mastery.selected,[]);
  assert.equal(reset.totalXp,0);assert.deepEqual(reset.progression.runHistory,[]);
  const restored = await manager(storage).load();
  assert.deepEqual(restored.progression.loadout,reset.progression.loadout);
});

test('records per-map survive history rollover and do not replace global or classic records', async()=>{
  const {applyRunProgression}=await import('../src/core/runProgression.js');
  const {normalizeProgressionDetails}=await import('../src/configs/progressionConfig.js');
  let profile={stats:{},progression:{},totalXp:0};
  const add=(mapId,score,id)=>{profile=applyRunProgression(profile,{score,duration:20,victory:true,mapId,id},{modeInfo:{mode:'run',mapId,runId:id}}).profile};
  add('null-grid',100,'classic-best');add('sunken-relay',50,'relay');
  for(let i=0;i<45;i++) add('sunken-relay',60+i,'relay-'+i);
  const details=normalizeProgressionDetails(profile);
  assert.equal(details.mapBests['null-grid'].normal.score,100);
  assert.equal(details.mapBests['sunken-relay'].normal.score,104);
  assert.equal(details.personalBests.normal.score,104);
  assert.equal(details.runHistory.length,40);
});

test('all four RIFTWORLDS maintain separate eligible map records',async()=>{
  const {applyRunProgression}=await import('../src/core/runProgression.js');
  const {normalizeProgressionDetails}=await import('../src/configs/progressionConfig.js');
  let profile={stats:{},progression:{},totalXp:0};
  for(const [i,mapId] of ['night-district','iron-foundry','frost-station','orbital-rift'].entries()){
    profile=applyRunProgression(profile,{score:100+i,duration:20+i,victory:true,mapId},{modeInfo:{mode:'trial',mapId,runId:'new-map-'+i}}).profile;
  }
  const details=normalizeProgressionDetails(profile);
  assert.equal(details.mapBests['night-district'].trial.duration,20);
  assert.equal(details.mapBests['iron-foundry'].trial.duration,21);
  assert.equal(details.mapBests['frost-station'].trial.duration,22);
  assert.equal(details.mapBests['orbital-rift'].trial.duration,23);
  assert.equal(details.mapBests['null-grid'].trial,null);
  assert.equal(details.personalBests.trial.duration,20);
});
