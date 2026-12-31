import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Game } from '../src/core/Game.js';
import { GAME_STATES } from '../src/core/GameStateManager.js';
import { RunDirector } from '../src/systems/RunDirector.js';
import { createModeInfo, getDailyChallenge, modeMetadata, modeRandom, SCENARIO_ORDER, MODE_ORDER, utcDate } from '../src/configs/modeConfigs.js';
import { MAP_ORDER } from '../src/configs/mapConfigs.js';

const noOp = () => {};
const idle = { isDown: () => false, wasPressed: () => false };
function directorHarness(info, random = () => 0.9) {
  const events = [], spawns = [], shifts = [];
  const player = { health: 100, maxHealth: 100, armor: 35, position: new THREE.Vector3(-10, 0, 0), setAnomaly: noOp, heal: noOp };
  const arena = {
    mapId: info.mapId,
    objectivePoints: Array.from({ length: 5 }, (_, i) => ({ position: new THREE.Vector3(i * 6, i % 2 * 4, 0) })),
    beginShift: (id) => shifts.push(id), applyShift: () => true,
  };
  const enemies = { activeCount: 0, spawn(type) { spawns.push(type); this.activeCount += 1; }, spawnPickup: noOp };
  const director = new RunDirector({ scene: new THREE.Scene(), eventBus: { on: () => noOp, emit: (name, payload) => events.push({ name, payload }) },
    arena, player, enemySystem: enemies,
    weaponSystem: { modifiers: {}, addAmmo: noOp, getState: () => ({ id: 'test', name: 'test' }), getAccuracy: () => 0 },
    upgradeSystem: { getActive: () => [], rollChoices: () => [], onKill: () => 0 },
    effects: { spawnShiftPulse: noOp, spawnExplosion: noOp }, random,
  });
  director.reset({ modeInfo: info });
  director.start();
  return { director, player, events, spawns, shifts };
}

test('all eleven modes and scenario fallback preserve the original default/tutorial', () => {
  assert.deepEqual(MODE_ORDER, ['run', 'tutorial', 'practice', 'trial', 'survival', 'daily', 'story', 'boss-rush', 'endless', 'expedition', 'raid']);
  assert.equal(createModeInfo().mode, 'run');
  assert.equal(createModeInfo().scenarioId, 'classic');
  assert.equal(createModeInfo({ mode: '__proto__', scenarioId: '__proto__' }).scenarioId, 'classic');
  assert.equal(createModeInfo({ tutorial: true, scenarioId: 'resonator' }).scenarioId, 'classic');
  assert.equal(createModeInfo({ mode: 'tutorial' }).campaignProgress, true);
  assert.equal(createModeInfo({ mode: 'run', scenarioId: 'random' }, () => .999).scenarioId, SCENARIO_ORDER.at(-1));
  assert.equal(createModeInfo({ mode: 'practice' }).combat, false);
});

test('daily configuration is pinned to UTC and seed streams are reproducible, independent of menu selections', () => {
  const d = getDailyChallenge('2026-12-28');
  assert.deepEqual(d, getDailyChallenge(new Date('2026-12-28T23:59:59Z')));
  assert.deepEqual(d, getDailyChallenge('2026-12-29T02:00:00+03:00'));
  assert.deepEqual(d, createModeInfo({ mode: 'daily', dailyDate: d.dailyDate, mapId: 'null-grid', difficulty: 'easy', scenarioId: 'classic' }));
  assert.ok(MAP_ORDER.includes(d.mapId));
  assert.ok(['easy', 'normal', 'hard'].includes(d.difficulty));
  assert.notEqual(d.seed, getDailyChallenge('2026-12-29').seed);
  const a = modeRandom(d.seed, 'director'), b = modeRandom(d.seed, 'director');
  assert.deepEqual(Array.from({ length: 10 }, a), Array.from({ length: 10 }, b));
  assert.notEqual(modeRandom(d.seed, 'director')(), modeRandom(d.seed, 'upgrades')());
  assert.throws(() => utcDate('2026-02-31'));
  assert.throws(() => utcDate('invalid'));
});

test('practice is a free movement session without adversaries, campaign XP, shifts or overtime', (t) => {
  const { director, spawns, events, shifts } = directorHarness(createModeInfo({ mode: 'practice' }));
  t.after(() => director.dispose());
  director.update(900, idle);
  director.forceShift();
  director.onEnemyKilled({ score: 100 });
  assert.equal(director.running, true);
  assert.equal(director.objective.type, 'practice');
  assert.deepEqual(spawns, []);
  assert.deepEqual(shifts, []);
  assert.equal(director.getShiftCountdown(), null);
  assert.equal(director.getStats().xp, 0);
  assert.equal(director.getStats().campaignProgress, false);
  assert.equal(events.filter(x => x.name === 'director:ended').length, 0);
});

