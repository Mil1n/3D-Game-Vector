import { getProgressionView } from '../configs/progressionConfig.js';

export function decorateProgression(profile) {
  const view = getProgressionView(profile ?? {});
  return {
    progressionView: view,
    cosmeticsCatalog: view.cosmetics,
    masteryCatalog: view.masteryCatalog,
  };
}

export function applyProfileAppearance(element, profile) {
  if (!element?.dataset) return;
  const { progressionView: view } = decorateProgression(profile);
  element.dataset.profileTheme = view.loadout.theme;
  element.dataset.profileReticle = view.loadout.reticle;
  element.dataset.mastery = view.mastery.selected.join(' ');
}

// A selection is saved first. Only the explicit choice of a reticle changes
// the existing custom color setting; merely loading an old profile never does.
export async function chooseProfileCosmetic(save, settings, { kind, id } = {}) {
  const profile = await save.selectCosmetic(kind, id);
  const view = getProgressionView(profile);
  if (kind === 'reticle') {
    const chosen = view.cosmetics.find(item => item.kind === kind && item.id === id && item.selected);
    if (chosen && /^#[0-9a-f]{6}$/i.test(chosen.color)) settings?.set?.('gameplay.crosshairColor', chosen.color);
  }
  return profile;
}
