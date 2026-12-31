import { EventBus } from './EventBus.js';
import { DEFAULT_BINDINGS } from './InputManager.js';

export const SETTINGS_STORAGE_KEY = 'vector-null:settings:v1';

const deepClone = (value) => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};
const bool = (value, fallback) => typeof value === 'boolean' ? value : fallback;
const choice = (value, choices, fallback) => choices.includes(value) ? value : fallback;
const color = (value, fallback) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

const defaults = {
  audio: {
    master: 0.8,
    music: 0.45,
    weapons: 0.85,
    effects: 0.75,
    environment: 0.55,
    ui: 0.7,
    muted: false,
  },
  graphics: {
    quality: 'medium',
    exposure: 1.12,
    resolutionScale: 1,
    shadows: true,
    shadowQuality: 'medium',
    antialias: true,
    bloom: true,
    particles: 'medium',
    maxPixelRatio: 1.5,
    fpsLimit: 0,
    adaptiveResolution: true,
  },
  controls: {
    mouseSensitivity: 0.55,
    invertY: false,
    rawInput: true,
    autoReload: true,
    bindings: Object.fromEntries(Object.entries(DEFAULT_BINDINGS).map(([key, value]) => [key, value[0]])),
  },
  gameplay: {
    difficulty: 'normal',
    aimMode: 'hold',
    crouchMode: 'hold',
    fov: 82,
    sprintFov: 92,
    headBob: 0.55,
    cameraShake: 0.65,
    weaponRecoil: 0.85,
    weaponSway: 0.8,
    slideTilt: 0.75,
    hitStop: 0.8,
    enemyHitReaction: 0.85,
    subtitles: true,
    crosshairColor: '#67f7e3',
  },
  accessibility: {
    reducedMotion: false,
    highContrast: false,
    colorBlindMode: 'none',
    screenFlash: 0.65,
    uiScale: 1,
  },
};

const deepFreeze = (value) => {
  Object.freeze(value);
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) deepFreeze(child);
  }
  return value;
};

export const DEFAULT_SETTINGS = deepFreeze(defaults);

// The broad quality selector changes the real renderer controls while
// preserving explicit FPS cap, brightness, audio, input and accessibility.
export const GRAPHICS_QUALITY = deepFreeze({
  low: { quality: 'low', resolutionScale: 0.75, shadows: false, shadowQuality: 'off', antialias: false, particles: 'low', maxPixelRatio: 1 },
  medium: { quality: 'medium', resolutionScale: 1, shadows: true, shadowQuality: 'medium', antialias: true, particles: 'medium', maxPixelRatio: 1.5 },
  high: { quality: 'high', resolutionScale: 1, shadows: true, shadowQuality: 'high', antialias: true, particles: 'high', maxPixelRatio: 1.5 },
});
export const CONFIG_PRESETS = deepFreeze({
  performance: { graphics: { quality: 'low', resolutionScale: 0.75, shadows: false, shadowQuality: 'off', antialias: false, bloom: false, particles: 'low', maxPixelRatio: 1, fpsLimit: 60 } },
  fidelity: { graphics: { quality: 'high', resolutionScale: 1, shadows: true, shadowQuality: 'high', antialias: true, bloom: true, particles: 'high', maxPixelRatio: 1.5, fpsLimit: 0 } },
  comfort: { accessibility: { reducedMotion: true, highContrast: true, screenFlash: 0.1, uiScale: 1.15 }, gameplay: { headBob: 0, cameraShake: 0, slideTilt: 0, hitStop: 0, subtitles: true } },
});

const validBindings = (source) => {
  const result = {};
  for (const [action, fallback] of Object.entries(DEFAULT_BINDINGS)) {
    const candidate = source?.[action];
    if (typeof candidate === 'string' && candidate.length > 0) result[action] = [candidate];
    else if (Array.isArray(candidate)) {
      const inputs = [...new Set(candidate.filter((input) => typeof input === 'string' && input.length > 0))];
      result[action] = inputs.length > 0 ? inputs : fallback[0];
    } else result[action] = fallback[0];
  }
  for(const [action,candidates] of [['cityInteract',['KeyG','KeyH','KeyJ','KeyB']],['inspect',['KeyX','KeyZ','KeyN','KeyM']]]) {
    if(source?.[action]!=null)continue;
    const occupied=new Set(Object.entries(result).filter(([id])=>id!==action).flatMap(([,v])=>Array.isArray(v)?v:[v]));
    result[action]=candidates.find(code=>!occupied.has(code))??result[action];
  }
  return result;
};

