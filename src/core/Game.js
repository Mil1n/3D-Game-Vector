import { CityInteractionSystem } from '../world/CityInteractionSystem.js';
import { normalizeModelCustomizations } from './modelCustomizations.js';
import { getArmoryState } from './armoryEconomy.js';
import { canUseClassLoadout, normalizeClassLoadout, CLASS_ORDER, CLASS_SKILLS } from '../configs/classConfigs.js';
import { levelFromExperience } from '../configs/progressionConfig.js';
import { isCampaignChapterUnlocked, getCampaignChapter } from '../configs/campaignConfigs.js';
import { WORKSHOP_ID, registerWorkshopMap, getWorkshopMap } from '../world/workshopMap.js';
import { FramePacer, adaptiveFpsThreshold } from './FramePacer.js';
import { ArenaNavigator } from '../ui/ArenaNavigator.js';
import { decorateProgression, applyProfileAppearance, chooseProfileCosmetic } from './ProfilePresenter.js';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EventBus } from './EventBus.js';
import { GameStateManager, GAME_STATES } from './GameStateManager.js';
import { SceneManager } from './SceneManager.js';
import { CameraFovController } from './CameraFovController.js';
import { CameraShakeController } from './CameraShakeController.js';
import { HitStopController } from './HitStopController.js';
import { AssetManager } from './AssetManager.js';
import { InputManager } from './InputManager.js';
import { AudioManager } from './AudioManager.js';
import { SettingsManager } from './SettingsManager.js';
import { SaveManager } from './SaveManager.js';
import { DebugManager } from './DebugManager.js';
import { Arena } from '../world/Arena.js';
import { TraversalPadSystem } from '../world/TraversalPadSystem.js';
import { ArenaHazardSystem } from '../world/ArenaHazardSystem.js';
import { ExplosivePropSystem } from '../world/ExplosivePropSystem.js';
import { PlayerController } from '../player/PlayerController.js';
import { WeaponSystem } from '../combat/WeaponSystem.js';
import { EnemySystem } from '../combat/EnemySystem.js';
import { EffectsSystem } from '../combat/EffectsSystem.js';
import { RunDirector } from '../systems/RunDirector.js';
import { MomentumSystem } from '../systems/MomentumSystem.js';
import { UpgradeSystem } from '../systems/UpgradeSystem.js';
import { AchievementSystem } from '../systems/AchievementSystem.js';
import { UIManager } from '../ui/UIManager.js';
import { GAME_CONFIG } from '../configs/gameConfig.js';
import { ENEMY_CONFIGS, isEliteEnemy } from '../configs/enemyConfigs.js';
import { createModeInfo, modeRandom, getDailyChallenge } from '../configs/modeConfigs.js';

const PLAYING_STATES = new Set([GAME_STATES.PLAYING, GAME_STATES.TUTORIAL]);
const FIXED_STEP = GAME_CONFIG.fixedTimeStep ?? 1 / 60;
const MAX_FRAME_DELTA = GAME_CONFIG.maxFrameDelta ?? 0.1;
const MAX_SUB_STEPS = GAME_CONFIG.maxSubSteps ?? 5;

const TUTORIAL_STEPS = Object.freeze([
  { title: 'НАВИГАЦИЯ', text: 'Используйте WASD, чтобы войти в решётку.', keys: ['W', 'A', 'S', 'D'] },
  { title: 'ВЕРТИКАЛЬНЫЙ ИМПУЛЬС', text: 'Нажмите или удерживайте пробел: после приземления прыжок повторится. Доступны coyote time и буфер прыжка.', keys: ['SPACE'] },
  { title: 'УКЛОНЕНИЕ', text: 'Выполните энергетический рывок или начните скольжение из спринта.', keys: ['Q', 'SHIFT + CTRL'] },
  { title: 'ОГНЕВОЙ КОНТАКТ', text: 'Стреляйте и используйте точное прицеливание.', keys: ['ЛКМ', 'ПКМ'] },
  { title: 'БОЕВОЙ ЦИКЛ', text: 'Перезаряжайтесь, меняйте платформы для Momentum и нажмите F при полном заряде Overdrive.', keys: ['R', '1', '2', '3', '4', '5', 'F'] },
  { title: 'СТАБИЛИЗАЦИЯ', text: 'Подойдите к янтарной цели и удерживайте взаимодействие.', keys: ['E'] },
  { title: 'АДАПТАЦИЯ', text: 'После награды выберите один временный модуль.', keys: ['1', '2', '3'] },
]);

class GameplayInputAdapter {
  constructor(inputManager, settingsManager) {
    this.input = inputManager;
    this.settings = settingsManager;
    this.toggled = { aim: false, crouch: false };
  }

  beginStepBatch() {
    if (this.settings.get('gameplay.aimMode', 'hold') === 'toggle' && this.input.wasPressed('aim')) {
      this.toggled.aim = !this.toggled.aim;
    }
    if (this.settings.get('gameplay.crouchMode', 'hold') === 'toggle' && this.input.wasPressed('crouch')) {
      this.toggled.crouch = !this.toggled.crouch;
    }
  }

  isDown(action) {
    if (action === 'aim' && this.settings.get('gameplay.aimMode', 'hold') === 'toggle') return this.toggled.aim;
    if (action === 'crouch' && this.settings.get('gameplay.crouchMode', 'hold') === 'toggle') return this.toggled.crouch;
    return this.input.isDown(action);
  }

  wasPressed(action) {
    return this.input.wasPressed(action);
  }

  wasReleased(action) {
    return this.input.wasReleased(action);
  }

  getAxis(negative, positive) {
    return Number(this.isDown(positive)) - Number(this.isDown(negative));
  }

  consumeLook() {
    return this.input.consumeLook();
  }

  consumeWheel() {
    return this.input.consumeWheel();
  }

  get invertY() {
    return this.input.invertY;
  }

  reset() {
    this.toggled.aim = false;
    this.toggled.crouch = false;
  }
}

function disposeDebugObject(object) {
  object.traverse?.((child) => {
    child.geometry?.dispose?.();
    if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose?.());
    else child.material?.dispose?.();
  });
  object.removeFromParent?.();
}

export class Game {
  constructor({ canvas, uiRoot }) {
    if (!canvas || !uiRoot) throw new Error('[Game] Canvas and UI root are required.');
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.eventBus = new EventBus({
      onError: (error, context) => console.error(`[Game/EventBus] ${context.event}`, error),
    });
    this.state = new GameStateManager({ eventBus: this.eventBus });
    this.settings = new SettingsManager({ eventBus: this.eventBus });
    this.save = new SaveManager({ eventBus: this.eventBus });
    this.assets = new AssetManager({ eventBus: this.eventBus });
    this.input = new InputManager({
      eventBus: this.eventBus,
      element: this.canvas,
      bindings: this.settings.get('controls.bindings'),
      mouseSensitivity: this.settings.get('controls.mouseSensitivity', 1),
      invertY: this.settings.get('controls.invertY', false),
    });
    this.gameplayInput = new GameplayInputAdapter(this.input, this.settings);
    this.audio = new AudioManager({
      eventBus: this.eventBus,
      volumes: this.settings.get('audio'),
      muted: this.settings.get('audio.muted', false),
    });
    this.ui = new UIManager({ eventBus: this.eventBus, settingsManager: this.settings, saveManager: this.save, uiRoot });
    this.sceneManager = null;
    this.cameraFov = null;
    this.cameraShake = null;
    this.hitStop = null;
    this.cameraFovContext = { sprinting: false, adsAmount: 0, adsFovMultiplier: 1 };
    this.world = null;
    this.arena = null;
    this.traversalPads = null;
    this.arenaHazards = null;
    this.explosiveProps = null;
    this.player = null;
    this.effects = null;
    this.enemies = null;
    this.weapons = null;
    this.upgrades = null;
    this.momentum = null;
    this.director = null;
    this.achievements = null;
    this.debug = null;
    this.debugLayer = null;
    this.debugRefresh = 0;
    this.matchDifficulty = this.settings.get('gameplay.difficulty', GAME_CONFIG.defaultDifficulty);
    // New sessions showcase RIFTWORLDS; classic maps remain individually selectable.
    this.matchMapId = 'night-district';
    this.matchModeInfo = createModeInfo({ mapId: this.matchMapId, difficulty: this.matchDifficulty });
    this.matchTutorial = false;
    this.tutorialStep = 0;
    this.tutorialMovement = 0;
    this.tutorialComplete = false;
    this.running = false;
    this.disposed = false;
    this.raf = 0;
    this.lastTimestamp = 0;
    this.framePacer = new FramePacer();
    this.physicsAccumulator = 0;
    this.timeScale = 1;
    this.lowFpsTime = 0;
    this.adaptiveQualityReduced = false;
    this.lastHud = {};
    this.profileSaveTimer = 0;
    this.economyRunPromise=null;
    this.economyEligible=false;
    this.economyRunReady=false;
    this.armoryKillIds=new Set();
    this.pointerLockWarningShown = false;
    this.unsubscribers = [];
    this._frame = (timestamp) => this.frame(timestamp);
  }

  async boot() {
    this.ui.init();
    this.navigator = new ArenaNavigator(this.uiRoot);
    this.ui.showLoading(0.04, 'Проверка систем комплекса');
    this.state.transition(GAME_STATES.LOADING, { reason: 'boot' });
    this.registerEvents();

    try {
      await this.save.init();
      this.ui.showLoading(0.18, 'Восстановление профиля оператора');
      const profile = await this.save.load();
      this.ui.profile = profile;
      applyProfileAppearance(document.documentElement, profile);

      this.ui.showLoading(0.32, 'Формирование Нулевой решётки');
      this.createSimulation();
      this.weapons?.setOperatorTheme?.(profile.progression?.loadout?.theme);
      this.applyWeaponSkins(profile);
      await this.assets.loadAll({ strict: false });

      this.ui.showLoading(0.78, 'Синхронизация боевых систем');
      this.achievements = new AchievementSystem({ eventBus: this.eventBus, saveManager: this.save });
      await this.achievements.init();
      this.createDebugManager();
      this.applySettings(this.settings.getSettings());

      this.ui.showLoading(1, 'Комплекс готов');
      this.state.transition(GAME_STATES.MAIN_MENU, { reason: 'loaded' });
      this.ui.showMainMenu(this.decorateProfile(this.save.getProfile()));
      if (window.location.hash.startsWith('#workshop=')) this.ui.showLevelEditor?.();
      this.positionMenuCamera();
      this.running = true;
      this.lastTimestamp = performance.now();
      this.raf = requestAnimationFrame(this._frame);
      return this;
    } catch (error) {
      console.error('[Game] Boot failed.', error);
      this.ui.showError({ title: 'Не удалось запустить комплекс', detail: error.message, code: 'BOOT_FAILURE' });
      throw error;
    }
  }