test('trial activates exactly five sequential platform markers, rejects a vertically displaced visit and emits one completion', (t) => {
  const { director, player, spawns, events } = directorHarness(createModeInfo({ mode: 'trial', mapId: MAP_ORDER[1] }));
  t.after(() => director.dispose());
  assert.equal(director.objective.type, 'checkpoint');
  player.position.copy(director.objective.position).add(new THREE.Vector3(0, 5, 0));
  director.update(0.1, idle);
  assert.equal(director.checkpointsCompleted, 0);
  for (let i = 0; i < 5; i++) {
    assert.equal(director.checkpointsCompleted, i);
    assert.ok(director.objective.position.equals(director.getObjectivePoint(i)));
    player.position.copy(director.objective.position);
    director.update(1.25, idle);
  }
  assert.equal(director.running, false);
  director.update(1, idle);
  assert.deepEqual(spawns, []);
  const ended = events.filter(x => x.name === 'director:ended');
  assert.equal(ended.length, 1);
  assert.equal(ended[0].payload.victory, true);
  assert.equal(ended[0].payload.stats.mode, 'trial');
  assert.equal(ended[0].payload.stats.checkpointsCompleted, 5);
  assert.equal(ended[0].payload.stats.checkpointCount, 5);
  assert.equal(ended[0].payload.stats.recordEligible, true);
  assert.equal(ended[0].payload.stats.xp, 0);
  assert.equal(ended[0].payload.stats.duration, 6.35);
});

test('debug checkpoint shortcuts invalidate separately saved results', (t) => {
  const { director } = directorHarness(createModeInfo({ mode: 'trial' }));
  t.after(() => director.dispose());
  director.forceCompleteObjective();
  assert.equal(director.checkpointsCompleted, 1);
  assert.equal(director.getStats().recordEligible, false);
});

test('survival stays endless, updates wave labels and finishes only once on a loss', (t) => {
  const { director, player, events } = directorHarness(createModeInfo({ mode: 'survival' }));
  t.after(() => director.dispose());
  for (let i = 0; i < 650; i++) director.update(1, idle);
  assert.equal(director.running, true);
  assert.equal(director.wave, 11);
  assert.match(director.objective.title, /ВОЛНА 11/);
  assert.equal(director.objective.type, 'survival');
  assert.equal(director.getStats().xp, 0);
  assert.equal(director.getStats().campaignProgress, false);
  assert.equal(events.filter(x => x.name === 'director:ended').length, 0);
  player.health = 0;
  director.update(1, idle);
  director.update(1, idle);
  const ends = events.filter(x => x.name === 'director:ended');
  assert.equal(ends.length, 1);
  assert.equal(ends[0].payload.victory, false);
  assert.equal(ends[0].payload.stats.wave, 11);
});

test('alternative scenarios use existing escalation objective and preferred required anomaly', (t) => {
  for (const [scenarioId, objective, preferred] of [['fragments', 'collect', 'lowGravity'], ['resonator', 'hold', 'kineticSurge'], ['supply', 'collect', 'supply']]) {
    const { director } = directorHarness(createModeInfo({ mode: 'run', scenarioId }));
    t.after(() => director.dispose());
    director.beginEscalation();
    assert.equal(director.objective.type, objective);
    director.beginRequiredShift();
    assert.equal(director.shift.anomaly.id, preferred);
    assert.equal(director.getStats().campaignProgress, true);
  }
});

test('daily uses same initial configuration and director stream on independent attempts, and reports separate metadata', (t) => {
  const info = getDailyChallenge('2026-12-28');
  const a = directorHarness(info, () => .1), b = directorHarness(info, () => .9);
  t.after(() => { a.director.dispose(); b.director.dispose(); });
  assert.equal(a.director.nextAmbientShift, b.director.nextAmbientShift);
  a.director.beginEscalation(); b.director.beginEscalation();
  assert.equal(a.director.objective.type, b.director.objective.type);
  a.director.beginRequiredShift(); b.director.beginRequiredShift();
  assert.equal(a.director.shift.anomaly.id, b.director.shift.anomaly.id);
  assert.equal(a.director.getStats().dailyDate, info.dailyDate);
  assert.equal(a.director.getStats().seed, info.seed);
  assert.equal(a.director.getStats().difficulty, info.difficulty);
  assert.equal(a.director.getStats().campaignProgress, false);
});