export function validateSettings(source = {}) {
  const d = DEFAULT_SETTINGS;
  return {
    audio: {
      master: clamp(source.audio?.master, 0, 1, d.audio.master),
      music: clamp(source.audio?.music, 0, 1, d.audio.music),
      weapons: clamp(source.audio?.weapons, 0, 1, d.audio.weapons),
      effects: clamp(source.audio?.effects, 0, 1, d.audio.effects),
      environment: clamp(source.audio?.environment, 0, 1, d.audio.environment),
      ui: clamp(source.audio?.ui, 0, 1, d.audio.ui),
      muted: bool(source.audio?.muted, d.audio.muted),
    },
    graphics: {
      quality: choice(source.graphics?.quality, ['low', 'medium', 'high'], d.graphics.quality),
      exposure: clamp(source.graphics?.exposure, 0.7, 1.6, d.graphics.exposure),
      resolutionScale: clamp(source.graphics?.resolutionScale, 0.5, 1.25, d.graphics.resolutionScale),
      shadows: source.graphics?.shadowQuality === 'off' ? false : bool(source.graphics?.shadows, d.graphics.shadows),
      shadowQuality: choice(source.graphics?.shadowQuality, ['off', 'low', 'medium', 'high'], d.graphics.shadowQuality),
      antialias: bool(source.graphics?.antialias, d.graphics.antialias),
      bloom: bool(source.graphics?.bloom, d.graphics.bloom),
      particles: choice(source.graphics?.particles, ['low', 'medium', 'high'], d.graphics.particles),
      maxPixelRatio: clamp(source.graphics?.maxPixelRatio, 1, 2, d.graphics.maxPixelRatio),
      adaptiveResolution: bool(source.graphics?.adaptiveResolution,d.graphics.adaptiveResolution),
      fpsLimit: [0, 30, 60, 90, 120, 144].includes(Number(source.graphics?.fpsLimit))
        ? Number(source.graphics.fpsLimit)
        : d.graphics.fpsLimit,
    },
    controls: {
      mouseSensitivity: clamp(source.controls?.mouseSensitivity, 0.1, 4, d.controls.mouseSensitivity),
      invertY: bool(source.controls?.invertY, d.controls.invertY),
      rawInput: bool(source.controls?.rawInput, d.controls.rawInput),
      autoReload: bool(source.controls?.autoReload,d.controls.autoReload),
      bindings: validBindings(source.controls?.bindings),
    },
    gameplay: {
      difficulty: choice(source.gameplay?.difficulty, ['easy', 'normal', 'hard'], d.gameplay.difficulty),
      aimMode: choice(source.gameplay?.aimMode, ['hold', 'toggle'], d.gameplay.aimMode),
      crouchMode: choice(source.gameplay?.crouchMode, ['hold', 'toggle'], d.gameplay.crouchMode),
      fov: clamp(source.gameplay?.fov, 65, 110, d.gameplay.fov),
      sprintFov: clamp(source.gameplay?.sprintFov, 70, 115, d.gameplay.sprintFov),
      headBob: clamp(source.gameplay?.headBob, 0, 1, d.gameplay.headBob),
      cameraShake: clamp(source.gameplay?.cameraShake, 0, 1, d.gameplay.cameraShake),
      weaponRecoil: clamp(source.gameplay?.weaponRecoil, 0, 1, d.gameplay.weaponRecoil),
      weaponSway: Math.round(clamp(source.gameplay?.weaponSway, 0, 1, d.gameplay.weaponSway) * 20) / 20,
      slideTilt: Math.round(clamp(source.gameplay?.slideTilt, 0, 1, d.gameplay.slideTilt) * 20) / 20,
      hitStop: clamp(source.gameplay?.hitStop, 0, 1, d.gameplay.hitStop),
      enemyHitReaction: clamp(source.gameplay?.enemyHitReaction, 0, 1, d.gameplay.enemyHitReaction),
      subtitles: bool(source.gameplay?.subtitles, d.gameplay.subtitles),
      crosshairColor: color(source.gameplay?.crosshairColor, d.gameplay.crosshairColor),
    },
    accessibility: {
      reducedMotion: bool(source.accessibility?.reducedMotion, d.accessibility.reducedMotion),
      highContrast: bool(source.accessibility?.highContrast, d.accessibility.highContrast),
      colorBlindMode: choice(source.accessibility?.colorBlindMode, ['none', 'protanopia', 'deuteranopia', 'tritanopia'], d.accessibility.colorBlindMode),
      screenFlash: clamp(source.accessibility?.screenFlash, 0, 1, d.accessibility.screenFlash),
      uiScale: clamp(source.accessibility?.uiScale, 0.8, 1.3, d.accessibility.uiScale),
    },
  };
}

