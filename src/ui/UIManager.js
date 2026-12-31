import { GAME_CONFIG } from '../configs/gameConfig.js';
import { RebirthView } from './RebirthView.js';
import { getRaidInventory } from '../core/raidInventory.js';
import { normalizeModelCustomizations } from '../core/modelCustomizations.js';
import { EvolutionView } from './EvolutionView.js';
import { getContractState } from '../core/contracts.js';
import { getAchievementCatalog } from '../core/runProgression.js';
import { ArmoryView } from './ArmoryView.js';
import { getArmoryState } from '../core/armoryEconomy.js';
import { CLASS_DEFINITIONS, CLASS_ORDER, CLASS_SKILLS, classSkillBudget, normalizeClassLoadout } from '../configs/classConfigs.js';
import { LevelEditor } from './LevelEditor.js';
import { CAMPAIGN_CHAPTERS, CAMPAIGN_EPILOGUE, CAMPAIGN_ART, isCampaignComplete, getCampaignChapter, isCampaignChapterUnlocked, getNextCampaignChapter } from '../configs/campaignConfigs.js';
import {blankTrack,encodeTrack,decodeTrack,reachableTrack,startTrack,walkTrack,sampleTrack,START,FINISH} from './TrackWorkshop.js';
import { CONFIG_PRESETS } from '../core/SettingsManager.js';
const DIFFICULTIES = {
  easy: ['Синхронизация', 'Больше ресурсов и мягче темп директора.'],
  normal: ['Оперативная', 'Сбалансированный протокол Нулевой решётки.'],
  hard: ['Разрыв', 'Плотные волны, меньше ресурсов, агрессивный директор.'],
};

const MAPS = Object.freeze({
  'night-city': {label:'Night City · Город Разлома',code:'RB-01',detail:'Настоящие улицы, здания, этажи, лифты и крыши.'},
  'night-district': {
    label: 'Night District · Ночной район', code: 'RW-01',
    detail: 'Неоновые кварталы, крыши, переулки и многоуровневые перекрёстки.',
  },
  'iron-foundry': {
    label: 'Iron Foundry · Стальная литейная', code: 'RW-02',
    detail: 'Реакторные залы, промышленные платформы и высокие переходы.',
  },
  'frost-station': {
    label: 'Frost Station · Полярная станция', code: 'RW-03',
    detail: 'Заснеженные лаборатории, ледяные секторы и закрытые проходы.',
  },
  'orbital-rift': {
    label: 'Orbital Rift · Орбитальный разлом', code: 'RW-04',
    detail: 'Космическая станция, соединённые платформы и гравитационные аномалии.',
  },
  'null-grid': {
    label: 'Нулевая решётка',
    code: '07-A',
    detail: 'Сбалансированный комплекс с перестраиваемыми мостами и укрытиями.',
  },
  'sunken-relay': {
    label: 'Затонувший ретранслятор',
    code: '12-S',
    detail: 'Прямоугольный грузовой двор с длинными прострелами и тесными контейнерными проходами.',
  },
  'sky-foundry': {
    label: 'Небесная литейная',
    code: '31-F',
    detail: 'Трёхъярусная литейная над облаками с воздушными потоками и перепадами высоты.',
  },
});

const RIFT_MAPS = Object.freeze(['night-city','night-district','iron-foundry','frost-station','orbital-rift']);

const MODES = Object.freeze({
  raid:{label:'Рейд',badge:'REBIRTH',description:'Исследуйте город, соберите ресурсный груз и эвакуируйтесь.',glyph:'⬡'},
  expedition: { label: 'Экспедиция', badge: 'EVOLUTION', description: 'Разведка, выбор маршрута и эвакуация с новым кодом операции.', glyph: '✧' },
  story: { label: 'Сюжет', badge: 'THE BREACH', description: 'Пять глав, интерактивные сцены и финальная операция.', glyph: '◈' },
  'boss-rush': { label: 'Арена боссов', badge: 'Боссы', description: 'Четыре последовательных испытания.', glyph: '✦' },
  endless: { label: 'Бесконечность', badge: 'Рекорд', description: 'Разные составы волн, контуры риска с бонусами, страж каждые пять раундов.', glyph: '∞' },
  run: { label: 'Прогон', badge: 'Классика', description: 'Стабилизируйте узлы и завершайте этапы комплекса.', glyph: '◈' },
  tutorial: { label: 'Обучение', badge: 'Начало', description: 'Освойте базовые системы в коротком протоколе.', glyph: '◇' },
  practice: { label: 'Практика', badge: 'Свободно', description: 'Изучите движение и окружение в своём темпе.', glyph: '⌗' },
  trial: { label: 'Испытание', badge: 'Маршрут', description: 'Пройдите контрольные точки и проверьте результат.', glyph: '↗' },
  survival: { label: 'Выживание', badge: 'Волны', description: 'Продержитесь в меняющемся комплексе.', glyph: '≋' },
  daily: { label: 'Дневное задание', badge: 'UTC', description: 'Единый вариант комплекса на день с фиксированными условиями.', glyph: '✳' },
});
const MODE_LABEL = (mode) => MODES[mode === 'normal' ? 'run' : mode]?.label ?? MODES.run.label;

function mapGraphic(id) {
  // Native vector artwork, not a purported in-game screenshot.
  const shapes = {
    'night-district': '<g stroke="#f08fe4" stroke-width="1" fill="#36294b"><path d="M37 78 72 60 99 72 65 91Z"/><path d="M37 78V31l35-17 27 14v44L65 91V45Z"/><path d="M65 45 99 28M37 31l28 14M122 84V31l35-19 42 21v53l-43 21Z"/><path d="M122 31l34 19 43-17M156 50v57"/></g><g stroke="#79f8ff" stroke-width="1.5"><path d="M37 45l28 14m-28 1 28 14m91-10 43-20m-43 34 43-19m-43 34 30-14"/><path d="M99 77l23-12m-22 18 23-11"/></g><path d="M67 100l34-16 32 16 32-16" stroke="#f1dbff" stroke-dasharray="4 3" fill="none"/>',
    'iron-foundry': '<g stroke="#f4b65d" stroke-width="1" fill="#3c3029"><path d="M48 75 110 44 185 80 125 112Z"/><path d="M48 75v12l77 36 60-31V80M125 112v11"/><path d="M74 66V30l20-10 20 10v36l-20 11Z"/><path d="M74 30l20 10 20-10M94 40v37"/><path d="M142 77V39l19-9 20 10v38l-20 10Z"/><path d="M142 39l19 11 20-10M161 50v38"/></g><g stroke="#ffdb9a" stroke-width="2"><path d="M114 44h28m-28 8h28M65 83l52 24m-42-9 20-10m11 20 20-10"/></g><path d="M95 18v-8m67 16v-8" stroke="#ff7850" stroke-dasharray="3 3"/>',
    'frost-station': '<g fill="#254451" stroke="#c0f1ff" stroke-width=".9"><path d="M34 79 94 49 128 65 68 96Z"/><path d="M34 79V61l60-30 34 17v17L68 96V78Z"/><path d="M68 78 128 48M34 61l34 17"/><path d="M139 60l39-20 43 23-40 20Z"/><path d="M139 60V42l39-20 43 22v19l-40 20V64Z"/><path d="M181 64l40-20M139 42l42 22"/></g><path d="M93 89l49-25 16 9-50 26Z" fill="#6ba6bd" stroke="#e1faff"/><g stroke="#e1faff" opacity=".8"><path d="M72 18v14m-7-7h14m-11-5 10 10m0-10-10 10M208 93v14m-7-7h14M130 18v10m-5-5h10"/></g>',
    'orbital-rift': '<g fill="#25324d" stroke="#bca6ff" stroke-width="1"><path d="M39 64 77 44 114 64 77 86Z"/><path d="M39 64v8l38 20 37-20V64m-37 22v6"/><path d="M147 73l40-20 34 20-35 22Z"/><path d="M147 73v9l39 20 35-20V73m-35 22v7"/><path d="M105 34l26-13 25 13-25 13Z"/><path d="M105 34v9l26 14 25-14v-9m-25 13v10"/></g><g fill="none" stroke="#78e6ff" stroke-width="2" stroke-dasharray="3 4"><path d="M112 65l35 9M91 52l19-12M154 43l24 18"/></g><ellipse cx="130" cy="68" rx="33" ry="19" fill="#8f59f0" fill-opacity=".09" stroke="#bca6ff"/><circle cx="130" cy="68" r="5" fill="#eee9ff"/>',
    'null-grid': '<g fill="#18373f" stroke="#92dfdf" stroke-width=".85"><path d="M66 70 130 40 194 70 129 101Z"/><path d="M39 54 63 42 100 59 77 70Z"/><path d="M159 49 181 36 216 55 193 68Z"/><path d="M113 28 130 20 148 28 130 37Z"/></g><g stroke="#5bacae" fill="none"><path d="M66 70v19l63 32 65-32V70M129 101v20M39 54v15l38 20V70M193 68v17l23-12V55"/><path d="M77 70v15M100 58v10M159 49v10"/><path d="M115 53 130 45 147 53 130 61Z"/></g><g fill="#c6fff7"><circle cx="130" cy="71" r="2"/><circle cx="63" cy="57" r="2"/><circle cx="194" cy="53" r="2"/></g>',
    'sunken-relay': '<g stroke="#9aced8" stroke-width=".8" fill="#28424b"><path d="M49 73 143 28 213 59 119 105Z"/><path d="M49 73v12l70 31 94-45V59M119 105v11"/><path d="M65 70 106 50 126 60 85 81Z"/><path d="M65 70v-16l41-20 20 10v16L85 81V65Z"/><path d="M65 54 85 65 126 44"/><path d="M134 49 171 31 190 40 153 59Z"/><path d="M153 59v16l37-18V40"/></g><path d="M53 88 95 108M150 98 210 70" stroke="#76e7e0" fill="none" stroke-dasharray="3 5"/>',
    'sky-foundry': '<g fill="#2a354f" stroke="#9bccec" stroke-width=".8"><path d="M42 79 126 38 216 79 129 120Z"/><path d="M98 37 140 17 183 37 140 57Z"/><path d="M98 37v11l42 19 43-19V37M140 57v10"/><path d="M59 60 89 46 120 60 89 75Z"/><path d="M59 60v12l30 15 31-15V60M89 75v12"/></g><g stroke="#bce9ff" fill="none"><path d="M129 120V87M42 79v10l87 41 87-41V79M140 67v26M183 48v25M98 48v24"/><path d="M135 107 135 83m-4 5 4-5 4 5M179 86v-15m-4 5 4-5 4 5" stroke-dasharray="3 2"/></g>',
  };
  return `<svg class="map-art" viewBox="0 0 256 136" fill="none" aria-hidden="true" focusable="false"><path d="M128 8 247 68 128 129 9 68Z" fill="#0c1a28" stroke="#538c9f" stroke-width=".6"/><path d="m9 68 119 61 119-61M128 8v121M40 52l119 60M71 37l119 60M101 22l119 60M40 84l119-61M71 100l119-61M101 115l119-61" stroke="#8dc0c8" stroke-opacity=".13" stroke-width=".6"/>${shapes[id] ?? shapes['null-grid']}<path d="M12 17v-6h10m222 6v-6h-10M12 119v6h10m222-6v6h-10" stroke="#b2ecf6" stroke-opacity=".62"/></svg>`;
}

function gateGraphic() {
  return `<svg class="mission-gate" viewBox="0 0 620 248" fill="none" role="presentation" aria-hidden="true" focusable="false"><defs><linearGradient id="gate-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#151d2b"/><stop offset="1" stop-color="#213741"/></linearGradient><radialGradient id="gate-portal"><stop stop-color="#c5fff3" stop-opacity=".85"/><stop offset=".26" stop-color="#56e3c9" stop-opacity=".3"/><stop offset="1" stop-color="#80e3d7" stop-opacity="0"/></radialGradient><linearGradient id="gate-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#b9fff0"/><stop offset="1" stop-color="#6b86ac" stop-opacity=".2"/></linearGradient></defs>
    <path d="M0 204 310 96 620 204M0 224 310 117 620 224M52 248 310 142 568 248M161 248 310 178 459 248M310 92v156M120 144 290 248M500 144 330 248" stroke="#b0d1d6" stroke-opacity=".13"/>
    <ellipse cx="437" cy="115" rx="128" ry="104" fill="url(#gate-portal)"/><path d="M369 28 437 10 508 35 538 108 507 185 436 218 362 186 332 111Z" fill="url(#gate-fade)" stroke="#447c89" stroke-width="2"/><path d="M384 48 437 32 491 51 515 109 492 168 437 192 381 167 357 111Z" fill="#152a32" stroke="#7ea5ad" stroke-width="1"/><path d="M395 65 437 50 478 66 499 110 477 154 437 172 394 153 375 111Z" fill="url(#gate-portal)" stroke="url(#gate-rim)" stroke-width="2.4"/><path d="M437 77 462 111 437 142 412 111Z" stroke="#98f1dc" stroke-opacity=".8" stroke-width="1.5"/><path d="M332 111h25m158-2h23m-101 83v26m0-208v22" stroke="#8de0d9" stroke-width="2"/><circle cx="437" cy="111" r="5" fill="#d2fff5"/><circle cx="437" cy="111" r="32" fill="#7cdfbf" fill-opacity=".09" stroke="#8de8d1" stroke-dasharray="3 7"/><path d="M367 210 345 239h183l-22-29M328 245h219" fill="#253b48" stroke="#5eacaa" stroke-opacity=".55"/><path d="M243 88 318 68M238 96l60-16m238-20 52 16m-49-9 24 7" stroke="#8de0d9" stroke-opacity=".36"/><g fill="#a3d8d6"><circle cx="310" cy="60" r="2"/><circle cx="555" cy="128" r="1.5"/><circle cx="269" cy="142" r="1.6"/><circle cx="520" cy="23" r="1.2"/></g></svg>`;
}