  createSimulation() {
    const settings = this.settings.getSettings();
    this.sceneManager = new SceneManager({ canvas: this.canvas, eventBus: this.eventBus, settings });
    this.cameraFov = new CameraFovController({ camera: this.sceneManager.camera, settings });
    const gravity = GAME_CONFIG.physics?.gravity ?? [0, -22, 0];
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(...gravity) });
    this.world.allowSleep = true;
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.solver.iterations = GAME_CONFIG.physics?.solverIterations ?? 10;
    this.world.solver.tolerance = 0.001;
    this.world.defaultContactMaterial.friction = GAME_CONFIG.physics?.defaultFriction ?? 0.08;
    this.world.defaultContactMaterial.restitution = 0;

    this.arena = new Arena({
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      mapId: this.matchMapId,
      telegraphDuration: GAME_CONFIG.realityShift?.warningDuration ?? 5,
      autoApplyShifts: false,
    });
    this.arena.build(this.world);
    this.sceneManager.setMapPresentation?.(this.arena.mapConfig);
    this.traversalPads = new TraversalPadSystem({
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      mapConfig: this.arena.mapConfig,
      reducedMotion: settings.accessibility.reducedMotion,
    });
    this.player = new PlayerController({
      world: this.world,
      eventBus: this.eventBus,
      camera: this.sceneManager.camera,
      config: GAME_CONFIG.player,
      spawn: this.arena.getSafePlayerSpawn(),
    });
    this.player.setParkourEnabled?.(Boolean(this.arena.mapConfig.rift));
    this.arenaHazards = new ArenaHazardSystem({
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      player: this.player,
      mapConfig: this.arena.mapConfig,
      reducedMotion: settings.accessibility.reducedMotion,
    });
    this.cameraShake = new CameraShakeController({
      camera: this.sceneManager.camera,
      eventBus: this.eventBus,
      positionProvider: () => this.player?.position,
      settings,
    });
    this.hitStop = new HitStopController({
      eventBus: this.eventBus,
      settings,
      canTrigger: () => PLAYING_STATES.has(this.state.state),
    });
    this.effects = new EffectsSystem({
      scene: this.sceneManager.scene,
      camera: this.sceneManager.camera,
      eventBus: this.eventBus,
      quality: settings.graphics.particles,
      reducedMotion: settings.accessibility.reducedMotion,
      screenFlash: settings.accessibility.screenFlash,
    });
    this.enemies = new EnemySystem({
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      audioManager: this.audio,
      effects: this.effects,
      arena: this.arena,
      player: this.player,
      difficulty: this.matchDifficulty,
      hitReactionIntensity: settings.gameplay.enemyHitReaction,
      reducedMotion: settings.accessibility.reducedMotion,
    });
    this.cityInteractions = new CityInteractionSystem({scene:this.sceneManager.scene,world:this.world,arena:this.arena,eventBus:this.eventBus,player:this.player,enemySystem:this.enemies,mapConfig:this.arena.mapConfig});
    this.explosiveProps = new ExplosivePropSystem({
      scene: this.sceneManager.scene,
      world: this.world,
      arena: this.arena,
      player: this.player,
      enemySystem: this.enemies,
      eventBus: this.eventBus,
      mapConfig: this.arena.mapConfig,
      reducedMotion: settings.accessibility.reducedMotion,
    });
    this.weapons = new WeaponSystem({
      camera: this.sceneManager.camera,
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      audioManager: this.audio,
      effects: this.effects,
      arena: this.arena,
      player: this.player,
      enemySystem: this.enemies,
      explosiveSystem: this.explosiveProps,
    });
    this.upgrades = new UpgradeSystem({ eventBus: this.eventBus });
    this.upgrades.reset({ player: this.player, weaponSystem: this.weapons });
    this.momentum = new MomentumSystem({ eventBus: this.eventBus });
    this.director = new RunDirector({
      scene: this.sceneManager.scene,
      eventBus: this.eventBus,
      arena: this.arena,
      player: this.player,
      weaponSystem: this.weapons,
      enemySystem: this.enemies,
      effects: this.effects,
      audioManager: this.audio,
      upgradeSystem: this.upgrades,
      momentumSystem: this.momentum,
    });
    this.debugLayer = new THREE.Group();
    this.debugLayer.name = 'Debug visual layer';
    this.sceneManager.scene.add(this.debugLayer);
    this.weapons.setEnabled(false);
  }

  registerEvents() {
    const on = (event, listener, options) => {
      const unsubscribe = this.eventBus.on(event, listener, options);
      this.unsubscribers.push(unsubscribe);
      return unsubscribe;
    };

    on('ui:start', (options) => void this.startMatch(options));
    on('ui:workshop-play', (data) => {
      try {
        registerWorkshopMap(data?.level);
        void this.startMatch({ mapId: WORKSHOP_ID, mode:'practice' }).catch(() => this.ui.showToast({type:'warning',title:'Мастерская',message:'Не удалось запустить уровень.'}));
      } catch (error) {
        this.ui.showToast({type:'warning',title:'Мастерская',message:error.message});
      }
    });
    on('ui:class-select', async ({classId, skillId}={}) => {
      if (!this.state.is(GAME_STATES.MAIN_MENU)) return;
      try {
        const updated=await this.save.updateProfile(profile=>{
          const level=levelFromExperience(profile.totalXp ?? profile.progression?.totalExperience);
          const current=normalizeClassLoadout(profile.progression?.classLoadout,level);
          if (classId && CLASS_ORDER.includes(classId)) profile.progression.classLoadout={classId,skillIds:current.classId===classId?current.skillIds:[]};
          else if (skillId && CLASS_SKILLS.some(item=>item.id===skillId && item.classId===current.classId)) {
            const selected=current.skillIds.includes(skillId);
            const requested=selected ? current.skillIds.filter(id=>id!==skillId) : [...current.skillIds,skillId];
            const next=normalizeClassLoadout({...current,skillIds:requested},level);
            if (!selected && !next.skillIds.includes(skillId)) throw Error('Навык пока недоступен: проверьте уровень, точки и предшествующий навык.');
            profile.progression.classLoadout=next;
          }
          return profile;
        });
        this.ui.setProfile?.(this.decorateProfile(updated));
      } catch (error) { this.ui.showToast({type:'warning',title:'Классы',message:error.message??'Не удалось сохранить выбор.'}); }
    });
    on('ui:armory-action', async ({action,id,scope}={}) => {
      if(!this.state.is(GAME_STATES.MAIN_MENU)){this.ui.armoryView?.complete({ok:false,reason:'invalid-action'});return;}
      try{
        const result=action==='purchase'?await this.save.purchaseSkin(id):action==='equip'?await this.save.equipSkin(scope,id):action==='open'?await this.save.openCase():{ok:false,reason:'invalid-action'};
        const profile=this.save.getProfile();
        this.ui.profile=this.decorateProfile(profile);
        if(result.ok)this.applyWeaponSkins(profile);
        this.ui.armoryView?.complete(result);
      }catch(error){
        console.warn('[Game] Armory mutation failed.',error);
        this.ui.armoryView?.complete({ok:false,reason:'internal',state:this.save.getArmoryState?.()});
      }
    });
    on('ui:rebirth-action',async payload=>{
      if(!this.state.is(GAME_STATES.MAIN_MENU))return;
      if(payload?.action==='raid-start'){void this.startMatch(payload);return;}
      if(payload?.action==='practice-start'){void this.startMatch({mode:'practice',mapId:'night-city',difficulty:payload.difficulty});return;}
      if(payload?.action==='ornament-save'){
        try {
          const updated=await this.save.setModelOrnaments(payload.scope,{emblem:payload.emblem,accent:payload.accent});
          this.applyWeaponSkins(updated);
          this.ui.profile=this.decorateProfile(updated);
          this.ui.rebirthView?.setData({customizationState:{ornaments:normalizeModelCustomizations(updated.progression.modelCustomizations)}});
          this.ui.rebirthView?.complete?.({ok:true,customizationState:{ornaments:normalizeModelCustomizations(updated.progression.modelCustomizations)}});
          this.ui.showToast({type:'success',title:'Облик сохранён',message:'Дополнение применено к модели.'});
        }catch(error){this.ui.rebirthView?.complete?.({ok:false});this.ui.showToast({type:'warning',title:'Облик',message:'Не удалось сохранить оформление.'});}
      }
    });
    on('ui:armory-open',(tab)=>{
      this.returnToMenu();
      this.ui.showArmory?.(tab);
    });
    on('ui:resume', () => void this.resume());
    on('ui:restart', () => void this.restartMatch());
    on('ui:menu', () => void this.returnToMenu());
    on('ui:select-upgrade', (id) => this.selectUpgrade(id));
    on('ui:skip-tutorial', () => void this.finishTutorial(true));
    on('ui:difficulty', (value, payload) => {
      this.matchDifficulty = payload?.difficulty ?? value ?? 'normal';
    });
    on('ui:setting', (path, value, payload) => {
      if (payload?.reset || path === 'reset') this.applySettings(this.settings.getSettings());
      else this.applySettings(this.settings.getSettings(), path, value);
    });
    on('ui:select-cosmetic', async (selection) => {
      try {
        const profile = await chooseProfileCosmetic(this.save, this.settings, selection);
        this.weapons?.setOperatorTheme?.(profile.progression?.loadout?.theme);
        applyProfileAppearance(document.documentElement, profile);
        this.ui.setProfile?.(this.decorateProfile(profile));
      } catch {
        this.ui.showToast({ type: 'warning', title: 'Оформление', message: 'Не удалось сохранить выбор. Проверьте доступность награды.' });
      }
    });
    on('ui:select-mastery', async ({ id, selected } = {}) => {
      try {
        const profile = await this.save.selectMastery(id, selected);
        applyProfileAppearance(document.documentElement, profile);
        this.ui.setProfile?.(this.decorateProfile(profile));
      } catch {
        this.ui.showToast({ type: 'warning', title: 'Знаки мастерства', message: 'Не удалось сохранить выбор. Можно выбрать до трёх доступных знаков.' });
      }
    });
    on('ui:reset-save', async () => {
      window.clearTimeout(this.profileSaveTimer);
      const profile = await this.save.reset();
      this.applyWeaponSkins(profile);
      this.weapons?.setOperatorTheme?.(profile.progression?.loadout?.theme);
      applyProfileAppearance(document.documentElement, profile);
      this.ui.profile = this.decorateProfile(profile);
      this.ui.showMainMenu(this.ui.profile);
      this.ui.showToast({ type: 'success', title: 'Профиль очищен', message: 'Статистика и достижения сброшены.' });
    });

    on('settings:changed', ({ settings }) => {
      this.applySettings(settings);
      window.clearTimeout(this.profileSaveTimer);
      this.profileSaveTimer = window.setTimeout(() => {
        void this.save.updateProfile({ settings, bindings: settings.controls.bindings }).catch((error) => {
          console.warn('[Game] Profile settings sync failed.', error);
        });
      }, 220);
    });
    on('input:pointer-lock-lost', ({ fallbackActive } = {}) => {
      if (PLAYING_STATES.has(this.state.state) && !fallbackActive) this.pause('pointer-lock');
    });
    on('input:pointer-lock-acquired', () => {
      this.ui.hideInputActivation?.();
    });
    on('input:fallback-enabled', () => {
      if (PLAYING_STATES.has(this.state.state)) this.ui.showInputActivation?.({ fallback: true });
    });
    on('input:element-activated', () => {
      this.ui.hideInputActivation?.();
    });
    on('input:pointer-lock-error', () => {
      if (this.pointerLockWarningShown || this.input.isPointerLocked || !PLAYING_STATES.has(this.state.state)) return;
      this.pointerLockWarningShown = true;
      this.ui.showToast({
        type: 'warning',
        title: 'УПРАВЛЕНИЕ БЕЗ ЗАХВАТА МЫШИ',
        message: 'Кликните по сцене: WASD — движение, обзор — перетаскиванием мыши.',
        duration: 5200,
      });
    });
    on('input:blur', () => {
      if (PLAYING_STATES.has(this.state.state)) this.pause('focus-lost');
    });

    on('director:hud', (hud) => {
      this.sceneManager?.setWorldAtmosphere?.(hud.rift?.weather??null);
      const parkour=this.player?.getParkourState?.() ?? {};
      this.lastHud = { ...this.lastHud, ...hud, ...parkour, parkourEnabled:Boolean(this.arena?.mapConfig?.rift), classState:this.player?.getClassState?.(), coinPending:this.economyEligible&&this.economyRunReady?Math.min(this.armoryKillIds?.size??0,this.director?.stats?.kills??0):null };
      this.ui.updateHUD(this.lastHud);
      const objective = this.director?.objective;
      this.navigator?.update({
        raidMarkers:this.matchModeInfo?.mode==='raid'?this.director.raidMarkers:[],
        mapId: this.matchMapId, position: this.player?.position, yaw: this.player?.yaw,
        alternatives: objective?.type==='route-choice'?objective.choices:[],
        target: this.matchModeInfo?.mode==='raid'?null:objective?.type === 'collect'
          ? this.director?.fragments?.find(fragment => fragment.visible)?.position ?? null
          : (['activate','hold','extract','checkpoint'].includes(objective?.type)||objective?.endlessSignalActive) ? objective.position : null,
      });
    });
    on('player:class-ability-started',state=>{
      this.audio?.playEffect?.('dash',{gain:.25,pitch:1.13});
      this.ui?.updateHUD?.({classState:state});
      this.ui?.showToast?.({type:'info',title:state.name,message:state.ability,duration:1600});
    });
    on('director:raid',(raid={})=>{
      const count=Array.isArray(raid.artifactIds)?raid.artifactIds.length:0;
      if(count>(this.lastRaidArtifactCue??0))this.audio?.playUI?.('raidArtifact');
      this.lastRaidArtifactCue=count;
    });
    on('city:door-moving',({position}={})=>this.audio?.play?.('cityDoor',{position,gain:.75}));
    on('city:lift-called',({position}={})=>this.audio?.play?.('cityLift',{position,gain:.75}));
    on('director:interact', (interact) => {
      this.ui.updateHUD({ interact: interact ? { visible: true, label: interact.text, hold: interact.active, progress: interact.progress, key: 'KeyE' } : null });
    });
    on('director:announcement', ({ title, detail, duration }) => this.ui.showToast({ type: 'info', title, message: detail, duration: (duration ?? 2.5) * 1000 }));
    on('director:shift-warning', ({ title, detail, seconds }) => this.ui.showWarning(title, detail, seconds));
    on('director:shift-applied', ({ anomaly }) => this.ui.showToast({ type: 'upgrade', title: anomaly.name, message: anomaly.description, duration: 4200 }));
    on('director:upgrade-request', ({ options }) => this.openUpgrade(options));
    on('director:ended', (payload) => void this.finishMatch(payload));

    on('arena:traversal-activated', (effect) => {
      this.player?.applyTraversalBoost?.(effect);
    });
    on('player:traversal-boosted', (effect = {}) => {
      const launch = effect.type === 'launch';
      this.audio?.playAt?.(launch ? 'launchPad' : 'speedPad', effect.position ?? this.player.position, {
        gain: launch ? 0.88 : 0.78,
        pitch: launch ? 1 : 1.08,
        refDistance: 3,
        maxDistance: 28,
        rolloffFactor: 1.6,
      });
      if (!this.traversalPads?.reducedMotion) {
        this.effects?.spawnTraversalPulse?.(
          effect.position ?? this.player.position,
          effect.direction,
          effect.color,
          launch ? 'launch' : 'boost',
        );
      }
      this.cameraShake?.impulse?.(launch ? 0.1 : 0.065, {
        pitch: launch ? -0.7 : -0.35,
        roll: launch ? 0 : 0.08,
      });
    });

    on('arena:prop-shattered', (effect={}) => {
      if (!this.explosiveProps?.reducedMotion) {
        this.effects?.spawnImpact?.(effect.position,new THREE.Vector3(0,1,0),effect.color??0x9edaff,10);
      }
      this.audio?.playEffect?.('impact', { position:effect.position, volume:.35, pitch:1.16 });
    });
    on('arena:prop-armed', (effect) => {
      this.audio?.playAt?.('hazardWarning', effect.position, { gain: 0.85, pitch: 1.2, maxDistance: 38 });
    });
    on('arena:prop-exploded', (effect) => {
      this.audio?.playEffect?.('explosion', { position: effect.position, volume: 0.9, pitch: 0.75 });
      if (!this.explosiveProps?.reducedMotion) {
        this.effects?.spawnExplosion?.(effect.position, effect.radius, effect.color);
      }
      if (effect.hits > 0) {
        const impact = { type: effect.kills > 0 ? 'kill' : 'body', killed: effect.kills > 0, hitCount: effect.hits };
        this.ui?.setHitmarker?.(impact);
        this.audio?.playCombatConfirmation?.(impact);
      }
    });
    on('arena:hazard-warning', (effect = {}) => {
      this.audio?.playAt?.('hazardWarning', effect.position ?? this.player.position, {
        gain: 0.82,
        pitch: 0.94,
        refDistance: 4,
        maxDistance: 34,
        rolloffFactor: 1.35,
      });
    });
    on('arena:hazard-activated', (effect = {}) => {
      this.audio?.playAt?.('hazardActive', effect.position ?? this.player.position, {
        gain: 0.9,
        pitch: 0.88,
        refDistance: 4,
        maxDistance: 34,
        rolloffFactor: 1.35,
      });
      if (!this.arenaHazards?.reducedMotion) {
        this.effects?.spawnExplosion?.(
          effect.position ?? this.player.position,
          Math.max(1, Number(effect.radius) || 1) * 0.72,
          effect.color ?? 0xff456d,
        );
      }
    });

    on('momentum:changed', ({ state }) => this.pushMomentumHUD(state));
    on('momentum:rank-changed', ({ rank, direction, state }) => {
      if (direction !== 'down') this.audio.playMomentumRank?.(rank);
      this.pushMomentumHUD(state);
    });
    on('style:action', ({ label, state }) => {
      this.pushMomentumHUD(state, label);
    });
    on('overdrive:ready', ({ state }) => {
      this.pushMomentumHUD(state);
      this.ui.showToast({
        type: 'upgrade',
        title: 'OVERDRIVE ГОТОВ',
        message: 'Нажмите F, чтобы ускорить оператора и вооружение.',
        duration: 3200,
      });
    });
    on('overdrive:activated', ({ effects, state }) => {
      this.setOverdriveEffects(true, effects, 'activated');
      this.pushMomentumHUD(state);
    });
    on('overdrive:extended', ({ state }) => this.pushMomentumHUD(state));
    on('overdrive:ended', ({ reason, state }) => {
      this.setOverdriveEffects(false, {}, reason);
      this.pushMomentumHUD(state);
    });

    on('combat:impact', (impact = {}) => {
      const type = impact.killed
        ? 'kill'
        : impact.headshot || impact.critical
          ? 'headshot'
          : 'body';
      this.ui.setHitmarker({ ...impact, type });
      this.audio?.playCombatConfirmation?.(impact);
    });
    on('enemy:signature', ({ type, name, hint, duration } = {}) => {
      if (!isEliteEnemy(type) || typeof name !== 'string' || typeof hint !== 'string') return;
      this.ui?.showToast?.({type:'warning',title:name,message:hint,duration:Math.min(4800,Math.max(1800,Number(duration||0)*1000+1200))});
    });
    on('enemy:interrupted', ({ type, attack } = {}) => {
      if (attack !== 'signature' || !isEliteEnemy(type)) return;
      this.ui?.showToast?.({type:'success',title:'ПРОТОКОЛ ПРЕРВАН',message:'Хранитель временно уязвим.',duration:1800});
    });
    on('enemy:killed', ({ id, type, headshot, score }) => {
      // Only a real dead actor from this simulation contributes. A repeated
      // death notification cannot add a second coin, and debug disqualifies.
      const before=this.armoryKillIds?.size??0;
      if(this.economyEligible && this.director?.running && typeof id==='string' && this.enemies?.enemies?.some(e=>e.id===id&&e.dead===true)) this.armoryKillIds?.add(id);
      const pending=this.economyEligible&&this.economyRunReady?Math.min(this.armoryKillIds?.size??0,this.director?.stats?.kills??0):null;
      const gained=Number.isFinite(pending)&&(this.armoryKillIds?.size??0)>before;
      if(Number.isFinite(pending))this.lastHud={...this.lastHud,coinPending:pending};
      const labels = { trooper: 'Штурмовик', hunter: 'Охотник', warden: 'Страж Разлома' };
      this.ui.updateHUD({ ...(Number.isFinite(pending)?{coinPending:pending}:{}),killfeed: { id, enemy: labels[type] ?? ENEMY_CONFIGS[type]?.name ?? type, headshot, score,coin:gained?1:0 } });
    });
    on('player:damaged', ({ direction, health, armor }) => {
      this.ui.updateHUD({ damageDirection: direction, health, armor });
    });
    on('player:died', () => {
      if (this.director?.running) this.director.end(false, this.player.lastDamageCause);
    });
    on('achievement:unlocked', (achievement) => {
      this.ui.showToast({ type: 'success', title: 'ДОСТИЖЕНИЕ', message: `${achievement.name} — ${achievement.description}`, duration: 5200 });
    });

    const refreshParkour=()=>{
      if (!PLAYING_STATES.has(this.state.state))return;
      this.lastHud={...this.lastHud,...(this.player?.getParkourState?.()??{}),parkourEnabled:Boolean(this.arena?.mapConfig?.rift)};
      this.ui.updateHUD(this.lastHud);
    };
    for(const event of ['player:double-jumped','player:wall-run-started','player:wall-run-ended','player:wall-jumped','player:landed']) on(event,refreshParkour);
    on('player:jumped', () => this.advanceTutorialWhen(1));
    on('player:dashStarted', () => {
      this.advanceTutorialWhen(2);
      if (this.player.modifiers.dashDamageMultiplier > 1) {
        const damage = 20 * this.player.modifiers.dashDamageMultiplier;
        const hits = this.enemies.damageInRadius(this.player.position, 2.25, damage, { source: 'dash', weapon: 'impact-vector' });
        if (hits > 0) this.effects.spawnExplosion(this.player.position, 2.25, 0x5ee7ff);
      }
    });
    on('player:slideStarted', () => this.advanceTutorialWhen(2));
    on('combat:shot', () => this.advanceTutorialWhen(3));
    on('weapon:state',(weapon={})=>{
      if(!PLAYING_STATES.has(this.state.state))return;
      const hud={ammo:weapon.ammo,reserve:weapon.reserve,magazine:weapon.magazine,weapon:weapon.name??weapon.weapon,weaponId:weapon.id,reload:weapon.reload,reloadProgress:weapon.reloadProgress,reloadAutomatic:weapon.reloadAutomatic,autoReloadEnabled:weapon.autoReloadEnabled,ammoStatus:weapon.ammoStatus};
      this.lastHud={...this.lastHud,...hud};this.ui?.updateHUD?.(hud);
    });
    on('weapon:reload-start', () => this.advanceTutorialWhen(4));
    on('director:objective-complete', () => this.advanceTutorialWhen(5));
    on('upgrade:applied', () => this.advanceTutorialWhen(6, true));

    on('player:jumped', () => this.audio.playEffect('jump'));
    on('player:landed', ({ impact }) => this.audio.playEffect('land', { gain: Math.min(0.35, 0.08 + impact * 0.014) }));
    on('player:dashStarted', () => this.audio.playEffect('dash'));
    on('debug:toggle', () => { this.debugRefresh = 0; });
    on('debug:command', () => {
      if(this.director?.running){this.economyEligible=false;this.ui.updateHUD?.({coinPending:null});}
      if (this.director?.running && this.matchModeInfo?.campaignProgress === false) this.director.recordEligible = false;
    });
  }

  createDebugManager() {
    this.debug = new DebugManager({
      eventBus: this.eventBus,
      hooks: {
        toggleGodMode: (enabled) => {
          const next = typeof enabled === 'boolean' ? enabled : !this.player.invincible;
          this.player.setInvincible?.(next);
          return `god: ${next ? 'on' : 'off'}`;
        },
        infiniteAmmo: (enabled = true) => `ammo: ${this.weapons.setInfiniteAmmo(enabled) ? 'on' : 'off'}`,
        giveWeapon: (weapon = 'carbine') => {
          const index = this.weapons.weaponOrder.indexOf(String(weapon));
          if (index < 0) throw new Error(`Unknown weapon: ${weapon}`);
          this.weapons.switchTo(index);
          this.weapons.addAmmo(999, weapon);
          return `equipped: ${weapon}`;
        },
        spawnEnemy: (type = 'trooper', count = 1) => {
          if (this.matchModeInfo?.combat === false) return 'unavailable in movement-only mode';
          const amount = THREE.MathUtils.clamp(Math.floor(Number(count) || 1), 1, 20);
          for (let index = 0; index < amount; index += 1) this.enemies.spawn(String(type));
          return `spawned ${amount} ${type}`;
        },
        killAllEnemies: () => { this.enemies.killAll(); return 'hostiles cleared'; },
        freezeAI: (enabled = true) => {
          this.enemies.aiFrozen = Boolean(enabled);
          this.eventBus.emit('debug:freeze-ai', { enabled: Boolean(enabled) });
          return `ai: ${enabled ? 'frozen' : 'active'}`;
        },
        forceShift: () => { this.director.forceShift(); return 'shift forced'; },
        completeObjective: () => { this.director.forceCompleteObjective(); return 'objective completed'; },
        teleport: (x, y, z) => { this.player.teleport(new THREE.Vector3(Number(x), Number(y), Number(z))); return `teleported: ${x}, ${y}, ${z}`; },
        restartMatch: () => { void this.restartMatch(); return 'match restarted'; },
        setTimeScale: (scale) => { this.timeScale = THREE.MathUtils.clamp(Number(scale) || 1, 0.1, 5); return `timescale: ${this.timeScale}`; },
        fillOverdrive: () => {
          const actions = ['eliteKill', 'headshot', 'slideKill', 'airKill', 'multiKill'];
          let index = 0;
          while (!this.momentum.getState().overdrive.ready && index < 100) {
            this.momentum.recordAction(actions[index % actions.length], {
              enemyType: `debug-${index % 7}`,
              weapon: this.weapons.currentId,
              count: 3,
            });
            index += 1;
          }
          return 'overdrive: ready';
        },
      },
    });
    this.debug.registerMetric('State', () => this.state.state);
    this.debug.registerMetric('Arena', () => this.arena.getMapInfo().shortName);
    this.debug.registerMetric('Traversal pads', () => this.traversalPads?.devices.length ?? 0);
    this.debug.registerMetric('Explosive containers', () => {
      const props = this.explosiveProps?.props ?? [];
      return `${props.filter((prop) => prop.state !== 'spent').length} / ${props.length}`;
    });
    this.debug.registerMetric('Arena hazards', () => {
      const zones = this.arenaHazards?.zones ?? [];
      let active = 0;
      let warning = 0;
      for (const zone of zones) {
        if (zone.state === 'active') active += 1;
        else if (zone.state === 'warning') warning += 1;
      }
      if (active > 0) return `active ${active} / ${zones.length}`;
      if (warning > 0) return `warning ${warning} / ${zones.length}`;
      return `idle 0 / ${zones.length}`;
    });
    this.debug.registerMetric('Accuracy', () => `${(this.weapons.getAccuracy() * 100).toFixed(1)}%`);
    this.debug.registerMetric('Camera FOV', () => this.cameraFov.getState().currentFov.toFixed(1));
    this.debug.registerMetric('Camera trauma', () => this.cameraShake.getState().trauma.toFixed(2));
    this.debug.registerMetric('Camera recoil', () => {
      const recoil = this.player.getRecoilState();
      return `${THREE.MathUtils.radToDeg(recoil.pitch).toFixed(1)}° / ${THREE.MathUtils.radToDeg(recoil.yaw).toFixed(1)}°`;
    });
    this.debug.registerMetric('Model recoil', () => this.weapons.getRecoilState().modelKick.toFixed(2));
    this.debug.registerMetric('Hit stop', () => {
      const state = this.hitStop.getState();
      if (state.active) return `${Math.ceil(state.remaining * 1000)} ms`;
      return state.lastDuration > 0 ? `last ${Math.round(state.lastDuration * 1000)} ms ×${state.triggerCount}` : 'ready';
    });
    this.debug.registerMetric('Time scale', () => this.timeScale.toFixed(2));
    this.debug.registerMetric('Momentum', () => `${this.momentum.getState().momentum.toFixed(1)} / 100`);
    this.debug.registerMetric('Style rank', () => this.momentum.getState().rank);
    this.debug.registerMetric('Overdrive', () => {
      const state = this.momentum.getState().overdrive;
      return state.active ? `${state.remaining.toFixed(1)} s` : state.ready ? 'ready' : 'charging';
    });
    this.debug.registerCommand('filloverdrive', () => {this.economyEligible=false;return this.debug.hooks.fillOverdrive();}, 'charge Overdrive');
  }

  async startMatch({ difficulty = this.matchDifficulty, tutorial = false, mapId = null, map = null, mode = null, dailyDate, scenarioId = 'classic', chapterId = null, expeditionSeed, raidSeed, endlessSeed } = {}) {
    if (this.disposed) return;
    const modeOptions = { difficulty, tutorial, mapId: mapId ?? map ?? this.matchMapId, mode, dailyDate, scenarioId, chapterId, expeditionSeed, raidSeed, endlessSeed };
    if (modeOptions.mapId === WORKSHOP_ID && mode !== 'practice') modeOptions.mapId='night-district';
    let modeInfo;
    try { modeInfo = createModeInfo(modeOptions); }
    catch (error) {
      if (mode === 'expedition'||mode==='raid') {this.ui.showToast({type:'warning',title:mode==='raid'?'Рейд':'Экспедиция',message:'Некорректный код маршрута.'});return false;}
      if (mode !== 'daily') throw error;
      modeInfo = createModeInfo({ ...modeOptions, dailyDate: undefined });
    }
    if (modeInfo.mode === 'story' && (!isCampaignChapterUnlocked(modeInfo.chapterId,this.save?.getProfile?.()?.progression?.campaignCompleted) || chapterId && !getCampaignChapter(chapterId))) {
      this.ui.showToast({type:'warning',title:'Хроника',message:'Сначала завершите предыдущую главу.'});
      return false;
    }
    if (modeInfo.mapId === WORKSHOP_ID) {
      const custom=getWorkshopMap();
      if (!custom || modeInfo.mode!=='practice') return false;
      modeInfo=Object.freeze({...modeInfo,checkpointCount:custom.workshop.checkpointCount,title:'ПОЛИГОН // МАСТЕРСКАЯ',scenarioName:custom.name,description:'Пользовательская трасса без изменения прогресса.'});
    }
    this.input.clear();
    this.pointerLockWarningShown = false;
    this.audio.stopAll('weapons');
    this.audio.stopAll('effects');
    void this.audio.unlock().then((ready) => {
      if (ready) {
        this.audio.startAmbience();
        this.audio.startMusic();
      }
    });
    if (![GAME_STATES.MAIN_MENU, GAME_STATES.VICTORY, GAME_STATES.DEFEAT].includes(this.state.state)) {
      this.returnToMenu({ show: false });
    }
    const nextMapId = modeInfo.mapId;
    this.audio.setSoundscape?.(nextMapId);
    const mapChanged = nextMapId !== this.arena.mapId || nextMapId===WORKSHOP_ID && getWorkshopMap()!==this.arena.mapConfig;
    this.matchMapId = nextMapId;
    if (mapChanged) {
      this.weapons.setEnabled(false);
      this.enemies.reset();
      this.effects.reset();
      this.cityInteractions?.setMap(null);
      this.arena.setMap(this.matchMapId, { rebuild: true });
      this.cityInteractions?.setMap(this.arena.mapConfig);
      this.sceneManager.setMapPresentation?.(this.arena.mapConfig);
      this.traversalPads?.setMap?.(this.arena.mapConfig);
      this.arenaHazards?.setMap?.(this.arena.mapConfig);
      this.explosiveProps?.setMap?.(this.arena.mapConfig);
    }
    void this.input.requestPointerLock(this.canvas, { rawInput: this.settings.get('controls.rawInput', true) });
    this.matchModeInfo = modeInfo;
    this.matchDifficulty = modeInfo.difficulty;
    this.matchTutorial = modeInfo.mode === 'tutorial';
    this.timeScale = 1;
    this.physicsAccumulator = 0;
    this.hitStop?.reset();
    this.adaptiveQualityReduced = false;
    this.lowFpsTime = 0;
    this.highFpsTime=0;
    this.adaptiveScale=1;
    this.sceneManager?.setAdaptiveResolution?.(1);
    if (this.effects) this.effects.quality = this.settings.get('graphics.particles', 'medium');
    this.gameplayInput.reset();
    this.clearDebugVisuals();
    this.arena.reset();
    this.traversalPads?.reset?.();
    this.arenaHazards?.reset?.();
    this.explosiveProps?.reset?.();
    this.player.setParkourEnabled?.(Boolean(this.arena.mapConfig.rift));
    this.player.reset(this.arena.getSafePlayerSpawn());
    if(this.arena.mapConfig?.workshop) this.player.setLook?.(this.arena.mapConfig.workshop.spawnYaw,0);
    const profile=this.save?.getProfile?.() ?? {};
    const level=levelFromExperience(profile?.totalXp ?? profile?.progression?.totalExperience);
    this.player.configureClassLoadout?.(profile?.progression?.classLoadout,{level,enabled:canUseClassLoadout(modeInfo,this.arena.mapConfig)});
    // Reset invulnerability after movement-only practice, including a direct retry.
    this.player.setInvincible?.(!modeInfo.combat);
    this.effects.reset();
    this.enemies.reset();
    this.enemies.setDifficulty(this.matchDifficulty);
    this.cityInteractions?.reset();
    this.enemies.setExpeditionAI?.(['expedition','raid'].includes(modeInfo.mode));
    // Signature combat remains opt-in: deterministic daily and tutorial records are unchanged.
    this.enemies.setBreachAI?.(['story','expedition','raid','boss-rush','endless','survival','run'].includes(modeInfo.mode));
    if (modeInfo.seed !== null) {
      this.enemies.random = modeRandom(modeInfo.seed, 'npc');
      this.upgrades.random = modeRandom(modeInfo.seed, 'upgrades');
    } else {
      this.enemies.random = Math.random;
      this.upgrades.random = Math.random;
    }
    this.weapons.reset();
    this.applyWeaponSkins?.(profile);
    // Prior debug flags must not carry into separately recorded challenges.
    if (!modeInfo.campaignProgress) this.weapons.setInfiniteAmmo?.(false);
    this.resetCameraPresentation?.();
    this.weapons.setEnabled(modeInfo.combat);
    this.upgrades.reset({ player: this.player, weaponSystem: this.weapons });
    this.momentum?.reset?.();
    this.setOverdriveEffects?.(false, {}, 'reset');
    this.director.reset({ difficulty: this.matchDifficulty, tutorial: this.matchTutorial, modeInfo });
    this.achievements.beginRun();
    // Start the local one-use economy ticket without blocking pointer lock.
    // The result path waits for it; switching modes or aborting invalidates it.
    this.armoryKillIds=new Set();
    this.economyEligible=!!modeInfo.combat && modeInfo.mode!=='tutorial' && !this.weapons.infiniteAmmo && !this.enemies.aiFrozen;
    this.economyRunReady=false;
    const pending=Promise.resolve(this.save?.beginEconomyRun?.(modeInfo)).catch(error=>{
      console.warn('[Game] Economy ticket unavailable.',error);
      return null;
    });
    this.economyRunPromise=pending;
    void pending.then(ticket=>{
      if(this.economyRunPromise===pending){this.economyRunReady=Boolean(ticket);if(!ticket)this.economyEligible=false;else if(this.economyEligible){const coins=Math.min(this.armoryKillIds?.size??0,this.director?.stats?.kills??0);this.ui?.updateHUD?.({coinPending:coins});}}
    });
    this.lastHud = {};this.cityPromptKey=null;this.lastRaidArtifactCue=0;
    this.tutorialStep = 0;
    this.tutorialMovement = 0;
    this.tutorialComplete = !this.matchTutorial;
    this.ui.setMode?.(modeInfo);
    this.ui.showHUD();
    this.ui.updateHUD?.({ classState:this.player.getClassState?.(),storyTransmission:null,coinPending:null,cityInteract:null,raid:null });
    this.ui.showInputActivation?.({ fallback: this.input.isFallbackActive });
    if (this.input.isPointerLocked) this.ui.hideInputActivation?.();
    this.director.start();
    const nextState = this.matchTutorial ? GAME_STATES.TUTORIAL : GAME_STATES.PLAYING;
    this.state.transition(nextState, { difficulty: this.matchDifficulty, tutorial: this.matchTutorial, mode: modeInfo.mode });
    if (mapChanged) {
      const mapInfo = this.arena.getMapInfo();
      this.ui.showToast({ type: 'info', title: mapInfo.name, message: mapInfo.description, duration: 4200 });
    }
    if (this.matchTutorial) this.showTutorialStep();
    this.input.focusElement();
  }

  pause(reason = 'manual') {
    if (!PLAYING_STATES.has(this.state.state)) return false;
    const paused = this.state.pause({ reason });
    if (!paused) return false;
    this.resetSimulationTiming();
    void this.input.exitPointerLock();
    this.input.clear();
    this.ui.showPause();
    this.resetCameraPresentation?.();
    this.audio.setVolume('master', this.settings.get('audio.master', 0.8) * 0.3);
    return true;
  }

  async resume() {
    if (!this.state.is(GAME_STATES.PAUSED)) return false;
    this.input.clear();
    void this.audio.unlock();
    void this.input.requestPointerLock(this.canvas, { rawInput: this.settings.get('controls.rawInput', true) });
    const resumed = this.state.resume({ reason: 'ui' });
    if (resumed) {
      this.director?.resumeRiftEvents?.();
      this.audio.setVolume('master', this.settings.get('audio.master', 0.8));
      this.ui.showHUD();
      this.ui.showInputActivation?.({ fallback: this.input.isFallbackActive });
      if (this.input.isPointerLocked) this.ui.hideInputActivation?.();
      if (this.director?.shift?.stage === 'warning') {
        this.ui.showWarning(
          'СДВИГ РЕАЛЬНОСТИ',
          this.director.shift.anomaly?.name ?? 'Перестройка полигона',
          Math.max(0.1, this.director.shift.remaining),
        );
      }
      if (this.matchTutorial && !this.tutorialComplete) this.showTutorialStep();
      this.input.focusElement();
    }
    return resumed;
  }

  openUpgrade(options) {
    if (![GAME_STATES.PLAYING, GAME_STATES.TUTORIAL].includes(this.state.state)) return;
    this.state.transition(GAME_STATES.UPGRADE_SELECTION, { reason: 'upgrade' });
    this.resetSimulationTiming();
    void this.input.exitPointerLock();
    this.input.clear();
    this.ui.showUpgrade(options);
    this.resetCameraPresentation?.();
    this.audio.setVolume('master', this.settings.get('audio.master', 0.8) * 0.55);
  }

  selectUpgrade(id) {
    if (!this.state.is(GAME_STATES.UPGRADE_SELECTION)) return false;
    const selected = this.director.selectUpgrade(id);
    if (!selected) return false;
    this.input.clear();
    void this.audio.unlock();
    void this.input.requestPointerLock(this.canvas, { rawInput: this.settings.get('controls.rawInput', true) });
    this.state.transition(GAME_STATES.PLAYING, { reason: 'upgrade-selected', id });
    this.director?.resumeRiftEvents?.();
    this.audio.setVolume('master', this.settings.get('audio.master', 0.8));
    this.ui.showHUD();
    this.ui.showInputActivation?.({ fallback: this.input.isFallbackActive });
    if (this.input.isPointerLocked) this.ui.hideInputActivation?.();
    if (this.matchTutorial && !this.tutorialComplete) this.showTutorialStep();
    this.input.focusElement();
    return true;
  }

  async finishMatch({ victory, cause, stats }) {
    if (![GAME_STATES.PLAYING, GAME_STATES.TUTORIAL, GAME_STATES.UPGRADE_SELECTION].includes(this.state.state)) return;
    const resultState = victory ? GAME_STATES.VICTORY : GAME_STATES.DEFEAT;
    const overdriveWasActive = this.momentum?.endOverdrive?.('match-ended') === true;
    if (!overdriveWasActive) this.setOverdriveEffects?.(false, {}, 'match-ended');
    this.state.transition(resultState, { cause });
    this.resetSimulationTiming();
    this.resetCameraPresentation?.();
    this.weapons.setEnabled(false);
    void this.input.exitPointerLock();
    this.input.clear();
    this.audio.play(victory ? 'victory' : 'defeat');
    const modeInfo = this.matchModeInfo ?? createModeInfo({ difficulty: this.matchDifficulty, tutorial: this.matchTutorial, mapId: this.matchMapId });
    // Keep campaign achievements and lifetime stats untouched in the dedicated modes.
    let progress = { newBest: false, coinsAwarded:0 };
    const ticketPromise=this.economyRunPromise;
    const economyKills=this.armoryKillIds?.size??0;
    const eligible=this.economyEligible && stats?.recordEligible!==false && this.director?.recordEligible!==false;
    this.economyRunPromise=null;
    this.economyRunReady=false;
    this.economyEligible=false;
    try {
      const economyRunId=await (ticketPromise??Promise.resolve(null));
      const result = { ...stats, victory, mode:modeInfo.mode, mapId:modeInfo.mapId, difficulty:modeInfo.difficulty,
        chapterId:modeInfo.chapterId, dailyDate:modeInfo.dailyDate, scenarioId:modeInfo.scenarioId,
        economyRunId, economyEligible:eligible, economyKills };
      if (modeInfo.campaignProgress) progress = await this.achievements.finishRun(victory, result);
      else if (['trial', 'survival', 'daily', 'story', 'boss-rush', 'endless', 'expedition','raid'].includes(modeInfo.mode)) {
        // Even a disqualified attempt must consume the ticket without credit.
        if (stats?.recordEligible!==false && this.director?.recordEligible!==false) progress=await this.save.recordModeResult?.(modeInfo,result)??progress;
        else if(economyRunId) await this.save.cancelEconomyRun?.(economyRunId);
      }
    } catch (error) {
      console.warn('[Game] Could not persist run results.', error);
      this.ui.showToast({ type: 'warning', title: 'Сохранение', message: 'Результат показан, но профиль не удалось обновить.' });
    }
    this.ui.profile = this.decorateProfile?.(this.save.getProfile()) ?? this.save.getProfile();
    this.ui.showResults(victory ? 'victory' : 'defeat', { ...stats, xp:modeInfo.campaignProgress ? stats?.xp : 0, victory, cause, newBest: Boolean(progress.newBest), coinsAwarded:progress.coinsAwarded??0, contractsAwarded:progress.contractsAwarded??[],raidBankedAwarded:progress.raidBankedAwarded??0,raidArtifactsAwarded:progress.raidArtifactsAwarded??[], modeInfo });
  }

  restartMatch() {
    const modeInfo = this.matchModeInfo;
    return this.startMatch({
      difficulty: this.matchDifficulty, mapId: this.matchMapId, tutorial: false,
      mode: modeInfo?.mode === 'tutorial' ? 'run' : modeInfo?.mode,
      dailyDate: modeInfo?.dailyDate ?? undefined, scenarioId: modeInfo?.scenarioId ?? 'classic', chapterId:modeInfo?.chapterId, expeditionSeed:modeInfo?.mode==='expedition'?modeInfo.seed:undefined,raidSeed:modeInfo?.mode==='raid'?modeInfo.seed:undefined,endlessSeed:modeInfo?.mode==='endless'?modeInfo.seed:undefined,
    });
  }

  returnToMenu({ show = true } = {}) {
    const abandoned=this.economyRunPromise;this.economyRunPromise=null;
    this.economyEligible=false;this.economyRunReady=false;this.armoryKillIds?.clear();
    if(abandoned) void abandoned.then(id=>id?this.save?.cancelEconomyRun?.(id):null).catch(()=>{});
    this.resetSimulationTiming();
    this.director?.stopRiftEvents?.();
    this.sceneManager?.setWorldAtmosphere?.(null);
    this.adaptiveQualityReduced = false;
    this.lowFpsTime = 0;
    this.highFpsTime=0;
    this.adaptiveScale=1;
    this.sceneManager?.setAdaptiveResolution?.(1);
    if (this.effects) this.effects.quality = this.settings.get('graphics.particles', 'medium');
    if (this.director) this.director.running = false;
    this.weapons?.setEnabled(false);
    const overdriveWasActive = this.momentum?.endOverdrive?.('menu') === true;
    if (!overdriveWasActive) this.setOverdriveEffects?.(false, {}, 'menu');
    this.audio.stopAll('weapons');
    this.audio.stopAll('effects');
    this.input.clear();
    void this.input.exitPointerLock();
    if (this.state.state !== GAME_STATES.MAIN_MENU) {
      if (this.state.canTransition(GAME_STATES.MAIN_MENU)) this.state.transition(GAME_STATES.MAIN_MENU, { reason: 'menu' });
      else {
        this.state.reset({ reason: 'menu-recovery' });
        this.state.transition(GAME_STATES.LOADING);
        this.state.transition(GAME_STATES.MAIN_MENU);
      }
    }
    this.clearDebugVisuals();
    this.arenaHazards?.reset?.();
    this.explosiveProps?.reset?.();
    this.positionMenuCamera();
    this.audio.setVolume('master', this.settings.get('audio.master', 0.8));
    if (show) this.ui.showMainMenu(this.decorateProfile(this.save.getProfile()));
  }

  positionMenuCamera() {
    if (!this.sceneManager?.camera) return;
    this.resetCameraPresentation?.();
    const camera = this.sceneManager.camera;
    if(this.arena?.mapConfig?.rift)camera.position.set(28,20,45);
    else camera.position.set(20, 11, 29);
    camera.lookAt(0, 4, 0);
  }

  showTutorialStep() {
    if (!this.matchTutorial || this.tutorialComplete) return;
    const step = TUTORIAL_STEPS[this.tutorialStep];
    if (!step) {
      void this.finishTutorial(false);
      return;
    }
    const parkourStep=this.arena?.mapConfig?.rift && this.tutorialStep===1
      ? { ...step,text:'Пробел — прыжок; повторное нажатие в воздухе — второй прыжок. Спринт вдоль стены в воздухе открывает бег по стене.' }
      : step;
    this.ui.showTutorial({ index: this.tutorialStep, kicker: `ПРОТОКОЛ // ${String(this.tutorialStep + 1).padStart(2, '0')}`, ...parkourStep });
  }

  advanceTutorialWhen(expected, finish = false) {
    if (!this.matchTutorial || this.tutorialComplete || this.tutorialStep !== expected) return;
    if (finish) {
      void this.finishTutorial(false);
      return;
    }
    this.tutorialStep += 1;
    this.showTutorialStep();
  }

  async finishTutorial(skipped = false) {
    if (!this.matchTutorial || this.tutorialComplete) return;
    this.tutorialComplete = true;
    this.matchTutorial = false;
    if (this.state.is(GAME_STATES.TUTORIAL)) this.state.transition(GAME_STATES.PLAYING, { reason: skipped ? 'tutorial-skipped' : 'tutorial-complete' });
    this.ui.hideOverlay();
    this.ui.showHUD();
    this.ui.showToast({ type: 'success', title: 'ПРОТОКОЛ ОСВОЕН', message: skipped ? 'Подсказки отключены для этого прогона.' : 'Базовые системы оператора синхронизированы.' });
    try {
      await this.save.updateProfile({ tutorialComplete: true, tutorialCompleted: true });
    } catch (error) {
      console.warn('[Game] Tutorial completion was not saved.', error);
    }
  }

  applySettings(settings = this.settings.getSettings()) {
    if (!settings) return;
    this.sceneManager?.applySettings(settings);
    this.arena?.applyVisualSettings?.(settings);
    this.adaptiveQualityReduced = false;
    this.lowFpsTime = 0;
    this.highFpsTime=0;
    this.adaptiveScale=1;
    this.sceneManager?.setAdaptiveResolution?.(1);
    this.effects?.applySettings?.(settings);
    this.cameraFov?.applySettings(settings, { immediate: true });
    this.cameraShake?.applySettings(settings);
    this.hitStop?.applySettings(settings);
    this.traversalPads?.setReducedMotion?.(settings.accessibility?.reducedMotion);
    this.arenaHazards?.setReducedMotion?.(settings.accessibility?.reducedMotion);
    this.explosiveProps?.setReducedMotion?.(settings.accessibility?.reducedMotion);
    this.enemies?.setHitReactionIntensity(settings.gameplay.enemyHitReaction, settings.accessibility.reducedMotion);
    this.player?.setRecoilIntensity(settings.gameplay.weaponRecoil, settings.accessibility.reducedMotion);
    this.weapons?.setRecoilIntensity(settings.gameplay.weaponRecoil, settings.accessibility.reducedMotion);
    this.weapons?.setInspectReducedMotion?.(settings.accessibility.reducedMotion);
    this.weapons?.setAutoReloadEnabled?.(settings.controls.autoReload??true);
    this.weapons?.setSwayIntensity?.(settings.gameplay.weaponSway, settings.accessibility.reducedMotion);
    this.player?.setSlideTiltIntensity?.(settings.gameplay.slideTilt, settings.accessibility.reducedMotion);
    this.weapons?.setSlideTiltIntensity?.(settings.gameplay.slideTilt, settings.accessibility.reducedMotion);
    this.input.setBindings(settings.controls.bindings, { replace: true, silent: true });
    this.input.setMouseOptions({ sensitivity: settings.controls.mouseSensitivity, invertY: settings.controls.invertY });
    this.player?.setHeadBobIntensity?.(settings.gameplay.headBob, settings.accessibility.reducedMotion);
    this.audio.setVolumes(settings.audio);
    this.audio.setMuted(settings.audio.muted);
    document.documentElement.style.setProperty('--ui-scale', String(settings.accessibility.uiScale ?? 1));
    document.documentElement.style.setProperty('--crosshair-color', settings.gameplay.crosshairColor);
  }

  applyWeaponSkins(profile = {}) {
    const {equipped}=getArmoryState(profile);
    for(const [weaponId,skinId] of Object.entries(equipped)) this.weapons?.setWeaponSkin?.(weaponId,skinId);
    for(const [weaponId,ornaments] of Object.entries(normalizeModelCustomizations(profile.progression?.modelCustomizations)))this.weapons?.setWeaponOrnaments?.(weaponId,ornaments);
  }

  decorateProfile(profile = {}) {
    return {
      ...profile,
      ...decorateProgression(profile),
      dailyChallenge: getDailyChallenge(),
      achievementsCatalog: this.achievements?.getCatalog?.() ?? [],
      difficulty: this.matchDifficulty,
      mapId: this.matchMapId,
      mode: this.matchModeInfo?.mode ?? 'run',
      modeInfo: this.matchModeInfo,
    };
  }

  frame(timestamp) {
    if (!this.running || this.disposed) return;
    this.raf = requestAnimationFrame(this._frame);
    const fpsLimit = Number(this.settings.get('graphics.fpsLimit', 0));
    const pacer = this.framePacer ??= new FramePacer();
    if (!pacer.shouldRender(timestamp, fpsLimit, this.lastTimestamp)) return;
    const elapsedDelta = Math.max(0, (timestamp - this.lastTimestamp) / 1000);
    const realDelta = Math.min(MAX_FRAME_DELTA, elapsedDelta);
    this.lastTimestamp = timestamp;
    const playing = PLAYING_STATES.has(this.state.state);
    const hitStopMultiplier = playing ? (this.hitStop?.update(realDelta) ?? 1) : 1;
    const delta = realDelta * this.timeScale * hitStopMultiplier;
    const presentationDelta = realDelta * hitStopMultiplier;

    try {
      this.cameraShake?.restoreCamera();
      if (playing) this.updateGameplay(delta, { hitStopped: hitStopMultiplier < 1 });
      if ([GAME_STATES.PLAYING, GAME_STATES.TUTORIAL, GAME_STATES.PAUSED, GAME_STATES.UPGRADE_SELECTION].includes(this.state.state)) {
        this.player?.update(this.sceneManager.camera, PLAYING_STATES.has(this.state.state) ? presentationDelta : 0);
      }
      if (PLAYING_STATES.has(this.state.state)) this.updateCameraFov(presentationDelta);
      this.updateAudioListener();
      if (PLAYING_STATES.has(this.state.state)) this.cameraShake?.update(realDelta);
      this.updateDebug(realDelta);
      const stats = this.sceneManager.render(realDelta, elapsedDelta);
      this.updateAdaptiveQuality(realDelta, stats.fps);
    } catch (error) {
      this.handleRuntimeError(error);
    }
  }

  updateGameplay(delta, { hitStopped = false } = {}) {
    if (this.input.wasPressed('pause')) {
      this.pause('manual');
      this.input.endFrame();
      return;
    }
    if (hitStopped && delta <= 0) {
      this.physicsAccumulator = 0;
      return;
    }
    this.physicsAccumulator = Math.min(FIXED_STEP * MAX_SUB_STEPS, this.physicsAccumulator + delta);
    const movementOnly = this.matchModeInfo?.combat === false;
    let steps = 0;
    if (this.physicsAccumulator >= FIXED_STEP) {
      this.gameplayInput.beginStepBatch();
      if(this.gameplayInput.wasPressed('cityInteract'))this.cityInteractions?.interact(this.player.position);
      if (this.gameplayInput.wasPressed('classAbility')) this.player.activateClassAbility?.();
      if (!movementOnly && this.gameplayInput.wasPressed('overdrive')) this.momentum?.activateOverdrive?.();
    }
    while (this.physicsAccumulator >= FIXED_STEP && steps < MAX_SUB_STEPS && PLAYING_STATES.has(this.state.state)) {
      const momentumState = this.momentum?.getState?.();
      const worldTimeScale = !movementOnly && momentumState?.overdrive?.active
        ? Number(this.momentum.config?.overdrive?.effects?.worldTimeScale ?? 0.86)
        : 1;
      const worldDelta = FIXED_STEP * THREE.MathUtils.clamp(worldTimeScale, 0.5, 1);
      this.player.fixedUpdate(this.gameplayInput, FIXED_STEP);
      this.cityInteractions?.fixedUpdate(FIXED_STEP,this.player.position);
      this.arena.fixedUpdatePlatforms?.(FIXED_STEP);
      this.world.step(FIXED_STEP);
      this.traversalPads?.update?.(FIXED_STEP, this.player.position);
      if (!movementOnly) {
        this.arenaHazards?.update?.(worldDelta, this.player.position);
        this.explosiveProps?.update?.(worldDelta);
        this.weapons.update(FIXED_STEP, this.gameplayInput);
        this.enemies.update(worldDelta);
      }
      this.director.update(worldDelta, this.gameplayInput);
      const cityPrompt=this.cityInteractions?.getPrompt(this.player.position)??null;
      const promptKey=cityPrompt?cityPrompt.id+'|'+cityPrompt.label+'|'+cityPrompt.available:'';
      if(promptKey!==this.cityPromptKey){this.cityPromptKey=promptKey;this.ui?.updateHUD?.({cityInteract:cityPrompt});}
      this.effects.update(FIXED_STEP);
      this.arena.update(worldDelta, this.player.position);
      this.momentum?.update?.(FIXED_STEP, {
        moving: this.player.horizontalSpeed > 0.35,
        speed: this.player.horizontalSpeed,
      });
      this.physicsAccumulator = Math.max(0, this.physicsAccumulator - FIXED_STEP);
      steps += 1;
      if (this.hitStop?.active) {
        const discardedSimulationTime = this.physicsAccumulator;
        this.physicsAccumulator = 0;
        if (discardedSimulationTime > 0 && this.timeScale > 0) {
          const playableFraction = this.hitStop.update(discardedSimulationTime / this.timeScale);
          this.physicsAccumulator = discardedSimulationTime * playableFraction;
        }
        break;
      }
    }
    if (steps > 0) this.input.endFrame();

    if (this.matchTutorial && !this.tutorialComplete && this.tutorialStep === 0) {
      this.tutorialMovement += this.player.horizontalSpeed > 0.8 ? delta : -delta * 0.4;
      this.tutorialMovement = Math.max(0, this.tutorialMovement);
      if (this.tutorialMovement >= 1.1) {
        this.tutorialStep = 1;
        this.showTutorialStep();
      }
    }
    if (this.player.position.y < -8) {
      if (!movementOnly) this.player.damage(24, { source: 'arena', cause: 'Падение за пределы решётки', bypassArmor: true });
      this.player.teleport(this.arena.getSafePlayerSpawn());
    }
  }

  updateCameraFov(deltaSeconds) {
    if (!this.cameraFov) return undefined;
    const context = this.cameraFovContext ??= {
      sprinting: false,
      adsAmount: 0,
      adsFovMultiplier: 1,
    };
    const readsIntent = typeof this.gameplayInput?.isDown === 'function';
    const sprintIntent = !readsIntent || this.gameplayInput.isDown('sprint');
    const aimIntent = !readsIntent || this.gameplayInput.isDown('aim');
    context.sprinting = Boolean(this.player?.isSprinting && sprintIntent);
    context.adsAmount = aimIntent ? Number(this.weapons?.adsAmount ?? 0) : 0;
    context.adsFovMultiplier = Number(this.weapons?.currentConfig?.adsFovMultiplier ?? 1);
    return this.cameraFov.update(deltaSeconds, context);
  }

  resetCameraPresentation() {
    this.cameraShake?.reset();
    this.player?.resetRecoil?.();
    this.player?.resetHeadBob?.();
    this.player?.resetSlideTilt?.();
    if (this.weapons?.clearViewmodelMotion) this.weapons.clearViewmodelMotion();
    else this.weapons?.clearModelRecoil?.();
    return this.cameraFov?.reset();
  }

  resetSimulationTiming() {
    this.physicsAccumulator = 0;
    this.player?.resetParkour?.({resetAir:false});
    this.director?.suspendRiftEvents?.();
    this.weapons?.clearInputBuffer?.();
    return this.hitStop?.reset();
  }

  pushMomentumHUD(state = this.momentum?.getState?.(), actionLabel = null) {
    if (!state) return;
    const duration = Number(this.momentum?.config?.overdrive?.duration ?? 8);
    const momentum = {
      ...state,
      normalized: THREE.MathUtils.clamp(Number(state.momentum ?? 0) / 100, 0, 1),
      actionLabel: actionLabel ?? state.lastAction ?? null,
      actionRemaining: Number(state.lastActionRemaining ?? 0),
    };
    const overdrive = {
      ...state.overdrive,
      duration,
      key: this.settings.get('controls.bindings.overdrive', 'KeyF'),
    };
    this.lastHud = { ...this.lastHud, momentum, overdrive };
    this.ui.updateHUD(this.lastHud);
  }

  setOverdriveEffects(active, effects = {}, reason = 'manual') {
    const enabled = Boolean(active);
    const wasEnabled = Boolean(this.player?.overdriveActive || this.weapons?.runtimeModifiers?.overdrive);
    this.player?.setOverdrive?.(enabled, effects);
    this.weapons?.setOverdrive?.(enabled, effects);
    this.audio?.setOverdriveActive?.(enabled, {
      cue: enabled || (wasEnabled && reason !== 'reset' && reason !== 'menu'),
    });
    if (
      this.effects?.spawnOverdrivePulse
      && this.player?.position
      && (enabled || wasEnabled)
      && reason !== 'reset'
      && reason !== 'menu'
    ) {
      this.effects.spawnOverdrivePulse(this.player.position, enabled ? 'start' : 'end', enabled ? 1.2 : 0.8);
    }
  }

  updateAudioListener() {
    if (!this.audio.ready || !this.sceneManager?.camera) return;
    const position = this.audioListenerPosition ??= new THREE.Vector3();
    const forward = this.audioListenerForward ??= new THREE.Vector3();
    this.sceneManager.camera.getWorldPosition(position);
    this.sceneManager.camera.getWorldDirection(forward);
    this.audio.setListener(position, forward);
  }

  updateAdaptiveQuality(dt, fps) {
    if (!PLAYING_STATES.has(this.state.state) || !Number.isFinite(fps) || fps <= 0) return;
    const target=adaptiveFpsThreshold(this.settings.get('graphics.fpsLimit',0));
    const auto=this.settings.get('graphics.adaptiveResolution',true);
    this.lowFpsTime=fps<target ? this.lowFpsTime+dt : Math.max(0,this.lowFpsTime-dt*.5);
    this.highFpsTime=fps>=target*1.23 ? (this.highFpsTime??0)+dt : 0;
    if(this.lowFpsTime>8){
      if(!this.adaptiveQualityReduced && this.settings.get('graphics.particles')!=='low'){
        this.adaptiveQualityReduced=true;
        this.effects.quality='low';
        this.ui.showToast({type:'warning',title:'АДАПТИВНОЕ КАЧЕСТВО',message:'Временное снижение плотности частиц. Ваши настройки сохранены.',duration:3600});
      }
      if(auto && (this.adaptiveScale??1)>.72){
        this.adaptiveScale=(this.adaptiveScale??1)>.86?.85:.72;
        this.sceneManager?.setAdaptiveResolution?.(this.adaptiveScale);
      }
      this.lowFpsTime=0;
      this.highFpsTime=0;
    }
    // Hysteresis and long recovery avoid resize thrashing; saved settings stay unchanged.
    if(this.highFpsTime>20){
      if(auto && (this.adaptiveScale??1)<1){
        this.adaptiveScale=this.adaptiveScale<.8?.85:1;
        this.sceneManager?.setAdaptiveResolution?.(this.adaptiveScale);
      } else if(this.adaptiveQualityReduced){
        this.adaptiveQualityReduced=false;
        if(this.effects)this.effects.quality=this.settings.get('graphics.particles','medium');
      }
      this.highFpsTime=0;
    }
  }

  updateDebug(dt) {
    if (!this.debug) return;
    this.debug.update(dt, {
      renderer: this.sceneManager.renderer,
      scene: this.sceneManager.scene,
      player: this.player,
      enemySystem: this.enemies,
      effectsSystem: this.effects,
      particles: this.effects,
      director: this.director.getDebugData(),
      aiState: this.enemies.getNearestAIState(),
      anomaly: this.director.currentAnomaly?.name ?? 'none',
    });
    this.debugRefresh -= dt;
    if (this.debug.visible && this.debugRefresh <= 0) {
      this.debugRefresh = 0.24;
      this.refreshDebugVisuals();
    } else if (!this.debug.visible && this.debugLayer?.children.length) {
      this.clearDebugVisuals();
    }
  }

  clearDebugVisuals() {
    if (!this.debugLayer) return;
    for (const child of [...this.debugLayer.children]) disposeDebugObject(child);
  }

  refreshDebugVisuals() {
    this.clearDebugVisuals();
    const toggles = this.debug.toggles;
    const arenaData = this.arena.getDebugData();
    const enemyData = this.enemies.getDebugData();
    const addMarker = (position, color, size = 0.25) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(size, 7, 5),
        new THREE.MeshBasicMaterial({ color, wireframe: true, depthTest: false }),
      );
      marker.position.copy(position);
      marker.renderOrder = 100;
      this.debugLayer.add(marker);
    };
    const addLine = (points, color) => {
      if (points.length < 2) return;
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
      line.renderOrder = 100;
      this.debugLayer.add(line);
    };

    if (toggles.spawns) {
      arenaData.playerSpawns.forEach((position) => addMarker(position, 0x55ff9a, 0.38));
      arenaData.enemySpawns.forEach((position) => addMarker(position, 0xff4d72, 0.3));
    }
    if (toggles.navigationNodes) {
      arenaData.waypoints.forEach((node) => addMarker(node.position, node.enabled ? 0x5ee7ff : 0x555555, 0.18));
      const map = new Map(arenaData.waypoints.map((node) => [node.id, node.position]));
      const points = [];
      arenaData.edges.filter((edge) => edge.enabled).forEach((edge) => {
        if (map.get(edge.a) && map.get(edge.b)) points.push(map.get(edge.a), map.get(edge.b));
      });
      addLine(points, 0x2c8491);
    }
    if (toggles.objectiveZones && this.director.objective) {
      const segments = 40;
      const points = [];
      const center = this.director.objective.position;
      const radius = this.director.objective.radius ?? 3;
      for (let index = 0; index < segments; index += 1) {
        const a = index / segments * Math.PI * 2;
        const b = (index + 1) / segments * Math.PI * 2;
        points.push(
          new THREE.Vector3(center.x + Math.cos(a) * radius, center.y + 0.12, center.z + Math.sin(a) * radius),
          new THREE.Vector3(center.x + Math.cos(b) * radius, center.y + 0.12, center.z + Math.sin(b) * radius),
        );
      }
      addLine(points, 0xffc857);
    }
    if (toggles.enemyRoutes) {
      const points = [];
      enemyData.forEach((enemy) => points.push(enemy.position.clone().add(new THREE.Vector3(0, 1, 0)), enemy.target.clone().add(new THREE.Vector3(0, 1, 0))));
      addLine(points, 0xff8a3d);
    }
    if (toggles.lineOfSight) {
      const points = [];
      enemyData.forEach((enemy) => points.push(enemy.position.clone().add(new THREE.Vector3(0, 1.5, 0)), this.player.position.clone().add(new THREE.Vector3(0, 1, 0))));
      addLine(points, 0xff4d72);
    }
    if (toggles.hitboxes) {
      for (const enemy of this.enemies.enemies.filter((entry) => !entry.dead)) {
        for (const mesh of enemy.hitMeshes) {
          const helper = new THREE.Box3Helper(new THREE.Box3().setFromObject(mesh), mesh.userData.hitZone === 'head' ? 0xffef75 : 0xff4d72);
          helper.material.depthTest = false;
          helper.renderOrder = 100;
          this.debugLayer.add(helper);
        }
      }
    }
    if (toggles.colliders) {
      for (const body of this.arena.staticBodies) {
        body.shapes.forEach((shape, index) => {
          let geometry;
          if (shape.halfExtents) geometry = new THREE.BoxGeometry(shape.halfExtents.x * 2, shape.halfExtents.y * 2, shape.halfExtents.z * 2);
          else if (shape.radius) geometry = new THREE.SphereGeometry(shape.radius, 8, 6);
          else return;
          const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x5ee7ff, wireframe: true, depthTest: false, transparent: true, opacity: 0.42 }));
          const offset = body.shapeOffsets[index];
          mesh.position.set(body.position.x + offset.x, body.position.y + offset.y, body.position.z + offset.z);
          mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
          mesh.renderOrder = 99;
          this.debugLayer.add(mesh);
        });
      }
    }
  }

  handleRuntimeError(error) {
    console.error('[Game] Runtime failure.', error);
    const overdriveWasActive = this.momentum?.endOverdrive?.('runtime-error') === true;
    if (!overdriveWasActive) this.setOverdriveEffects?.(false, {}, 'runtime-error');
    this.resetSimulationTiming?.();
    this.director?.stopRiftEvents?.();
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.resetCameraPresentation?.();
    this.input?.clear?.();
    void this.input?.exitPointerLock?.();
    this.ui.showError({ title: 'Симуляция остановлена', detail: error.message, code: 'RUNTIME_FAILURE' });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.profileSaveTimer);
    const overdriveWasActive = this.momentum?.endOverdrive?.('dispose') === true;
    if (!overdriveWasActive) this.setOverdriveEffects?.(false, {}, 'dispose');
    this.resetSimulationTiming?.();
    for (const unsubscribe of this.unsubscribers) unsubscribe?.();
    this.unsubscribers.length = 0;
    this.clearDebugVisuals();
    this.debug?.dispose();
    this.achievements?.dispose();
    this.momentum?.dispose?.();
    this.director?.dispose();
    this.weapons?.dispose();
    this.enemies?.dispose();
    this.effects?.dispose();
    this.arenaHazards?.dispose();
    this.explosiveProps?.dispose();
    this.cityInteractions?.dispose();
    this.player?.dispose();
    this.traversalPads?.dispose();
    this.arena?.dispose();
    this.cameraShake?.dispose?.();
    this.hitStop?.dispose?.();
    this.cameraFov?.dispose?.();
    this.sceneManager?.dispose();
    this.audio?.dispose();
    this.input?.dispose();
    this.assets?.dispose();
    this.save?.dispose();
    this.navigator?.dispose();
    this.ui?.dispose();
    this.eventBus.clear();
  }
}

export default Game;