const merge = (base, patch) => {
  const output = deepClone(base);
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object') {
      output[key] = merge(output[key], value);
    } else {
      output[key] = value;
    }
  }
  return output;
};

export class SettingsManager {
  constructor(options = {}) {
    if (options && typeof options.emit === 'function') options = { eventBus: options };
    this.eventBus = options.eventBus ?? new EventBus();
    this.storageKey = options.storageKey ?? SETTINGS_STORAGE_KEY;
    this.storage = Object.hasOwn(options, 'storage') ? options.storage : this.#globalStorage();
    this.settings = deepClone(DEFAULT_SETTINGS);
    if (options.autoLoad !== false) this.load();
  }

  load() {
    if (!this.storage) return this.getSettings();
    try {
      const serialized = this.storage.getItem(this.storageKey);
      if (!serialized) {
        this.save();
        return this.getSettings();
      }
      const parsed = JSON.parse(serialized);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('Settings root is invalid');
      this.settings = validateSettings(parsed);
      return this.getSettings();
    } catch (error) {
      this.#backupCorruptValue();
      this.settings = deepClone(DEFAULT_SETTINGS);
      this.save();
      this.eventBus.emit('settings:error', { operation: 'load', error });
      return this.getSettings();
    }
  }

  save() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.settings));
      return true;
    } catch (error) {
      this.eventBus.emit('settings:error', { operation: 'save', error });
      return false;
    }
  }

  get(path, fallback) {
    if (!path) return this.getSettings();
    const value = String(path).split('.').reduce((current, key) => current?.[key], this.settings);
    return value === undefined ? fallback : deepClone(value);
  }

  getSettings() {
    return deepClone(this.settings);
  }

  set(path, value) {
    const keys = String(path).split('.').filter(Boolean);
    if (keys.length < 1) throw new TypeError('Setting path cannot be empty');
    const draft = this.getSettings();
    let target = draft;
    for (const key of keys.slice(0, -1)) {
      if (!target[key] || typeof target[key] !== 'object' || Array.isArray(target[key])) target[key] = {};
      target = target[key];
    }
    const previous = this.get(path);
    target[keys.at(-1)] = value;
    if (path === 'graphics.quality' && Object.hasOwn(GRAPHICS_QUALITY, value)) {
      Object.assign(draft.graphics, GRAPHICS_QUALITY[value]);
    }
    if (path === 'graphics.shadowQuality' && ['off','low','medium','high'].includes(value)) {
      draft.graphics.shadows = value !== 'off';
    }
    if (path === 'graphics.shadows' && value === true && draft.graphics.shadowQuality === 'off') {
      draft.graphics.shadowQuality = 'medium';
    }
    this.settings = validateSettings(draft);
    this.save();
    const validatedValue = this.get(path);
    this.eventBus.emit('settings:changed', {
      settings: this.getSettings(),
      path,
      value: validatedValue,
      previous,
    });
    return validatedValue;
  }

  setSetting(category, key, value) {
    return this.set(`${category}.${key}`, value);
  }

  update(patch) {
    const previous = this.getSettings();
    this.settings = validateSettings(merge(this.settings, patch));
    this.save();
    const settings = this.getSettings();
    this.eventBus.emit('settings:changed', { settings, previous });
    return settings;
  }

  patch(patch) {
    return this.update(patch);
  }

  reset() {
    const previous = this.getSettings();
    this.settings = deepClone(DEFAULT_SETTINGS);
    this.save();
    const settings = this.getSettings();
    this.eventBus.emit('settings:changed', { settings, previous, reset: true });
    return settings;
  }

  #backupCorruptValue() {
    if (!this.storage) return;
    try {
      const value = this.storage.getItem(this.storageKey);
      if (value !== null) this.storage.setItem(`${this.storageKey}:corrupt:${Date.now()}`, value);
    } catch {
      // Storage may be blocked; defaults still allow the game to start.
    }
  }

  #globalStorage() {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }
}

export default SettingsManager;