test('movement-only gameplay runs actual physics/traversal/checkpoints but never hostile or hazard updates, even after falling', () => {
  const calls = [];
  const game = {
    matchModeInfo: createModeInfo({ mode: 'trial' }),
    matchTutorial: false, tutorialComplete: true, timeScale: 1, physicsAccumulator: 0,
    input: { wasPressed: () => false, endFrame: noOp }, gameplayInput: { beginStepBatch: noOp, wasPressed: () => true },
    state: { state: GAME_STATES.PLAYING },
    player: { horizontalSpeed: 2, position: { y: -9 }, fixedUpdate: () => calls.push('movement'), damage: () => calls.push('damage'), teleport: () => calls.push('teleport') },
    world: { step: () => calls.push('physics') }, traversalPads: { update: () => calls.push('traversal') },
    arenaHazards: { update: () => calls.push('hazards') }, explosiveProps: { update: () => calls.push('props') },
    enemies: { update: () => calls.push('enemies') }, weapons: { update: () => calls.push('weapons') },
    director: { update: () => calls.push('checkpoint') }, effects: { update: noOp }, arena: { update: noOp, getSafePlayerSpawn: () => ({ y: 1 }) },
    momentum: { activateOverdrive: () => calls.push('overdrive'), update: noOp, getState: () => ({}) },
  };
  Game.prototype.updateGameplay.call(game, 1 / 60);
  assert.deepEqual(calls, ['movement', 'physics', 'traversal', 'checkpoint', 'teleport']);
});

test('mode results write only their domain and preserve old campaign persistence behavior', async () => {
  const create = (mode, recordEligible = true) => {
    const calls = [];
    const info = createModeInfo({ mode, dailyDate: '2026-12-28' });
    const game = { matchModeInfo: info, state: { state: GAME_STATES.PLAYING, transition(next) { this.state = next; } },
      director: { recordEligible }, resetSimulationTiming: noOp,
      weapons: { setEnabled: noOp }, audio: { play: noOp }, input: { clear: noOp, exitPointerLock: noOp },
      achievements: { finishRun: async (victory) => { calls.push(['campaign', victory]); return { newBest: true }; } },
      save: { getProfile: () => ({}), recordModeResult: async (meta, stats) => { calls.push(['mode', meta.mode, stats.victory]); return { newBest: true }; } },
      ui: { showResults: (outcome, stats) => { calls.push(['results', outcome, stats.modeInfo.mode]); }, showToast: noOp },
    };
    return { game, calls, info };
  };
  for (const mode of MODE_ORDER) {
    const { game, calls, info } = create(mode);
    await Game.prototype.finishMatch.call(game, { victory: true, stats: { ...modeMetadata(info), duration: 30, xp: 0 } });
    const expected = info.campaignProgress ? [['campaign', true]] : mode === 'practice' ? [] : [['mode', mode, true]];
    assert.deepEqual(calls, [...expected, ['results', 'victory', mode]]);
  }
  const cheated = create('daily', false);
  await Game.prototype.finishMatch.call(cheated.game, { victory: true, stats: { recordEligible: false } });
  assert.deepEqual(cheated.calls, [['results', 'victory', 'daily']]);
});

test('retry retains the pinned daily seed/date by forwarding the exact daily identity', async () => {
  const info = getDailyChallenge('2026-12-28');
  let received;
  const game = { matchModeInfo: info, matchDifficulty: info.difficulty, matchMapId: info.mapId, startMatch: async options => { received = options; } };
  await Game.prototype.restartMatch.call(game);
  assert.equal(received.mode, 'daily');
  assert.equal(received.dailyDate, info.dailyDate);
  assert.deepEqual(createModeInfo(received), info);
});

test('expedition retry retains exact user seed, map, difficulty and deterministic plan', async()=>{
  const info=createModeInfo({mode:'expedition',mapId:'orbital-rift',difficulty:'hard',expeditionSeed:'123456789'});
  let received;
  const game={matchModeInfo:info,matchDifficulty:info.difficulty,matchMapId:info.mapId,startMatch:async options=>{received=options;}};
  await Game.prototype.restartMatch.call(game);
  assert.equal(received.mode,'expedition');assert.equal(received.expeditionSeed,123456789);
  assert.deepEqual(createModeInfo(received),info);
});

test('raid retry preserves seed, pinned Night City map and difficulty',async()=>{
  const info=createModeInfo({mode:'raid',raidSeed:'4294967295',difficulty:'hard',mapId:'null-grid'});
  let received;
  const game={matchModeInfo:info,matchDifficulty:info.difficulty,matchMapId:info.mapId,startMatch:async options=>{received=options;}};
  await Game.prototype.restartMatch.call(game);
  assert.equal(received.mode,'raid');assert.equal(received.raidSeed,4294967295);
  assert.deepEqual(createModeInfo(received),info);
});
