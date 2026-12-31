import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEndlessWave, makeEndlessOffers, ENDLESS_BOSSES, ENDLESS_MAX_ALIVE, ENDLESS_REST_SECONDS } from '../configs/endlessConfig.js';
import { RAID_TIME_LIMIT } from '../configs/raidConfig.js';
import { getCampaignChapter } from '../configs/campaignConfigs.js';
import { ENEMY_CONFIGS } from '../configs/enemyConfigs.js';
import { GAME_CONFIG } from '../configs/gameConfig.js';
import { RiftEvents, RIFT_PROFILES } from './RiftEvents.js';
import { WORLD_EVENT_PROFILES } from '../configs/worldEventProfiles.js';
import { createModeInfo, modeMetadata, modeRandom, SCENARIO_CONFIGS, SURVIVAL_WAVE_SECONDS } from '../configs/modeConfigs.js';

const PHASES = Object.freeze({
  RECON: 'recon',
  ESCALATION: 'escalation',
  SHIFT: 'shift',
  HUNT: 'hunt',
  FINAL: 'final',
  COMPLETE: 'complete',
});

const PHASE_LABELS = Object.freeze({
  recon: '01 // РАЗВЕДКА',
  escalation: '02 // ЭСКАЛАЦИЯ',
  shift: '03 // СДВИГ',
  hunt: '04 // ОХОТА',
  final: '05 // ЭВАКУАЦИЯ',
  complete: 'ПРОГОН ЗАВЕРШЁН',
});

const PHASE_CONFIG_IDS = Object.freeze({
  [PHASES.RECON]: ['recon'],
  [PHASES.ESCALATION]: ['escalation'],
  [PHASES.SHIFT]: ['shift'],
  [PHASES.HUNT]: ['hunt'],
  [PHASES.FINAL]: ['final', 'finale'],
});

const INTERLUDE_COPY = Object.freeze({
  [PHASES.ESCALATION]: {
    title: 'ВЫЖИТЬ // ПЕРИМЕТР НЕСТАБИЛЕН',
    countdown: 'Эскалация через',
  },
  [PHASES.SHIFT]: {
    title: 'ВЫЖИТЬ // НАРАСТАНИЕ РАЗЛОМА',
    countdown: 'Сдвиг реальности через',
  },
  [PHASES.HUNT]: {
    title: 'ВЫЖИТЬ // ЭЛИТНАЯ СИГНАТУРА',
    countdown: 'Страж материализуется через',
  },
  [PHASES.FINAL]: {
    title: 'ВЫЖИТЬ // КАНАЛ ФОРМИРУЕТСЯ',
    countdown: 'Эвакуация через',
  },
});

const BOSS_SEQUENCE = ENDLESS_BOSSES;
const challengeModes = new Set(['boss-rush', 'endless']);
const REST_SECONDS = ENDLESS_REST_SECONDS;

const AMBIENT_SHIFT_DELAY = 76;
const AMBIENT_SHIFT_JITTER = 12;

const ANOMALIES = Object.freeze([
  {
    id: 'lowGravity',
    name: 'РАЗРЕЖЕННАЯ МАССА',
    description: 'Гравитация ослаблена. Прыжки выше, воздух подчиняется медленнее.',
    gravityScale: 0.48,
    speedScale: 1,
    color: 0x73d8ff,
  },
  {
    id: 'kineticSurge',
    name: 'КИНЕТИЧЕСКИЙ РЕЗОНАНС',
    description: 'Скорость перемещения и восстановление рывка усилены.',
    gravityScale: 1,
    speedScale: 1.16,
    dashScale: 0.72,
    color: 0x58ffc7,
  },
  {
    id: 'storm',
    name: 'ЭНЕРГЕТИЧЕСКИЙ ШТОРМ',
    description: 'Опасные разломы активны. Энергетическое оружие усилено.',
    gravityScale: 1,
    speedScale: 1,
    railDamage: 1.3,
    color: 0xd66cff,
  },
  {
    id: 'supply',
    name: 'КАРМАН СНАБЖЕНИЯ',
    description: 'Открыт резервный сектор с лечением и боеприпасами.',
    gravityScale: 1,
    speedScale: 1,
    color: 0xffd45b,
  },
]);

function makeObjectiveVisual() {
  const group = new THREE.Group();
  const ringParts=[new THREE.RingGeometry(2.72,2.81,48),new THREE.RingGeometry(2.44,2.49,48)];
  for(let i=0;i<8;i++)ringParts.push(new THREE.RingGeometry(2.85,2.98,5,1,i*Math.PI/4,.24));
  const ringArt=mergeGeometries(ringParts);ringParts.forEach(g=>g.dispose());
  const ring = new THREE.Mesh(
    ringArt,
    new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.035;
  group.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.18, 7, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  beam.position.y = 3.5;
  group.add(beam);
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: 0x3b2b12, emissive: 0xffb638, emissiveIntensity: 2.6, metalness: 0.72, roughness: 0.28 }),
  );
  core.position.y = 1.05;
  const cage=new THREE.Mesh(new THREE.TorusGeometry(.53,.035,6,24),new THREE.MeshBasicMaterial({color:0xffe6a1,transparent:true,opacity:.8,depthWrite:false}));
  cage.rotation.x=Math.PI/3;core.add(cage);
  group.add(core);
  group.userData.ring = ring;
  group.userData.beam = beam;
  group.userData.core = core;
  group.visible = false;
  return group;
}

function makeFragmentVisual() {
  const group = new THREE.Group();
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.055, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x67f5ff, transparent: true, opacity: 0.75 }),
  );
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  const shard = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: 0x143945, emissive: 0x67f5ff, emissiveIntensity: 2.4, metalness: 0.58, roughness: 0.25 }),
  );
  group.add(shard);
  group.userData.halo = halo;
  group.userData.shard = shard;
  return group;
}

