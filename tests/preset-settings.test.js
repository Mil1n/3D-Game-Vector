import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsManager, CONFIG_PRESETS } from '../src/core/SettingsManager.js';
test('quick profiles are validated and retain unrelated settings', () => {
  const settings = new SettingsManager({ storage:null });
  settings.set('audio.master',0.2); settings.set('gameplay.difficulty','hard');
  const lean=settings.update(CONFIG_PRESETS.performance);
  assert.equal(lean.graphics.fpsLimit,60); assert.equal(lean.graphics.shadows,false);
  assert.equal(lean.audio.master,0.2); assert.equal(lean.gameplay.difficulty,'hard');
  const comfort=settings.update(CONFIG_PRESETS.comfort);
  assert.equal(comfort.accessibility.reducedMotion,true); assert.equal(comfort.gameplay.headBob,0);
  assert.equal(comfort.graphics.fpsLimit,60); assert.equal(comfort.audio.master,0.2);
  assert.equal(settings.update(CONFIG_PRESETS.fidelity).graphics.quality,'high');
});