const DEFAULT_SETTINGS = Object.freeze({
  audio: { master: 0.8, music: 0.45, weapons: 0.85, effects: 0.75, environment: 0.6, ui: 0.7, muted: false },
  graphics: { quality: 'high', exposure: 1.12, resolutionScale: 1, shadows: true, shadowQuality: 'medium', antialias: true, bloom: true, particles: 'high', maxPixelRatio: 1.5, fpsLimit: 0, adaptiveResolution:true },
  controls: {
    mouseSensitivity: 0.55,
    invertY: false,
    rawInput: true,
    autoReload:true,
    bindings: { forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', crouch: 'ControlLeft', dash: 'KeyQ', overdrive: 'KeyF', classAbility: 'KeyV',cityInteract:'KeyG',inspect:'KeyX', interact: 'KeyE', reload: 'KeyR' },
  },
  gameplay: { difficulty: 'normal', fov: 82, sprintFov: 92, headBob: 0.55, cameraShake: 0.65, weaponRecoil: 0.85, weaponSway: 0.8, slideTilt: 0.75, hitStop: 0.8, enemyHitReaction: 0.85, subtitles: true, crosshairColor: '#64f4ff', aimMode: 'hold', crouchMode: 'hold' },
  accessibility: { reducedMotion: false, highContrast: false, colorBlindMode: 'none', screenFlash: 0.65, uiScale: 1 },
});

const TUTORIAL_STEPS = [
  ['ПРОТОКОЛ // 01', 'Навигация', 'Двигайтесь от отметки к активному фазовому узлу.', ['W', 'A', 'S', 'D']],
  ['ПРОТОКОЛ // 02', 'Импульс движения', 'Удерживайте спринт и совершайте рывок, чтобы сменить вектор атаки.', ['SHIFT', 'Q']],
  ['ПРОТОКОЛ // 03', 'Огневой контакт', 'Левая кнопка стреляет, правая сужает прицел. Разные платформы заряжают Momentum; F запускает готовый Overdrive.', ['ЛКМ', 'ПКМ', '1', '2', '3', '4', '5', 'F']],
  ['ПРОТОКОЛ // 04', 'Стабилизация узла', 'Подойдите к маркеру цели и удерживайте взаимодействие до завершения сканирования.', ['E']],
  ['ПРОТОКОЛ // 05', 'Сдвиг реальности', 'Магентовая метка обозначает перестраиваемые секции. До Сдвига займите безопасный маршрут.', []],
];

const HITMARKER_PROFILES = Object.freeze({
  body: Object.freeze({ duration: 110, label: '', strength: 1 }),
  headshot: Object.freeze({ duration: 165, label: 'ТОЧНО', strength: 2 }),
  kill: Object.freeze({ duration: 225, label: 'ЛИКВ', strength: 3 }),
});

const NUMBER_FORMAT = new Intl.NumberFormat('ru-RU');
const clamp = (value, min = 0, max = 1) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : min;
};
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const percent = (value) => clamp(Number(value) > 1 ? Number(value) / 100 : Number(value)) * 100;
const formatInteger = (value) => NUMBER_FORMAT.format(Math.max(0, Math.round(finite(value))));
const formatDuration = (value) => {
  const seconds = Math.max(0, Math.floor(finite(value)));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const escapeHTML = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

function deepMerge(base, patch) {
  const result = Array.isArray(base) ? [...base] : { ...base };
  if (!patch || typeof patch !== 'object') return result;
  Object.entries(patch).forEach(([key, value]) => {
    result[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? deepMerge(result[key] ?? {}, value)
      : value ?? result[key];
  });
  return result;
}

function getPath(object, path, fallback) {
  const value = String(path).split('.').reduce((current, key) => current?.[key], object);
  return value === undefined ? fallback : value;
}

function setPath(object, path, value) {
  const keys = String(path).split('.');
  let target = object;
  keys.slice(0, -1).forEach((key) => {
    if (!target[key] || typeof target[key] !== 'object') target[key] = {};
    target = target[key];
  });
  target[keys.at(-1)] = value;
}

function humanKey(code) {
  if (Array.isArray(code)) return code.map((entry) => humanKey(entry)).join(' / ');
  const names = { Space: 'Пробел', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', Escape: 'Esc' };
  return names[code] ?? String(code ?? '').replace(/^Key/, '').replace(/^Digit/, '');
}

/** DOM-only UI. Gameplay mutations are emitted as `ui:*` intents. */
export class UIManager {
  constructor({ eventBus, settingsManager, saveManager, root, uiRoot } = {}) {
    this.eventBus = eventBus ?? null;
    this.settingsManager = settingsManager ?? null;
    this.saveManager = saveManager ?? null;
    this.root = root ?? uiRoot ?? (typeof document !== 'undefined' ? document.querySelector('#app') : null);
    this.initialized = false;
    this.activeView = 'boot';
    this.returnView = 'main-menu';
    this.settingsTab = 'graphics';
    this.profile = null;
    this.settings = deepMerge(DEFAULT_SETTINGS, {});
    this.difficulty = 'normal';
    this.mapId = 'night-district';
    this.selectedMode = 'run';
    this.modeInfo = null;
    this.hudState = {};
    this.options = [];
    this.lastKillfeedKey = '';
    this.lastWarningKey = '';
    this.overdriveDisplayDuration = 0;
    this.disposers = [];
    this.timers = new Set();
    this.warningTimer = null;
    this.warningInterval = null;
    this.warningHideTimer = null;
    this.hitmarkerTimer = null;
    this.bindingCapture = null;
    this.inputActivationRequested = false;
    this._onRootClick = this._onRootClick.bind(this);
    this._onRootInput = this._onRootInput.bind(this);
    this._onRootChange = this._onRootChange.bind(this);
    this._onRootKeydown = this._onRootKeydown.bind(this);
    this._onFullscreenChange = this._onFullscreenChange.bind(this);
  }

  init() {
    if (this.initialized) return this;
    if (!this.root) throw new Error('[UIManager] Контейнер #app не найден.');
    this.root.classList.add('ui-root');
    this.root.dataset.view = 'boot';
    this.root.innerHTML = this._shellMarkup();
    this.screen = this.root.querySelector('[data-ui-screen]');
    this.hud = this.root.querySelector('[data-ui-hud]');
    this.tutorial = this.root.querySelector('[data-ui-tutorial]');
    this.warning = this.root.querySelector('[data-ui-warning]');
    this.toastRegion = this.root.querySelector('[data-ui-toasts]');
    this.crosshair = this.root.querySelector('[data-ui-crosshair]');
    this.hitmarker = this.root.querySelector('[data-ui-hitmarker]');
    this.inputActivation = this.root.querySelector('[data-ui-input-activation]');
    this.root.addEventListener('click', this._onRootClick);
    this.root.addEventListener('input', this._onRootInput);
    this.root.addEventListener('change', this._onRootChange);
    this.root.addEventListener('keydown', this._onRootKeydown);
    document.addEventListener('fullscreenchange', this._onFullscreenChange);
    const unsubscribe = this.eventBus?.on?.('settings:changed', ({ settings } = {}) => {
      if (!settings) return;
      this.settings = deepMerge(DEFAULT_SETTINGS, settings);
      this._applyAccessibilitySettings();
    });
    if (typeof unsubscribe === 'function') this.disposers.push(unsubscribe);
    this._readSettings();
    this._applyAccessibilitySettings();
    this.initialized = true;
    return this;
  }

  _shellMarkup() {
    return `<div class="ui-noise" aria-hidden="true"></div><div class="ui-vignette" aria-hidden="true"></div><div class="overdrive-screen-effect" aria-hidden="true"><i></i><i></i></div>
      <div class="ui-screen" data-ui-screen></div>
      <section class="hud" data-ui-hud hidden aria-label="Игровой интерфейс">
        <section class="hud-objective hud-panel" data-hud-panel="objective"><header><span data-hud="phase">ФАЗА 01</span><b>ТЕКУЩАЯ ЗАДАЧА</b></header><strong data-hud="objective">Ожидание протокола</strong><p data-hud="objective-detail">Сканирование окружения</p><div class="objective-progress"><span data-meter="objective"></span><output data-hud="objective-progress">0%</output></div></section>
        <section class="city-interact hud-panel" data-hud-panel="city-interact" hidden><kbd data-hud="city-key">G</kbd><strong data-hud="city-label"></strong></section><section class="hud-mode hud-panel" data-hud-panel="mode" hidden><span data-hud="mode-label"></span><strong data-hud="mode-detail"></strong><small data-hud="mode-badges"></small></section>
        <section class="rift-event hud-panel" data-hud-panel="rift-event" hidden><span data-hud="rift-district"></span><strong data-hud="rift-title"></strong><small data-hud="rift-detail"></small></section>
        <section class="hud-anomaly hud-panel" data-hud-panel="anomaly"><div class="anomaly-radar" aria-hidden="true"><i></i><i></i><i></i></div><div><span>АНОМАЛИЯ</span><strong data-hud="anomaly">Сеть стабильна</strong></div><output data-hud="shift-countdown">СИНХРОН</output></section>
        <div class="hud-score"><div class="coin-pending" data-hud-panel="coins" hidden><span>МОНЕТЫ ЗА БОЙ</span><strong data-hud="coins">+0</strong><small>после результата</small></div><div data-hud-panel="score"><span>СЧЁТ</span><strong data-hud="score">0</strong></div><div data-hud-panel="combo"><span>СЕРИЯ</span><strong data-hud="combo">×1</strong></div></div>
        <section class="momentum-card hud-panel" data-hud-panel="momentum" data-rank="D" role="meter" aria-label="Momentum" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="momentum-rank"><span>STYLE</span><strong data-hud="momentum-rank">D</strong></div><div class="momentum-readout"><header><span>MOMENTUM</span><b data-hud="momentum-multiplier">×1.00</b></header><div class="momentum-meter"><i data-meter="momentum"></i><b></b><b></b><b></b></div><div class="momentum-action"><strong data-hud="momentum-action">ДЕРЖИТЕ ТЕМП</strong><output data-hud="momentum-action-time"></output></div></div></section>
        <section class="story-radio hud-panel" data-hud-panel="story-radio" hidden><span data-hud="story-speaker"></span><p data-hud="story-line"></p></section><div class="killfeed" data-hud="killfeed" aria-live="polite" aria-label="Уведомления о ликвидациях"></div>
        <div class="damage-direction" aria-hidden="true"><i data-damage="front"></i><i data-damage="right"></i><i data-damage="back"></i><i data-damage="left"></i></div>
        <div class="interact-prompt" data-hud-panel="interact" hidden><kbd data-hud="interact-key">E</kbd><div><span data-hud="interact-action">ВЗАИМОДЕЙСТВИЕ</span><strong data-hud="interact-label">Активировать</strong></div><div class="interact-hold"><i data-meter="interact"></i></div></div>
        <div class="hud-vitals">
          <section class="vital-card vital-card--health hud-panel" data-hud-panel="health"><header><span>СОСТОЯНИЕ</span><b>HP</b></header><div><strong data-hud="health">100</strong><small>/100</small></div><div class="segmented-meter"><span data-meter="health"></span><i></i><i></i><i></i></div></section>
          <section class="vital-card vital-card--armor hud-panel" data-hud-panel="armor"><header><span>БРОНЯ</span><b>AR</b></header><div><strong data-hud="armor">0</strong><small>/100</small></div><div class="segmented-meter"><span data-meter="armor"></span><i></i><i></i><i></i></div></section>
        </div>
        <div class="hud-abilities"><section class="dash-indicator hud-panel" data-hud-panel="dash"><div class="dash-ring"><i data-meter="dash"></i><b>Q</b></div><div><span>РЫВОК</span><strong data-hud="dash">ГОТОВ</strong></div></section><section class="overdrive-indicator hud-panel" data-hud-panel="overdrive" role="status" aria-live="polite"><div class="overdrive-ring"><i data-meter="overdrive"></i><b data-hud="overdrive-key">F</b></div><div><span>OVERDRIVE</span><strong data-hud="overdrive-status">ЗАРЯД 0%</strong><small data-hud="overdrive-time"></small></div></section><section class="parkour-indicator hud-panel" data-hud-panel="parkour" hidden><span>ПАРКУР</span><strong data-hud="parkour-label"></strong><small data-hud="parkour-time"></small></section><section class="class-hud hud-panel" data-hud-panel="class" hidden><div><kbd data-hud="class-key">V</kbd><b data-hud="class-name"></b></div><strong data-hud="class-ability"></strong><small data-hud="class-cooldown"></small></section><div class="hud-upgrades" data-hud="upgrades" aria-label="Активные улучшения"></div></div>
        <section class="ammo-card hud-panel" data-hud-panel="ammo"><header><span data-hud="weapon">ИМПУЛЬСНЫЙ КАРАБИН</span><b>01</b></header><div class="ammo-readout"><strong data-hud="ammo">24</strong><i>/</i><span data-hud="reserve">120</span></div><footer><kbd data-hud="reload-key">R</kbd><span data-hud="reload-status">АВТО · ВКЛ</span></footer></section>
        <div class="crosshair" data-ui-crosshair data-state="default" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>
        <div class="hitmarker" data-ui-hitmarker data-type="body" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      </section>
      <section class="tutorial-layer" data-ui-tutorial hidden></section>
      <section class="input-activation" data-ui-input-activation hidden role="status" aria-live="polite" aria-atomic="true"><span aria-hidden="true"><i></i>КАНАЛ ВВОДА</span><strong>Кликните по сцене, чтобы активировать управление</strong><small>После активации доступны WASD и обзор мышью</small></section>
      <section class="warning-banner" data-ui-warning hidden role="alert" aria-live="assertive"><div class="warning-chevron" aria-hidden="true">///</div><div><p>ВНИМАНИЕ // НЕСТАБИЛЬНАЯ ГЕОМЕТРИЯ</p><h2 data-warning-title>СДВИГ РЕАЛЬНОСТИ</h2><span data-warning-detail>Освободите опасную зону</span><i class="warning-progress" data-warning-bar></i></div><output data-warning-countdown>5.0</output></section>
      <section class="toast-region" data-ui-toasts aria-live="polite" aria-label="Уведомления"></section>`;
  }

  showLoading(progress = 0, text = 'Инициализация комплекса') {
    this._ensureInit();
    const value = percent(progress);
    this._hideHud();
    this._showScreen(`<main class="loading-screen" aria-labelledby="loading-title"><div class="loading-grid" aria-hidden="true"></div><div class="loading-core">
      <div class="brand-mark"><span>VECTOR</span><i>//</i><strong>NULL</strong></div><p class="eyebrow">ЗАГРУЗКА НУЛЕВОЙ РЕШЁТКИ</p><h1 id="loading-title">${escapeHTML(text)}</h1>
      <div class="loading-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(value)}"><span style="--progress:${value}%"></span></div>
      <div class="loading-readout"><span>SYS.BOOT</span><output>${Math.round(value)}%</output></div><p class="loading-tip">Перестройка арены всегда предупреждается маркером и звуковым сигналом.</p>
    </div></main>`, 'loading');
  }

  showMainMenu(profile = this.profile) {
    this._ensureInit();
    this._hideWarning(true);
    this.profile = profile ?? this.profile ?? this._cachedProfile();
    if (MAPS[this.profile?.mapId]) this.mapId = this.profile.mapId;
    this._readSettings();
    this.difficulty = getPath(this.settings, 'gameplay.difficulty', this.difficulty);
    if (!Object.hasOwn(DIFFICULTIES, this.difficulty)) this.difficulty = 'normal';
    if (!Object.hasOwn(MODES, this.selectedMode)) this.selectedMode = 'run';
    if (!MAPS[this.mapId]) this.mapId = 'night-district';
    this.returnView = 'main-menu';
    this._hideHud();
    const stats = this.profile?.stats ?? {};
    const progression = this.profile?.progression ?? {};
    const armory=getArmoryState(this.profile??{});
    const tutorialCompleted = Boolean(this.profile?.tutorialCompleted ?? this.profile?.tutorialComplete);
    const selectedMap = MAPS[this.mapId];
    const difficultyButtons = Object.entries(DIFFICULTIES).map(([key, [label, detail]], index) =>
      `<button class="difficulty-option" type="button" data-action="difficulty" data-value="${key}" aria-pressed="${key === this.difficulty}"><span class="difficulty-marks" aria-hidden="true">${[0, 1, 2].map(n => `<i class="${n <= index ? 'is-filled' : ''}"></i>`).join('')}</span><b>${label}</b><small>${detail}</small></button>`).join('');
    const mapButtons = (ids) => ids.map(id => [id,MAPS[id]]).map(([id, map]) =>
      `<button class="map-option" type="button" role="radio" data-action="map" data-value="${id}" aria-checked="${id === this.mapId}" tabindex="${id === this.mapId ? 0 : -1}"><span class="map-artbox"><img class="sector-photo" src="${id==='night-city'?'./rebirth-worlds/':RIFT_MAPS.includes(id)?'./evolution-worlds/':'./detail-worlds/'}${id}.webp" alt="" decoding="async" loading="lazy"><small class="map-code">${escapeHTML(map.code)}</small></span><b>${escapeHTML(map.label)}</b><span>${escapeHTML(map.detail)}</span></button>`).join('');
    const modeButtons = Object.entries(MODES).filter(([id]) => id !== 'daily').map(([id, mode]) => `<button class="mode-option" type="button" data-action="mode" data-value="${id}" aria-pressed="${id === this.selectedMode}"><span class="mode-glyph" aria-hidden="true">${mode.glyph}</span><span class="mode-copy"><b>${id === 'tutorial' && tutorialCompleted ? 'Повторить обучение' : mode.label}</b><small>${mode.description}</small></span><span class="mode-badge">${mode.badge}</span></button>`).join('');
    const daily = this._dailyChallenge();
    const chapterCount=CAMPAIGN_CHAPTERS.length;
    const finished=new Set(Array.isArray(progression.campaignCompleted)?progression.campaignCompleted:[]);
    const campaignDone=CAMPAIGN_CHAPTERS.filter(ch=>finished.has(ch.id)).length;
    const chapterProgress=Math.round(campaignDone/Math.max(1,chapterCount)*100);
    this._showScreen(`<main class="menu-screen menu-screen--v2" aria-labelledby="main-menu-title">
      <div class="menu-wrap">
        <header class="menu-topbar"><div class="menu-wordmark" aria-label="Vector Null"><span class="brand-sign">V<span>//</span>N</span><span class="brand-title">Vector<span>//</span>Null<small>Командный центр · ${GAME_CONFIG.version}</small></span></div><div class="menu-top-actions"><span class="system-status"><i></i><span>Локальный профиль</span></span><button class="armory-menu-button" type="button" data-action="armory" aria-label="Арсенал и баланс игровых монет"><span aria-hidden="true">◈</span><b>${formatInteger(armory.coins)}</b><small>МОНЕТЫ</small></button><button class="icon-button" type="button" data-action="settings" aria-label="Настройки" title="Настройки">⚙</button><button class="icon-button" type="button" data-action="fullscreen" aria-label="Полноэкранный режим" title="Полный экран">⛶</button></div></header>
        <section class="mission-banner breach-banner" aria-label="THE BREACH — главное меню">
          <div class="banner-art breach-banner-art"><img src="./rebirth-worlds/night-city.webp" alt="" decoding="async" fetchpriority="high"></div>
          <div class="breach-rift-mark" aria-hidden="true"><i></i><i></i><i></i><span>07 / RIFT</span></div>
          <div class="banner-copy breach-copy">
            <span class="breach-edition"><i></i> VECTOR//NULL <b>1.0</b> <span>ПОЛНОЦЕННЫЙ РЕЛИЗ</span></span>
            <h1 id="main-menu-title">THE <span>BREACH</span><small>ПРОТОКОЛ ПОСЛЕДНЕГО РАССВЕТА</small></h1>
            <p>Разлом уже внутри комплекса. Выясните, кто удерживает цикл, пройдите через изменившиеся миры и доведите операцию до конца.</p>
            <div class="breach-actions"><button type="button" class="breach-primary" data-action="campaign"><span>Сюжетная кампания</span><b>→</b></button><button type="button" class="breach-secondary" data-action="mode" data-value="endless" aria-pressed="${this.selectedMode==='endless'}">Бесконечность ∞</button><button type="button" class="breach-secondary" data-action="case">Кейсы · 50 монет</button></div>
          </div>
          <aside class="breach-status" aria-label="Прогресс кампании">
            <span>ОПЕРАЦИЯ // 07</span><strong>${campaignDone}<small> / ${chapterCount}</small></strong><p>Глав завершено</p>
            <div class="breach-track" role="progressbar" aria-label="Прогресс кампании" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${chapterProgress}"><i style="width:${chapterProgress}%"></i></div>
            <small>Локальные сохранения · 8 миров</small>
          </aside>
          <div class="breach-file-mark" aria-hidden="true">VN / 001 <span>◆</span> СИГНАЛ ПРИНЯТ</div>
        </section>
        <section class="breach-quick" aria-label="Быстрые действия">
          <button type="button" data-action="raid"><span class="breach-quick-icon" aria-hidden="true">⬡</span><span><b>Рейд в Night City</b><small>Город, добыча и эвакуация</small></span><i>→</i></button>
          <button type="button" data-action="expeditions"><span class="breach-quick-icon" aria-hidden="true">✧</span><span><b>Экспедиции</b><small>Маршруты и хранители</small></span><i>→</i></button>
          <button type="button" data-action="progression"><span class="breach-quick-icon" aria-hidden="true">◈</span><span><b>Путь оператора</b><small>Прогресс, награды и облики</small></span><i>→</i></button>
          <button type="button" data-action="armory"><span class="breach-quick-icon" aria-hidden="true">✦</span><span><b>Арсенал</b><small>${formatInteger(armory.coins)} монет · коллекция</small></span><i>→</i></button>
        </section>
        <p class="desktop-input-notice">FPS рассчитан на клавиатуру и мышь. На сенсорном экране доступна мастерская трасс.</p>
        <div class="menu-columns"><section class="menu-config">
          <div class="menu-section-heading"><div><span class="section-index">01</span><h2>Выберите режим</h2></div><span>Свой способ исследовать комплекс</span></div>
          <div class="mode-options" role="group" aria-label="Режим игры">${modeButtons}<button class="mode-option mode-option--daily" type="button" data-action="mode" data-value="daily" aria-pressed="${this.selectedMode === 'daily'}"><span class="mode-glyph" aria-hidden="true">✳</span><span class="mode-copy"><b>Дневное задание</b><small>${escapeHTML(daily.date)} UTC · общие условия</small></span><span class="mode-badge">Сегодня</span></button></div>
          <div class="menu-section-heading menu-section-heading--map"><div><span class="section-index">02</span><h2>Выберите полигон</h2></div><span data-map-detail>${escapeHTML(selectedMap.detail)}</span></div>
          <div class="world-select" role="radiogroup" aria-label="Выбор карты">
            <section class="world-select-group"><header><b>RIFTWORLDS</b><span>МИРЫ РАЗЛОМА</span></header><div class="map-options rift-map-options">${mapButtons(RIFT_MAPS)}</div></section>
            <section class="world-select-group world-select-classic"><header><b>CLASSIC</b><span>03 / ИСХОДНЫЕ АРЕНЫ</span></header><div class="map-options">${mapButtons(Object.keys(MAPS).filter(id=>!RIFT_MAPS.includes(id)))}</div></section>
          </div>
          <div class="menu-section-heading menu-section-heading--difficulty"><div><span class="section-index">03</span><h2>Сложность</h2></div><span data-difficulty-detail>${escapeHTML(DIFFICULTIES[this.difficulty][1])}</span></div>
          <div class="difficulty-options" role="group" aria-label="Сложность">${difficultyButtons}</div>
        </section><aside class="menu-sidebar" aria-label="Настройки сеанса и профиль">
          <section class="mission-summary"><span class="menu-kicker"><i></i> План сеанса</span><h2 data-mode-selection>${escapeHTML(MODE_LABEL(this.selectedMode))}</h2><p data-mode-description>${escapeHTML(MODES[this.selectedMode].description)}</p><dl class="session-details"><div><dt>Полигон</dt><dd data-map-selection>${escapeHTML(selectedMap.label)}</dd></div><div><dt>Сложность</dt><dd data-difficulty-selection>${escapeHTML(DIFFICULTIES[this.difficulty][0])}</dd></div><div data-scenario-row><dt>Вариант</dt><dd>Случайный</dd></div></dl><button class="launch-button" type="button" data-action="start" autofocus><span data-launch-text>Начать сеанс</span><b aria-hidden="true">→</b></button><p class="launch-note" data-mode-note>Режим, полигон и сложность применятся при запуске.</p></section>
          <section class="armory-menu-card world-collection"><span class="menu-kicker"><i></i> КЕЙСЫ И СКИНЫ</span><h3><span aria-hidden="true">◈</span> ${formatInteger(armory.coins)} монет</h3><p>1 робот = 1 монета по итогам боя. ${armory.owned.length} / ${armory.items.length} обликов в коллекции.</p><div class="armory-menu-progress"><i style="width:${armory.items.length?armory.owned.length/armory.items.length*100:0}%"></i></div><button class="profile-link case-link" data-action="case">Кейс за ${armory.casePrice} монет <span>→</span></button><button class="profile-link" data-action="armory">Магазин и коллекция <span>→</span></button><small>${armory.collectionComplete?'Все обычные облики собраны':armory.coins>=armory.casePrice?'Монет достаточно для кейса':'До кейса: '+formatInteger(Math.max(0,armory.casePrice-armory.coins))+' монет'}</small></section>
          <section class="daily-card"><span class="daily-card__mark" aria-hidden="true">✳</span><div><span>Дневное задание · UTC</span><h3>${escapeHTML(daily.date)}</h3><p>${escapeHTML(daily.details)}</p></div><button type="button" data-action="mode" data-value="daily" aria-pressed="${this.selectedMode === 'daily'}" class="daily-button">Выбрать задание <span>→</span></button></section>
          <section class="profile-card profile-card--v2" aria-label="Профиль оператора"><div class="profile-card__header"><span>Профиль оператора</span><b>VN-${escapeHTML(String(this.profile?.id ?? '071').slice(-3).toUpperCase())}</b></div><div class="profile-summary"><div class="level-orbit"><span>${formatInteger(progression.level ?? this.profile?.level ?? 1)}</span><small>уровень</small></div><dl class="profile-metrics"><div><dt>Успешные сеансы</dt><dd>${formatInteger(stats.wins)}</dd></div><div><dt>Лучший счёт</dt><dd>${formatInteger(stats.bestScore)}</dd></div></dl></div>${this._selectedBadgeNames().length ? `<div class="profile-badges">${this._selectedBadgeNames().map(name => `<span>${escapeHTML(name)}</span>`).join('')}</div>` : ''}<button class="profile-link" type="button" data-action="progression">Прогресс и облик <span>→</span></button></section>
        </aside></div>
        <nav class="menu-utility" aria-label="Дополнительные разделы"><button type="button" data-action="customization"><span class="utility-icon" aria-hidden="true">✦</span><span><b>Мастерская</b><small>Эмблемы и подсветка</small></span><i>→</i></button><button type="button" data-action="inventory"><span class="utility-icon" aria-hidden="true">⬡</span><span><b>Инвентарь рейдов</b><small>Ресурсы и находки</small></span><i>→</i></button><button type="button" data-action="contracts"><span class="utility-icon" aria-hidden="true">⬡</span><span><b>Контракты</b><small>Дневные награды и печати</small></span><i>→</i></button><button type="button" data-action="model-gallery"><span class="utility-icon" aria-hidden="true">◇</span><span><b>Атлас комплекса</b><small>Коллекция 3D-моделей</small></span><i>→</i></button><button type="button" data-action="classes"><span class="utility-icon" aria-hidden="true">⌁</span><span><b>Классы оператора</b><small>Дерево навыков</small></span><i>→</i></button><button type="button" data-action="level-editor"><span class="utility-icon" aria-hidden="true">▦</span><span><b>Редактор уровней</b><small>Своя 3D-арена</small></span><i>→</i></button><button type="button" data-action="track-workshop"><span class="utility-icon" aria-hidden="true">⌘</span><span><b>Мастерская трасс</b><small>Своя логическая трасса без боя</small></span><i>→</i></button><button type="button" data-action="achievements"><span class="utility-icon" aria-hidden="true">◈</span><span><b>Достижения</b><small>Ваши открытия</small></span><i>→</i></button><button type="button" data-action="statistics"><span class="utility-icon" aria-hidden="true">▥</span><span><b>Статистика</b><small>Архив результатов</small></span><i>→</i></button><button type="button" data-action="controls"><span class="utility-icon" aria-hidden="true">⌨</span><span><b>Управление</b><small>Клавиши и доступность</small></span><i>→</i></button></nav>
        <footer class="menu-footer"><span>Vector//Null · командный центр</span><span>Данные хранятся на устройстве</span></footer>
      </div>
    </main>`, 'main-menu');
    this._syncMenuSelection();

    if (!profile && this.saveManager?.load) {
      Promise.resolve(this.saveManager.load()).then((loaded) => {
        if (loaded && this.activeView === 'main-menu' && loaded !== this.profile) this.showMainMenu(loaded);
      }).catch(() => {});
    }
  }

  _dailyChallenge() {
    const daily = this.profile?.dailyChallenge;
    const date = typeof daily?.dailyDate === 'string' ? daily.dailyDate : new Date().toISOString().slice(0, 10);
    const map = MAPS[daily?.mapId]?.label;
    const difficulty = DIFFICULTIES[daily?.difficulty]?.[0];
    return { date, map, difficulty, details: map && difficulty
      ? `${map} · ${difficulty}` : 'Полигон и сложность выбираются автоматически для этого дня.' };
  }

  _selectMode(mode) {
    if (!Object.hasOwn(MODES, mode)) return;
    this.selectedMode = mode;
    this._syncMenuSelection();
  }

  _syncMenuSelection() {
    if (!this.screen || this.activeView !== 'main-menu') return;
    const mode = MODES[this.selectedMode] ?? MODES.run;
    const daily = this._dailyChallenge();
    const locked = this.selectedMode === 'daily';
    const story = this.selectedMode === 'story';const raid=this.selectedMode==='raid';
    this.screen.querySelectorAll('[data-action="mode"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === this.selectedMode)));
    this.screen.querySelectorAll('[data-action="map"], [data-action="difficulty"]').forEach(button => { button.disabled = locked || (story||raid) && button.dataset.action === 'map'; });
    const text = (selector, value) => { const el = this.screen.querySelector(selector); if (el) el.textContent = value; };
    text('[data-mode-selection]', mode.label);
    text('[data-mode-description]', mode.description);
    text('[data-map-selection]', raid ? 'Город Разлома' : story ? 'По сюжету' : locked ? daily.map ?? 'Задание дня' : MAPS[this.mapId]?.label ?? MAPS['null-grid'].label);
    text('[data-difficulty-selection]', locked ? daily.difficulty ?? 'Фиксированная' : DIFFICULTIES[this.difficulty]?.[0] ?? DIFFICULTIES.normal[0]);
    text('[data-launch-text]', ({ raid:'Подготовить рейд',expedition: 'Подготовить экспедицию', story: 'Выбрать главу', 'boss-rush': 'Начать арену', endless: 'Начать бесконечность', daily: 'Начать задание дня', tutorial: 'Начать обучение', practice: 'Начать практику', trial: 'Начать испытание', survival: 'Начать выживание' })[this.selectedMode] ?? 'Начать сеанс');
    text('[data-mode-note]', locked ? 'Карта и сложность зафиксированы для задания дня.' : 'Режим, полигон и сложность применятся при запуске.');
    const note = this.screen.querySelector('[data-mode-note]'); if (note) note.hidden = !locked;
    const scenario = this.screen.querySelector('[data-scenario-row]');
    if (scenario) scenario.hidden = this.selectedMode !== 'run';
  }

  _startSelection(mode = this.selectedMode ?? 'run') {
    const selected = Object.hasOwn(MODES, mode) ? mode : 'run';
    if (selected === 'story') { this.showCampaign(); return; }
    if(selected==='raid'){this.showRebirth('raid');return;}
    if (selected === 'expedition') { this.showEvolution('expeditions'); return; }
    const daily = selected === 'daily' ? this.profile?.dailyChallenge : null;
    const mapId = daily?.mapId && MAPS[daily.mapId] ? daily.mapId : this.mapId;
    const difficulty = daily?.difficulty && Object.hasOwn(DIFFICULTIES, daily.difficulty) ? daily.difficulty : this.difficulty;
    this._emit('ui:start', { mode: selected, difficulty, mapId, map: mapId, tutorial: selected === 'tutorial', ...(selected === 'run' ? { scenarioId: 'random' } : {}), ...(selected === 'tutorial' ? { continue: true } : {}) });
  }

  setMode(info = {}) {
    this._ensureInit();
    const data = typeof info === 'string' ? { mode: info } : info ?? {};
    this.modeInfo = { ...data };
    this.storyLineKey=null;this.storyLineUntil=0;
    if(this.hudState){this.hudState.rift=null;this.hudState.raid=null;this.hudState.cityInteract=null;this.hudState.storyTransmission=null;this.hudState.storyEvidence=null;this.hudState.storyGuardiansTotal=0;this.hudState.classState=null;this.hudState.wallRunning=undefined;this.hudState.doubleJumpAvailable=undefined;}
    this._renderRiftHUD({});
    if (this.root?.dataset) {
      const mode = data.mode === 'normal' ? 'run' : data.mode;
      if (Object.hasOwn(MODES, mode)) this.root.dataset.gameplayMode = mode;
      else delete this.root.dataset.gameplayMode;
    }
    this._renderModeHUD();
    return this;
  }

  setProfile(profile) {
    this.profile = profile ?? this.profile;
    if (this.activeView === 'progression') {
      const current = this.screen?.querySelector('.archive-content');
      const scrollTop = current?.scrollTop ?? 0;
      const active = typeof document !== 'undefined' ? document.activeElement?.dataset : null;
      this._showInfoView('progression');
      const rendered = this.screen?.querySelector('.archive-content');
      if (rendered) rendered.scrollTop = scrollTop;
      if (active?.action && active?.value) {
        const match = [...(rendered?.querySelectorAll('[data-action][data-value]') ?? [])]
          .find(button => button.dataset.action === active.action && button.dataset.value === active.value && !button.disabled);
        match?.focus({ preventScroll: true });
      }
    } else if (this.activeView === 'classes') {
      const current=this.screen?.querySelector('.archive-content');
      const scroll=current?.scrollTop??0;
      const active=typeof document!=='undefined'?document.activeElement?.dataset:null;
      this.showClasses();
      const rendered=this.screen?.querySelector('.archive-content');
      if(rendered)rendered.scrollTop=scroll;
      if(active?.action&&active?.value) [...(rendered?.querySelectorAll('[data-action][data-value]')??[])].find(el=>el.dataset.action===active.action&&el.dataset.value===active.value&&!el.disabled)?.focus({preventScroll:true});
    }
    else if (this.activeView === 'main-menu') this.showMainMenu(this.profile);
    return this;
  }

  _renderModeHUD(extra = {}) {
    const info = { ...(this.modeInfo ?? {}), ...extra };
    const mode = info.mode;
    const panel = this.root?.querySelector?.('[data-hud-panel="mode"]');
    if (!panel) return;
    panel.hidden = !mode || !Object.hasOwn(MODES, mode === 'normal' ? 'run' : mode);
    if (panel.hidden) return;
    this._setText('mode-label', info.modeLabel ?? info.label ?? MODE_LABEL(mode));
    const details = [];
    if (info.chapterTitle) details.push(info.chapterTitle);
    if(mode==='story'&&typeof info.storyEvidence==='boolean') details.push(info.storyEvidence?'Архив 1/1':'Архив 0/1');
    if(mode==='story'&&Number(info.storyGuardiansTotal)>1) details.push(`Печати ${formatInteger(info.storyGuardiansCompleted)}/${formatInteger(info.storyGuardiansTotal)}`);
    if(mode==='raid'&&info.raid){const r=info.raid;details.push(`Груз ${formatInteger(r.carried)}/${formatInteger(r.required)} · ${r.exitsOpen?'Выход открыт':'Тайники '+formatInteger(r.cachesCollected)+'/'+formatInteger(r.requiredCaches??3)}`);}
    if(mode==='expedition'&&info.expedition){const e=info.expedition;details.push(`Этап ${formatInteger(e.completed)}/${formatInteger(e.total)}`);if(e.branch)details.push(e.branch==='archive'?'Архив':'Резонанс');}
    if (info.scenarioName && mode!=='endless') details.push(info.scenarioName);
    if(mode==='endless'){if(info.endlessStyle)details.push(info.endlessStyle);if(Number.isFinite(info.endlessSeed))details.push('Код '+info.endlessSeed);if(Number(info.endlessBonusCount)>0)details.push('Бонусы '+formatInteger(info.endlessBonusCount));}
    if (info.dailyDate && mode === 'daily') details.push(info.dailyDate + ' UTC');
    if (mode === 'trial' && Number.isFinite(Number(info.checkpointCount)) && Number(info.checkpointCount) > 0) details.push(`Точки: ${formatInteger(info.checkpointsCompleted)}/${formatInteger(info.checkpointCount)}`);
    if (['survival','endless','boss-rush'].includes(mode) && Number.isFinite(Number(info.wave))) details.push(`Волна ${formatInteger(info.wave)}`);
    if (info.campaignProgress != null) {
      const current = typeof info.campaignProgress === 'object' ? info.campaignProgress.current ?? info.campaignProgress.completed : info.campaignProgress;
      const total = typeof info.campaignProgress === 'object' ? info.campaignProgress.total : null;
      if (Number.isFinite(Number(current)) && Number.isFinite(Number(total)) && Number(total) > 0) details.push(`Этап ${formatInteger(current)}/${formatInteger(total)}`);
    }
    const map = MAPS[info.mapId]?.label;
    if (!details.length && map) details.push(map);
    this._setText('mode-detail', details.join(' · ') || 'Сеанс активен');
    this._setText('mode-badges', this._selectedBadgeNames().join(' · '));
  }

  _renderRiftHUD(state) {
    const parkour = this.root?.querySelector?.('[data-hud-panel="parkour"]');
    if(parkour) {
      parkour.hidden = state.parkourEnabled===false || (typeof state.wallRunning !== 'boolean' && typeof state.doubleJumpAvailable !== 'boolean');
      if(!parkour.hidden) {
        this._setText('parkour-label', state.wallRunning ? 'БЕГ ПО СТЕНЕ' : state.doubleJumpAvailable ? 'ПРЫЖОК ГОТОВ' : 'ПРЫЖОК ИЗРАСХОДОВАН');
        const time=Number(state.wallRunRemaining);
        this._setText('parkour-time', state.wallRunning && Number.isFinite(time) ? Math.max(0,time).toFixed(1)+' с' : state.doubleJumpAvailable ? humanKey(getPath(this.settings,'controls.bindings.jump','Space'))+' ×2' : 'ПРИЗЕМЛИТЕСЬ');
      }
    }
    const panel=this.root?.querySelector?.('[data-hud-panel="rift-event"]');
    if(!panel)return;
    const rift=state.rift;
    panel.hidden=!rift || typeof rift !== 'object';
    if(panel.hidden)return;
    const total = Math.max(0, finite(rift.total));
    this._setText('rift-district',[String(rift.district??'РАЗЛОМ'),rift.weather?.label?String(rift.weather.label):'',total>0?`Тайники ${formatInteger(rift.discovered)}/${formatInteger(total)}`:''].filter(Boolean).join(' · '));
    this._setText('rift-title',rift.eventName?[String(rift.eventName),Number.isFinite(Number(rift.remaining)) && Number(rift.remaining)>0?`${Math.ceil(Number(rift.remaining))} с`:''].filter(Boolean).join(' · '):'Сектор стабилен');
    this._setText('rift-detail',[rift.eventGoal||rift.detail,Number(rift.completedEvents)>0?`События: ${formatInteger(rift.completedEvents)}`:null,Number(rift.combo)>0?`Связки: ${formatInteger(rift.combo)}`:null].filter(v=>typeof v==='string'&&v).join(' · '));
  }

  showHUD() {
    this._ensureInit();
    this._hideWarning(true);
    this.screen.hidden = true;
    this.screen.innerHTML = '';
    this.screen.classList.remove('is-active');
    this.hud.hidden = false;
    this.hud.classList.add('is-active');
    this.crosshair.hidden = false;
    this.root.dataset.view = 'playing';
    this.activeView = 'playing';
    this._renderModeHUD();
    this._syncInputActivation();
    return this;
  }

  showInputActivation() {
    this._ensureInit();
    this.inputActivationRequested = true;
    this._syncInputActivation();
    return this;
  }

  hideInputActivation() {
    this._ensureInit();
    this.inputActivationRequested = false;
    this._setInputActivationDisplayed(false);
    return this;
  }

  updateHUD(data = {}) {
    this._ensureInit();
    this.hudState = { ...this.hudState, ...data };
    const state = this.hudState;
    this._renderRiftHUD(state);
    this._renderOverdriveHUD(state);
    const city=this.root?.querySelector?.('[data-hud-panel="city-interact"]');
    if(city){city.hidden=!state.cityInteract;city.classList.toggle('is-unavailable',state.cityInteract?.available===false);
      if(!city.hidden){this._setText('city-key',humanKey(getPath(this.settings,'controls.bindings.cityInteract','KeyG')));this._setText('city-label',state.cityInteract.label??'Взаимодействие');}}

    const coins=this.root?.querySelector?.('[data-hud-panel="coins"]');
    if(coins){coins.hidden=!Number.isFinite(state.coinPending);if(!coins.hidden)this._setText('coins','+'+formatInteger(state.coinPending));}
    const health = finite(state.health ?? state.vitals?.health, 100);
    const maxHealth = Math.max(1, finite(state.maxHealth ?? state.vitals?.maxHealth, 100));
    const armor = finite(state.armor ?? state.vitals?.armor, 0);
    const maxArmor = Math.max(1, finite(state.maxArmor ?? state.vitals?.maxArmor, 100));
    const ammo = Math.max(0, finite(state.ammo?.current ?? state.ammo));
    const reserve = Math.max(0, finite(state.ammo?.reserve ?? state.reserve ?? state.reserveAmmo));
    this._setText('health', Math.ceil(health));
    this._setMeter('health', health / maxHealth);
    this._setText('armor', Math.ceil(armor));
    this._setMeter('armor', armor / maxArmor);
    this._setText('ammo', Math.floor(ammo));
    this._setText('reserve', Math.floor(reserve));
    const weaponName = state.weapon?.name ?? state.weapon?.label ?? state.weapon ?? 'ИМПУЛЬСНЫЙ КАРАБИН';
    this._setText('weapon', weaponName);
    const weaponLabel = this.root.querySelector('[data-hud="weapon"]');
    if (weaponLabel) {
      weaponLabel.title = String(weaponName);
      weaponLabel.setAttribute('aria-label', `Активное оружие: ${weaponName}`);
    }
    this.hud.classList.toggle('is-critical', health / maxHealth <= 0.25);
    const ammoCapacity = Math.max(1, finite(state.ammo?.capacity ?? state.magazine, 24));
    const reloading = Boolean(state.ammo?.reload ?? state.reload);
    const reloadProgress = clamp(state.ammo?.reloadProgress ?? state.reloadProgress ?? 0);
    const ammoPanel = this.root.querySelector('[data-hud-panel="ammo"]');
    ammoPanel?.classList.toggle('is-low', !reloading && ammo <= Math.max(1, Math.floor(ammoCapacity * 0.2)));
    ammoPanel?.classList.toggle('is-reloading', reloading);
    const automatic=Boolean(state.reloadAutomatic??state.ammo?.reloadAutomatic);
    const status=state.ammoStatus??state.ammo?.ammoStatus;
    const autoEnabled=state.autoReloadEnabled??state.ammo?.autoReloadEnabled??getPath(this.settings,'controls.autoReload',true);
    ammoPanel?.classList.toggle('is-empty',!reloading&&ammo===0&&reserve===0);
    const canReport=typeof status==='string';
    this._setText('reload-key',reloading&&automatic?'AUTO':humanKey(getPath(this.settings,'controls.bindings.reload','KeyR')));
    this._setText('reload-status', reloading ? `${automatic?'АВТОПЕРЕЗАРЯДКА':'ПЕРЕЗАРЯДКА'} ${Math.round(reloadProgress * 100)}%` : canReport&&ammo===0&&reserve===0?'НЕТ ПАТРОНОВ':canReport&&ammo===0&&!autoEnabled?'ПЕРЕЗАРЯДИТЕ':autoEnabled?'АВТО · ВКЛ':'ПЕРЕЗАРЯДКА');

    this._setText('objective', state.objective?.title ?? state.objective?.name ?? state.objective ?? 'Ожидание протокола');
    this._setText('objective-detail', state.objective?.detail ?? state.objectiveDetail ?? 'Сканирование окружения');
    const objectiveProgress = state.objective?.progress ?? state.progress ?? 0;
    this._setText('objective-progress', `${Math.round(percent(objectiveProgress))}%`);
    this._setMeter('objective', objectiveProgress);
    this._setText('phase', state.phase ?? 'ФАЗА 01');
    if (state.mode || this.modeInfo?.mode) this._renderModeHUD({ ...state, mode: state.mode ?? this.modeInfo?.mode });

    const anomaly = state.anomaly;
    const shift = anomaly?.countdown ?? anomaly?.time ?? state.shiftCountdown;
    this._setText('anomaly', anomaly?.name ?? anomaly?.title ?? (typeof anomaly === 'string' ? anomaly : 'Сеть стабильна'));
    this._setText('shift-countdown', Number.isFinite(Number(shift)) ? `${Math.max(0, Number(shift)).toFixed(Number(shift) < 10 ? 1 : 0)} с` : 'СИНХРОН');
    const anomalyPanel = this.root.querySelector('[data-hud-panel="anomaly"]');
    anomalyPanel?.classList.toggle('is-warning', Boolean(anomaly?.warning) || (Number.isFinite(Number(shift)) && Number(shift) <= 5));
    anomalyPanel?.classList.toggle('is-active', Boolean(anomaly?.active));

    const dash = state.dash;
    const dashProgress = typeof dash === 'object' ? (dash.ready ? 1 : dash.progress ?? 1 - finite(dash.cooldown) / Math.max(0.001, finite(dash.duration, 1))) : dash;
    this._setMeter('dash', dashProgress ?? 1);
    this._setText('dash', percent(dashProgress ?? 1) >= 99 ? 'ГОТОВ' : `${Math.round(percent(dashProgress ?? 0))}%`);
    this.root.querySelector('[data-hud-panel="dash"]')?.classList.toggle('is-ready', percent(dashProgress ?? 1) >= 99);
    this._setText('score', formatInteger(state.score));
    const combo = Math.max(1, finite(state.combo, 1));
    this._setText('combo', `×${combo.toFixed(combo % 1 ? 1 : 0)}`);
    this.root.querySelector('[data-hud-panel="combo"]')?.classList.toggle('is-hot', combo > 1);

    const momentum = state.momentum && typeof state.momentum === 'object' ? state.momentum : {};
    const momentumValue = clamp(
      momentum.normalized ?? momentum.progress
        ?? (finite(momentum.value ?? momentum.momentum ?? state.momentumValue ?? state.momentum, 0) / 100),
    );
    const momentumRank = String(momentum.rank ?? state.momentumRank ?? state.styleRank ?? state.rank ?? 'D').toUpperCase();
    const styleMultiplier = Math.max(1, finite(momentum.multiplier ?? state.styleMultiplier ?? state.multiplier, 1));
    const rawStyleAction = momentum.action ?? momentum.lastAction ?? state.styleAction ?? state.lastAction;
    const styleAction = rawStyleAction && typeof rawStyleAction === 'object' ? rawStyleAction : {};
    const styleActionLabel = styleAction.label ?? styleAction.name ?? momentum.actionLabel
      ?? (typeof rawStyleAction === 'string' ? rawStyleAction : '');
    const styleActionRemaining = Math.max(0, finite(
      styleAction.remaining ?? styleAction.time ?? momentum.actionRemaining ?? momentum.lastActionRemaining
        ?? state.styleActionRemaining ?? state.lastActionRemaining,
    ));
    const momentumPanel = this.root.querySelector('[data-hud-panel="momentum"]');
    momentumPanel?.setAttribute('data-rank', momentumRank);
    momentumPanel?.setAttribute('aria-valuenow', String(Math.round(momentumValue * 100)));
    this._setText('momentum-rank', momentumRank);
    this._setText('momentum-multiplier', `×${styleMultiplier.toFixed(2)}`);
    this._setMeter('momentum', momentumValue);
    this._setText('momentum-action', styleActionLabel || 'ДЕРЖИТЕ ТЕМП');
    this._setText('momentum-action-time', styleActionLabel && styleActionRemaining > 0 ? `${styleActionRemaining.toFixed(1)} с` : '');
    momentumPanel?.classList.toggle('has-action', Boolean(styleActionLabel) && styleActionRemaining > 0);

    const overdriveSource = state.overdrive ?? momentum.overdrive;
    const overdrive = overdriveSource && typeof overdriveSource === 'object' ? overdriveSource : {};
    const overdriveReady = Boolean(overdrive.ready ?? state.overdriveReady);
    const overdriveActive = Boolean(overdrive.active ?? state.overdriveActive);
    const overdriveRemaining = Math.max(0, finite(overdrive.remaining ?? state.overdriveRemaining));
    const rememberedDuration = Math.max(0, finite(this.overdriveDisplayDuration));
    const reportedDuration = Math.max(0, finite(overdrive.duration ?? overdrive.totalDuration ?? state.overdriveDuration));
    if (overdriveActive) this.overdriveDisplayDuration = Math.max(rememberedDuration, reportedDuration, overdriveRemaining);
    else this.overdriveDisplayDuration = 0;
    const overdriveDuration = Math.max(0.001, finite(this.overdriveDisplayDuration, overdriveRemaining || 1));
    const overdriveProgress = overdriveActive
      ? clamp(overdrive.progress ?? overdriveRemaining / overdriveDuration)
      : momentumValue;
    const overdriveKey = overdrive.key ?? state.overdriveKey
      ?? getPath(this.settings, 'controls.bindings.overdrive', getPath(DEFAULT_SETTINGS, 'controls.bindings.overdrive', 'KeyF'));
    const overdrivePanel = this.root.querySelector('[data-hud-panel="overdrive"]');
    this._setText('overdrive-key', humanKey(overdriveKey));
    this._setMeter('overdrive', overdriveProgress);
    this._setText('overdrive-status', overdriveActive ? 'АКТИВЕН' : overdriveReady ? 'ГОТОВ' : `ЗАРЯД ${Math.round(momentumValue * 100)}%`);
    this._setText('overdrive-time', overdriveActive ? `${overdriveRemaining.toFixed(1)} с` : overdriveReady ? `${humanKey(overdriveKey)} // АКТИВИРОВАТЬ` : '');
    overdrivePanel?.classList.toggle('is-ready', overdriveReady && !overdriveActive);
    overdrivePanel?.classList.toggle('is-active', overdriveActive);
    this.hud.classList.toggle('is-overdrive-ready', overdriveReady && !overdriveActive);
    this.hud.classList.toggle('is-overdrive-active', overdriveActive);
    this.root.classList.toggle('is-overdrive-ready', overdriveReady && !overdriveActive);
    this.root.classList.toggle('is-overdrive-active', overdriveActive);

    if (Array.isArray(state.upgrades)) this._renderHudUpgrades(state.upgrades);
    this._updateInteract(state.interact);
    if (state.crosshair !== undefined) this.setCrosshair(state.crosshair);
    if (state.hitmarker) this.setHitmarker(state.hitmarker);
    if (state.damageDirection !== undefined) this._showDamageDirection(state.damageDirection);
    if (state.killfeed !== undefined) this._updateKillfeed(state.killfeed);
    if (state.warning && typeof state.warning === 'object') {
      const warningKey = String(state.warning.id ?? `${state.warning.title}:${state.warning.detail}`);
      if (warningKey !== this.lastWarningKey) {
        this.lastWarningKey = warningKey;
        this.showWarning(state.warning.title, state.warning.detail, state.warning.seconds);
      }
    } else if (Object.hasOwn(data, 'warning')) {
      this.lastWarningKey = '';
    }
  }

  showPause() {
    this._ensureInit();
    this.hud.hidden = false;
    this.returnView = 'pause';
    this._showScreen(`<section class="overlay-screen overlay-screen--pause" role="dialog" aria-modal="true" aria-labelledby="pause-title"><article class="dialog-panel pause-panel">
      <header class="dialog-header"><p class="eyebrow">ПРОТОКОЛ ОСТАНОВЛЕН</p><h1 id="pause-title">Пауза</h1><span class="pause-status"><i></i>Симуляция зафиксирована</span></header>
      <nav class="dialog-actions" aria-label="Меню паузы">
        ${this._actionButton('01', 'Продолжить', 'Вернуться в симуляцию', 'resume', true, 'ESC')}
        ${this._actionButton('02', 'Настройки', 'Звук, графика и доступность', 'settings')}
        ${this._actionButton('03', 'Управление', 'Схема клавиш и боевых систем', 'controls')}
        ${this._actionButton('04', 'Перезапустить матч', 'Текущий прогресс будет потерян', 'restart', false, '', true)}
        <button class="text-button" type="button" data-action="menu">Выйти в главное меню</button>
      </nav><footer class="dialog-footer"><span>Время комплекса остановлено</span><span>Аудиоканал приглушён</span></footer>
    </article></section>`, 'pause');
  }

  showSettings(returnView = this.activeView === 'pause' ? 'pause' : 'main-menu') {
    this._ensureInit();
    this.returnView = returnView;
    this._readSettings();
    this._renderSettings();
  }

  showUpgrade(options = []) {
    this._ensureInit();
    this.hud.hidden = false;
    this.options = Array.isArray(options) ? options.slice(0, 3) : [];
    const cards = this.options.length ? this.options.map((option, index) => this._upgradeCard(option, index)).join('')
      : `<div class="empty-state"><b>Каталог не отвечает</b><p>Продолжение будет возобновлено после синхронизации с директором.</p></div>`;
    const endless=this.options[0]?.kind==='endless-contract';
    this._showScreen(`<section class="overlay-screen overlay-screen--upgrade" role="dialog" aria-modal="true" aria-labelledby="upgrade-title"><div class="upgrade-aura" aria-hidden="true"></div><article class="upgrade-panel">
      <header class="upgrade-header"><p class="eyebrow">${endless?'ПЕРЕДЫШКА // НАТИСК':'СИНХРОНИЗАЦИЯ // ВЫБОР МОДУЛЯ'}</p><h1 id="upgrade-title">${endless?'Выберите следующий контур':'Перенаправьте вектор'}</h1><p>${endless?'Выберите риск и бонус следующей волны. Если предложен модуль, он останется до конца забега.':'Выберите один модуль. Его эффект сохранится до конца забега.'}</p></header>
      <div class="upgrade-grid">${cards}</div><footer class="upgrade-footer"><span>Время комплекса остановлено</span><span>Клавиши 1—3 выбирают ${endless?'контур':'модуль'}</span></footer>
    </article></section>`, 'upgrade');
  }

  showResults(kind = 'defeat', stats = {}) {
    this._ensureInit();
    this._hideWarning(true);
    this._hideHud();
    const victory = ['victory', 'win', 'success', true].includes(kind);
    const mode = stats.mode ?? this.modeInfo?.mode ?? 'run';
    const modeName = stats.modeLabel ?? this.modeInfo?.modeLabel ?? this.modeInfo?.label ?? MODE_LABEL(mode);
    const accuracy = finite(stats.accuracy) <= 1 ? finite(stats.accuracy) * 100 : finite(stats.accuracy);
    const upgrades = Array.isArray(stats.upgrades) ? stats.upgrades : [];
    const metric = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    const primaryLabel = mode === 'trial' ? 'Время испытания' : mode === 'survival' ? 'Счёт выживания' : 'Итоговый результат';
    const primaryValue = mode === 'trial' ? formatDuration(stats.duration ?? stats.time) : formatInteger(stats.score);
    const detail = [];
    if (!['expedition','raid'].includes(mode)&&(stats.scenarioName ?? this.modeInfo?.scenarioName)) detail.push(stats.scenarioName ?? this.modeInfo.scenarioName);
    if (mode === 'daily' && (stats.dailyDate ?? this.modeInfo?.dailyDate)) detail.push((stats.dailyDate ?? this.modeInfo.dailyDate) + ' UTC');
    if (stats.mapId ?? this.modeInfo?.mapId) detail.push(MAPS[stats.mapId ?? this.modeInfo.mapId]?.label ?? '');
    const extraMetrics = [];
    if(mode==='raid'){
      detail.push(stats.raid?.debrief??(victory?'Эвакуация':'Эвакуация не состоялась'),'Код '+String(stats.raidSeed??stats.seed??this.modeInfo?.seed??''));
      extraMetrics.push(metric('Ресурсы вывезено','+'+formatInteger(stats.raidBankedAwarded??0)));
      extraMetrics.push(metric('Тайники',formatInteger(stats.raidCachesCollected??stats.raid?.cachesCollected)));
      extraMetrics.push(metric('Новые артефакты',formatInteger(stats.raidArtifactsAwarded?.length??0)));
    }
    if(mode==='expedition'){const branch=stats.expeditionBranch??stats.expedition?.branch;detail.push(branch==='archive'?'Архив':branch==='resonance'?'Резонанс':'Маршрут не выбран','Код '+String(stats.expeditionSeed??stats.seed??this.modeInfo?.seed??''));extraMetrics.push(metric('Этапы экспедиции',formatInteger(stats.expeditionCompleted??stats.expedition?.completed)+'/'+formatInteger(branch==='resonance'?5:4)));}
    if(Number.isFinite(stats.coinsAwarded))extraMetrics.push(metric('Монеты за сеанс','+'+formatInteger(stats.coinsAwarded)));
    if (mode === 'trial' && Number(stats.checkpointCount) > 0) extraMetrics.push(metric('Контрольные точки', `${formatInteger(stats.checkpointsCompleted)}/${formatInteger(stats.checkpointCount)}`));
    if (['survival','endless','boss-rush'].includes(mode) && Number.isFinite(Number(stats.wave))) extraMetrics.push(metric('Достигнута волна', formatInteger(stats.wave)));
    const storyChapter = mode === 'story' ? getCampaignChapter(stats.chapterId ?? this.modeInfo?.chapterId) : null;
    const nextChapter = storyChapter && victory && stats.recordEligible !== false ? getNextCampaignChapter(storyChapter.id) : null;
    const nextUnlocked = nextChapter && isCampaignChapterUnlocked(nextChapter.id,this.profile?.progression?.campaignCompleted);
    if (storyChapter) {
      detail.unshift(storyChapter.title);
      extraMetrics.push(metric('Запись архива',stats.storyEvidence?'1/1':'0/1'));
      if(Number(stats.storyGuardiansTotal)>1)extraMetrics.push(metric('Печати',`${formatInteger(stats.storyGuardiansCompleted)}/${formatInteger(stats.storyGuardiansTotal)}`));
    }
    const showEnding=Boolean(storyChapter&&!getNextCampaignChapter(storyChapter.id)&&victory&&stats.recordEligible!==false&&isCampaignComplete(this.profile?.progression?.campaignCompleted));
    const storyRecord=storyChapter&&stats.storyEvidence?storyChapter.archive:null;
    if (['boss-rush','endless'].includes(mode)) extraMetrics.push(metric('Завершено раундов', formatInteger(stats.roundsCompleted)));
    if(mode==='endless'&&Number.isFinite(stats.endlessBonusCount)){extraMetrics.push(metric('Бонусные контуры',formatInteger(stats.endlessBonusCount)),metric('Бонусные очки','+'+formatInteger(stats.endlessBonusScore)));if(Number.isFinite(stats.endlessSeed))detail.push('Код '+stats.endlessSeed);}
    this._showScreen(`<main class="results-screen results-screen--v2 results-screen--${victory ? 'victory' : 'defeat'}" aria-labelledby="results-title"><div class="results-sigil" aria-hidden="true"><i></i><i></i><i></i></div><section class="results-panel">
      <header class="results-header"><span class="result-status"><i></i>${stats.newBest ? 'Новый личный рекорд' : victory ? 'Протокол выполнен' : 'Сеанс завершён'}</span><h1 id="results-title">${victory ? 'Успешное завершение' : 'Сеанс прерван'}</h1><p class="result-mode">${escapeHTML(modeName)}</p><p>${escapeHTML(detail.filter(Boolean).join(' · ') || (victory ? 'Результаты сеанса получены.' : 'Сводка текущего сеанса.'))}</p></header>
      <div class="result-score"><span>${primaryLabel}</span><strong>${primaryValue}</strong><small>${['expedition','raid'].includes(mode)?'ОТДЕЛЬНЫЙ РЕКОРД':`+${formatInteger(stats.xp ?? stats.xpEarned)} XP`}</small></div>
      <dl class="results-grid">${metric('Время прохождения', formatDuration(stats.duration ?? stats.time))}${metric('Ликвидации', formatInteger(stats.kills))}${metric('Точность', `${clamp(accuracy, 0, 100).toFixed(1)}%`)}${metric('Получено урона', formatInteger(stats.damageTaken))}${metric('Лучшая серия', `×${Math.max(1, finite(stats.bestCombo, 1)).toFixed(finite(stats.bestCombo, 1) % 1 ? 1 : 0)}`)}${metric('Лучший стиль', escapeHTML(stats.bestStyleRank ?? 'D'))}${metric('Очки стиля', formatInteger(stats.styleScore))}${metric('Overdrive', `${formatInteger(stats.overdriveActivations)} запусков / ${finite(stats.overdriveTime).toFixed(1)} с`)}${extraMetrics.join('')}</dl>
      <section class="result-upgrades"><h2>Модули сеанса</h2><div>${upgrades.length ? upgrades.map((upgrade) => `<span>${escapeHTML(upgrade.name ?? upgrade.title ?? upgrade)}</span>`).join('') : '<span class="is-muted">Модули не установлены</span>'}</div></section>
      ${Array.isArray(stats.contractsAwarded)&&stats.contractsAwarded.length?`<section class="result-upgrades"><h2>Награды контрактов и досье</h2><div>${stats.contractsAwarded.map(a=>`<span>${escapeHTML(a.name??a.id??'Контракт завершён')}</span>`).join('')}</div></section>`:''}
      ${storyRecord? `<section class="story-record"><span class="story-kicker">${escapeHTML(storyRecord.title)}</span><p>${escapeHTML(storyRecord.text)}</p></section>`:''}
      <div class="results-actions">${storyChapter && victory ? `<p class="story-result">${escapeHTML(storyChapter.dialogue.complete.speaker)}: ${escapeHTML(storyChapter.dialogue.complete.text)}</p>` : ''}${showEnding?`<button class="launch-button" type="button" data-action="story-epilogue"><span>Смотреть финал истории</span><b>→</b></button>`:''}${nextUnlocked ? `<button class="launch-button" type="button" data-action="campaign-chapter" data-value="${escapeHTML(nextChapter.id)}"><span>Следующая глава</span><b>→</b></button>` : ''}<button class="launch-button" type="button" data-action="restart" autofocus><span>Повторить режим</span><b aria-hidden="true">→</b></button><button class="profile-link" type="button" data-action="case">Кейсы и монеты · ${formatInteger(getArmoryState(this.profile??{}).coins)} ◈</button><button class="profile-link" type="button" data-action="armory">Магазин скинов</button><button class="profile-link" type="button" data-action="menu">В главное меню</button></div>

    </section></main>`, 'results');
  }

  showTutorial(step = 0) {
    this._ensureInit();
    const index = typeof step === 'object' ? finite(step.index) : finite(step);
    const source = typeof step === 'object' ? step : {};
    const preset = TUTORIAL_STEPS[clamp(index, 0, TUTORIAL_STEPS.length - 1)] ?? TUTORIAL_STEPS[0];
    const kicker = source.kicker ?? preset[0];
    const title = source.title ?? preset[1];
    const text = source.text ?? source.detail ?? preset[2];
    const keys = Array.isArray(source.keys) ? source.keys : preset[3];
    this.tutorial.innerHTML = `<article class="tutorial-card" role="status" aria-labelledby="tutorial-title"><div class="tutorial-progress" aria-hidden="true"><span style="--step:${percent((index + 1) / TUTORIAL_STEPS.length)}%"></span></div><div><p class="eyebrow">${escapeHTML(kicker)}</p><h2 id="tutorial-title">${escapeHTML(title)}</h2><p>${escapeHTML(text)}</p></div>${keys.length ? `<div class="key-row" aria-label="Клавиши">${keys.map((key) => `<kbd>${escapeHTML(key)}</kbd>`).join('')}</div>` : ''}<button class="text-button" type="button" data-action="skip-tutorial">Пропустить обучение</button></article>`;
    this.tutorial.hidden = false;
    requestAnimationFrame(() => this.tutorial.classList.add('is-active'));
  }

  showWarning(title = 'Предупреждение', detail = '', seconds = 5) {
    this._ensureInit();
    this._clearWarningTimers();
    const duration = Math.max(0, finite(seconds, 5));
    this.warning.querySelector('[data-warning-title]').textContent = title;
    this.warning.querySelector('[data-warning-detail]').textContent = detail;
    this.warning.querySelector('[data-warning-bar]').style.setProperty('--warning-duration', `${Math.max(0.1, duration)}s`);
    this.warning.hidden = false;
    this.warning.classList.remove('is-leaving');
    requestAnimationFrame(() => this.warning.classList.add('is-active'));
    const startedAt = performance.now();
    const output = this.warning.querySelector('[data-warning-countdown]');
    const update = () => {
      const remaining = Math.max(0, duration - (performance.now() - startedAt) / 1000);
      output.textContent = duration > 0 ? remaining.toFixed(remaining < 10 ? 1 : 0) : 'ДЕЙСТВУЕТ';
    };
    update();
    if (duration > 0) {
      this.warningInterval = window.setInterval(update, 100);
      this.warningTimer = window.setTimeout(() => this._hideWarning(), duration * 1000);
    }
  }

  showToast(message, type = 'info', duration = 3200) {
    this._ensureInit();
    const data = typeof message === 'object' ? message : { message, type, duration };
    const tone = ['info', 'success', 'warning', 'upgrade', 'kill'].includes(data.type) ? data.type : 'info';
    const toast = document.createElement('article');
    toast.className = `toast toast--${tone}`;
    toast.setAttribute('role', tone === 'warning' ? 'alert' : 'status');
    const icon = document.createElement('span');
    icon.className = 'toast__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = tone === 'success' || tone === 'kill' ? 'Ч' : tone === 'warning' ? '!' : tone === 'upgrade' ? '+' : 'i';
    const copy = document.createElement('div');
    if (data.title) { const title = document.createElement('b'); title.textContent = data.title; copy.append(title); }
    const text = document.createElement('span');
    text.textContent = data.message ?? data.text ?? '';
    copy.append(text);
    toast.append(icon, copy);
    this.toastRegion.append(toast);
    requestAnimationFrame(() => toast.classList.add('is-active'));
    while (this.toastRegion.children.length > 4) this.toastRegion.firstElementChild?.remove();
    const timer = window.setTimeout(() => {
      toast.classList.remove('is-active');
      toast.classList.add('is-leaving');
      this._trackTimer(window.setTimeout(() => toast.remove(), 260));
    }, Math.max(1000, finite(data.duration, duration)));
    this._trackTimer(timer);
    return toast;
  }

  showError(error, detail = '') {
    this._ensureInit();
    this._hideWarning(true);
    const payload = error && typeof error === 'object' ? error : null;
    const title = payload ? payload.title ?? 'Ошибка комплекса' : error || 'Ошибка комплекса';
    const message = payload ? payload.detail ?? payload.message ?? detail : detail;
    const code = payload?.code ?? null;
    const recoverable = payload?.recoverable === true;
    const fallbackMessage = recoverable
      ? 'Модуль безопасности остановил симуляцию. Перезапустите игру или вернитесь в меню.'
      : 'Модуль безопасности остановил симуляцию. Перезапустите игру.';
    const menuAction = recoverable
      ? '<button class="text-button" type="button" data-action="menu">Вернуться в меню</button>'
      : '';
    this._hideHud();
    this._showScreen(`<main class="error-screen" role="alertdialog" aria-modal="true" aria-labelledby="error-title"><article class="dialog-panel error-panel"><div class="error-glyph" aria-hidden="true">!</div><p class="eyebrow">НЕРЕГУЛЯРНОЕ ЗАВЕРШЕНИЕ${code ? ` // ${escapeHTML(code)}` : ''}</p><h1 id="error-title">${escapeHTML(title)}</h1><p>${escapeHTML(message || fallbackMessage)}</p><div class="error-actions">${this._actionButton('01', 'Перезапустить игру', 'Полная переинициализация', 'reload', true)}${menuAction}</div></article></main>`, 'error');
  }

  hideOverlay() {
    this._ensureInit();
    this.screen.hidden = true;
    this.screen.classList.remove('is-active');
    this.screen.innerHTML = '';
    this.tutorial.hidden = true;
    this.tutorial.classList.remove('is-active');
    this._hideWarning();
    this.root.dataset.view = this.hud.hidden ? 'idle' : 'playing';
    this.activeView = this.hud.hidden ? 'idle' : 'playing';
  }

  setCrosshair(state = 'default') {
    this._ensureInit();
    const data = typeof state === 'object' ? state : { state };
    const mode = String(data.state ?? data.mode ?? 'default');
    this.crosshair.dataset.state = mode;
    this.crosshair.hidden = data.visible === false || ['hidden', 'disabled'].includes(mode);
    if (data.color) this.crosshair.style.setProperty('--crosshair-color', data.color);
    if (Number.isFinite(Number(data.size))) this.crosshair.style.setProperty('--crosshair-size', `${clamp(data.size, 6, 42)}px`);
    if (Number.isFinite(Number(data.spread))) this.crosshair.style.setProperty('--crosshair-spread', `${clamp(data.spread, 0, 32)}px`);
    this.crosshair.classList.toggle('is-target', Boolean(data.target) || mode === 'enemy');
    this.crosshair.classList.toggle('is-interact', mode === 'interact');
  }

  setHitmarker(hit = 'body') {
    this._ensureInit();
    const data = hit && typeof hit === 'object' ? hit : { type: hit };
    const requested = String(data.type ?? '').toLowerCase();
    const resolved = data.killed
      ? 'kill'
      : data.headshot || data.critical
        ? 'headshot'
        : requested;
    const type = Object.hasOwn(HITMARKER_PROFILES, resolved) ? resolved : 'body';
    const profile = HITMARKER_PROFILES[type];
    const duration = clamp(data.duration ?? profile.duration, 60, 500);
    const label = data.label ?? (data.critical && !data.headshot && type === 'headshot' ? 'КРИТ' : profile.label);
    window.clearTimeout(this.hitmarkerTimer);
    this.hitmarker.dataset.type = type;
    this.hitmarker.dataset.label = String(label);
    this.hitmarker.dataset.strength = String(profile.strength);
    this.hitmarker.style.setProperty('--hitmarker-duration', `${duration}ms`);
    this.hitmarker.classList.remove('is-active');
    void this.hitmarker.offsetWidth;
    this.hitmarker.classList.add('is-active');
    this.hitmarkerTimer = window.setTimeout(() => this.hitmarker?.classList.remove('is-active'), duration);
  }

  dispose() {
    if (!this.initialized) return;
    this._clearWarningTimers();
    window.clearTimeout(this.hitmarkerTimer);
    this._cancelBindingCapture();
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
    this.disposers.splice(0).forEach((dispose) => { try { dispose(); } catch { /* foreign disposer */ } });
    this.root.removeEventListener('click', this._onRootClick);
    this.root.removeEventListener('input', this._onRootInput);
    this.root.removeEventListener('change', this._onRootChange);
    this.root.removeEventListener('keydown', this._onRootKeydown);
    document.removeEventListener('fullscreenchange', this._onFullscreenChange);
    this.root.innerHTML = '';
    this.root.classList.remove('ui-root', 'ui-high-contrast', 'ui-reduced-motion');
    this.root.style.removeProperty('--ui-scale');
    this.root.removeAttribute('data-view');
    this.root.removeAttribute('data-gameplay-mode');
    this.initialized = false;
  }

  showModelGallery() {
    this.returnView = 'main-menu';
    this._hideHud();
    const groups = [
      { title: '01 / Арсенал', cards: [
        ['carbine','VX-9 Импульс','Керамический корпус · мятная подсветка'],
        ['scatter','SG-4 Осколок','Медный сплав · янтарная энергия'],
        ['rail','ARX Нуль-копьё','Графитовый каркас · фиолетовые кольца'],
        ['plasma','PX-7 Поток','Кобальтовый корпус · синий фазовый узел'],
        ['nova','HMX-1 Сверхнова','Массивный корпус · коралловая подсветка'],
      ] },
      { title:'02 / Обитатели комплекса', cards:[
        ['trooper','Контурный стрелок','Светлая броня · янтарный визор'],
        ['hunter','Фазовый охотник','Хищный силуэт · фиолетовые сенсоры'],
        ['warden','Страж Разлома','Тяжёлые пластины · розовое ядро'],
      ] },
      { title:'03 / Роботы RIFTWORLDS', cards:[
        ['sentinel','Сентинел','Щитовой робот'],
        ['skitter','Скиттер','Быстрый фазовый робот'],
      ] },
      { title:'04 / EVOLUTION · Роли экспедиции', cards:[
        ['relay','Релейный робот','Поддержка · восстанавливает щиты'],
        ['prism-scout','Призматический разведчик','Сканирует и предупреждает союзников'],
        ['bulwark','Бастион','Защищает ближайших роботов'],
      ] },
      { title:'05 / Хранители миров', cards:[
        ['night-overseer','Ночной надзиратель','Night District'],
        ['foundry-titan','Титан литейной','Iron Foundry'],
        ['frost-archon','Ледяной архонт','Frost Station'],
        ['orbital-leviathan','Орбитальный левиафан','Orbital Rift'],
      ] },
    ];
    const sections=groups.map(group=>`<section class="atlas-section"><h2>${group.title}</h2><div class="atlas-grid">${group.cards.map(([id,name,detail])=>`<article class="atlas-card"><img src="./model-gallery/${id}.webp" width="760" height="460" loading="lazy" decoding="async" alt="3D-модель: ${name}"><div><strong>${name}</strong><small>${detail}</small></div></article>`).join('')}</div></section>`).join('');
    this._showScreen(`<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="atlas-title"><article class="archive-panel atlas-panel"><header class="settings-header"><div><p class="eyebrow">MECHFORGE // VISUAL ARCHIVE</p><h1 id="atlas-title">Атлас комплекса</h1></div><button class="close-button" data-action="back" aria-label="Закрыть">×</button></header><div class="archive-content atlas-content"><div class="atlas-intro"><span class="menu-kicker"><i></i> V/N · Коллекция моделей</span><p>Настоящие рендеры 3D-объектов из игры. Все двенадцать роботов получили многослойную броню, механические сочленения и обновлённые сенсоры; каждый хранитель — собственный силуэт.</p></div>${sections}</div><footer class="settings-footer"><span>Визуальный архив · Без изменения прогресса</span><button class="button-compact" data-action="back">Назад</button></footer></article></section>`,'model-gallery');
  }

  _renderOverdriveHUD(state) {
    const classPanel=this.root?.querySelector?.('[data-hud-panel="class"]');
    const current=state.classState;
    if (classPanel) {
      classPanel.hidden=!current?.enabled;
      if (!classPanel.hidden) {
        classPanel.style.setProperty('--class-accent', CLASS_DEFINITIONS[current.classId]?.color ?? '#65f2ff');
        this._setText('class-name',current.name ?? '');
        this._setText('class-key',humanKey(getPath(this.settings,'controls.bindings.classAbility','KeyV')));
        this._setText('class-ability',current.ability ?? '');
        this._setText('class-cooldown',current.active ? 'АКТИВНО '+finite(current.effectRemaining).toFixed(1)+' с' : current.ready ? current.canActivate===false?'ЗДОРОВЬЕ ПОЛНОЕ':'ГОТОВО' : finite(current.cooldownRemaining).toFixed(1)+' с');
      }
    }
    const radio=this.root?.querySelector?.('[data-hud-panel="story-radio"]');
    const line=state.storyTransmission;
    if (radio) {
      const now=finite(state.matchTime);
      const key=line ? line.chapterId+'|'+line.phase+'|'+line.text : null;
      if(key!==this.storyLineKey){this.storyLineKey=key;this.storyLineUntil=now+9;}
      radio.hidden=!['story','raid'].includes(this.modeInfo?.mode)||!line||now>this.storyLineUntil||!getPath(this.settings,'gameplay.subtitles',true);
      if(!radio.hidden) {
        this._setText('story-speaker',line.speaker+' // СВЯЗЬ');
        this._setText('story-line',line.text);
      }
    }
  }

  showClasses() {
    this._ensureInit();
    this._hideHud();
    this.returnView='main-menu';
    const level=Number(this.profile?.level??this.profile?.progression?.level??1);
    const current=normalizeClassLoadout(this.profile?.progression?.classLoadout,level);
    const points=classSkillBudget(level);
    const cards=CLASS_ORDER.map(id=>{
      const c=CLASS_DEFINITIONS[id],active=id===current.classId;
      return `<button class="operator-class-card ${active?'is-selected':''}" data-action="class-select" data-value="${id}" aria-pressed="${active}" style="--class-accent:${c.color}"><div class="operator-emblem"><span aria-hidden="true">${id==='runner'?'↗':id==='sentinel'?'⬡':'✚'}</span><b>${escapeHTML(c.role)}</b></div><h2>${escapeHTML(c.name)}</h2><p>${escapeHTML(c.passive)}</p><strong>${escapeHTML(c.ability)}</strong><small>${escapeHTML(c.abilityDescription)}</small><span class="class-card-select">${active?'ВЫБРАН':'ВЫБРАТЬ'}</span></button>`;
    }).join('');
    const tree=CLASS_SKILLS.filter(x=>x.classId===current.classId).map(skill=>{
      const active=current.skillIds.includes(skill.id);
      const possible=level>=skill.level && current.skillIds.length<points && (!skill.requires||current.skillIds.includes(skill.requires));
      const req=skill.requires?CLASS_SKILLS.find(x=>x.id===skill.requires)?.name:null;
      return `<button class="operator-skill ${active?'is-selected':''}" data-action="skill-toggle" data-value="${skill.id}" aria-pressed="${active}" ${active||possible?'':'disabled'}><span>${active?'✓':'◇'} УРОВЕНЬ ${skill.level}</span><h3>${escapeHTML(skill.name)}</h3><p>${escapeHTML(skill.description)}</p><small>${req?'Требуется: '+escapeHTML(req):'1 очко навыка'}</small></button>`;
    }).join('');
    this._showScreen(`<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="classes-title"><article class="archive-panel story-panel"><header class="settings-header"><div><p class="eyebrow">OVERDRIVE // OPERATOR LAB</p><h1 id="classes-title">Классы оператора</h1></div><button class="close-button" data-action="back" aria-label="Закрыть">×</button></header><div class="archive-content"><div class="story-intro"><h2>Выберите характер игры.</h2><p>Классы действуют в сюжете, экспедициях, рейдах и тренировке на RIFT-картах. Обычные рекорды, дневные задания и соревнования сохраняют прежние правила.</p><p>Клавиша способности: <kbd>${escapeHTML(humanKey(getPath(this.settings,'controls.bindings.classAbility','KeyV')))}</kbd>.</p></div><div class="operator-class-grid">${cards}</div><section class="progression-group"><h3>Дерево навыков · ${current.skillIds.length}/${points} очков</h3><p>Уровень оператора ${level}: очки на 2, 4, 6 и 12 уровнях. До четырёх навыков из шести; выбор можно изменить между сеансами.</p><div class="operator-skill-grid">${tree}</div></section></div><footer class="settings-footer"><span>Изменения сохраняются в локальном профиле</span><button class="button-compact" data-action="back">Назад</button></footer></article></section>`,'classes');
  }

  showRebirth(tab='raid') {
    this._ensureInit();this._hideHud();this.returnView='main-menu';
    this.rebirthView??=new RebirthView({onAction:p=>{this._emit('ui:rebirth-action',p);},onBack:()=>this._returnFromSubview()});
    const profile=this.profile??{};
    this.rebirthView.setData({raidState:this.saveManager?.getRaidInventory?.()??getRaidInventory(profile),customizationState:{ornaments:normalizeModelCustomizations(profile.progression?.modelCustomizations)}});
    this.rebirthView.setSelection({difficulty:this.difficulty});
    this.rebirthView.setTab(tab);
    this._showScreen(this.rebirthView.markup(),'rebirth');this.rebirthView.bind(this.screen);
  }

  showEvolution(tab='expeditions') {
    this._ensureInit();this._hideHud();this.returnView='main-menu';
    this.evolutionView ??= new EvolutionView({
      onAction:payload=>{if(payload?.action==='expedition-start')this._emit('ui:start',payload);},
      onBack:()=>this._returnFromSubview(),
    });
    this.evolutionView.setData({
      contractState:this.saveManager?.getContractState?.()??getContractState(this.profile??{}),
      achievementState:this.profile?.achievementsCatalog??getAchievementCatalog(this.profile??{}),
    });
    this.evolutionView.setTab(tab);
    if(tab==='expeditions')this.evolutionView.setSelection({mapId:this.mapId,difficulty:this.difficulty});
    this._showScreen(this.evolutionView.markup(),'evolution');
    this.evolutionView.bind(this.screen);
  }

  showArmory(tab='shop') {
    this._ensureInit();this._hideHud();this.returnView='main-menu';
    this.armoryView ??= new ArmoryView({onAction:payload=>{this._emit('ui:armory-action',payload);},onBack:()=>this._returnFromSubview()});
    const state=this.saveManager?.getArmoryState?.()??getArmoryState(this.profile??{});
    this.armoryView.setState(state);
    this.armoryView.setTab?.(tab);
    this._showScreen(this.armoryView.markup(),'armory');
    this.armoryView.bind(this.screen);
  }

  showLevelEditor() {
    this._ensureInit();this._hideHud();this.returnView='main-menu';
    this.levelEditor ??= new LevelEditor({onPlay:level=>this._emit('ui:workshop-play',{level}),onBack:()=>this._returnFromSubview()});
    this._showScreen(this.levelEditor.markup(),'level-editor');
    this.levelEditor.bind(this.screen);
  }

  showCampaign() {
    this._ensureInit();
    this._hideHud();
    this.returnView = 'main-menu';
    const completed = this.profile?.progression?.campaignCompleted ?? [];
    const cards = CAMPAIGN_CHAPTERS.map((chapter,index) => {
      const open = isCampaignChapterUnlocked(chapter.id,completed);
      const done = completed.includes(chapter.id);
      return `<article class="story-chapter ${done?'is-complete':open?'is-open':'is-locked'}"><div class="story-chapter-art"><img src="${CAMPAIGN_ART[chapter.mapId]}" width="900" height="506" alt="" loading="lazy" decoding="async"><span>ГЛАВА ${index+1}</span></div><div><span class="story-kicker">${done?'ПРОЙДЕНО':open?'ДОСТУПНА':'ЗАКРЫТА'}</span><h2>${escapeHTML(chapter.title.replace(/^\d+ \/\/ /,''))}</h2><p>${escapeHTML(chapter.briefing)}</p><button class="button-compact" data-action="campaign-chapter" data-value="${escapeHTML(chapter.id)}" ${open?'':'disabled'}>${done?'Повторить главу':open?'Открыть брифинг':'Завершите предыдущую главу'}</button></div></article>`;
    }).join('');
    const complete=isCampaignComplete(completed);
    this._showScreen(`<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="campaign-title"><article class="archive-panel story-panel breach-campaign"><header class="settings-header"><div><p class="eyebrow">VECTOR // THE BREACH</p><h1 id="campaign-title">Хроника Разлома</h1></div><button class="close-button" data-action="back" aria-label="Закрыть">×</button></header><div class="archive-content"><div class="story-intro breach-intro"><span class="story-kicker">${complete?'ПРОТОКОЛ ЗАВЕРШЁН':'ПРОТОКОЛ НОКСА'}</span><h2>${complete?'Следующий рассвет — настоящий.':'Пять глав. Один шанс остановить цикл.'}</h2><p>Прослушайте брифинг, выполните задания, найдите скрытые записи и закройте последний Разлом. Завершённые главы и прогресс хранятся на этом устройстве.</p><div class="story-progress"><i style="width:${completed.length/CAMPAIGN_CHAPTERS.length*100}%"></i></div><small>${completed.length} / ${CAMPAIGN_CHAPTERS.length} завершено</small>${complete?'<button class="button-compact breach-epilogue" data-action="story-epilogue">Повторить эпилог →</button>':''}</div><div class="story-grid">${cards}</div></div><footer class="settings-footer"><span>Классы доступны в сюжетной кампании · Архивы необязательны</span><button class="button-compact" data-action="back">Назад</button></footer></article></section>`,'campaign');
  }

  showStoryBriefing(id, page=0) {
    const chapter = getCampaignChapter(id);
    if (!chapter || !isCampaignChapterUnlocked(id,this.profile?.progression?.campaignCompleted)) return;
    this._hideHud();
    this.returnView='main-menu';
    const index=Math.max(0,Math.min(chapter.cinematic.length-1,Number.isInteger(page)?page:0));
    this.storyCinematic={chapterId:chapter.id,index,ending:false};
    this._renderStoryCinematic(chapter.cinematic[index],chapter,index,chapter.cinematic.length,false);
  }

  showStoryEpilogue(page=0){
    if(!isCampaignComplete(this.profile?.progression?.campaignCompleted))return;
    this._hideHud();
    this.returnView='main-menu';
    const chapter=CAMPAIGN_CHAPTERS.at(-1),index=Math.max(0,Math.min(CAMPAIGN_EPILOGUE.length-1,Number.isInteger(page)?page:0));
    this.storyCinematic={chapterId:chapter.id,index,ending:true};
    this._renderStoryCinematic(CAMPAIGN_EPILOGUE[index],chapter,index,CAMPAIGN_EPILOGUE.length,true);
  }

  _renderStoryCinematic(frame,chapter,index,length,ending){
    // Actual map renders create the establishing shot. Stylised, original
    // CSS holograms distinguish the speakers without external assets.
    const speakers={'Лира':['lyra','СВЯЗЬ / КООРДИНАТОР'],'Кай':['kai','ОПЕРАТОР / ВЕКТОР'],'Нокс':['nox','ИИ / ПРОТОКОЛ']};
    const [speakerId,role]=speakers[frame.speaker];
    const last=index===length-1;
    const steps=Array.from({length},(_,i)=>`<i class="${i===index?'is-current':i<index?'is-past':''}"></i>`).join('');
    this._showScreen(`<main class="story-briefing breach-cinematic" aria-labelledby="briefing-title"><article class="story-briefing-card breach-film" data-speaker="${speakerId}"><header><span>VECTOR // ${ending?'ЭПИЛОГ':'ОПЕРАЦИЯ '+escapeHTML(chapter.id.toUpperCase())}</span><span>${index+1} / ${length} · ◉ СВЯЗЬ</span></header><div class="breach-establish"><img src="${CAMPAIGN_ART[chapter.mapId]}" width="900" height="506" alt="" decoding="async"><div class="breach-scene-label"><span>${escapeHTML(MAPS[chapter.mapId]?.label??'')}</span><b>${escapeHTML(frame.caption)}</b><small>${ending?'ЦИКЛ ЗАВЕРШЁН':'СЕКТОР '+escapeHTML(MAPS[chapter.mapId]?.code??'')}</small></div></div><div class="story-transmission breach-transmission" role="status" aria-live="polite"><div class="story-portrait breach-portrait" aria-hidden="true"><div class="story-portrait-face"><i></i><i></i></div><b>${escapeHTML(frame.speaker)}</b><small>${escapeHTML(role)}</small></div><div><span class="story-kicker">${escapeHTML(frame.speaker)} // ${escapeHTML(role)}</span><h1 id="briefing-title">${ending?'Последний рассвет':escapeHTML(chapter.title)}</h1><p class="story-dialogue">«${escapeHTML(frame.text)}»</p>${last&&!ending?`<div class="breach-mission"><p>${escapeHTML(chapter.briefing)}</p><small>ДОПОЛНИТЕЛЬНО · ${escapeHTML(chapter.archive.hint)}</small></div>`:''}${ending&&last?'<p class="breach-end">ИСТОРИЯ ЗАВЕРШЕНА · THE BREACH</p>':''}</div></div><div class="breach-steps" aria-label="Сцена ${index+1} из ${length}">${steps}</div><footer><button class="profile-link" data-action="campaign-back">← К главам</button><div class="breach-controls">${index>0?'<button class="button-compact" data-action="story-prev">Назад</button>':''}${!ending&&!last?`<button class="profile-link" data-action="story-launch" data-value="${chapter.id}">Пропустить брифинг</button>`:''}${!last?`<button class="launch-button" data-action="story-next" autofocus><span>Продолжить</span><b>→</b></button>`:ending?'<button class="launch-button" data-action="campaign-back" autofocus><span>К хронике</span><b>→</b></button>':`<button class="launch-button" data-action="story-launch" data-value="${chapter.id}" autofocus><span>Начать миссию</span><b>→</b></button>`}</div></footer></article></main>`,'story-briefing');
  }

  _stepStoryCinematic(delta){
    const state=this.storyCinematic;
    if(this.activeView!=='story-briefing'||!state)return;
    if(state.ending)this.showStoryEpilogue(state.index+delta);
    else this.showStoryBriefing(state.chapterId,state.index+delta);
  }

  showTrackWorkshop(){
    this.returnView='main-menu';
    if(!this.track){try{this.track=decodeTrack(localStorage.getItem('vector-track-v1')||'');}catch{this.track=sampleTrack();}}
    this.trackRun=null;this.trackMessage='Выберите клетки для маршрута.';
    this._renderTrack();
  }
  _renderTrack(){
    const audit=reachableTrack(this.track),r=this.trackRun;
    const grid=this.track.map((v,i)=>{
      const label=i===START?'С':i===FINISH?'Ф':r?.position===i?'●':v===1?'■':v===2?(r?.marked.includes(i)?'✓':'◆'):'·';
      return `<button class="track-cell" type="button" data-action="track-cell" data-value="${i}" data-block="${v}" aria-label="Клетка ${i+1}: ${i===START?'старт':i===FINISH?'финиш':v===1?'стена':v===2?'точка':'проход'}" ${r||i===START||i===FINISH?'disabled':''}>${label}</button>`;
    }).join('');
    this._showScreen(`<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true"><article class="archive-panel"><header class="settings-header"><div><p class="eyebrow">TRACK // WORKSHOP</p><h1>Мастерская трасс</h1></div><button class="close-button" data-action="back" aria-label="Закрыть">×</button></header><div class="archive-content"><p>Отдельная логическая трасса 12×8. Нажатие циклически меняет проход, стену и контрольную точку. Пройдите все точки и дойдите до финиша. Без боя, XP и изменения профиля.</p><div tabindex="0" id="track-grid" class="track-grid" ${r?'data-initial-focus':''}>${grid}</div><p role="status">${escapeHTML(this.trackMessage||'')} · ${r?'Шаги '+r.steps+' · точки '+r.marked.length+'/'+audit.checkpoints:(audit.ok?'Маршрут доступен':'Маршрут не связан')+' · '+audit.checkpoints+' точек'}</p><div class="track-controls">${r?'<button data-action="track-move" data-value="up">↑</button><button data-action="track-move" data-value="left">←</button><button data-action="track-move" data-value="down">↓</button><button data-action="track-move" data-value="right">→</button><button data-action="track-edit">Вернуться к редактору</button>':'<button data-action="track-start">Проверить трассу</button><button data-action="track-template">Шаблон</button><button data-action="track-clear">Очистить</button><button data-action="track-save">Сохранить</button>'}</div>${r?'':'<label>Код для обмена<textarea id="track-code" rows="3" maxlength="125">${escapeHTML(encodeTrack(this.track))}</textarea></label><button data-action="track-import">Загрузить код</button>'}</div><footer class="settings-footer"><button data-action="back">Назад</button></footer></article></section>`,'track');
    if(r)this.screen.querySelector('#track-grid')?.focus({preventScroll:true});
  }
  _trackAction(action,value){
    try{
      if(action==='track-cell'&&!this.trackRun){
        const i=Number(value);if(!Number.isInteger(i)||i<=START||i>=FINISH)return;
        const next=[...this.track];next[i]=(next[i]+1)%3;if(next.filter(v=>v===2).length>12)next[i]=0;this.track=next;
      }else if(action==='track-template'){this.track=sampleTrack();this.trackRun=null;}
      else if(action==='track-clear'){if(!window.confirm('Очистить трассу?'))return;this.track=blankTrack();this.trackRun=null;}
      else if(action==='track-start'){this.trackRun=startTrack(this.track);this.trackMessage='Тест: стрелки или кнопки движения.';}
      else if(action==='track-edit'){this.trackRun=null;this.trackMessage='Редактор';}
      else if(action==='track-move'&&this.trackRun){this.trackRun=walkTrack(this.track,this.trackRun,value);if(this.trackRun.done)this.trackMessage='Трасса пройдена!';}
      else if(action==='track-save'){localStorage.setItem('vector-track-v1',encodeTrack(this.track));this.trackMessage='Сохранено локально.';}
      else if(action==='track-import'){const field=this.screen.querySelector('#track-code');const next=decodeTrack(field.value.trim());if(!window.confirm('Заменить текущую трассу?'))return;this.track=next;this.trackMessage='Код загружен.';}
    }catch(error){this.trackMessage=error.message||'Ошибка трассы';}
    this._renderTrack();
  }
  _renderSettings() {
    const tabs = { graphics: 'Графика', controls: 'Управление', audio: 'Звук', accessibility: 'Доступность', data: 'Данные' };
    this._showScreen(`<section class="overlay-screen overlay-screen--settings" role="dialog" aria-modal="true" aria-labelledby="settings-title"><article class="settings-panel">
      <header class="settings-header"><div><p class="eyebrow">КОНФИГУРАЦИЯ ОПЕРАТОРА</p><h1 id="settings-title">Настройки</h1></div><button class="close-button" type="button" data-action="back" aria-label="Закрыть настройки"><span aria-hidden="true">×</span><small>ESC</small></button></header>
      <div class="settings-layout"><nav class="settings-tabs" aria-label="Разделы настроек">${Object.entries(tabs).map(([key, label], index) => `<button type="button" data-settings-tab="${key}" aria-selected="${this.settingsTab === key}"><span>0${index + 1}</span>${label}</button>`).join('')}</nav><div class="settings-content" data-settings-content>${this._settingsTabMarkup(this.settingsTab)}</div></div>
      <div class="quick-presets" aria-label="Быстрые профили"><span>Быстрые профили:</span><button type="button" class="button-compact" data-action="preset" data-value="performance">Производительность</button><button type="button" class="button-compact" data-action="preset" data-value="fidelity">Качество</button><button type="button" class="button-compact" data-action="preset" data-value="comfort">Комфорт</button></div>
      <footer class="settings-footer"><button class="text-button" type="button" data-action="reset-settings">Сбросить настройки</button><span>Изменения сохраняются автоматически</span><button class="button-compact" type="button" data-action="back">Готово</button></footer>
    </article></section>`, 'settings');
  }

  _settingsTabMarkup(tab) {
    const value = (path) => getPath(this.settings, path, getPath(DEFAULT_SETTINGS, path));
    if (tab === 'graphics') {
      return `${this._settingsHeader('VIDEO // RENDER', 'Графика', 'Профили меняют реальные параметры рендера. Сглаживание применяется после перезагрузки страницы.')}
        <div class="settings-groups"><section class="settings-group"><h3>Рендер</h3>
          ${this._selectSetting('graphics.quality', 'Общее качество', 'Баланс детализации и стабильности кадров.', value('graphics.quality'), [['low', 'Низкое'], ['medium', 'Среднее'], ['high', 'Высокое']])}
          ${this._rangeSetting('graphics.exposure', 'Яркость сцены', 'Экспозиция трёхмерного мира без изменения HUD.', value('graphics.exposure'), 0.7, 1.6, 0.05, 'decimal')}
          ${this._toggleSetting('graphics.adaptiveResolution', 'Адаптивное разрешение', 'Временное снижение масштаба при длительной просадке FPS, автоматический возврат.', value('graphics.adaptiveResolution'))}
          ${this._rangeSetting('graphics.resolutionScale', 'Разрешение рендера', 'Внутреннее разрешение трёхмерной сцены.', value('graphics.resolutionScale'), 0.6, 1, 0.05, 'percent')}
          ${this._rangeSetting('graphics.maxPixelRatio', 'Плотность пикселей', 'Ограничивает DPR на дисплеях высокой плотности.', value('graphics.maxPixelRatio'), 1, 2, 0.25, 'ratio')}
          ${this._selectSetting('graphics.fpsLimit', 'Ограничение FPS', 'Стабилизирует нагрузку и энергопотребление.', String(value('graphics.fpsLimit')), [['0', 'Без ограничения'], ['30', '30 FPS'], ['60', '60 FPS'], ['90', '90 FPS'], ['120', '120 FPS'], ['144', '144 FPS']])}
        </section><section class="settings-group"><h3>Эффекты</h3>
          ${this._toggleSetting('graphics.shadows', 'Тени', 'Динамические тени объектов и противников.', value('graphics.shadows'))}
          ${this._selectSetting('graphics.shadowQuality', 'Качество теней', 'Разрешение карты теней.', value('graphics.shadowQuality'), [['off', 'Выкл'], ['low', 'Низкое'], ['medium', 'Среднее'], ['high', 'Высокое']])}
          ${this._toggleSetting('graphics.antialias', 'Сглаживание', 'Применяется после перезагрузки страницы.', value('graphics.antialias'))}
          ${this._selectSetting('graphics.particles', 'Частицы', 'Плотность искр, взрывов и аномалий.', value('graphics.particles'), [['low', 'Мало'], ['medium', 'Средне'], ['high', 'Много']])}
        </section><section class="settings-group"><h3>Обзор</h3>
          ${this._rangeSetting('gameplay.fov', 'Угол зрения', 'Основное FOV камеры.', value('gameplay.fov'), 65, 105, 1, 'degrees')}
          ${this._rangeSetting('gameplay.sprintFov', 'FOV при спринте', 'Расширение обзора на высокой скорости.', value('gameplay.sprintFov'), 70, 110, 1, 'degrees')}
          <div class="setting-row"><div><b>Полноэкранный режим</b><p>Переключение без перезапуска страницы.</p></div><button class="button-compact" type="button" data-action="fullscreen" data-fullscreen-label>${document.fullscreenElement ? 'Выйти' : 'Включить'}</button></div>
        </section></div>`;
    }
    if (tab === 'controls') {
      const bindings = [
        ['forward', 'Движение вперёд'], ['backward', 'Движение назад'], ['left', 'Шаг влево'], ['right', 'Шаг вправо'],
        ['jump', 'Прыжок'], ['sprint', 'Спринт'], ['crouch', 'Присесть'], ['dash', 'Рывок'],
        ['overdrive', 'Активировать Overdrive'], ['classAbility','Способность класса'], ['cityInteract','Дверь / лифт'], ['inspect','Осмотр модели'], ['interact', 'Взаимодействие'], ['reload', 'Перезарядка'],
        ['weapon1', 'Оружие 1'], ['weapon2', 'Оружие 2'], ['weapon3', 'Оружие 3'], ['weapon4', 'Оружие 4'], ['weapon5', 'Оружие 5'],
      ];
      return `${this._settingsHeader('INPUT // RESPONSE', 'Управление', 'Для новой клавиши нажмите «Изменить», затем нужную клавишу. Escape отменяет захват.')}
        <div class="settings-groups"><section class="settings-group"><h3>Мышь</h3>
          ${this._rangeSetting('controls.mouseSensitivity', 'Чувствительность', 'Скорость поворота камеры.', value('controls.mouseSensitivity'), 0.1, 1, 0.01, 'decimal')}
          ${this._toggleSetting('controls.invertY', 'Инверсия оси Y', 'Меняет направление вертикального обзора.', value('controls.invertY'))}
          ${this._toggleSetting('controls.rawInput', 'Прямой ввод', 'Минимизирует обработку указателя браузером.', value('controls.rawInput'))}
          ${this._toggleSetting('controls.autoReload','Автоперезарядка','Начинает перезарядку пустого магазина, если есть запас.',value('controls.autoReload'))}
          ${this._selectSetting('gameplay.aimMode', 'Прицеливание', 'Удерживать кнопку или переключать состояние.', value('gameplay.aimMode'), [['hold', 'Удержание'], ['toggle', 'Переключение']])}
          ${this._selectSetting('gameplay.crouchMode', 'Приседание', 'Удерживать кнопку или переключать состояние.', value('gameplay.crouchMode'), [['hold', 'Удержание'], ['toggle', 'Переключение']])}
        </section><section class="settings-group settings-group--bindings"><h3>Назначение клавиш</h3>${bindings.map(([key, label]) => this._bindingSetting(`controls.bindings.${key}`, label, value(`controls.bindings.${key}`))).join('')}</section></div>`;
    }
    if (tab === 'audio') {
      return `${this._settingsHeader('AUDIO // MIX', 'Звук', 'Каналы смешиваются процедурно. Регулируйте баланс боевой информации и атмосферы.')}
        <div class="settings-groups"><section class="settings-group"><h3>Общий микс</h3>
          ${this._toggleSetting('audio.muted', 'Заглушить всё', 'Мгновенно отключает все аудиоканалы.', value('audio.muted'))}
          ${this._rangeSetting('audio.master', 'Общая громкость', 'Главный уровень всех звуков.', value('audio.master'), 0, 1, 0.01, 'percent')}
          ${this._rangeSetting('audio.music', 'Музыка', 'Адаптивный музыкальный слой.', value('audio.music'), 0, 1, 0.01, 'percent')}
          ${this._rangeSetting('audio.weapons', 'Оружие', 'Выстрелы, попадания и перезарядка.', value('audio.weapons'), 0, 1, 0.01, 'percent')}
        </section><section class="settings-group"><h3>Окружение</h3>
          ${this._rangeSetting('audio.effects', 'Эффекты', 'Взрывы, аномалии и взаимодействия.', value('audio.effects'), 0, 1, 0.01, 'percent')}
          ${this._rangeSetting('audio.environment', 'Окружение', 'Вентиляция, механизмы и пространственный фон.', value('audio.environment'), 0, 1, 0.01, 'percent')}
          ${this._rangeSetting('audio.ui', 'Интерфейс', 'Кнопки, сигналы HUD и меню.', value('audio.ui'), 0, 1, 0.01, 'percent')}
        </section></div>`;
    }
    if (tab === 'accessibility') {
      return `${this._settingsHeader('ACCESS // CLARITY', 'Доступность', 'Настройте движение и визуальные сигналы под свои потребности.')}
        <div class="settings-groups"><section class="settings-group"><h3>Движение и камера</h3>
          ${this._toggleSetting('accessibility.reducedMotion', 'Снижение движения', 'Отключает декоративную инерцию камеры и оружия и сокращает переходы.', value('accessibility.reducedMotion'))}
          ${this._rangeSetting('accessibility.uiScale', 'Размер интерфейса', 'Масштаб боевого HUD и контекстных подсказок.', value('accessibility.uiScale'), 0.8, 1.3, 0.05, 'ratio')}
          ${this._rangeSetting('gameplay.headBob', 'Покачивание камеры', 'Пропорционально масштабирует покачивание камеры и оружия при движении.', value('gameplay.headBob'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.cameraShake', 'Тряска камеры', 'Сила отклика на прыжок и приземление, урон и близкие взрывы.', value('gameplay.cameraShake'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.weaponRecoil', 'Оружейная отдача', 'Сила управляемого отклонения прицела и движения модели оружия.', value('gameplay.weaponRecoil'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.weaponSway', 'Инерция оружия', 'Отставание оружия при повороте, прыжке, приземлении и скольжении. ADS ослабляет эффект, а снижение движения полностью отключает.', value('gameplay.weaponSway'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.slideTilt', 'Наклон при скольжении', 'Плавно наклоняет камеру и всю модель оружия с руками, не меняя направление выстрела.', value('gameplay.slideTilt'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.hitStop', 'Стоп-кадр попаданий', 'Коротко останавливает симуляцию при мощных попаданиях, критах и добиваниях.', value('gameplay.hitStop'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('gameplay.enemyHitReaction', 'Реакция противников', 'Сила направленного отклонения корпуса при попадании. Снижение движения полностью отключает эффект.', value('gameplay.enemyHitReaction'), 0, 1, 0.05, 'percent')}
          ${this._rangeSetting('accessibility.screenFlash', 'Экранные вспышки', 'Яркость вспышек и эффектов попадания.', value('accessibility.screenFlash'), 0, 1, 0.05, 'percent')}
          ${this._toggleSetting('gameplay.subtitles', 'Субтитры', 'Показывает речь и важные звуки.', value('gameplay.subtitles'))}
        </section><section class="settings-group"><h3>Читаемость</h3>
          ${this._toggleSetting('accessibility.highContrast', 'Повышенный контраст', 'Усиливает интерфейс и прицел.', value('accessibility.highContrast'))}
          ${this._selectSetting('accessibility.colorBlindMode', 'Цветовой режим', 'Адаптирует сигнальные цвета.', value('accessibility.colorBlindMode'), [['none', 'Без коррекции'], ['protanopia', 'Протанопия'], ['deuteranopia', 'Дейтеранопия'], ['tritanopia', 'Тританопия']])}
          <label class="setting-row setting-row--color"><div><b>Цвет прицела</b><p>Применяется сразу в игре.</p></div><input type="color" value="${escapeHTML(value('gameplay.crosshairColor'))}" data-setting="gameplay.crosshairColor" aria-label="Цвет прицела"></label>
        </section></div>`;
    }
    const updated = this.profile?.updatedAt ? new Date(this.profile.updatedAt).toLocaleString('ru-RU') : 'при следующей синхронизации';
    return `${this._settingsHeader('PROFILE // STORAGE', 'Данные', 'Профиль сохраняется локально в браузере. Сброс нельзя отменить.')}
      <div class="settings-groups"><section class="settings-group data-card"><h3>Локальный профиль</h3><dl><div><dt>Идентификатор</dt><dd>${escapeHTML(this.profile?.id ?? 'primary')}</dd></div><div><dt>Схема</dt><dd>v${escapeHTML(this.profile?.version ?? '1')}</dd></div><div><dt>Последняя запись</dt><dd>${escapeHTML(updated)}</dd></div></dl><div class="profile-signal"><i></i><span>Локальное хранилище доступно</span></div></section>
      <section class="settings-group danger-zone"><h3>Сброс профиля</h3><p>Удаляет статистику, достижения, прогрессию и отметку об обучении. Настройки вернутся к заводским.</p><button class="button-danger" type="button" data-action="reset-save">Сбросить профиль</button></section></div>`;
  }

  _settingsHeader(kicker, title, detail) {
    return `<header class="settings-section-header"><div><p class="eyebrow">${kicker}</p><h2>${title}</h2></div><p>${detail}</p></header>`;
  }

  _toggleSetting(path, label, detail, checked) {
    return `<label class="setting-row"><div><b>${label}</b><p>${detail}</p></div><span class="toggle"><input type="checkbox" data-setting="${path}" ${checked ? 'checked' : ''}><i></i><em>${checked ? 'ВКЛ' : 'ВЫКЛ'}</em></span></label>`;
  }

  _rangeSetting(path, label, detail, value, min, max, step, format) {
    return `<label class="setting-row setting-row--range"><div><b>${label}</b><p>${detail}</p></div><div class="range-control"><input type="range" min="${min}" max="${max}" step="${step}" value="${finite(value, min)}" data-setting="${path}" data-format="${format}"><output>${this._formatSettingValue(value, format)}</output></div></label>`;
  }

  _selectSetting(path, label, detail, value, options) {
    return `<label class="setting-row"><div><b>${label}</b><p>${detail}</p></div><span class="select-wrap"><select data-setting="${path}">${options.map(([key, text]) => `<option value="${key}" ${value === key ? 'selected' : ''}>${text}</option>`).join('')}</select></span></label>`;
  }

  _bindingSetting(path, label, value) {
    return `<div class="setting-row binding-row"><div><b>${label}</b></div><button type="button" class="key-binding" data-action="bind-key" data-setting-path="${path}"><kbd>${escapeHTML(humanKey(value))}</kbd><span>Изменить</span></button></div>`;
  }

  _formatSettingValue(value, format) {
    if (format === 'percent') return `${Math.round(finite(value) * 100)}%`;
    if (format === 'degrees') return `${Math.round(finite(value))}°`;
    if (format === 'ratio') return `${finite(value).toFixed(2)}×`;
    return finite(value).toFixed(2);
  }

  _showInfoView(type) {
    const fromPause = this.activeView === 'pause' || this.returnView === 'pause';
    this.returnView = fromPause ? 'pause' : 'main-menu';
    const titles = { statistics: 'Статистика', achievements: 'Достижения', controls: 'Управление', progression: 'Прогресс и облик' };
    const content = type === 'statistics' ? this._statisticsMarkup() : type === 'achievements' ? this._achievementsMarkup() : type === 'progression' ? this._progressionMarkup() : this._controlsMarkup();
    this._showScreen(`<section class="overlay-screen overlay-screen--archive" role="dialog" aria-modal="true" aria-labelledby="archive-title"><article class="archive-panel"><header class="settings-header"><div><p class="eyebrow">АРХИВ // ОПЕРАТОР</p><h1 id="archive-title">${titles[type]}</h1></div><button class="close-button" type="button" data-action="back" aria-label="Закрыть"><span aria-hidden="true">×</span><small>ESC</small></button></header><div class="archive-content">${content}</div><footer class="settings-footer"><span>Данные обновляются после каждого забега</span><button class="button-compact" type="button" data-action="back">Назад</button></footer></article></section>`, type);
  }

  _statisticsMarkup() {
    const stats = this.profile?.stats ?? {};
    const runs = Math.max(0, finite(stats.runs));
    const wins = Math.max(0, finite(stats.wins));
    const cards = [
      ['Забеги', formatInteger(runs), 'Всего запущено'], ['Успешные', formatInteger(wins), `${runs ? Math.round(wins / runs * 100) : 0}% побед`],
      ['Ликвидации', formatInteger(stats.kills), 'За все протоколы'], ['Лучший счёт', formatInteger(stats.bestScore), 'Личный рекорд'],
      ['Общий счёт', formatInteger(stats.totalScore), 'Сумма очков'], ['Время в комплексе', formatDuration(stats.playTimeSeconds), 'Активное время'],
    ];
    return `<div class="stat-grid">${cards.map(([label, value, note]) => `<article><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`).join('')}</div><section class="archive-note"><h2>Интерпретация</h2><p>${runs ? `Оператор завершил ${formatInteger(wins)} из ${formatInteger(runs)} зафиксированных выходов. Полная статистика хранится локально в профиле.` : 'Архив пока пуст. Завершите первый забег, чтобы открыть оперативную статистику.'}</p></section>`;
  }

  _selectedBadgeNames(profile = this.profile) {
    const view = profile?.progressionView ?? {};
    const catalog = Array.isArray(profile?.masteryCatalog) ? profile.masteryCatalog : Array.isArray(view.masteryCatalog) ? view.masteryCatalog : [];
    const selected = new Set(view.mastery?.selected ?? profile?.progression?.mastery?.selected ?? []);
    return catalog.filter(item => item?.unlocked && (item.selected === true || selected.has(item.id)))
      .map(item => String(item.name ?? item.label ?? '')).filter(Boolean).slice(0, 3);
  }

  _progressionMarkup() {
    const profile = this.profile ?? {};
    const progression = profile.progression ?? {};
    const view = profile.progressionView ?? {};
    const history = Array.isArray(view.runHistory) ? view.runHistory : Array.isArray(progression.runHistory) ? progression.runHistory : Array.isArray(profile.runHistory) ? profile.runHistory : [];
    const bests = view.personalBests ?? progression.personalBests ?? profile.personalBests ?? {};
    const cosmetics = Array.isArray(profile.cosmeticsCatalog) ? profile.cosmeticsCatalog : Array.isArray(view.cosmetics) ? view.cosmetics : [];
    const mastery = Array.isArray(profile.masteryCatalog) ? profile.masteryCatalog : Array.isArray(view.masteryCatalog) ? view.masteryCatalog : [];
    const loadout = view.loadout ?? progression.loadout ?? {};
    const selectedMastery = new Set(view.mastery?.selected ?? progression.mastery?.selected ?? []);
    const selectedCount = mastery.filter(item => item?.unlocked && (item.selected || selectedMastery.has(item.id))).length;
    const level = Math.max(1, finite(view.level ?? progression.level ?? profile.level, 1));
    const total = formatInteger(view.totalXp ?? progression.totalExperience ?? profile.totalXp);
    const progress = clamp(view.levelProgress ?? 0, 0, 100);
    const progressNote = Number.isFinite(Number(view.experienceToNext)) ? `До следующего уровня: ${formatInteger(view.experienceToNext)} XP` : 'Уровень обновляется после завершения сеанса.';
    const safeColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#8be9ef';
    const cosmeticCard = (item) => {
      const kind = item.kind;
      if (!['theme', 'reticle'].includes(kind)) return '';
      const unlocked = item.unlocked === true;
      const selected = item.selected === true || loadout[kind] === item.id;
      const color = safeColor(item.color ?? item.accent);
      return `<button class="cosmetic-card" type="button" data-action="select-cosmetic" data-kind="${kind}" data-value="${escapeHTML(item.id)}" aria-pressed="${selected}" ${unlocked ? '' : 'disabled'}><span class="cosmetic-preview cosmetic-preview--${kind}" style="--cosmetic-color:${color}" aria-hidden="true"><i></i><b></b></span><b>${escapeHTML(item.name ?? item.label ?? item.id)}</b><small>${escapeHTML(item.description ?? item.detail ?? '')}</small><span class="cosmetic-state">${selected ? 'Активно' : unlocked ? 'Выбрать' : escapeHTML(item.requirement ?? `Уровень ${formatInteger(item.level ?? 1)}`)}</span></button>`;
    };
    const masterCard = (item) => {
      const selected = item.selected === true || selectedMastery.has(item.id);
      const unlocked = item.unlocked === true;
      return `<button class="mastery-card" type="button" data-action="select-mastery" data-value="${escapeHTML(item.id)}" aria-pressed="${selected}" ${!unlocked || (!selected && selectedCount >= 3) ? 'disabled' : ''}><span class="mastery-icon" aria-hidden="true">◇</span><span><b>${escapeHTML(item.name ?? item.label ?? item.id)}</b><small>${escapeHTML(item.description ?? item.detail ?? '')}</small><em>${selected ? 'Отображается в профиле' : unlocked ? 'Выбрать знак' : escapeHTML(item.requirement ?? 'Условие пока не выполнено')}</em></span></button>`;
    };
    const dateLabel = (record) => {
      if (!record?.at) return '—';
      const date = new Date(record.at);
      return Number.isFinite(date.valueOf()) ? new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeZone: 'UTC' }).format(date) : '—';
    };
    const records = ['normal', 'trial', 'survival', 'daily', 'story', 'boss-rush', 'endless', 'expedition','raid'].map(mode => {
      const record = bests[mode];
      const bestDuration = view.modeStats?.[mode]?.bestDuration;
      const duration = Number(bestDuration) > 0 ? bestDuration : mode === 'trial' && record?.victory && Number(record.duration) > 0 ? record.duration : null;
      const value = mode === 'trial' ? duration != null ? formatDuration(duration) : '—' : record ? formatInteger(record.score) : '—';
      const note = mode === 'trial' ? duration != null ? 'Лучшее успешное время' : 'Нет успешного времени'
        : ['survival','endless'].includes(mode) ? duration != null ? `Самый долгий сеанс: ${formatDuration(duration)}` : 'Самый долгий сеанс: —'
        : record ? `${formatDuration(record.duration)} · ${dateLabel(record)}` : 'Нет результата';
      return `<article class="record-card"><span>${MODE_LABEL(mode)}${mode === 'survival' ? ' · лучший счёт' : ''}</span><strong>${value}</strong><small>${note}</small></article>`;
    }).join('');
    const mapRows=Object.entries(MAPS).map(([id,map])=>{
      const row=view.mapBests?.[id]??{};
      const score=(entry)=>entry?formatInteger(entry.score):'—';
      return `<tr><td><b>${escapeHTML(map.label)}</b><small>${RIFT_MAPS.includes(id)?'RIFTWORLDS':'CLASSIC'}</small></td><td>${score(row.normal)}</td><td>${row.trial?.victory?formatDuration(row.trial.duration):'—'}</td><td>${score(row.survival)}</td><td>${score(row.daily)}</td><td>${score(row.story)}</td><td>${score(row['boss-rush'])}</td><td>${score(row.endless)}</td></tr>`;
    }).join('');
    const rows = history.slice(0, 40).map(record => {
      const map = MAPS[record.mapId]?.label ?? '—';
      const result = record.victory ? 'Завершён' : 'Прерван';
      const details = [map, record.difficulty && DIFFICULTIES[record.difficulty]?.[0], record.mode === 'daily' && record.dailyDate ? record.dailyDate + ' UTC' : null].filter(Boolean).join(' · ');
      return `<tr><td><b>${escapeHTML(MODE_LABEL(record.mode))}</b><small>${escapeHTML(details)}</small></td><td><span class="history-status ${record.victory ? 'is-win' : ''}">${result}</span></td><td>${formatInteger(record.score)}</td><td>${formatDuration(record.duration)}</td><td>${formatInteger(record.xpEarned)} XP</td><td>${dateLabel(record)}</td></tr>`;
    }).join('');
    const subsection = (kind, title) => `<section class="progression-group"><h3>${title}</h3><div class="cosmetic-grid">${cosmetics.filter(item => item?.kind === kind).map(cosmeticCard).join('') || '<p class="archive-note">Каталог пока недоступен.</p>'}</div></section>`;
    return `<section class="progression-overview"><div class="progression-level"><span>Уровень оператора</span><strong>${formatInteger(level)}</strong><small>${total} XP всего</small></div><div class="progression-xp"><h2>Путь оператора</h2><p>${escapeHTML(progressNote)}</p><div class="profile-progress" role="progressbar" aria-label="Прогресс уровня" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress)}"><i style="width:${progress}%"></i></div><small>Облики и знаки меняют оформление, а не игровые параметры.</small></div></section>
      ${this._operatorDossierMarkup(view.armory?.archive)}
      <section class="progression-group"><h3>Личные рекорды</h3><div class="records-grid">${records}</div></section>
      <section class="progression-group"><h3>Рекорды миров</h3><div class="history-scroll"><table class="run-history"><thead><tr><th>Мир</th><th>Кампания</th><th>Время</th><th>Выживание</th><th>Дневной</th><th>Сюжет</th><th>Боссы</th><th>Бесконечность</th></tr></thead><tbody>${mapRows}</tbody></table></div><p class="archive-note">Рекорды ведутся отдельно по каждому миру. Старые результаты восстанавливаются из сохранённого журнала.</p></section>
      ${subsection('theme','Темы интерфейса')}${subsection('reticle','Цвет прицела')}
      <section class="progression-group"><h3>Знаки мастерства <small>${selectedCount}/3</small></h3><div class="mastery-grid">${mastery.map(masterCard).join('') || '<p class="archive-note">Каталог пока недоступен.</p>'}</div></section>
      <section class="progression-group"><h3>История сеансов</h3>${rows ? `<div class="history-scroll"><table class="run-history"><thead><tr><th>Режим</th><th>Итог</th><th>Счёт</th><th>Время</th><th>Опыт</th><th>Дата UTC</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="archive-note">История пуста. Завершите первый сеанс.</p>'}</section>`;
  }

  _operatorDossierMarkup(archive) {
    if(!archive?.milestones?.length)return '';
    return `<section class="progression-group dossier-section"><div class="dossier-heading"><div><span class="menu-kicker"><i></i> THE BREACH // LEGACY</span><h3>Досье оператора</h3><p>Семь долгосрочных испытаний. Уникальные облики выдаются автоматически, без монет и кейсов.</p></div><b>${formatInteger(archive.completed)} / ${archive.milestones.length}</b></div><p class="archive-note">Новые боевые записи учитываются с релиза THE BREACH. Ранее совершённые успешные эвакуации сохранены.</p><div class="dossier-grid">${archive.milestones.map(item=>`<article class="dossier-card ${item.complete?'is-complete':''}"><span>${item.complete?'✓ ПОЛУЧЕНО':'◇ ИСПЫТАНИЕ'}</span><h4>${escapeHTML(item.name)}</h4><p>${escapeHTML(item.description)}</p><div class="dossier-progress" role="progressbar" aria-label="${escapeHTML(item.name)}" aria-valuemin="0" aria-valuenow="${item.progress}" aria-valuemax="${item.target}"><i style="width:${clamp(item.progress/item.target*100,0,100)}%"></i></div><small>${item.progress} / ${item.target} · Облик «${escapeHTML(item.reward)}»</small></article>`).join('')}</div></section>`;
  }

  _achievementsMarkup() {
    const catalog = Array.isArray(this.profile?.achievementsCatalog) ? this.profile.achievementsCatalog : [];
    if (!catalog.length) {
      return '<section class="archive-note"><h2>Каталог недоступен</h2><p>Вернитесь в главное меню, чтобы синхронизировать достижения профиля.</p></section>';
    }
    return `<div class="achievement-grid">${catalog.map((achievement, index) => {
      const complete = achievement.unlocked === true;
      return `<article class="achievement ${complete ? 'is-unlocked' : ''}" data-achievement-id="${escapeHTML(achievement.id)}"><div class="achievement__icon"><span>${String(index + 1).padStart(2, '0')}</span><i style="--progress:${complete ? 360 : 0}deg"></i></div><div><span>${complete ? 'РАЗБЛОКИРОВАНО' : 'НЕ РАЗБЛОКИРОВАНО'}</span><h2>${escapeHTML(achievement.name)}</h2><p>${escapeHTML(achievement.description)}</p></div></article>`;
    }).join('')}</div>`;
  }

  _controlsMarkup() {
    const binding = (name) => humanKey(getPath(this.settings, `controls.bindings.${name}`, getPath(DEFAULT_SETTINGS, `controls.bindings.${name}`)));
    const groups = [
      ['Движение', [binding('forward'), binding('left'), binding('backward'), binding('right')], 'Перемещайтесь и не задерживайтесь в открытом пространстве.'],
      ['Огневой контакт', ['ЛКМ', 'ПКМ'], 'Левая кнопка стреляет, правая включает прицеливание.'],
      ['Мобильность', [binding('jump'), binding('sprint'), binding('dash')], 'Прыжок, спринт и рывок меняют вектор движения.'],
      ['Паркур', [binding('jump'), binding('sprint'), binding('forward')], 'На новых полигонах RIFTWORLDS нажмите прыжок ещё раз в воздухе для двойного прыжка. Спринт вперёд рядом со стеной в воздухе запускает бег по стене; прыжок отталкивает от неё.'],
      ['Городские двери и лифты',[binding('cityInteract')],'Открыть, закрыть или вызвать подъёмник в Night City.'],
      ['Осмотр модели',[binding('inspect')],'Косметическая анимация без изменения характеристик.'],
      ['Способность класса', [binding('classAbility')], 'Активирует способность выбранного класса в сюжетной кампании и практике.'],
      ['Momentum', [binding('overdrive')], 'При полной шкале активирует Overdrive и временно усиливает боевой темп.'],
      ['Взаимодействие', [binding('interact'), binding('reload')], 'Контекстное действие и перезарядка активного оружия.'],
      ['Система', ['ESC', '1', '2', '3', '4', '5'], 'Пауза и быстрая смена одного из пяти видов оружия.'],
    ];
    return `<div class="controls-grid">${groups.map(([title, keys, detail]) => `<article><div class="key-row">${keys.map((key) => `<kbd>${escapeHTML(key)}</kbd>`).join('')}</div><h2>${title}</h2><p>${detail}</p></article>`).join('')}</div><section class="archive-note"><h2>Переназначение</h2><p>Любую игровую клавишу можно изменить в разделе «Управление» настроек. Новая схема сохранится в локальном профиле.</p></section>`;
  }

  _upgradeCard(upgrade, index) {
    const rarity = String(upgrade.rarity ?? 'standard').toLowerCase();
    const rarityLabels = { common: 'СТАНДАРТ', standard: 'СТАНДАРТ', rare: 'РЕДКИЙ', epic: 'ЭПИЧЕСКИЙ', legendary: 'АНОМАЛЬНЫЙ' };
    return `<button class="upgrade-card upgrade-card--${escapeHTML(rarity)}" type="button" data-action="select-upgrade" data-upgrade-id="${escapeHTML(upgrade.id ?? index)}" data-upgrade-index="${index}" ${index === 0 ? 'autofocus' : ''}><span class="upgrade-number">0${index + 1}</span><div class="upgrade-icon" aria-hidden="true"><i></i><b>${escapeHTML(upgrade.glyph ?? ['Ч', 'Д', 'К'][index] ?? '+')}</b></div><div class="upgrade-rarity"><i></i>${escapeHTML(rarityLabels[rarity] ?? rarity.toUpperCase())}</div><h2>${escapeHTML(upgrade.name ?? upgrade.title ?? `Модуль ${index + 1}`)}</h2><p>${escapeHTML(upgrade.description ?? 'Синхронизирует параметры оператора до конца забега.')}</p>${upgrade.kind==='endless-contract'&&upgrade.forecast?`<p class="endless-forecast"><strong>${escapeHTML(upgrade.forecast)}</strong></p>`:''}<span class="upgrade-select">${upgrade.kind==='endless-contract'?'ВЫБРАТЬ КОНТУР':'УСТАНОВИТЬ МОДУЛЬ'} <i>→</i></span></button>`;
  }

  _actionButton(index, title, detail, action, autofocus = false, key = '', danger = false) {
    return `<button class="action-button ${autofocus ? 'action-button--primary' : ''} ${danger ? 'action-button--danger' : ''}" type="button" data-action="${action}" ${autofocus ? 'autofocus' : ''}><span class="action-index">${index}</span><span><b>${title}</b><small>${detail}</small></span>${key ? `<i>${key}</i>` : ''}</button>`;
  }

  _renderHudUpgrades(upgrades) {
    const container = this.root.querySelector('[data-hud="upgrades"]');
    if (!container) return;
    container.replaceChildren(...upgrades.slice(0, 4).map((upgrade, index) => {
      const item = document.createElement('div');
      item.className = 'hud-upgrade';
      item.title = upgrade.description ?? upgrade.name ?? String(upgrade);
      const glyph = document.createElement('b'); glyph.textContent = upgrade.glyph ?? String(index + 1).padStart(2, '0');
      const label = document.createElement('span'); label.textContent = upgrade.name ?? upgrade.title ?? String(upgrade);
      item.append(glyph, label);
      return item;
    }));
  }

  _updateInteract(interact) {
    const panel = this.root.querySelector('[data-hud-panel="interact"]');
    if (!panel) return;
    if (!interact || interact.visible === false) { panel.hidden = true; return; }
    const data = typeof interact === 'string' ? { label: interact } : interact;
    panel.hidden = false;
    this._setText('interact-key', humanKey(data.key ?? 'KeyE'));
    this._setText('interact-action', data.action ?? (data.hold ? 'УДЕРЖИВАЙТЕ' : 'ВЗАИМОДЕЙСТВИЕ'));
    this._setText('interact-label', data.label ?? data.text ?? 'Активировать');
    this._setMeter('interact', data.progress ?? 0);
    panel.classList.toggle('is-holding', Boolean(data.hold));
  }

  _showDamageDirection(direction) {
    const values = Array.isArray(direction) ? direction : [direction];
    values.filter(Boolean).forEach((value) => {
      const key = typeof value === 'object' ? value.direction : value;
      const node = this.root.querySelector(`[data-damage="${String(key).toLowerCase()}"]`);
      if (!node) return;
      node.classList.remove('is-active');
      void node.offsetWidth;
      node.classList.add('is-active');
      this._trackTimer(window.setTimeout(() => node.classList.remove('is-active'), finite(value?.duration, 650)));
    });
  }

  _updateKillfeed(feed) {
    const container = this.root.querySelector('[data-hud="killfeed"]');
    if (!container) return;
    if (Array.isArray(feed)) {
      container.replaceChildren();
      feed.slice(-4).forEach((item) => this._appendKillfeed(container, item));
      return;
    }
    const key = typeof feed === 'object' ? `${feed.id ?? ''}:${feed.enemy ?? feed.target ?? feed.text}:${feed.time ?? ''}` : String(feed);
    if (key === this.lastKillfeedKey) return;
    this.lastKillfeedKey = key;
    this._appendKillfeed(container, feed);
    while (container.children.length > 4) container.firstElementChild?.remove();
  }

  _appendKillfeed(container, item) {
    const data = typeof item === 'object' ? item : { text: item };
    const node = document.createElement('div');
    node.className = `killfeed-item${data.headshot ? ' is-headshot' : ''}`;
    const marker = document.createElement('i'); marker.textContent = data.headshot ? 'Х' : 'Ч';
    const text = document.createElement('span'); text.textContent = data.text ?? `${data.enemy ?? data.target ?? 'Противник'} — ликвидирован`;
    const score = document.createElement('b'); score.textContent = data.score ? `+${formatInteger(data.score)}` : '';
    node.append(marker, text, score);
    if(data.coin===1){const reward=document.createElement('b');reward.className='kill-coin';reward.textContent='+1 ◈';reward.title='Одна игровая монета после результата';node.append(reward);}

    container.append(node);
  }

  _onRootClick(event) {
    const trigger = event.target.closest('[data-action], [data-settings-tab]');
    if (!trigger || !this.root.contains(trigger)) return;
    if (trigger.dataset.settingsTab) {
      this.settingsTab = trigger.dataset.settingsTab;
      this._renderSettings();
      return;
    }
    const action = trigger.dataset.action;
    if (action === 'start') this._startSelection();
    else if (action === 'tutorial') this._startSelection('tutorial');
    else if (action === 'mode') this._selectMode(trigger.dataset.value);
    else if (action === 'difficulty') this._selectDifficulty(trigger.dataset.value);
    else if (action === 'map') this._selectMap(trigger.dataset.value);
    else if (action === 'armory'||action==='case') {const tab=action==='case'?'case':'shop';if(this.activeView==='results')this._emit('ui:armory-open',tab);else this.showArmory(tab);}
    else if (action === 'campaign') this.showCampaign();
    else if (action === 'expeditions' || action === 'contracts') this.showEvolution(action);
    else if (['raid','inventory','customization'].includes(action))this.showRebirth(action);
    else if (action === 'campaign-chapter') this.showStoryBriefing(trigger.dataset.value);
    else if (action === 'story-epilogue') this.showStoryEpilogue();
    else if (action === 'story-next') this._stepStoryCinematic(1);
    else if (action === 'story-prev') this._stepStoryCinematic(-1);
    else if (action === 'story-launch') {
      const chapter = getCampaignChapter(trigger.dataset.value);
      if (chapter && isCampaignChapterUnlocked(chapter.id,this.profile?.progression?.campaignCompleted)) this._emit('ui:start',{ mode:'story', chapterId:chapter.id, mapId:chapter.mapId, difficulty:this.difficulty });
    }
    else if (action === 'campaign-back') this.showCampaign();
    else if (action === 'classes') this.showClasses();
    else if (action === 'class-select') this._emit('ui:class-select',{classId:trigger.dataset.value});
    else if (action === 'skill-toggle') this._emit('ui:class-select',{skillId:trigger.dataset.value});
    else if (action === 'level-editor') this.showLevelEditor();
    else if (action === 'track-workshop') this.showTrackWorkshop();
    else if (action === 'model-gallery') this.showModelGallery();
    else if (action.startsWith('track-')) this._trackAction(action,trigger.dataset.value);
    else if (action === 'settings') this.showSettings(this.activeView === 'pause' ? 'pause' : 'main-menu');
    else if (['achievements', 'statistics', 'controls', 'progression'].includes(action)) this._showInfoView(action);
    else if (action === 'select-cosmetic') this._emit('ui:select-cosmetic', { kind: trigger.dataset.kind, id: trigger.dataset.value });
    else if (action === 'select-mastery') this._emit('ui:select-mastery', { id: trigger.dataset.value, selected: trigger.getAttribute('aria-pressed') !== 'true' });
    else if (action === 'resume') this._emit('ui:resume');
    else if (action === 'restart') this._emit('ui:restart');
    else if (action === 'menu') this._emit('ui:menu');
    else if (action === 'back') this._returnFromSubview();
    else if (action === 'select-upgrade') {
      const index = finite(trigger.dataset.upgradeIndex);
      const option = this.options[index] ?? { id: trigger.dataset.upgradeId };
      trigger.closest('.upgrade-grid')?.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      this._emit('ui:select-upgrade', option.id ?? trigger.dataset.upgradeId, option, index);
    } else if (action === 'skip-tutorial') {
      this.tutorial.classList.remove('is-active');
      this.tutorial.hidden = true;
      this._emit('ui:skip-tutorial');
    } else if (action === 'fullscreen') this._toggleFullscreen();
    else if (action === 'preset') this._applyPreset(trigger.dataset.value);
    else if (action === 'reset-settings') this._resetSettings();
    else if (action === 'reset-save') this._resetSave();
    else if (action === 'bind-key') this._captureBinding(trigger, trigger.dataset.settingPath);
    else if (action === 'reload') window.location.reload();
  }

  _onRootInput(event) {
    const input = event.target.closest('[data-setting]');
    if (!input || input.type !== 'range') return;
    if (input.nextElementSibling) input.nextElementSibling.textContent = this._formatSettingValue(input.value, input.dataset.format);
    this._applySetting(input.dataset.setting, Number(input.value));
  }

  _onRootChange(event) {
    const input = event.target.closest('[data-setting]');
    if (!input || input.type === 'range') return;
    let value = input.type === 'checkbox' ? input.checked : input.value;
    if (input.dataset.setting === 'graphics.fpsLimit') value = Number(value);
    if (input.type === 'checkbox') {
      const label = input.closest('.toggle')?.querySelector('em');
      if (label) label.textContent = value ? 'ВКЛ' : 'ВЫКЛ';
    }
    const path = input.dataset.setting;
    const updated = this._applySetting(path, value);
    if (['graphics.quality', 'graphics.shadows', 'graphics.shadowQuality'].includes(path)) {
      Promise.resolve(updated).then(() => {
        if (this.activeView !== 'settings' || this.settingsTab !== 'graphics') return;
        const scroll = this.screen.querySelector('[data-settings-content]')?.scrollTop ?? 0;
        this._readSettings();
        this._renderSettings();
        const content = this.screen.querySelector('[data-settings-content]');
        if (content) content.scrollTop = scroll;
        const field = content?.querySelector(`[data-setting="${path}"]`);
        field?.setAttribute('data-initial-focus','');
      });
    }
  }

  _onRootKeydown(event) {
    if(this.activeView==='track'&&this.trackRun&&!event.target.matches('input,textarea,select')){
      const direction={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[event.key];
      if(direction){event.preventDefault();event.stopPropagation();this._trackAction('track-move',direction);return;}
    }
    if (this.activeView === 'main-menu' && event.target?.matches?.('[data-action="map"]') && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key) && !['daily','story','raid'].includes(this.selectedMode)) {
      event.preventDefault(); event.stopPropagation();
      const ids = Object.keys(MAPS); const index = ids.indexOf(this.mapId);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : (index + (['ArrowLeft','ArrowUp'].includes(event.key) ? -1 : 1) + ids.length) % ids.length;
      this._selectMap(ids[next]); this.screen.querySelector(`[data-action="map"][data-value="${ids[next]}"]`)?.focus(); return;
    }
    if (event.repeat) return;
    if(this.activeView==='story-briefing' && ['ArrowLeft','ArrowRight'].includes(event.key)){
      event.preventDefault();event.stopPropagation();this._stepStoryCinematic(event.key==='ArrowRight'?1:-1);return;
    }
    if (this.activeView === 'upgrade' && ['1', '2', '3'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      this.screen.querySelectorAll('[data-action="select-upgrade"]')[Number(event.key) - 1]?.click();
      return;
    }
    if (event.key !== 'Escape' || this.bindingCapture) return;
    if (['settings', 'statistics', 'achievements', 'controls', 'track', 'progression', 'model-gallery', 'campaign', 'story-briefing', 'classes', 'level-editor', 'armory', 'evolution','rebirth'].includes(this.activeView)) {
      event.preventDefault();
      event.stopPropagation();
      this._returnFromSubview();
    } else if (this.activeView === 'pause') {
      event.preventDefault();
      event.stopPropagation();
      this._emit('ui:resume');
    }
  }

  _selectDifficulty(value) {
    if (!Object.hasOwn(DIFFICULTIES, value) || this.selectedMode === 'daily') return;
    this.difficulty = value;
    this._applySetting('gameplay.difficulty', value, false);
    this.screen.querySelectorAll('[data-action="difficulty"]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === value)));
    const detail = this.screen.querySelector('[data-difficulty-detail]');
    if (detail) detail.textContent = DIFFICULTIES[value][1];
    const footer = this.screen.querySelector('[data-difficulty-selection]');
    if (footer) footer.textContent = DIFFICULTIES[value][0];
    this._syncMenuSelection();
    this._emit('ui:difficulty', value, { difficulty: value });
  }

  _selectMap(value) {
    if (!Object.hasOwn(MAPS, value) || ['daily','story'].includes(this.selectedMode)) return;
    this.mapId = value;
    this.screen.querySelectorAll('[data-action="map"]').forEach((button) => {
      button.setAttribute('aria-checked', String(button.dataset.value === value));
      button.tabIndex = button.dataset.value === value ? 0 : -1;
    });
    const detail = this.screen.querySelector('[data-map-detail]');
    if (detail) detail.textContent = MAPS[value].detail;
    const footer = this.screen.querySelector('[data-map-selection]');
    if (footer) footer.textContent = MAPS[value].label;
    this._syncMenuSelection();
  }

  _captureBinding(button, path) {
    this._cancelBindingCapture();
    button.classList.add('is-listening');
    const label = button.querySelector('span');
    const originalLabel = label?.textContent;
    if (label) label.textContent = 'Нажмите клавишу…';
    const onKey = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key !== 'Escape') this._applySetting(path, event.code || event.key);
      this._cancelBindingCapture();
      this._renderSettings();
    };
    this.bindingCapture = { button, onKey, label, originalLabel };
    window.addEventListener('keydown', onKey, { capture: true, once: true });
  }

  _cancelBindingCapture() {
    if (!this.bindingCapture) return;
    window.removeEventListener('keydown', this.bindingCapture.onKey, { capture: true });
    this.bindingCapture.button?.classList.remove('is-listening');
    if (this.bindingCapture.label) this.bindingCapture.label.textContent = this.bindingCapture.originalLabel;
    this.bindingCapture = null;
  }

  _toggleFullscreen() {
    const request = document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
    Promise.resolve(request).then(() => this._emit('ui:fullscreen', Boolean(document.fullscreenElement))).catch((error) => {
      this.showToast({ type: 'warning', title: 'Полный экран', message: error?.message ?? 'Браузер отклонил запрос.' });
    });
  }

  _onFullscreenChange() {
    this.root.querySelectorAll('[data-fullscreen-label]').forEach((node) => { node.textContent = document.fullscreenElement ? 'Выйти' : 'Включить'; });
  }

  async _applyPreset(name) {
    const preset = CONFIG_PRESETS[name];
    if (!preset || !window.confirm('Применить профиль настроек? Остальные параметры сохранятся.')) return;
    try {
      this.settings = await this.settingsManager.update(preset);
      this._applyAccessibilitySettings();
      this._renderSettings();
      this.showToast({ type: 'success', message: 'Профиль применён. Остальные настройки сохранены.' });
    } catch (error) {
      this.showToast({ type: 'warning', message: 'Не удалось применить профиль настроек.' });
    }
  }

  async _resetSettings() {
    if (!window.confirm('Вернуть все настройки к заводским?')) return;
    try {
      await this.settingsManager?.reset?.();
      this.settings = deepMerge(DEFAULT_SETTINGS, this.settingsManager?.getSettings?.() ?? this.settingsManager?.settings ?? {});
      this.difficulty = getPath(this.settings, 'gameplay.difficulty', 'normal');
      this._applyAccessibilitySettings();
      this._emit('ui:setting', 'reset', null, { reset: true });
      this._renderSettings();
      this.showToast({ type: 'success', message: 'Настройки возвращены к заводским.' });
    } catch (error) {
      this.showToast({ type: 'warning', message: `Не удалось сбросить настройки: ${error?.message ?? error}` });
    }
  }

  _resetSave() {
    if (!window.confirm('Удалить весь прогресс профиля? Это действие нельзя отменить.')) return;
    this._emit('ui:reset-save', { id: this.profile?.id ?? 'primary' });
  }

  _returnFromSubview() {
    if (this.returnView === 'pause') this.showPause();
    else this.showMainMenu(this.profile);
  }

  _readSettings() {
    let loaded;
    try { loaded = this.settingsManager?.getSettings?.() ?? this.settingsManager?.get?.() ?? this.settingsManager?.settings; }
    catch { loaded = this.settingsManager?.settings; }
    this.settings = deepMerge(DEFAULT_SETTINGS, loaded ?? this.profile?.settings ?? {});
    this.difficulty = getPath(this.settings, 'gameplay.difficulty', this.difficulty);
  }

  async _applySetting(path, value, emit = true) {
    setPath(this.settings, path, value);
    this._applyAccessibilitySettings();
    try {
      if (typeof this.settingsManager?.set === 'function') await this.settingsManager.set(path, value);
      else if (typeof this.settingsManager?.setSetting === 'function') {
        const [category, ...keys] = path.split('.');
        await this.settingsManager.setSetting(category, keys.join('.'), value);
      } else if (typeof this.settingsManager?.update === 'function') {
        if (this.settingsManager.update.length >= 2) await this.settingsManager.update(path, value);
        else { const patch = {}; setPath(patch, path, value); await this.settingsManager.update(patch); }
      } else if (typeof this.settingsManager?.patch === 'function') {
        const patch = {}; setPath(patch, path, value); await this.settingsManager.patch(patch);
      }
      if (emit) this._emit('ui:setting', path, value, { path, key: path, value });
    } catch (error) {
      this.showToast({ type: 'warning', message: `Настройка не сохранена: ${error?.message ?? error}` });
    }
  }

  _applyAccessibilitySettings() {
    if (!this.root) return;
    this.root.classList.toggle('ui-reduced-motion', Boolean(getPath(this.settings, 'accessibility.reducedMotion', false)));
    this.root.classList.toggle('ui-high-contrast', Boolean(getPath(this.settings, 'accessibility.highContrast', false)));
    this.root.dataset.colorMode = getPath(this.settings, 'accessibility.colorBlindMode', 'none');
    this.root.style.setProperty('--ui-scale', clamp(getPath(this.settings, 'accessibility.uiScale', 1), 0.8, 1.3));
    this.crosshair?.style.setProperty('--crosshair-color', getPath(this.settings, 'gameplay.crosshairColor', '#64f4ff'));
  }

  _cachedProfile() {
    return this.saveManager?.profile ?? this.saveManager?.currentProfile ?? null;
  }

  _emit(event, ...args) {
    try { return this.eventBus?.emit?.(event, ...args) ?? 0; }
    catch (error) {
      console.error(`[UIManager] Ошибка обработчика ${event}.`, error);
      this.showToast({ type: 'warning', message: 'Команда не принята. Повторите действие.' });
      return 0;
    }
  }

  _showScreen(markup, view) {
    this._cancelBindingCapture();
    const revision = this.screenRevision = (this.screenRevision ?? 0) + 1;
    this._setInputActivationDisplayed(false);
    this.screen.innerHTML = markup;
    this.screen.hidden = false;
    this.screen.classList.remove('is-active');
    this.root.dataset.view = view;
    this.activeView = view;
    const initialFocus = () => this.screen?.querySelector('[data-initial-focus]') ?? this.screen?.querySelector('[autofocus]') ?? this.screen?.querySelector('button:not([disabled]), [tabindex="0"]');
    initialFocus()?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (revision !== this.screenRevision || this.activeView !== view || this.screen?.hidden) return;
      this.screen?.classList.add('is-active');
      if (!this.screen?.contains(document.activeElement)) initialFocus()?.focus({ preventScroll: true });
    });
  }

  _hideHud() {
    if (!this.hud) return;
    this.inputActivationRequested = false;
    this._setInputActivationDisplayed(false);
    this.hud.hidden = true;
    this.hud.classList.remove('is-active', 'is-critical', 'is-overdrive-ready', 'is-overdrive-active');
    this.root.classList.remove('is-overdrive-ready', 'is-overdrive-active');
    if (this.crosshair) this.crosshair.hidden = true;
  }

  _syncInputActivation() {
    const visible = this.inputActivationRequested
      && this.activeView === 'playing'
      && this.hud?.hidden === false
      && this.screen?.hidden === true;
    this._setInputActivationDisplayed(visible);
  }

  _setInputActivationDisplayed(visible) {
    if (!this.inputActivation) return;
    this.inputActivation.hidden = !visible;
    this.inputActivation.classList.toggle('is-active', visible);
  }

  _setText(key, value) {
    const node = this.root.querySelector(`[data-hud="${key}"]`);
    if (node) node.textContent = String(value ?? '');
  }

  _setMeter(key, value) {
    const node = this.root.querySelector(`[data-meter="${key}"]`);
    if (!node) return;
    const normalized = clamp(Number(value) > 1 ? Number(value) / 100 : Number(value));
    node.style.setProperty('--value', `${normalized * 100}%`);
    node.parentElement?.setAttribute('aria-valuenow', String(Math.round(normalized * 100)));
  }

  _clearWarningTimers() {
    window.clearTimeout(this.warningTimer);
    window.clearInterval(this.warningInterval);
    window.clearTimeout(this.warningHideTimer);
    if (this.warningHideTimer !== null) this.timers.delete(this.warningHideTimer);
    this.warningTimer = null;
    this.warningInterval = null;
    this.warningHideTimer = null;
  }

  _hideWarning(immediate = false) {
    this._clearWarningTimers();
    if (!this.warning) return;
    this.warning.classList.remove('is-active');
    if (immediate) {
      this.warning.hidden = true;
      this.warning.classList.remove('is-leaving');
      return;
    }
    this.warning.classList.add('is-leaving');
    const hideTimer = window.setTimeout(() => {
      this.timers.delete(hideTimer);
      if (this.warningHideTimer === hideTimer) this.warningHideTimer = null;
      if (!this.warning) return;
      this.warning.hidden = true;
      this.warning.classList.remove('is-leaving');
    }, 260);
    this.warningHideTimer = this._trackTimer(hideTimer);
  }

  _trackTimer(timer) {
    this.timers.add(timer);
    window.setTimeout(() => this.timers.delete(timer), 10000);
    return timer;
  }

  _ensureInit() {
    if (!this.initialized) this.init();
  }
}

export default UIManager;