export class RunDirector {
  constructor({
    scene,
    eventBus,
    arena,
    player,
    weaponSystem,
    enemySystem,
    effects,
    audioManager,
    upgradeSystem,
    momentumSystem = null,
    random = Math.random,
    runConfig = GAME_CONFIG.run,
  }) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.arena = arena;
    this.player = player;
    this.weaponSystem = weaponSystem;
    this.enemySystem = enemySystem;
    this.effects = effects;
    this.audio = audioManager;
    this.upgradeSystem = upgradeSystem;
    this.momentumSystem = momentumSystem;
    this.defaultRandom = random;
    this.random = random;
    this.runConfig = runConfig ?? GAME_CONFIG.run;
    this.campaignDurationSeconds = Number.isFinite(this.runConfig.maxDurationSeconds)
      ? this.runConfig.maxDurationSeconds
      : (GAME_CONFIG.run.maxDurationSeconds ?? 600);
    this.objectiveVisual = makeObjectiveVisual();
    this.scene.add(this.objectiveVisual);
    this.expeditionChoiceVisual=null;
    this.raidMarkers=[];
    this.fragments = Array.from({ length: 3 }, () => {
      const fragment = makeFragmentVisual();
      fragment.visible = false;
      this.scene.add(fragment);
      return fragment;
    });
    this.storyArchiveVisual = makeFragmentVisual();
    this.storyArchiveVisual.name = 'story-archive-marker';
    this.storyArchiveVisual.userData.halo.material.color.setHex(0xa6ffb5);
    this.storyArchiveVisual.visible = false;
    this.scene.add(this.storyArchiveVisual);
    this.temp = new THREE.Vector3();
    this.riftModifier = null;
    this.riftEvents = new RiftEvents({scene:this.scene,player:this.player,eventBus:this.eventBus,
      onModifier:(modifier)=>{this.riftModifier=modifier;this.applyAnomalyMovement();},
      onReward:(reward)=>this.applyRiftReward(reward),
      getEventTargets:position=>this.getWorldEventTargets(position),
      canReachEventTarget:(target,position)=>this.arena?.hasLineOfSight?.(position,target)??false,
      canDiscover:(secret,position)=>{
        const gate=Number.isInteger(secret.gateIndex)?this.arena?.shiftElements?.doors?.[secret.gateIndex]:null;
        if(gate && gate.states?.[gate.state]?.position?.y>=this.arena.mapConfig.shifts.doors.closedY-.1)return false;
        const target=secret.point.clone();target.y+=.8;
        return this.arena?.hasLineOfSight?.(position,target)??true;
      },
    });
    this.unsubscribers = [
      this.eventBus?.on?.('enemy:killed', (event) => this.onEnemyKilled(event)),
      this.eventBus?.on?.('player:damaged', (event) => this.onPlayerHit(event)),
      this.eventBus?.on?.('pickup:collected', (event) => this.onPickup(event)),
      ...['player:dashStarted','player:slideStarted','player:wall-run-started','player:double-jumped','player:wall-jumped','player:traversal-boosted'].map(action=>this.eventBus?.on?.(action,()=>{if(this.running&&!this.pendingUpgrade)this.riftEvents.traversal(action);})),

    ].filter(Boolean);
    this.reset();
  }

  reset({ difficulty = 'normal', tutorial = false, modeInfo = null } = {}) {
    this.modeInfo = modeInfo ?? createModeInfo({ tutorial, difficulty, mapId: this.arena?.mapId });
    this.difficulty = this.modeInfo.difficulty;
    this.tutorial = this.modeInfo.mode === 'tutorial';
    this.riftProfile = this.tutorial ? null : RIFT_PROFILES[this.arena?.mapId] ?? null;
    this.scenario = SCENARIO_CONFIGS[this.modeInfo.scenarioId] ?? SCENARIO_CONFIGS.classic;
    this.random = this.modeInfo.seed !== null ? modeRandom(this.modeInfo.seed, 'director') : this.defaultRandom;
    this.maxDurationSeconds = (this.modeInfo.combat && this.modeInfo.mode !== 'survival' && !challengeModes.has(this.modeInfo.mode)) ? this.campaignDurationSeconds + (this.riftProfile ? 120 : 0) : Infinity;
    this.customCourse = this.modeInfo.mode === 'practice' && Boolean(this.arena?.mapConfig?.workshop) && Number.isInteger(this.modeInfo.checkpointCount) && this.modeInfo.checkpointCount > 0;
    this.expeditionPlan=this.modeInfo.expeditionPlan??null;
    this.expeditionStage=this.expeditionPlan?'survey':null;
    this.expeditionBranch=null;
    this.expeditionCompleted=0;
    this.expeditionChoice=null;
    this.expeditionGuardianId=null;
    this.expeditionGuardianDefeated=false;
    if(this.expeditionChoiceVisual)this.expeditionChoiceVisual.visible=false;
    if(this.expeditionPlan)this.maxDurationSeconds=720;
    this.clearRaidMarkers();
    this.raidPlan=this.modeInfo.raidPlan??null;
    this.raidStage=this.raidPlan?'search':null;
    this.raidCarried=0;
    this.raidBanked=0;
    this.raidCacheIds=[];
    this.raidArtifactIds=[];
    this.raidTransmissions=[];
    this.raidExitId=null;
    this.raidExtracted=false;
    this.raidDebrief='';
    this.raidInteraction=null;
    if(this.raidPlan)this.maxDurationSeconds=RAID_TIME_LIMIT;
    this.chapter = getCampaignChapter(this.modeInfo.chapterId);
    this.storyPlayed = new Set();
    this.storyTransmission = null;
    this.storyGuardianIndex = 0;
    this.storyGuardianId = null;
    this.storyGuardianDefeated = false;
    this.storyGuardiansCompleted = 0;
    this.storyGuardianRest = null;
    const secret = this.chapter && this.arena?.mapConfig?.rift?.secrets?.[0];
    this.storyArchive = secret && Array.isArray(secret.position) ? {
      id:secret.id, gateIndex:secret.gateIndex, point:new THREE.Vector3(...secret.position),
    } : null;
    this.storyEvidenceFound = false;
    this.storyArchiveVisual.visible = false;
    if (this.storyArchive) this.storyArchiveVisual.position.copy(this.storyArchive.point).add(new THREE.Vector3(0,.8,0));
    // Night City's concluding chapter is an extended traversal with multiple
    // stages, two sequential guardians and a final extraction.
    if(this.chapter?.guardians) this.maxDurationSeconds=Math.max(this.maxDurationSeconds,900);
    this.roundsCompleted = 0;
    this.roundTargets = new Set();
    this.roundTotal = 0;
    this.roundQueue = [];
    this.roundRest = 0;
    this.endlessRound=null;
    this.endlessNextContract=null;
    this.endlessOffers=[];
    this.endlessBonusCount=0;
    this.endlessBonusScore=0;
    this.checkpointsCompleted = 0;
    this.wave = 0;
    this.recordEligible = !this.customCourse;
    this.running = false;
    this.phase = PHASES.RECON;
    this.phaseTime = 0;
    this.matchTime = 0;
    this.spawnTimer = 1.3;
    this.hudTimer = 0;
    this.scheduleNextAmbientShift(0);
    this.shift = null;
    this.pendingTransition = null;
    this.pendingUpgrade = false;
    this.afterUpgrade = null;
    this.shiftCount = 0;
    this.riftVaultOpened=false;
    this.intensity = 0.28;
    this.objective = null;
    this.comboTimer = 0;
    this.combo = 0;
    this.stats = {
      kills: 0,
      headshots: 0,
      damageTaken: 0,
      score: 0,
      bestCombo: 0,
      experience: 0,
      objectives: 0,
    };
    this.objectiveVisual.visible = false;
    for (const fragment of this.fragments) fragment.visible = false;
    this.setAnomaly(null);
    const riftRandom=this.modeInfo.seed!==null?modeRandom(this.modeInfo.seed,'rift-events'):this.random;
    const worldEvents=!this.tutorial&&this.modeInfo.mode!=='daily'&&!!WORLD_EVENT_PROFILES[this.arena?.mapId];
    // Use the independent seeded event stream where the mode carries a seed;
    // daily challenge mechanics and earlier records remain unchanged.
    this.riftEvents.reset({mapConfig:(this.riftProfile||worldEvents)?this.arena?.mapConfig:null,
      combat:this.modeInfo.combat,random:riftRandom,worldEvents,weatherSeed:this.modeInfo.seed??0});
  }

  start() {
    this.running = true;
    this.phase = PHASES.RECON;
    this.phaseTime = 0;
    this.matchTime = 0;
    if(this.raidPlan){
      this.startRaid();
      this.pushHUD(true);
      return;
    }
    if(this.expeditionPlan){
      this.startExpedition();
      this.pushHUD(true);
      return;
    }
    if (!this.modeInfo.combat) {
      if (this.modeInfo.mode === 'trial' || this.customCourse) this.setTrialCheckpoint();
      else this.objective = { type: 'practice', title: 'СВОБОДНАЯ ТРЕНИРОВКА', detail: 'Перемещайтесь по арене без противников и ограничений времени', progress: 0, position: this.player.position.clone(), radius: 0 };
      this.objectiveVisual.visible = this.modeInfo.mode === 'trial' || this.customCourse;
      this.eventBus?.emit?.('director:phase', { phase: this.phase, label: this.modeInfo.title });
      this.eventBus?.emit?.('director:announcement', { title: this.modeInfo.title, detail: this.modeInfo.description, duration: 4 });
      this.pushHUD(true);
      return;
    }
    if (this.modeInfo.mode === 'survival') {
      this.setSurvivalWave(1);
      // Same initial encounters and subsequent ambient events as a normal run.
      this.enemySystem.spawn('trooper');
      this.enemySystem.spawn('trooper');
      this.pushHUD(true);
      return;
    }
    if (challengeModes.has(this.modeInfo.mode)) {
      this.beginChallengeRound();
      this.pushHUD(true);
      return;
    }
    this.setObjective({
      type: 'activate',
      title: 'АКТИВИРОВАТЬ ФАЗОВЫЙ УЗЕЛ',
      detail: 'Доберитесь до янтарного маркера и удерживайте E',
      duration: 1.4,
      position: this.getObjectivePoint(0),
    });
    this.enemySystem.spawn('trooper');
    this.enemySystem.spawn('trooper');
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: PHASE_LABELS[this.phase] });
    this.eventBus?.emit?.('director:announcement', { title: this.modeInfo.mode === 'daily' ? this.modeInfo.title : (this.riftProfile ? 'ВХОД // '+this.arena.mapConfig.name.toUpperCase() : 'ВХОД В НУЛЕВУЮ РЕШЁТКУ'), detail: this.modeInfo.scenarioId !== 'classic' ? this.modeInfo.scenarioName + ' // ' + this.modeInfo.scenarioDescription : 'Стабилизируйте узлы. Выживите. Эвакуируйтесь.', duration: 4 });
    this.playStoryLine('recon');
    this.pushHUD(true);
  }

  update(dt, input) {
    if (!this.running || this.phase === PHASES.COMPLETE || this.pendingUpgrade) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.matchTime += dt;
    this.phaseTime += dt;
    this.riftEvents.update(dt);
    if(this.chapter) this.updateStoryArchive(dt);
    if(this.raidPlan){this.updateRaid(dt,input);return;}
    if(this.expeditionPlan){this.updateExpedition(dt,input);return;}
    if (!this.modeInfo.combat) {
      if (this.modeInfo.mode === 'trial' || this.customCourse) this.updateTrialCheckpoint();
      if (this.running) {
        this.animateObjective(dt);
        this.refreshModeHUD(dt);
      }
      return;
    }
    if (this.modeInfo.mode === 'survival') {
      this.updateSurvival(dt);
      return;
    }
    if (challengeModes.has(this.modeInfo.mode)) { this.updateChallenge(dt,input); return; }
    if (this.matchTime >= this.maxDurationSeconds) {
      this.matchTime = this.maxDurationSeconds;
      this.end(false, 'Окно эвакуации закрыто');
      return;
    }
    this.comboTimer -= dt;
    if (this.comboTimer <= 0 && this.combo > 1) this.combo = 1;
    this.updateObjective(dt, input);
    this.updateShift(dt);
    this.updateSpawning(dt);
    this.animateObjective(dt);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.pushHUD();
      this.hudTimer = 0.08;
    }
    if ((this.player.health ?? 1) <= 0) this.end(false, this.player.lastDamageCause ?? 'Критическое повреждение');
  }

  refreshModeHUD(dt) {
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.pushHUD();
      this.hudTimer = 0.08;
    }
  }

  setTrialCheckpoint() {
    const index = this.checkpointsCompleted;
    this.setObjective({
      type: 'checkpoint', title: `КОНТРОЛЬНАЯ ТОЧКА ${index + 1}/${this.modeInfo.checkpointCount}`,
      detail: 'Доберитесь до голубого маркера на его уровне', duration: 1, radius: 3,
      position: this.getObjectivePoint(index),
    });
    this.objective.progress = index / this.modeInfo.checkpointCount;
  }

  updateTrialCheckpoint() {
    const objective = this.objective;
    if (!objective || objective.type !== 'checkpoint') return;
    // Existing objective points are on the arena's playable platforms. Check
    // both height and horizontal proximity to avoid activating a raised point below it.
    if (this.horizontalDistance(this.player.position, objective.position) <= objective.radius
      && Math.abs(this.player.position.y - objective.position.y) <= 2.4) this.advanceTrialCheckpoint();
  }

  advanceTrialCheckpoint() {
    if (!this.running || this.objective?.type !== 'checkpoint') return;
    this.checkpointsCompleted += 1;
    this.stats.objectives = this.checkpointsCompleted;
    if (this.checkpointsCompleted >= this.modeInfo.checkpointCount) {
      this.objective.progress = 1;
      this.pushHUD(true);
      this.end(true);
      return;
    }
    this.setTrialCheckpoint();
    this.eventBus?.emit?.('director:announcement', {
      title: `ТОЧКА ${this.checkpointsCompleted}/${this.modeInfo.checkpointCount}`,
      detail: 'Следующий маркер активен', duration: 1.8,
    });
    this.pushHUD(true);
  }

  setSurvivalWave(wave) {
    this.wave = wave;
    // Wave labels group the pre-existing phase pacing: after wave 3 the same
    // established final-stage ambient loop repeats without an extraction gate.
    this.phase = wave === 1 ? PHASES.RECON : wave === 2 ? PHASES.ESCALATION : PHASES.FINAL;
    this.phaseTime = 0;
    this.objective = {
      type: 'survival', title: `ВОЛНА ${wave} // ВЫЖИВАНИЕ`,
      detail: `Следующая волна через ${SURVIVAL_WAVE_SECONDS} с`, progress: 0, radius: 0,
      position: this.player.position.clone(), duration: SURVIVAL_WAVE_SECONDS,
    };
    this.objectiveVisual.visible = false;
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: this.objective.title });
    this.eventBus?.emit?.('director:announcement', { title: this.objective.title, detail: 'Цикл не ограничен временем. Продолжайте попытку.', duration: 2.4 });
  }

  updateSurvival(dt) {
    if ((this.player.health ?? 1) <= 0) { this.end(false, this.player.lastDamageCause ?? 'Попытка завершена'); return; }
    const wave = Math.floor(this.matchTime / SURVIVAL_WAVE_SECONDS) + 1;
    if (wave !== this.wave) this.setSurvivalWave(wave);
    const elapsed = this.matchTime % SURVIVAL_WAVE_SECONDS;
    this.objective.progress = elapsed / SURVIVAL_WAVE_SECONDS;
    this.objective.detail = `Следующая волна через ${Math.ceil(SURVIVAL_WAVE_SECONDS - elapsed)} с`;
    this.comboTimer -= dt;
    if (this.comboTimer <= 0 && this.combo > 1) this.combo = 1;
    this.updateShift(dt);
    this.updateSpawning(dt);
    this.refreshModeHUD(dt);
  }

  playStoryLine(phase) {
    const line = this.chapter?.dialogue?.[phase];
    if (!line || this.storyPlayed.has(phase)) return;
    this.storyPlayed.add(phase);
    this.storyTransmission = { ...line, chapterId: this.chapter.id, phase };
    this.eventBus?.emit?.('director:story', this.storyTransmission);
    this.eventBus?.emit?.('director:announcement', {
      title: this.chapter.title + ' // ' + line.speaker.toUpperCase(),
      detail: line.text, duration: 6,
    });
  }

  updateStoryArchive(dt) {
    if (!this.storyArchive || this.storyEvidenceFound) return;
    const archive=this.storyArchive;
    const managed=this.riftEvents.secrets?.some(s=>s.id===archive.id);
    // Existing RIFT secret rewards and visuals are authoritative. For the city
    // finale, use the same gated archive geometry even without a RIFT profile.
    if(managed){
      if(!this.riftEvents.discovered?.has(archive.id))return;
    }else{
      const p=this.player.position;
      const gate=Number.isInteger(archive.gateIndex)?this.arena?.shiftElements?.doors?.[archive.gateIndex]:null;
      const closed=Boolean(gate && gate.states?.[gate.state]?.position?.y>=this.arena.mapConfig.shifts.doors.closedY-.1);
      const close=this.horizontalDistance(p,archive.point);
      const vertical=Math.abs(p.y-archive.point.y-1);
      const target=archive.point.clone().add(new THREE.Vector3(0,.8,0));
      const available=!closed && close<=6 && vertical<2.8 && (this.arena?.hasLineOfSight?.(p,target)??true);
      this.storyArchiveVisual.visible=available;
      if(available){this.storyArchiveVisual.rotation.y+=dt*1.3;this.storyArchiveVisual.userData.halo.rotation.z+=dt*.7;}
      if(!available||close>=1.6||vertical>=1.8)return;
      if(this.riftProfile)this.applyRiftReward('secret');
      else {this.player.heal?.(18);this.player.addArmor?.(12);this.weaponSystem.addAmmo?.(24);this.stats.score+=350;}
    }
    this.storyEvidenceFound=true;
    this.storyArchiveVisual.visible=false;
    const record=this.chapter.archive;
    this.storyTransmission={speaker:'Архив',text:record.text,chapterId:this.chapter.id,phase:'archive-found'};
    this.eventBus?.emit?.('director:story',this.storyTransmission);
    this.eventBus?.emit?.('director:announcement',{title:record.title.toUpperCase(),detail:'Дополнительная запись восстановлена',duration:4.5});
    this.pushHUD(true);
  }

  getStoryGuardians() {
    return this.chapter?.guardians ?? [{type:this.riftProfile?.boss??'warden',point:2,scale:1}];
  }

  spawnStoryGuardian() {
    const guardians=this.getStoryGuardians();
    const guardian=guardians[this.storyGuardianIndex];
    if(!guardian)return false;
    const position=this.getObjectivePoint(guardian.point);
    const target=this.enemySystem.spawn(guardian.type,position,{healthScale:guardian.scale??1});
    this.storyGuardianId=target?.id??null;
    this.storyGuardianDefeated=false;
    this.storyGuardianRest=null;
    this.setObjective({
      type:'boss',title:guardians.length>1?`ПЕЧАТЬ ${this.storyGuardianIndex+1}/${guardians.length} // ${ENEMY_CONFIGS[guardian.type].name.toUpperCase()}`:
        'ЭЛИТНАЯ ЦЕЛЬ // '+ENEMY_CONFIGS[guardian.type].name.toUpperCase(),
      detail:guardians.length>1?'Снимите обе печати последовательно':'Победите хранителя, чтобы открыть эвакуацию',
      duration:1,radius:5,position,
    });
    this.eventBus?.emit?.('director:announcement',{title:this.objective.title,detail:'Элитная сигнатура // несколько фаз поведения',duration:4});
    if(!this.storyGuardianId){this.recordEligible=false;this.end(false,'Контур хранителя не ответил');return false;}
    return true;
  }

  updateStoryGuardian(dt) {
    const guardians=this.getStoryGuardians();
    if(!this.storyGuardianDefeated)return;
    if(this.storyGuardianRest===null){
      this.storyGuardiansCompleted+=1;
      if(this.storyGuardiansCompleted>=guardians.length){this.objective.progress=1;this.completeObjective();return;}
      this.storyGuardianRest=2.5;
      this.storyGuardianId=null;
      this.objective.progress=.5;
      this.objective.title='ПЕЧАТЬ СНЯТА // СИНХРОНИЗАЦИЯ';
      this.objective.detail='Следующая сигнатура через 3 с';
      this.player.heal?.(30);this.player.addArmor?.(25);this.weaponSystem.addAmmo?.(100);
      this.playStoryLine('guardian');
      this.pushHUD(true);
      return;
    }
    this.storyGuardianRest-=dt;
    this.objective.detail=`Следующая сигнатура через ${Math.max(0,Math.ceil(this.storyGuardianRest))} с`;
    if(this.storyGuardianRest<=0){this.storyGuardianIndex+=1;this.spawnStoryGuardian();this.pushHUD(true);}
  }

  beginChallengeRound() {
    this.wave = this.roundsCompleted + 1;
    this.phase = this.modeInfo.mode === 'boss-rush' ? PHASES.HUNT : PHASES.ESCALATION;
    this.phaseTime = 0;
    this.roundRest = 0;
    this.roundTargets.clear();
    const boss = this.modeInfo.mode === 'boss-rush';
    this.endlessRound=null;
    this.endlessOffers=[];
    if(!boss){
      const plan=createEndlessWave({seed:this.modeInfo.seed??0,mapId:this.modeInfo.mapId,wave:this.wave,contractId:this.endlessNextContract});
      this.setAnomaly(ANOMALIES.find(item=>item.id===plan.anomaly)??null);
      this.endlessRound={plan,startDamage:this.stats.damageTaken,startHeadshots:this.stats.headshots,signalHold:0,signalCaptured:false,bonusCompleted:false,settled:false};
      this.endlessNextContract=null;
    }
    this.roundQueue = boss ? [BOSS_SEQUENCE[this.roundsCompleted]] : [...this.endlessRound.plan.queue];
    this.roundTotal = this.roundQueue.length;
    this.objective = {
      type: 'challenge', title: boss ? `СТРАЖ ${this.wave}/${BOSS_SEQUENCE.length} // ${ENEMY_CONFIGS[this.roundQueue[0]].name.toUpperCase()}` : `НАТИСК // ВОЛНА ${this.wave} · ${this.endlessRound.plan.style.toUpperCase()}`,
      detail: 'Раунд начался', progress: 0, position: this.player.position.clone(), radius: 0, duration: 1,
    };
    this.objectiveVisual.visible = false;
    const bonus=this.endlessRound?.plan.bonus;
    if(bonus?.kind==='signal'){
      this.objective.position.copy(this.getObjectivePoint(bonus.pointIndex));
      this.objective.endlessSignalActive=true;
      this.objective.radius=3;
      this.objectiveVisual.position.copy(this.objective.position);
      this.objectiveVisual.userData.ring.material.color.set(0x67f5ff);
      this.objectiveVisual.userData.beam.material.color.set(0x67f5ff);
      this.objectiveVisual.userData.core.material.emissive.set(0x67f5ff);
      this.objectiveVisual.visible=true;
    }
    this.fillChallengeRound();
    if (!this.running) return;
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: this.objective.title });
    this.eventBus?.emit?.('director:announcement', { title: this.objective.title, detail: boss ? 'Победите стража, чтобы открыть следующий раунд.' : `Уничтожьте весь состав волны. ${this.currentAnomaly?.description??''} ${this.endlessBonusDescription()}`, duration: 3.5 });
  }

  fillChallengeRound() {
    // Limit live objects even in a long session. New targets enter as earlier
    // targets fall. Only the exact spawned target IDs count toward the round.
    while (this.roundQueue.length && this.roundTargets.size < ENDLESS_MAX_ALIVE
      && (this.enemySystem.activeCount ?? 0) < 8) {
      const type = this.roundQueue[0];
      const position = this.modeInfo.mode === 'boss-rush' ? this.getObjectivePoint(2) : null;
      const plan=this.endlessRound?.plan;
      const options=plan?{healthScale:type===plan.boss?plan.bossHealth:plan.ordinaryHealth}:{};
      const spawned = this.enemySystem.spawn(type, position, options);
      if (!spawned?.id || this.roundTargets.has(spawned.id)) { this.recordEligible = false; this.end(false, 'Не удалось создать противника'); return; }
      this.roundQueue.shift();
      this.roundTargets.add(spawned.id);
    }
  }

  endlessBonusDescription(){
    const round=this.endlessRound,bonus=round?.plan.bonus;
    if(!bonus)return '';
    const achieved=round.bonusCompleted;
    const suffix=achieved?' · выполнено':` · +${bonus.score} очк.`;
    switch(bonus.kind){
      case 'time':return `Бонус: время ${Math.max(0,Math.ceil(bonus.seconds-this.phaseTime))} с${this.phaseTime>bonus.seconds?' · срок вышел':suffix}`;
      case 'damage':return `Бонус: без урона${this.stats.damageTaken>round.startDamage?' · потерян':suffix}`;
      case 'precision':return `Бонус: точность ${Math.min(bonus.headshots,this.stats.headshots-round.startHeadshots)}/${bonus.headshots}${suffix}`;
      case 'signal':return `Бонус: сигнал ${round.signalCaptured?'1/1':'0/1 · узел E'}${suffix}`;
      default:return '';
    }
  }

  updateEndlessBonus(dt,input){
    const round=this.endlessRound,bonus=round?.plan.bonus;
    if(!bonus || round.settled)return;
    if(bonus.kind==='signal' && !round.signalCaptured){
      const inRange=this.horizontalDistance(this.player.position,this.objective.position)<=this.objective.radius && Math.abs(this.player.position.y-this.objective.position.y)<=2.6;
      const interacting=inRange&&Boolean(input?.isDown?.('interact'));
      round.signalHold=interacting?Math.min(bonus.seconds,round.signalHold+dt):Math.max(0,round.signalHold-dt*.42);
      this.eventBus?.emit?.('director:interact',inRange?{text:'УДЕРЖИВАЙТЕ E // СИГНАЛ НАТИСКА',active:interacting,progress:round.signalHold/bonus.seconds}:null);
      if(round.signalHold>=bonus.seconds){
        round.signalCaptured=true;
        this.objective.endlessSignalActive=false;
        this.objectiveVisual.visible=false;
        this.eventBus?.emit?.('director:interact',null);
        this.eventBus?.emit?.('director:announcement',{title:'СИГНАЛ ПОЛУЧЕН',detail:'Зачистите волну, чтобы начислить бонус.',duration:2});
      }
    }
    if(bonus.kind==='precision')round.bonusCompleted=this.stats.headshots-round.startHeadshots>=bonus.headshots;
    else if(bonus.kind==='signal')round.bonusCompleted=round.signalCaptured;
  }

  settleEndlessBonus(){
    const round=this.endlessRound,bonus=round?.plan.bonus;
    if(!round||round.settled)return;
    round.settled=true;
    if(bonus){
      if(bonus.kind==='time')round.bonusCompleted=this.phaseTime<=bonus.seconds;
      if(bonus.kind==='damage')round.bonusCompleted=this.stats.damageTaken===round.startDamage;
      if(round.bonusCompleted){
        this.endlessBonusCount++;
        this.endlessBonusScore+=bonus.score;
        this.stats.score+=bonus.score;
        this.eventBus?.emit?.('director:announcement',{title:'КОНТУР ВЫПОЛНЕН',detail:`+${bonus.score} бонусных очков`,duration:3});
      }
    }
    this.objective.endlessSignalActive=false;
    this.objectiveVisual.visible=false;
    this.setAnomaly(null);
    this.eventBus?.emit?.('director:interact',null);
  }

  offerEndlessContract(){
    const upgrades=this.upgradeSystem.rollChoices(3);
    this.endlessOffers=makeEndlessOffers(this.modeInfo.seed??0,this.modeInfo.mapId,this.wave+1,upgrades);
    this.pendingUpgrade=true;
    this.afterUpgrade=null;
    this.eventBus?.emit?.('director:upgrade-request',{title:'ПЕРЕДЫШКА // ВЫБОР КОНТУРА',options:this.endlessOffers});
  }

  updateChallenge(dt,input){
    if ((this.player.health ?? 1) <= 0) { this.end(false, this.player.lastDamageCause ?? 'Попытка завершена'); return; }
    this.comboTimer -= dt;
    if (this.comboTimer <= 0 && this.combo > 1) this.combo = 1;
    if (this.roundRest > 0) {
      this.roundRest = Math.max(0, this.roundRest - dt);
      if (this.roundRest <= 0) this.beginChallengeRound();
      else this.objective.detail = `Следующий раунд через ${Math.ceil(this.roundRest)} с`;
    } else {
      this.fillChallengeRound();
      if (!this.running) return;
      this.updateEndlessBonus(dt,input);
      this.animateObjective(dt);
      const outstanding = this.roundQueue.length + this.roundTargets.size;
      this.objective.progress = 1 - outstanding / this.roundTotal;
      this.objective.detail = [`Осталось целей: ${outstanding}/${this.roundTotal}`,this.endlessBonusDescription()].filter(Boolean).join(' · ');
      if (outstanding === 0) {
        this.settleEndlessBonus();
        this.roundsCompleted += 1;
        this.stats.objectives = this.roundsCompleted;
        this.stats.score += 300 + Math.min(this.wave, 20) * 50;
        if (this.modeInfo.mode === 'boss-rush' && this.roundsCompleted >= BOSS_SEQUENCE.length) {
          this.end(true); return;
        }
        this.player.heal?.(this.modeInfo.mode === 'boss-rush' ? 45 : 24);
        this.player.addArmor?.(24);
        const kit = this.weaponSystem.weaponOrder;
        const refill = this.modeInfo.mode === 'boss-rush' ? 100 : 55;
        if (Array.isArray(kit) && kit.length) {
          for (const id of kit) this.weaponSystem.addAmmo?.(refill, id);
        } else this.weaponSystem.addAmmo?.(refill);
        this.roundRest = REST_SECONDS;
        this.objective.title = 'ПЕРЕДЫШКА // РЕСУРСЫ ВОССТАНОВЛЕНЫ';
        this.objective.detail = `Следующий раунд через ${REST_SECONDS} с`;
        if(this.modeInfo.mode==='endless')this.offerEndlessContract();
        else this.requestUpgrade('НАГРАДА РАУНДА');
      }
    }
    this.refreshModeHUD(dt);
  }

  getExpeditionState(){
    if(!this.expeditionPlan)return null;
    return {
      seed:this.expeditionPlan.seed,stage:this.expeditionStage,branch:this.expeditionBranch?.id??null,
      completed:this.expeditionCompleted,total:this.expeditionBranch?.guardian?5:4,
      detail:this.objective?.detail??(this.expeditionStage==='complete'?'Маршрут завершён':''),
    };
  }

  expeditionAnnounce(title,detail){
    this.eventBus?.emit?.('director:phase',{phase:this.phase,label:title});
    this.eventBus?.emit?.('director:announcement',{title,detail,duration:4.5});
    this.eventBus?.emit?.('director:expedition',this.getExpeditionState());
    this.pushHUD(true);
  }

  startExpedition(){
    this.phase=PHASES.RECON;this.expeditionStage='survey';
    this.setObjective({type:'activate',title:'РАЗВЕДКА // СЧИТАТЬ УЗЕЛ',detail:'Доберитесь до янтарного узла и удерживайте E',duration:1.5,position:this.getObjectivePoint(this.expeditionPlan.surveyPoint)});
    this.enemySystem.spawn(this.expeditionPlan.roster[0]);
    this.enemySystem.spawn(this.expeditionPlan.roster[1]);
    this.expeditionAnnounce('ЭКСПЕДИЦИЯ // #'+this.expeditionPlan.seed,'Два маршрута, разные задачи. Сначала получите координаты развилки.');
  }

  setExpeditionMarker(visual,position,color){
    visual.visible=true;visual.position.copy(position);
    visual.userData.ring.material.color.set(color);
    visual.userData.beam.material.color.set(color);
    visual.userData.core.material.emissive.set(color);
  }

  beginExpeditionChoice(){
    this.phase=PHASES.ESCALATION;this.expeditionStage='route';
    const branches=this.expeditionPlan.branches.map(branch=>({...branch,position:this.getObjectivePoint(branch.entryPoint)}));
    this.objective={type:'route-choice',title:'РАЗВИЛКА // ВЫБРАТЬ ПУТЬ',detail:'Голубой: Архив • фиолетовый: Резонанс. Удерживайте E у выбранного маркера.',duration:1.2,radius:3,progress:0,position:branches[0].position.clone(),choices:branches};
    if(!this.expeditionChoiceVisual){this.expeditionChoiceVisual=makeObjectiveVisual();this.scene.add(this.expeditionChoiceVisual);}
    this.setExpeditionMarker(this.objectiveVisual,branches[0].position,0x67f5ff);
    this.setExpeditionMarker(this.expeditionChoiceVisual,branches[1].position,0xd66cff);
    this.expeditionChoice=null;
    this.expeditionAnnounce(this.objective.title,this.objective.detail);
  }

  updateExpeditionChoice(dt,input){
    const objective=this.objective;
    const player=this.player.position;
    const candidate=objective.choices.filter(branch=>this.horizontalDistance(player,branch.position)<=objective.radius&&Math.abs(player.y-branch.position.y)<=2.6)
      .sort((a,b)=>this.horizontalDistance(player,a.position)-this.horizontalDistance(player,b.position))[0];
    if(!candidate||!input.isDown?.('interact')){
      objective.progress=0;this.expeditionChoice=null;
      this.eventBus?.emit?.('director:interact',candidate?{text:'E // '+candidate.name,active:false,progress:0}:null);
      return;
    }
    if(this.expeditionChoice!==candidate.id){this.expeditionChoice=candidate.id;objective.progress=0;}
    objective.progress=Math.min(1,objective.progress+dt/objective.duration);
    this.eventBus?.emit?.('director:interact',{text:'ВЫБОР // '+candidate.name,active:true,progress:objective.progress});
    if(objective.progress<1)return;
    this.expeditionBranch=this.expeditionPlan.branches.find(branch=>branch.id===candidate.id);
    objective.position.copy(candidate.position); // reward pulse at the actual chosen marker
    this.completeObjective();
  }

  beginExpeditionTask(){
    this.expeditionStage='task';this.phase=PHASES.ESCALATION;
    const branch=this.expeditionBranch;
    if(branch.task==='collect'){
      this.beginCollectObjective(branch.points);
      this.objective.title='АРХИВ // СОБРАТЬ ТРИ СИГНАЛА';
    }else{
      this.setObjective({type:'hold',title:'РЕЗОНАНС // УДЕРЖАТЬ УЗЕЛ',detail:'Оставайтесь внутри зоны синхронизации',duration:this.difficulty==='easy'?16:this.difficulty==='hard'?25:20,radius:4.2,position:this.getObjectivePoint(branch.points[0])});
    }
    this.expeditionAnnounce(this.objective.title,branch.description);
  }

  beginExpeditionGuardian(){
    this.expeditionStage='guardian';this.phase=PHASES.HUNT;
    const branch=this.expeditionBranch;
    const position=this.getObjectivePoint(branch.guardianPoint);
    const enemy=this.enemySystem.spawn(branch.guardian,position);
    if(!enemy?.id){this.recordEligible=false;this.end(false,'Страж не появился');return;}
    this.expeditionGuardianId=enemy.id;this.expeditionGuardianDefeated=false;
    this.setObjective({type:'boss',title:'РЕЗОНАНС // '+(ENEMY_CONFIGS[branch.guardian]?.name??'СТРАЖ').toUpperCase(),detail:'Победите хранителя резонанса',duration:1,radius:5,position});
    this.expeditionAnnounce(this.objective.title,this.objective.detail);
  }

  beginExpeditionExtraction(){
    this.expeditionStage='extract';this.phase=PHASES.FINAL;
    const branch=this.expeditionBranch;
    const scale=this.difficulty==='easy'?.8:this.difficulty==='hard'?1.25:1;
    this.setObjective({type:'extract',title:'ЭКСПЕДИЦИЯ // ЭВАКУАЦИЯ',detail:'Удерживайте открытый канал в зоне выхода',duration:branch.extractSeconds*scale,radius:4.5,position:this.getObjectivePoint(branch.extractionPoint)});
    this.expeditionAnnounce(this.objective.title,'Маршрут '+branch.name+' подтверждён. Выход открыт.');
  }

  advanceExpedition(){
    this.expeditionCompleted+=1;
    if(this.expeditionChoiceVisual)this.expeditionChoiceVisual.visible=false;
    switch(this.expeditionStage){
      case 'survey': this.beginExpeditionChoice();break;
      case 'route': this.beginExpeditionTask();break;
      case 'task':
        this.requestUpgrade('РЕСУРС ЭКСПЕДИЦИИ',()=>this.expeditionBranch?.guardian?this.beginExpeditionGuardian():this.beginExpeditionExtraction());
        break;
      case 'guardian': this.beginExpeditionExtraction();break;
      case 'extract':
        this.expeditionStage='complete';
        this.stats.score+=this.expeditionBranch.reward;
        this.end(true);break;
    }
  }

  updateExpedition(dt,input){
    if((this.player.health??1)<=0){this.end(false,this.player.lastDamageCause??'Критическое повреждение');return;}
    if(this.matchTime>=this.maxDurationSeconds){this.matchTime=this.maxDurationSeconds;this.end(false,'Время экспедиции истекло');return;}
    this.comboTimer-=dt;
    if(this.comboTimer<=0&&this.combo>1)this.combo=1;
    if(this.expeditionStage==='route')this.updateExpeditionChoice(dt,input);
    else if(this.expeditionStage==='guardian'){
      if(this.expeditionGuardianDefeated){this.objective.progress=1;this.completeObjective();}
    }else this.updateObjective(dt,input);
    if(!this.running||this.pendingUpgrade)return;
    // Dedicated seeded encounter loop. No dependence on normal time gates.
    const cap=this.expeditionStage==='survey'?4:this.expeditionStage==='route'?4:this.expeditionStage==='guardian'?5:7;
    const pressure=this.expeditionPlan.pressure;
    this.spawnTimer-=dt;
    if(this.spawnTimer<=0&&(this.enemySystem.activeCount??0)<cap){
      const roster=this.expeditionPlan.roster;
      const type=roster[Math.floor(this.random()*roster.length)];
      this.enemySystem.spawn(type);
      this.spawnTimer=(this.expeditionStage==='survey'?5.8:4.2)-pressure*.35+this.random()*.8;
    }
    this.animateObjective(dt);
    if(this.expeditionChoiceVisual?.visible){
      const art=this.expeditionChoiceVisual.userData;
      art.ring.rotation.z-=dt*.38;art.core.rotation.y+=dt*1.1;
    }
    this.refreshModeHUD(dt);
  }

  clearRaidMarkers(){
    for(const marker of this.raidMarkers??[]){
      this.scene.remove(marker.visual);
      marker.visual.traverse(object=>{object.geometry?.dispose?.();object.material?.dispose?.();});
    }
    this.raidMarkers=[];
  }

  getRaidState(){
    if(!this.raidPlan)return null;
    return {
      seed:this.raidPlan.seed,stage:this.raidStage,carried:this.raidCarried,banked:this.raidBanked,
      required:this.raidPlan.required,requiredCaches:this.raidPlan.requiredCaches,
      cachesCollected:this.raidCacheIds.length,cachesTotal:this.raidPlan.caches.length,
      cacheIds:[...this.raidCacheIds],artifactIds:[...this.raidArtifactIds],transmissions:this.raidTransmissions.map(item=>({...item})),
      exitsOpen:this.raidCanExtract(),extracted:this.raidExtracted,exitId:this.raidExitId,
      detail:this.objective?.detail??'',debrief:this.raidDebrief,
    };
  }

  raidCanExtract(){
    return Boolean(this.raidPlan&&this.raidCarried>=this.raidPlan.required&&this.raidCacheIds.length>=this.raidPlan.requiredCaches);
  }

  startRaid(){
    this.phase=PHASES.RECON;this.raidStage='search';
    const types=[['cache',this.raidPlan.caches,0x61ffc5],['artifact',this.raidPlan.artifacts,0xc0adff],['exit',this.raidPlan.exits,0xff963f]];
    for(const [type,points,color] of types){
      for(const point of points){
        const position=new THREE.Vector3(...point.position);
        const visual=makeObjectiveVisual();
        // Small localized caches, taller extraction beacons are visually distinct.
        const scale=type==='cache'?.60:type==='artifact'?.45:1.04;
        visual.scale.set(scale,type==='exit'?1.25:scale,scale);
        this.setExpeditionMarker(visual,position,color);
        const active=type==='cache';
        visual.visible=active;
        this.scene.add(visual);
        this.raidMarkers.push({...point,type,position,visual,active,visible:active,discovered:active,collected:false});
      }
    }
    this.enemySystem.spawn(this.raidPlan.roster[0]);
    this.enemySystem.spawn(this.raidPlan.roster[1]);
    this.objective={type:'raid',title:'ВЫЛАЗКА // НАЙТИ ТАЙНИКИ',detail:'Ресурсы 0/'+this.raidPlan.required+' • тайники 0/'+this.raidPlan.requiredCaches,progress:0,radius:3,position:this.player.position.clone()};
    this.raidAnnounce('ВЫЛАЗКА // #'+this.raidPlan.seed,'Зелёные тайники, фиолетовые записи вблизи, янтарные выходы после загрузки. Удерживайте E.');
  }

  raidAnnounce(title,detail){
    this.eventBus?.emit?.('director:announcement',{title,detail,duration:4.2});
    this.eventBus?.emit?.('director:raid',this.getRaidState());
    this.pushHUD(true);
  }

  raidReachable(marker,maxDistance){
    const player=this.player.position;
    if(this.horizontalDistance(player,marker.position)>maxDistance||Math.abs(player.y-marker.position.y)>2.7)return false;
    const target=marker.position.clone();target.y+=.8;
    return this.arena?.hasLineOfSight?.(player,target)??true;
  }

  updateRaidMarkers(dt){
    const exits=this.raidCanExtract();
    let firstReveal=null;
    for(const marker of this.raidMarkers){
      if(marker.type==='artifact'&&!marker.discovered&&!marker.collected&&this.raidReachable(marker,14)){
        marker.discovered=true;firstReveal??=marker;
      }
      marker.active=!marker.collected&&(marker.type==='cache'||marker.type==='artifact'&&marker.discovered||marker.type==='exit'&&exits);
      marker.visible=marker.active;
      marker.visual.visible=marker.visible;
      if(marker.visible){
        const art=marker.visual.userData;
        art.ring.rotation.z+=dt*.32;art.core.rotation.y+=dt*.9;
      }
    }
    if(firstReveal)this.raidAnnounce('СИГНАТУРА АРХИВА','Поблизости: '+firstReveal.name);
  }

  refreshRaidObjective(){
    const open=this.raidCanExtract();
    const counts='Ресурсы '+this.raidCarried+'/'+this.raidPlan.required+' • тайники '+this.raidCacheIds.length+'/'+this.raidPlan.requiredCaches;
    this.objective.title=open?'ВЫЛАЗКА // ВЫХОДЫ ОТКРЫТЫ':'ВЫЛАЗКА // НАЙТИ ТАЙНИКИ';
    this.objective.detail=counts+(open?' • можно эвакуироваться или искать дальше':' • держитесь у зелёного маркера и E');
    this.objective.progress=Math.min(1,this.raidCarried/this.raidPlan.required,this.raidCacheIds.length/this.raidPlan.requiredCaches);
    const nearest=this.raidMarkers.filter(marker=>marker.active&&(marker.type==='cache'||marker.type==='exit')).sort((a,b)=>this.player.position.distanceToSquared(a.position)-this.player.position.distanceToSquared(b.position))[0];
    if(nearest)this.objective.position.copy(nearest.position);
  }

  collectRaidMarker(marker){
    if(marker.collected||!marker.active)return;
    const previouslyOpen=this.raidCanExtract();
    marker.collected=true;marker.active=false;marker.visible=false;marker.visual.visible=false;
    if(marker.type==='cache'){
      this.raidCarried+=marker.value;
      this.raidCacheIds.push(marker.id);
      this.stats.score+=marker.value*100;
      this.stats.objectives+=1;
      this.player.heal?.(7);this.weaponSystem.addAmmo?.(12);
      this.effects.spawnShiftPulse(marker.position,3.8);
      this.audio?.playUI?.('pickup');
      this.raidAnnounce('ТАЙНИК // '+marker.name,'+'+marker.value+' ресурса • переносится до эвакуации');
      if(!previouslyOpen&&this.raidCanExtract()){
        this.raidStage='exits-open';this.phase=PHASES.FINAL;
        this.updateRaidMarkers(0);
        this.raidAnnounce('ЭВАКУАЦИЯ ДОСТУПНА','Оба выхода открыты. Выйдите сейчас или исследуйте остальные районы.');
      }
    }else if(marker.type==='artifact'){
      this.raidArtifactIds.push(marker.id);
      const transmission={id:marker.id,name:marker.name,...marker.transmission};
      this.raidTransmissions.push(transmission);
      this.stats.score+=220;
      this.stats.objectives+=1;
      this.storyTransmission={...marker.transmission,chapterId:null,phase:'raid'};
      this.eventBus?.emit?.('director:story',this.storyTransmission);
      this.raidAnnounce(marker.name+' // '+marker.transmission.speaker,marker.transmission.text);
    }
    this.refreshRaidObjective();
  }

  extractRaid(marker){
    if(!marker.active||marker.type!=='exit'||!this.raidCanExtract())return;
    this.raidExtracted=true;this.raidBanked=this.raidCarried;this.raidExitId=marker.id;this.raidStage='complete';
    this.raidDebrief=this.raidCacheIds.length===this.raidPlan.caches.length
      ? 'Весь ресурсный маршрут закрыт. Городские тайники освобождены, груз доставлен.'
      : this.raidArtifactIds.length>0
        ? 'Груз и записи доставлены. Архив восстановит ещё одну часть истории города.'
        : 'Груз доставлен. Чистая эвакуация; оставшиеся тайники можно исследовать в новой вылазке.';
    this.stats.score+=this.raidBanked*150;this.stats.objectives+=1;
    this.objective.detail=this.raidDebrief;
    this.raidAnnounce('ГРУЗ ДОСТАВЛЕН',this.raidDebrief);
    this.end(true);
  }

  updateRaid(dt,input){
    if((this.player.health??1)<=0){this.end(false,this.player.lastDamageCause??'Груз потерян');return;}
    if(this.matchTime>=this.maxDurationSeconds){this.matchTime=this.maxDurationSeconds;this.end(false,'Окно вылазки закрыто');return;}
    this.comboTimer-=dt;
    if(this.comboTimer<=0&&this.combo>1)this.combo=1;
    this.updateRaidMarkers(dt);
    this.refreshRaidObjective();
    const candidate=this.raidMarkers.filter(marker=>marker.active&&this.raidReachable(marker,marker.type==='exit'?3.5:2.7))
      .sort((a,b)=>this.player.position.distanceToSquared(a.position)-this.player.position.distanceToSquared(b.position))[0];
    const held=candidate&&input.isDown?.('interact');
    if(!held){
      this.raidInteraction=null;
      this.raidStage=this.raidCanExtract()?'exits-open':'search';
      this.eventBus?.emit?.('director:interact',candidate?{text:'E // '+candidate.name,active:false,progress:0}:null);
    }else{
      const duration=candidate.type==='exit'?(this.difficulty==='hard'?5:this.difficulty==='easy'?3:4):1.15;
      if(this.raidInteraction?.id!==candidate.id)this.raidInteraction={id:candidate.id,progress:0};
      this.raidInteraction.progress=Math.min(1,this.raidInteraction.progress+dt/duration);
      if(candidate.type==='exit')this.raidStage='extracting';
      this.eventBus?.emit?.('director:interact',{text:(candidate.type==='exit'?'ЭВАКУАЦИЯ // ':'ИЗВЛЕЧЕНИЕ // ')+candidate.name,active:true,progress:this.raidInteraction.progress});
      if(this.raidInteraction.progress>=1){
        this.raidInteraction=null;
        if(candidate.type==='exit'){this.extractRaid(candidate);return;}
        this.collectRaidMarker(candidate);
      }
    }
    if(!this.running)return;
    // Pressure gradually increases with the carried cache count, but never
    // creates an unbounded wave or forces a particular extraction route.
    const cap=Math.min(8,3+this.raidCacheIds.length);
    this.spawnTimer-=dt;
    if(this.spawnTimer<=0&&(this.enemySystem.activeCount??0)<cap){
      const roster=this.raidPlan.roster;
      const type=roster[Math.floor(this.random()*roster.length)];
      this.enemySystem.spawn(type);
      this.spawnTimer=Math.max(2.4,6.1-this.raidCacheIds.length*.35-this.raidPlan.pressure*.25)+this.random()*.8;
    }
    this.refreshModeHUD(dt);
  }

  getModeMetadata() {
    return {...modeMetadata(this.modeInfo, {
      checkpointsCompleted: this.checkpointsCompleted, wave: this.wave, roundsCompleted: this.roundsCompleted, recordEligible: this.recordEligible,
    }),...(this.modeInfo.mode==='endless'?{endlessSeed:this.modeInfo.seed,endlessBonusCount:this.endlessBonusCount,endlessBonusScore:this.endlessBonusScore,endlessStyle:this.endlessRound?.plan.style??null,endlessContract:this.endlessRound?.plan.contractName??null}:{}),...(this.expeditionPlan?{expedition:this.getExpeditionState(),expeditionBranch:this.expeditionBranch?.id??null,expeditionCompleted:this.expeditionCompleted}:{} ),
    ...(this.chapter?{storyEvidence:this.storyEvidenceFound,storyGuardiansCompleted:this.storyGuardiansCompleted,storyGuardiansTotal:this.getStoryGuardians().length}:{}),
    ...(this.raidPlan?{raid:this.getRaidState(),raidCarried:this.raidCarried,raidBanked:this.raidBanked,raidCacheIds:[...this.raidCacheIds],raidArtifactIds:[...this.raidArtifactIds],raidExtracted:this.raidExtracted,raidExitId:this.raidExitId,raidCachesCollected:this.raidCacheIds.length,raidRequired:this.raidPlan.required,raidRequiredCaches:this.raidPlan.requiredCaches}:{} )};
  }

  getPhaseLabel() {
    if (this.phase === PHASES.COMPLETE) return PHASE_LABELS[this.phase];
    if(this.raidPlan)return this.objective?.title??this.modeInfo.title;
    if(this.expeditionPlan)return this.objective?.title??this.modeInfo.title;
    if (challengeModes.has(this.modeInfo.mode)) return this.objective?.title ?? this.modeInfo.title;
    if (this.modeInfo.mode === 'survival') return `ВОЛНА ${this.wave} // ВЫЖИВАНИЕ`;
    return this.modeInfo.combat ? PHASE_LABELS[this.phase] : this.modeInfo.title;
  }

  updateObjective(dt, input) {
    if (!this.objective) return;
    const objective = this.objective;
    if (objective.type === 'activate') {
      const inRange = this.horizontalDistance(this.player.position, objective.position) <= 2.9
        && Math.abs(this.player.position.y - objective.position.y) <= 2.6;
      const interacting = inRange && Boolean(input.isDown?.('interact'));
      if (interacting) objective.progress = Math.min(1, objective.progress + dt / objective.duration);
      else objective.progress = Math.max(0, objective.progress - dt * 0.42);
      this.eventBus?.emit?.('director:interact', inRange ? { text: 'УДЕРЖИВАЙТЕ E // СТАБИЛИЗАЦИЯ', active: interacting, progress: objective.progress } : null);
      if (objective.progress >= 1) this.completeObjective();
    } else if (objective.type === 'survive') {
      const remaining = Math.max(0, objective.gateTime - this.matchTime);
      const elapsed = Math.max(0, this.matchTime - objective.startedAt);
      objective.progress = THREE.MathUtils.clamp(elapsed / objective.duration, 0, 1);
      objective.detail = `${objective.countdown}: ${Math.ceil(remaining)} с`;
      if (remaining <= 0) this.executeTransition(objective.nextPhase);
    } else if (objective.type === 'hold') {
      const inside = this.horizontalDistance(this.player.position, objective.position) <= objective.radius
        && Math.abs(this.player.position.y - objective.position.y) <= 3;
      objective.progress = THREE.MathUtils.clamp(objective.progress + dt * (inside ? 1 / objective.duration : -0.18 / objective.duration), 0, 1);
      this.eventBus?.emit?.('director:interact', inside ? { text: 'СИНХРОНИЗАЦИЯ ЗОНЫ', active: true, progress: objective.progress } : { text: 'ВЕРНИТЕСЬ В ЗОНУ', active: false, progress: objective.progress });
      if (objective.progress >= 1) this.completeObjective();
    } else if (objective.type === 'collect') {
      let collected = 0;
      this.fragments.forEach((fragment, index) => {
        if (!fragment.visible) {
          collected += 1;
          return;
        }
        fragment.rotation.y += dt * 1.4;
        fragment.userData.halo.rotation.z += dt * 0.8;
        fragment.position.y = fragment.userData.baseY + Math.sin(this.matchTime * 3 + index) * 0.12;
        if (fragment.position.distanceToSquared(this.player.position) < 2.1) {
          fragment.visible = false;
          collected += 1;
          this.audio?.playUI?.('pickup', { pitch: 1.1 + index * 0.09 });
          this.effects.spawnShiftPulse(fragment.position, 2.4);
          this.eventBus?.emit?.('director:announcement', { title: `ОСКОЛОК ${collected}/3`, detail: 'Фазовая сигнатура сохранена', duration: 1.6 });
        }
      });
      objective.progress = collected / this.fragments.length;
      objective.detail = `Собрано осколков: ${collected}/${this.fragments.length}`;
      if (collected >= this.fragments.length) this.completeObjective();
    } else if (objective.type === 'boss') {
      if(this.chapter){this.updateStoryGuardian(dt);return;}
      objective.progress = this.enemySystem.eliteAlive ? objective.progress : 1;
      if (objective.progress >= 1) this.completeObjective();
    } else if (objective.type === 'extract') {
      const inside = this.horizontalDistance(this.player.position, objective.position) <= objective.radius
        && Math.abs(this.player.position.y - objective.position.y) <= 3;
      objective.progress = THREE.MathUtils.clamp(objective.progress + dt * (inside ? 1 / objective.duration : -0.12 / objective.duration), 0, 1);
      objective.detail = inside ? `Канал эвакуации: ${Math.round(objective.progress * 100)}%` : 'Вернитесь в канал эвакуации';
      this.eventBus?.emit?.('director:interact', inside ? { text: 'ЭВАКУАЦИОННЫЙ КАНАЛ АКТИВЕН', active: true, progress: objective.progress } : { text: 'КАНАЛ ПРЕРВАН', active: false, progress: objective.progress });
      if (objective.progress >= 1) this.completeObjective();
    }
  }

  completeObjective() {
    const completed = this.objective;
    if (!completed || completed.type === 'survive') return;
    this.stats.objectives += 1;
    this.momentumSystem?.recordAction?.('challengeComplete', {
      objective: completed.type,
      phase: this.phase,
    });
    const momentum = this.getMomentumState();
    const reward = this.phase === PHASES.RECON ? 400 : this.phase === PHASES.FINAL ? 1800 : 750;
    const scoreReward = Math.round(reward * momentum.scoreMultiplier);
    const experienceReward = this.modeInfo.campaignProgress ? Math.round(reward * 0.16 * momentum.xpMultiplier) : 0;
    this.stats.score += scoreReward;
    this.stats.experience += experienceReward;
    this.player.heal?.(this.phase === PHASES.RECON ? 18 : 10);
    this.weaponSystem.addAmmo?.(this.phase === PHASES.RECON ? 35 : 22);
    this.audio?.playUI?.('objective');
    this.effects.spawnShiftPulse(completed.position, 6);
    this.eventBus?.emit?.('director:objective-complete', {
      objective: completed,
      reward,
      scoreReward,
      experienceReward,
    });
    this.eventBus?.emit?.('director:announcement', { title: 'ЗАДАЧА ВЫПОЛНЕНА', detail: `+${scoreReward} // ресурсный импульс`, duration: 2.4 });
    this.objectiveVisual.visible = false;
    this.objective = null;
    this.eventBus?.emit?.('director:interact', null);

    if(this.expeditionPlan){this.advanceExpedition();return;}
    if (this.phase === PHASES.RECON) {
      this.requestUpgrade('ПЕРВАЯ АДАПТАЦИЯ', () => this.scheduleTransition(PHASES.ESCALATION));
    } else if (this.phase === PHASES.ESCALATION) {
      this.scheduleTransition(PHASES.SHIFT);
    } else if (this.phase === PHASES.HUNT) {
      this.scheduleTransition(PHASES.FINAL);
    } else if (this.phase === PHASES.FINAL) {
      this.end(true);
    }
  }

  getPhaseStart(phase) {
    const ids = PHASE_CONFIG_IDS[phase] ?? [phase];
    const configured = this.runConfig.phases?.find((entry) => ids.includes(entry.id));
    if (Number.isFinite(configured?.start)) return Math.max(0, configured.start * (this.riftProfile ? .94 : 1));
    const fallback = GAME_CONFIG.run.phases.find((entry) => ids.includes(entry.id));
    return Number.isFinite(fallback?.start) ? Math.max(0, fallback.start) : 0;
  }

  scheduleTransition(nextPhase) {
    if (!this.running) return false;
    const gateTime = this.getPhaseStart(nextPhase);
    if (this.matchTime >= gateTime) return this.executeTransition(nextPhase);
    this.beginInterlude(nextPhase, gateTime);
    return false;
  }

  beginInterlude(nextPhase, gateTime) {
    const copy = INTERLUDE_COPY[nextPhase] ?? {
      title: 'ВЫЖИТЬ // СИНХРОНИЗАЦИЯ',
      countdown: 'Следующая фаза через',
    };
    const remaining = Math.max(0, gateTime - this.matchTime);
    this.pendingTransition = nextPhase;
    this.objective = {
      type: 'survive',
      title: copy.title,
      detail: `${copy.countdown}: ${Math.ceil(remaining)} с`,
      countdown: copy.countdown,
      progress: 0,
      position: this.player.position?.clone?.() ?? new THREE.Vector3(),
      radius: 0,
      duration: Math.max(remaining, 0.001),
      startedAt: this.matchTime,
      gateTime,
      nextPhase,
    };
    this.objectiveVisual.visible = false;
    this.eventBus?.emit?.('director:interact', null);
    this.eventBus?.emit?.('director:announcement', {
      title: copy.title,
      detail: this.objective.detail,
      duration: 2.2,
    });
    this.pushHUD(true);
  }

  executeTransition(nextPhase) {
    if (!this.running) return false;
    this.pendingTransition = null;
    this.objective = null;
    this.objectiveVisual.visible = false;
    this.eventBus?.emit?.('director:interact', null);

    if (nextPhase === PHASES.ESCALATION) this.beginEscalation();
    else if (nextPhase === PHASES.SHIFT) this.beginRequiredShift();
    else if (nextPhase === PHASES.HUNT) this.beginHunt();
    else if (nextPhase === PHASES.FINAL) this.beginFinal();
    else return false;
    this.playStoryLine(nextPhase);
    return true;
  }

  beginEscalation() {
    this.phase = PHASES.ESCALATION;
    this.phaseTime = 0;
    const escalation=this.scenario.escalation ?? this.riftProfile?.escalation;
    const collect = escalation === 'collect' || (escalation !== 'hold' && this.random() < 0.5);
    if (collect) this.beginCollectObjective(this.chapter?.id==='breach'?[1,4,5]:undefined);
    else this.setObjective({
      type: 'hold',
      title: 'УДЕРЖИВАТЬ РЕЗОНАТОР',
      detail: 'Стабилизируйте зону под давлением противника',
      duration: this.difficulty === 'easy' ? 24 : this.difficulty === 'hard' ? 34 : 29,
      radius: 4.2,
      position: this.getObjectivePoint(1),
    });
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: PHASE_LABELS[this.phase] });
  }

  beginRequiredShift() {
    this.phase = PHASES.SHIFT;
    this.phaseTime = 0;
    this.scheduleNextAmbientShift();
    if (this.shift) this.shift.required = true;
    else this.beginRealityShift(true);
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: PHASE_LABELS[this.phase] });
  }

  beginFinal() {
    this.phase = PHASES.FINAL;
    this.phaseTime = 0;
    this.scheduleNextAmbientShift();
    this.setObjective({
      type: 'extract',
      title: this.chapter?.id==='breach'?'ЗАКРЫТЬ РЕЗЕРВНЫЙ РАЗЛОМ':'УДЕРЖИВАТЬ КАНАЛ ЭВАКУАЦИИ',
      detail: this.chapter?.id==='breach'?'Доставьте код к транспортному узлу и сохраняйте канал':'Доберитесь до выхода и удерживайте позицию',
      duration: this.difficulty === 'easy' ? 24 : this.difficulty === 'hard' ? 38 : 31,
      radius: 4.5,
      position: this.getObjectivePoint(3),
    });
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: PHASE_LABELS[this.phase] });
    this.eventBus?.emit?.('director:announcement', { title: 'ЭВАКУАЦИЯ ДОСТУПНА', detail: 'Оранжевый сектор // финальная синхронизация', duration: 3.2 });
  }

  beginCollectObjective(indices = [1,2,4]) {
    const points = indices.map(index=>this.getObjectivePoint(index));
    points.forEach((point, index) => {
      const fragment = this.fragments[index];
      fragment.position.copy(point).add(new THREE.Vector3(0, 0.8, 0));
      fragment.userData.baseY = fragment.position.y;
      fragment.visible = true;
    });
    this.objective = {
      type: 'collect',
      title: 'СОБРАТЬ ФАЗОВЫЕ ОСКОЛКИ',
      detail: 'Собрано осколков: 0/3',
      progress: 0,
      position: points[0].clone(),
      radius: 2,
      duration: 1,
    };
    this.objectiveVisual.visible = false;
  }

  setObjective({ type, title, detail, duration, radius = 3, position }) {
    this.objective = { type, title, detail, duration, radius, position: position.clone(), progress: 0 };
    this.objectiveVisual.position.copy(position);
    this.objectiveVisual.visible = true;
    const color = type === 'checkpoint' ? 0x67f5ff : type === 'extract' ? 0xff7a43 : type === 'boss' ? 0xd66cff : 0xffc857;
    this.objectiveVisual.userData.ring.material.color.set(color);
    this.objectiveVisual.userData.beam.material.color.set(color);
    this.objectiveVisual.userData.core.material.emissive.set(color);
  }

  beginRealityShift(required = false) {
    if (!this.modeInfo.combat || this.shift || this.pendingUpgrade) return;
    const candidates = ANOMALIES.filter((anomaly) => anomaly.id !== this.currentAnomaly?.id);
    const preferred = required ? (SCENARIO_CONFIGS[this.modeInfo.scenarioId]?.requiredAnomaly ?? this.riftProfile?.requiredAnomaly) : this.riftProfile && !this.riftVaultOpened ? 'supply' : null;
    const anomaly = candidates.find((candidate) => candidate.id === preferred) ?? candidates[Math.floor(this.random() * candidates.length)];
    this.shift = { stage: 'warning', remaining: 5, anomaly, required };
    this.arena?.beginShift?.(anomaly.id);
    this.audio?.playEnvironment?.('shiftWarning');
    this.eventBus?.emit?.('director:shift-warning', { title: 'СДВИГ РЕАЛЬНОСТИ', detail: anomaly.name, seconds: 5, anomaly });
  }

  scheduleNextAmbientShift(anchor = this.matchTime) {
    const from = Number.isFinite(anchor) ? Math.max(0, anchor) : 0;
    this.nextAmbientShift = from + (this.riftProfile?55:AMBIENT_SHIFT_DELAY) + this.random() * AMBIENT_SHIFT_JITTER;
    return this.nextAmbientShift;
  }

  updateShift(dt) {
    if (!this.shift) {
      if ([PHASES.SHIFT, PHASES.HUNT].includes(this.phase)) {
        if (this.matchTime >= this.nextAmbientShift) this.scheduleNextAmbientShift();
        return;
      }
      if (this.matchTime >= this.nextAmbientShift) {
        const requiredGate = this.getPhaseStart(PHASES.SHIFT);
        const gateBuffer = Number.isFinite(this.runConfig.ambientShiftGateBufferSeconds)
          ? this.runConfig.ambientShiftGateBufferSeconds
          : 15;
        if (this.pendingTransition === PHASES.SHIFT && requiredGate - this.matchTime <= gateBuffer) return;
        this.scheduleNextAmbientShift();
        this.beginRealityShift(false);
      }
      return;
    }
    this.shift.remaining -= dt;
    if (this.shift.stage === 'warning' && this.shift.remaining <= 0) {
      const { anomaly, required } = this.shift;
      const applied = this.arena?.applyShift?.(anomaly.id, this.player.position);
      if (applied === false) {
        this.shift.remaining = 2;
        this.audio?.playEnvironment?.('shiftWarning');
        this.eventBus?.emit?.('director:shift-warning', {
          title: 'НЕБЕЗОПАСНАЯ ПОЗИЦИЯ',
          detail: 'Покиньте подсвеченную геометрию — Сдвиг задержан',
          seconds: 2,
          anomaly,
        });
        return;
      }
      this.shift.stage = 'transition';
      this.shift.remaining = 1.25;
      this.effects.spawnShiftPulse(new THREE.Vector3(0, 0.1, 0), 38);
      this.audio?.playEnvironment?.('shift');
      this.setAnomaly(anomaly);
      this.shiftCount += 1;
      this.eventBus?.emit?.('director:shift-applied', { anomaly, count: this.shiftCount });
      if (anomaly.id === 'supply') {
        this.riftVaultOpened=true;
        const supply = this.getObjectivePoint(4);
        this.enemySystem.spawnPickup?.(supply, true);
        this.enemySystem.spawnPickup?.(supply.clone().add(new THREE.Vector3(1, 0, 1)), true);
      }
      this.shift.required = required;
    } else if (this.shift.stage === 'transition' && this.shift.remaining <= 0) {
      const required = this.shift.required;
      this.shift = null;
      this.requestUpgrade('АДАПТАЦИЯ К СДВИГУ', () => {
        if (required && this.phase === PHASES.SHIFT) this.scheduleTransition(PHASES.HUNT);
      });
    }
  }

  setAnomaly(anomaly) {
    this.currentAnomaly = anomaly;
    this.applyAnomalyMovement();
    if (this.weaponSystem?.modifiers) {
      this.weaponSystem.modifiers.railAnomalyMultiplier = anomaly?.railDamage ?? 1;
    }
  }

  applyAnomalyMovement() {
    const anomaly=this.currentAnomaly,rift=this.riftModifier;
    this.player.setAnomaly?.(anomaly||rift?{
      id:anomaly?.id??'rift-event',
      gravityScale:Math.max(.4,(anomaly?.gravityScale??1)*(rift?.gravityScale??1)),
      speedScale:Math.min(1.38,(anomaly?.speedScale??1)*(rift?.speedScale??1)),
      dashScale:Math.max(.5,(anomaly?.dashScale??1)*(rift?.dashScale??1)),
    }:null);
  }

  getWorldEventTargets(position){
    if(!position?.isVector3||!this.arena?.getSurfaceHeight||!this.arena?.hasLineOfSight)return [];
    const map=this.arena.mapConfig;
    const unsafe=[...(map.hazards?.zones??[]),...(map.explosives??[]),...(map.traversal?.launchPads??[]),...(map.traversal?.launchPads??[]).map(p=>p.landingTarget).filter(Boolean),...(map.traversal?.speedBoosters??[])];
    const main=this.objective?.position;
    const candidates=(this.arena.waypoints??[]).map(w=>w.position).filter(p=>{
      if(!p?.isVector3||Math.abs(p.y-position.y)>1.4)return false;
      const distance=p.distanceTo(position);
      if(distance<8||distance>30||main?.isVector3&&main.distanceTo(p)<6)return false;
      return unsafe.every(h=>{
        const q=h.position??h.center;
        if(!Array.isArray(q)||q.length<3)return true;
        const radius=Math.max(2,Number(h.radius)||2,Array.isArray(h.size)?Math.max(...h.size.map(Number))/2:0);
        return Math.abs(p.y-q[1])>3||Math.hypot(p.x-q[0],p.z-q[2])>radius+3;
      });
    }).sort((a,b)=>a.distanceToSquared(position)-b.distanceToSquared(position));
    const valid=[];
    // Bounded work only once per event. Verify the actual supporting surface
    // and current unobstructed line before showing any world marker.
    for(const p of candidates.slice(0,20)){
      const y=this.arena.getSurfaceHeight(p,{currentY:p.y,above:1.1,below:2.3});
      if(!Number.isFinite(y)||Math.abs(y+1.05-p.y)>.75)continue;
      if(!this.arena.hasLineOfSight(position,p))continue;
      valid.push(p.clone());if(valid.length>=6)break;
    }
    return valid;
  }

  applyRiftReward(reward){
    if(!this.running||!this.modeInfo.combat||!this.riftEvents?.profile)return;
    if(reward==='health'||reward==='secret')this.player.heal?.(reward==='secret'?18:12);
    if(reward==='armor'||reward==='secret')this.player.addArmor?.(reward==='secret'?12:16);
    if(['ammo','secret','combo'].includes(reward))this.weaponSystem.addAmmo?.(reward==='secret'?24:reward==='combo'?8:20);
    if(reward==='secret'||reward==='combo')this.stats.score+=reward==='secret'?350:120;
  }

  suspendRiftEvents(){this.riftEvents?.suspend();}
  resumeRiftEvents(){this.riftEvents?.resume();}
  stopRiftEvents(){this.riftEvents?.stop();if(this.storyArchiveVisual)this.storyArchiveVisual.visible=false;if(this.riftEvents?.profile)this.setAnomaly(null);if(this.expeditionChoiceVisual)this.expeditionChoiceVisual.visible=false;for(const marker of this.raidMarkers){marker.visible=false;marker.visual.visible=false;}}

  requestUpgrade(title, after = null) {
    if (this.pendingUpgrade) return;
    const options = this.upgradeSystem.rollChoices(3);
    if (!options.length) {
      after?.();
      return;
    }
    this.pendingUpgrade = true;
    this.afterUpgrade = after;
    this.eventBus?.emit?.('director:upgrade-request', { title, options });
  }

  selectUpgrade(id) {
    if (!this.pendingUpgrade) return false;
    if(this.endlessOffers.length){
      const option=this.endlessOffers.find(candidate=>candidate.id===id);
      if(!option)return false;
      if(option.upgradeId && !this.upgradeSystem.apply(option.upgradeId))return false;
      this.endlessOffers=[];
      this.endlessNextContract=option.contractId;
      this.pendingUpgrade=false;
      this.afterUpgrade=null;
      if(option.contractId==='recovery'){this.player.heal?.(15);this.player.addArmor?.(15);}
      this.eventBus?.emit?.('director:upgrade-complete',{id});
      this.eventBus?.emit?.('director:announcement',{title:option.name.toUpperCase(),detail:'Контур выбран для следующей волны.',duration:2.5});
      return true;
    }
    const applied = this.upgradeSystem.apply(id);
    if (!applied) return false;
    this.pendingUpgrade = false;
    const after = this.afterUpgrade;
    this.afterUpgrade = null;
    after?.();
    this.eventBus?.emit?.('director:upgrade-complete', { id });
    return true;
  }

  beginHunt() {
    this.phase = PHASES.HUNT;
    this.phaseTime = 0;
    this.scheduleNextAmbientShift();
    if(this.chapter){
      if(!this.spawnStoryGuardian())return;
      this.enemySystem.spawn(this.riftProfile?.regular[0]??'hunter');
      this.eventBus?.emit?.('director:phase',{phase:this.phase,label:PHASE_LABELS[this.phase]});
      return;
    }
    const position = this.getObjectivePoint(2);
    this.enemySystem.spawn(this.riftProfile?.boss ?? 'warden', position);
    this.enemySystem.spawn(this.riftProfile?.regular[0] ?? 'hunter');
    this.setObjective({
      type: 'boss',
      title: this.riftProfile ? 'ЭЛИТНАЯ ЦЕЛЬ // '+this.riftProfile.bossName.toUpperCase() : 'УНИЧТОЖИТЬ СТРАЖА РАЗЛОМА',
      detail: 'Разрушьте фазовый щит и переживите специальные атаки',
      duration: 1,
      radius: 5,
      position,
    });
    this.eventBus?.emit?.('director:phase', { phase: this.phase, label: PHASE_LABELS[this.phase] });
    this.eventBus?.emit?.('director:announcement', { title: this.riftProfile?.bossName.toUpperCase() ?? 'СТРАЖ РАЗЛОМА', detail: 'Элитная сигнатура // несколько фаз поведения', duration: 4 });
  }

  updateSpawning(dt) {
    if (this.phase === PHASES.COMPLETE || this.pendingUpgrade) return;
    if (this.phase === PHASES.SHIFT && this.objective?.type !== 'survive') return;
    const healthRatio = (this.player.health ?? 100) / (this.player.maxHealth ?? 100);
    const phaseIntensity = {
      [PHASES.RECON]: 0.32,
      [PHASES.ESCALATION]: 0.62,
      [PHASES.SHIFT]: 0.66,
      [PHASES.HUNT]: 0.7,
      [PHASES.FINAL]: 0.88,
    }[this.phase] ?? 0.4;
    const difficultyScale = this.difficulty === 'easy' ? 0.78 : this.difficulty === 'hard' ? 1.18 : 1;
    const relief = healthRatio < 0.3 ? 0.78 : 1;
    this.intensity = THREE.MathUtils.lerp(this.intensity, phaseIntensity * difficultyScale * relief, 0.025);
    const cap = this.phase === PHASES.RECON ? 5 : this.phase === PHASES.FINAL ? 11 : 9;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0 || this.enemySystem.activeCount >= cap) return;
    const hunterChance = this.phase === PHASES.RECON ? 0.08 : this.phase === PHASES.ESCALATION ? 0.28 : 0.38;
    const type = this.riftProfile && this.random()<.54 ? this.riftProfile.regular[Math.floor(this.random()*this.riftProfile.regular.length)] : this.random() < hunterChance ? 'hunter' : 'trooper';
    this.enemySystem.spawn(type);
    if (this.intensity > 0.75 && this.enemySystem.activeCount < cap - 1 && this.random() < 0.35) this.enemySystem.spawn('trooper');
    const baseInterval = THREE.MathUtils.lerp(this.riftProfile?4.5:5.2, this.riftProfile?1.9:2.2, THREE.MathUtils.clamp(this.intensity, 0, 1));
    this.spawnTimer = baseInterval * (0.82 + this.random() * 0.5);
  }

  onEnemyKilled(event) {
    if (!this.running || !this.modeInfo.combat) return;
    if (challengeModes.has(this.modeInfo.mode)) {
      if (!this.roundTargets.delete(event.id)) return;
    }
    this.stats.kills += 1;
    if (event.headshot) this.stats.headshots += 1;
    this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
    this.comboTimer = 4.2;
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.combo);
    const momentum = this.getMomentumState();
    this.stats.score += Math.round((event.score ?? 100) * momentum.scoreMultiplier);
    if (this.modeInfo.campaignProgress) this.stats.experience += Math.round((event.elite ? 220 : 18) * momentum.xpMultiplier);
    const blast = this.upgradeSystem.onKill({ headshot: event.headshot });
    if (blast > 0 && event.position) {
      this.effects.spawnExplosion(event.position, 2.8, 0x67f5ff);
      this.enemySystem.damageInRadius(event.position, 2.8, blast, { source: 'upgrade', weapon: 'headshotExplosion' });
    }
    if(this.expeditionPlan&&event.id===this.expeditionGuardianId)this.expeditionGuardianDefeated=true;
    if (this.chapter && event.elite && this.phase === PHASES.HUNT && this.objective?.type==='boss' && event.id===this.storyGuardianId) this.storyGuardianDefeated=true;
    if (!this.chapter && !this.expeditionPlan && event.elite && this.phase === PHASES.HUNT && this.objective?.type === 'boss') this.objective.progress = 1;
    this.pushHUD(true);
  }

  onPlayerHit(event = {}) {
    if (!this.running || !this.modeInfo.combat) return;
    const healthDamage = Number(event.healthDamage);
    const armorDamage = Number(event.armorDamage);
    const hasAppliedBreakdown = Number.isFinite(healthDamage) || Number.isFinite(armorDamage);
    const damage = Math.max(0, hasAppliedBreakdown
      ? (Number.isFinite(healthDamage) ? healthDamage : 0) + (Number.isFinite(armorDamage) ? armorDamage : 0)
      : Number(event.damage ?? event.amount) || 0);
    if (damage <= 0) return;
    this.stats.damageTaken += damage;
    this.combo = Math.max(1, this.combo - 1);
    this.pushHUD(true);
  }

  onPickup({ type, value }) {
    if (type === 'health') this.player.heal?.(value);
    else if (type === 'armor') this.player.addArmor?.(value);
    else if (type === 'ammo') this.weaponSystem.addAmmo?.(value);
    this.pushHUD(true);
  }

  animateObjective(dt) {
    if (!this.objectiveVisual.visible) return;
    this.objectiveVisual.userData.ring.rotation.z += dt * 0.38;
    this.objectiveVisual.userData.core.rotation.x += dt * 0.7;
    this.objectiveVisual.userData.core.rotation.y += dt * 1.1;
    this.objectiveVisual.userData.beam.material.opacity = 0.18 + Math.sin(this.matchTime * 3) * 0.06;
  }

  getObjectivePoint(index) {
    const points = this.arena?.objectivePoints ?? this.arena?.getObjectivePoints?.() ?? [];
    const fallbacks = [
      new THREE.Vector3(-12, 0, -10),
      new THREE.Vector3(12, 0, 10),
      new THREE.Vector3(0, 0, 17),
      new THREE.Vector3(-17, 0, 14),
      new THREE.Vector3(17, 0, -13),
    ];
    const point = points[index % Math.max(1, points.length)] ?? fallbacks[index % fallbacks.length];
    return (point.position ?? point).clone();
  }

  horizontalDistance(a, b) {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dz * dz);
  }

  getShiftCountdown() {
    if (!this.modeInfo.combat || this.raidPlan || this.expeditionPlan || challengeModes.has(this.modeInfo.mode)) return null;
    if (this.shift) return Math.max(0, this.shift.remaining);
    if (this.pendingTransition === PHASES.SHIFT) {
      return Math.max(0, this.getPhaseStart(PHASES.SHIFT) - this.matchTime);
    }
    if ([PHASES.SHIFT, PHASES.HUNT].includes(this.phase)) return null;
    return Math.max(0, this.nextAmbientShift - this.matchTime);
  }

  getMomentumState() {
    const state = this.momentumSystem?.getState?.() ?? {};
    const scoreMultiplier = Number(state.scoreMultiplier);
    const xpMultiplier = Number(state.xpMultiplier);
    return {
      ...state,
      momentum: Number.isFinite(Number(state.momentum)) ? Number(state.momentum) : 0,
      rank: state.rank ?? 'D',
      multiplier: Number.isFinite(Number(state.multiplier)) ? Number(state.multiplier) : 1,
      scoreMultiplier: Number.isFinite(scoreMultiplier) && scoreMultiplier > 0 ? scoreMultiplier : 1,
      xpMultiplier: Number.isFinite(xpMultiplier) && xpMultiplier > 0 ? xpMultiplier : 1,
      styleScore: Number.isFinite(Number(state.styleScore)) ? Number(state.styleScore) : 0,
      overdrive: state.overdrive && typeof state.overdrive === 'object'
        ? { ...state.overdrive }
        : { ready: false, active: false, remaining: 0 },
    };
  }

  pushHUD(force = false) {
    if (!force && this.hudTimer > 0) return;
    const weapon = this.weaponSystem.getState();
    const dash = this.player.getDashState?.() ?? { ready: 1 };
    const momentum = this.getMomentumState();
    this.eventBus?.emit?.('director:hud', {
      health: Math.max(0, Math.ceil(this.player.health ?? 0)),
      maxHealth: Math.ceil(this.player.maxHealth ?? 100),
      armor: Math.ceil(this.player.armor ?? 0),
      ammo: weapon.ammo,
      reserve: weapon.reserve,
      magazine: weapon.magazine,
      weapon: weapon.name ?? weapon.weapon,
      weaponId: weapon.id,
      reload: weapon.reload,
      reloadProgress: weapon.reloadProgress,
      reloadAutomatic:weapon.reloadAutomatic,
      autoReloadEnabled:weapon.autoReloadEnabled,
      ammoStatus:weapon.ammoStatus,
      objective: this.objective?.title ?? 'ОЖИДАНИЕ ДАННЫХ',
      objectiveDetail: this.objective?.detail ?? '',
      progress: this.objective?.progress ?? 0,
      anomaly: this.currentAnomaly?.name ?? 'СТАБИЛЬНАЯ РЕАЛЬНОСТЬ',
      rift: this.riftEvents.snapshot(),
      dash: dash.progress ?? dash.ready ?? 1,
      upgrades: this.upgradeSystem.getActive(),
      score: this.stats.score,
      combo: this.combo,
      momentum,
      overdrive: momentum.overdrive,
      ...this.getModeMetadata(),
      ...(this.storyTransmission ? { storyTransmission: this.storyTransmission } : {}),
      phase: this.getPhaseLabel(),
      shiftCountdown: this.getShiftCountdown(),
      matchTime: this.matchTime,
    });
  }

  getStats() {
    const accuracy = this.weaponSystem.getAccuracy();
    const momentum = this.momentumSystem?.getStats?.() ?? {};
    return {
      ...this.getModeMetadata(),
      duration: this.matchTime,
      kills: this.stats.kills,
      headshots: this.stats.headshots,
      accuracy,
      shotsFired: this.weaponSystem.shotsFired ?? 0,
      shotsHit: this.weaponSystem.shotsHit ?? 0,
      damageTaken: Math.round(this.stats.damageTaken),
      bestCombo: this.stats.bestCombo,
      upgrades: this.upgradeSystem.getActive(),
      xp: this.stats.experience,
      score: this.stats.score,
      objectives: this.stats.objectives,
      ...(this.riftEvents?.profile?{rift: this.riftEvents.snapshot()}:{}),
      ...(this.storyTransmission ? { storyTransmission: this.storyTransmission } : {}),
      difficulty: this.difficulty,
      bestStyleRank: momentum.bestRank ?? 'D',
      peakMomentum: Number.isFinite(Number(momentum.peakMomentum)) ? Number(momentum.peakMomentum) : 0,
      styleScore: Number.isFinite(Number(momentum.styleScore)) ? Number(momentum.styleScore) : 0,
      overdriveActivations: Number.isFinite(Number(momentum.overdriveActivations)) ? Number(momentum.overdriveActivations) : 0,
      overdriveTime: Number.isFinite(Number(momentum.overdriveTime)) ? Number(momentum.overdriveTime) : 0,
    };
  }

  end(victory, cause = null) {
    if (!this.running) return;
    if(this.raidPlan){
      // A regular director victory is not a raid extraction. Only the exact
      // physical exit interaction may bank the carried goods.
      victory=victory===true&&this.raidExtracted;
      if(!victory){
        this.raidBanked=0;this.raidExtracted=false;this.raidExitId=null;this.raidStage='failed';
        this.raidDebrief='Связь с группой потеряна. Переносимый груз и записи не доставлены.';
        if(this.objective)this.objective.detail=this.raidDebrief;
      }
    }
    if(victory&&this.chapter?.guardians&&this.recordEligible&&this.storyGuardiansCompleted<this.chapter.guardians.length){
      victory=false;cause='Резервный контур ещё активен';
    }
    if (victory) this.playStoryLine('complete');
    this.running = false;
    this.stopRiftEvents();
    this.phase = PHASES.COMPLETE;
    this.pendingTransition = null;
    this.objectiveVisual.visible = false;
    if(this.expeditionChoiceVisual)this.expeditionChoiceVisual.visible=false;
    this.storyArchiveVisual.visible=false;
    for (const fragment of this.fragments) fragment.visible = false;
    this.eventBus?.emit?.('director:interact', null);
    this.eventBus?.emit?.('director:ended', { victory, cause, stats: this.getStats() });
  }

  forceCompleteObjective() {
    if (!this.objective) return;
    if (!this.modeInfo.campaignProgress) this.recordEligible = false;
    if (this.modeInfo.mode === 'trial' || this.customCourse) { this.advanceTrialCheckpoint(); return; }
    if (this.raidPlan||this.expeditionPlan||this.modeInfo.mode === 'practice' || this.modeInfo.mode === 'survival' || challengeModes.has(this.modeInfo.mode)) return;
    if (this.objective.type === 'survive') {
      this.matchTime = Math.min(this.objective.gateTime, this.maxDurationSeconds);
      if (this.matchTime >= this.maxDurationSeconds) this.end(false, 'Окно эвакуации закрыто');
      else this.executeTransition(this.objective.nextPhase);
      return;
    }
    this.objective.progress = 1;
    this.completeObjective();
  }

  forceShift() {
    if (this.raidPlan||this.expeditionPlan||challengeModes.has(this.modeInfo.mode)) { this.recordEligible = false; return; }
    if (this.chapter) this.recordEligible = false;
    if (!this.shift) this.beginRealityShift(false);
    if (this.shift) this.shift.remaining = 0;
  }

  getDebugData() {
    return {
      phase: this.phase,
      ...this.getModeMetadata(),
      phaseLabel: this.getPhaseLabel(),
      intensity: this.intensity,
      activeEnemies: this.enemySystem.activeCount,
      spawnTimer: this.spawnTimer,
      anomaly: this.currentAnomaly?.name ?? 'none',
      objective: this.objective?.type ?? 'none',
      objectiveProgress: this.objective?.progress ?? 0,
      pendingTransition: this.pendingTransition ?? 'none',
      maxDuration: this.maxDurationSeconds,
      matchTime: this.matchTime,
    };
  }

  dispose() {
    this.running = false;
    this.stopRiftEvents();
    this.riftEvents?.dispose();
    this.clearRaidMarkers();
    for (const unsubscribe of this.unsubscribers) unsubscribe?.();
    this.unsubscribers.length = 0;
    this.afterUpgrade = null;
    if(this.expeditionChoiceVisual){
      this.scene.remove(this.expeditionChoiceVisual);
      this.expeditionChoiceVisual.traverse(object=>{object.geometry?.dispose?.();object.material?.dispose?.();});
      this.expeditionChoiceVisual=null;
    }
    this.scene.remove(this.storyArchiveVisual);
    this.storyArchiveVisual.traverse(object=>{object.geometry?.dispose?.();object.material?.dispose?.();});
    this.scene.remove(this.objectiveVisual);
    this.objectiveVisual.traverse((object) => {
      object.geometry?.dispose?.();
      object.material?.dispose?.();
    });
    for (const fragment of this.fragments) {
      this.scene.remove(fragment);
      fragment.traverse((object) => {
        object.geometry?.dispose?.();
        object.material?.dispose?.();
      });
    }
  }
}

export { PHASES, ANOMALIES };
export default RunDirector;
