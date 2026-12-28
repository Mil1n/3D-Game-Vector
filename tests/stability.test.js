import test from 'node:test';
import assert from 'node:assert/strict';
import { FramePacer, adaptiveFpsThreshold } from '../src/core/FramePacer.js';
import { SettingsManager } from '../src/core/SettingsManager.js';
import { SaveManager } from '../src/core/SaveManager.js';
import { AchievementSystem } from '../src/systems/AchievementSystem.js';
import { EventBus } from '../src/core/EventBus.js';

test('frame cap keeps the target on a 144 Hz display', () => {
  for (const limit of [30, 60, 120]) {
    const pacer = new FramePacer();
    let rendered = 0;
    let last = 0;
    for (let frame = 1; frame <= 1440; frame++) {
      const now = frame * 1000 / 144;
      if (pacer.shouldRender(now, limit, last)) { rendered++; last = now; }
    }
    assert.ok(Math.abs(rendered - limit * 10) <= 1, `${limit}: ${rendered}`);
  }
});

test('frame cap does not queue bursts after stalls and respects cap changes', () => {
  const pacer = new FramePacer();
  assert.equal(pacer.shouldRender(1000, 60, 0), true);
  assert.equal(pacer.shouldRender(1001, 60, 1000), false);
  assert.equal(pacer.shouldRender(1017, 30, 1000), false);
  assert.equal(pacer.shouldRender(1034, 30, 1000), true);
  assert.equal(pacer.shouldRender(1035, 0, 1034), true);
  assert.equal(adaptiveFpsThreshold(30), 24);
  assert.equal(adaptiveFpsThreshold(60), 42);
});

test('graphics quality actually applies rendering settings without changing audio or FPS cap', () => {
  const settings = new SettingsManager({ storage: null });
  settings.set('audio.master', 0.3);
  settings.set('graphics.fpsLimit', 30);
  settings.set('graphics.quality', 'low');
  const low = settings.getSettings();
  assert.equal(low.graphics.shadows, false);
  settings.set('graphics.quality', 'high');
  const high = settings.getSettings();
  assert.equal(high.graphics.shadows, true);
  assert.ok(high.graphics.resolutionScale > low.graphics.resolutionScale);
  assert.equal(high.audio.master, 0.3);
  assert.equal(high.graphics.fpsLimit, 30);
  settings.set('graphics.shadowQuality', 'off');
  assert.equal(settings.get('graphics.shadows'), false);
  settings.set('graphics.shadows', true);
  assert.equal(settings.get('graphics.shadows'), true);
  assert.notEqual(settings.get('graphics.shadowQuality'), 'off');
});

test('parallel progression and settings writes preserve both runs and settings', async () => {
  const store = new SaveManager({ indexedDB: null, storage: null });
  await store.load();
  const system = new AchievementSystem({ eventBus: new EventBus(), saveManager: store });
  await system.init();
  await Promise.all([
    system.finishRun(true, { kills: 4, damageTaken: 100, xp: 20, score: 100 }),
    store.updateProfile({ settings: { sensitivity: 1.5 } }),
    system.finishRun(false, { kills: 3, xp: 15, score: 50 }),
  ]);
  assert.equal(store.getProfile().stats.runs, 2);
  assert.equal(store.getProfile().stats.kills, 7);
  assert.equal(store.getProfile().totalXp, 35);
  assert.equal(store.getProfile().settings.sensitivity, 1.5);
  assert.equal(store.getProfile().achievements.filter(a=>a.id==='first_contact').length,1);
  assert.equal(store.getProfile().achievements.some(a=>Object.hasOwn(a,'test')),false);
  await assert.rejects(store.updateProfile(null));
  await store.recordRun({ score: 25, kills: 2 });
  assert.equal(store.getProfile().stats.runs, 3);
});
