import test from 'node:test';
import assert from 'node:assert/strict';
import { applyProfileAppearance, decorateProgression, chooseProfileCosmetic } from '../src/core/ProfilePresenter.js';
import { SaveManager } from '../src/core/SaveManager.js';
import { SettingsManager } from '../src/core/SettingsManager.js';

test('loading a legacy profile decorates a valid default theme without changing the saved color', async () => {
  const save = new SaveManager({ indexedDB: null, storage: null });
  const settings = new SettingsManager({ storage: null });
  settings.set('gameplay.crosshairColor', '#123456');
  const profile = await save.load();
  const element = { dataset: {} };
  applyProfileAppearance(element, profile);
  assert.equal(element.dataset.profileTheme, 'theme-null');
  assert.equal(settings.get('gameplay.crosshairColor'), '#123456');
  assert.ok(decorateProgression(profile).cosmeticsCatalog.length > 4);
});
test('explicit unlocked reticle selection changes the color, invalid or locked choices do not', async () => {
  const save = new SaveManager({ indexedDB: null, storage: null });
  const settings = new SettingsManager({ storage: null });
  await save.load();
  const profile = await chooseProfileCosmetic(save, settings, { kind: 'reticle', id: 'crosshair-cyan' });
  assert.equal(profile.progression.loadout.reticle, 'crosshair-cyan');
  assert.equal(settings.get('gameplay.crosshairColor'), '#64f4ff');
  await assert.rejects(chooseProfileCosmetic(save, settings, { kind: 'reticle', id: 'crosshair-magenta' }));
  assert.equal(settings.get('gameplay.crosshairColor'), '#64f4ff');
});
