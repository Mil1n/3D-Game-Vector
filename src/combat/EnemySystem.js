import * as THREE from 'three';
import { pickupArt } from '../visuals/modelArt.js';
import { ENEMY_CONFIGS, EXPEDITION_BOSS_STAGES, BREACH_BOSS_SIGNATURES, enemyArchetype, isEliteEnemy } from '../configs/enemyConfigs.js';
import {
  disposeEnemyVisual,
  ENEMY_GROUND_OFFSET,
  getEnemyAnchorPosition,
  makeEnemyVisual,
  updateEnemyVisual,
} from './enemyVisuals.js';

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const SURFACE_PROBE_ABOVE = 1.6;
const SURFACE_PROBE_BELOW = 2.4;
// Broad ramp colliders overlap their adjoining route boxes. Cannon may report
// the higher overlap face at the seam, so allow that authored surface step and
// damp it visually; unsupported space is still rejected independently.
const MAX_STEP_UP = 1.3;
const MAX_STEP_DOWN = 1.3;
const OBSTACLE_PADDING = 0.12;
const ENEMY_COLORS = Object.freeze({
  trooper: 0xffa43a,
  hunter: 0xff477e,
  warden: 0xb56cff,
});

function configFor(type) {
  const config = Array.isArray(ENEMY_CONFIGS)
    ? ENEMY_CONFIGS.find((entry) => entry.id === type)
    : ENEMY_CONFIGS[type];
  if (!config) throw new Error(`[EnemySystem] Missing enemy config: ${type}`);
  return config;
}

function finiteVector(vector) {
  return vector && Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

function rayHit(result) {
  if (!result || result.hit === false || result.hasHit === false) return false;
  return result.hit === true
    || result.hasHit === true
    || Number.isFinite(result.distance)
    || finiteVector(result.point);
}

function userDataFromAncestors(object, key) {
  let current = object;
  while (current) {
    if (current.userData?.[key] != null) return current.userData[key];
    current = current.parent;
  }
  return undefined;
}

function createProjectilePool(scene, size = 46) {
  const geometry = new THREE.IcosahedronGeometry(0.12, 1);
  const items = Array.from({ length: size }, () => {
    const material = new THREE.MeshBasicMaterial({ color: 0xffa43a });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    scene.add(mesh);
    return {
      mesh,
      active: false,
      velocity: new THREE.Vector3(),
      previous: new THREE.Vector3(),
      damage: 0,
      radius: 0.2,
      life: 0,
      color: 0xffa43a,
    };
  });
  let cursor = 0;
  return {
    geometry,
    items,
    next() {
      const item = items[cursor];
      cursor = (cursor + 1) % items.length;
      item.active = true;
      item.mesh.visible = true;
      return item;
    },
  };
}

function createHazardPool(scene, size = 12) {
  const geometry = new THREE.RingGeometry(0.7, 1, 36);
  const signatureDisk = new THREE.CircleGeometry(1,48);
  const signatureRing = new THREE.RingGeometry(.4,1,48);
  const items = Array.from({ length: size }, () => {
    const material = new THREE.MeshBasicMaterial({
      color: 0xb56cff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, active: false, radius: 2.7, telegraph: 0, duration: 0, tick: 0, damage: 0, innerRadius: 0, signature: null };
  });
  let cursor=0;
  return {
    geometry, signatureDisk, signatureRing, items,
    next(recycleLegacy=false) {
      // Preserve the historic daily/classic rotation, but a new signature
      // must always own its warning until arming, cancellation or expiry.
      const item=recycleLegacy?items[cursor++%items.length]:items.find(zone=>!zone.active);
      if(!item)return null;
      item.active=true;item.mesh.visible=true;item.mesh.geometry=geometry;
      item.innerRadius=0;item.signature=null;item.mesh.rotation.z=0;
      return item;
    },
  };
}

function createPickupPool(scene, size = 20) {
  const geometries = Object.fromEntries(['health','armor','ammo'].map(kind=>[kind,pickupArt(kind)]));
  const geometry = geometries.ammo;
  const items = Array.from({ length: size }, () => {
    const material = new THREE.MeshStandardMaterial({ color: 0x5ee7ff, emissive: 0x5ee7ff, emissiveIntensity: .82, roughness: 0.32, metalness:.24, vertexColors:true });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, active: false, type: 'ammo', value: 0, age: 0 };
  });
  let cursor = 0;
  return {
    geometry,
    geometries,
    items,
    next() {
      const item = items[cursor];
      cursor = (cursor + 1) % items.length;
      item.active = true;
      item.mesh.visible = true;
      item.age = 0;
      return item;
    },
  };
}

export class EnemySystem {
  constructor({
    scene,
    eventBus,
    audioManager,
    effects,
    arena,
    player,
    difficulty = 'normal',
    random = Math.random,
    hitReactionIntensity = 0.85,
    reducedMotion = false,
  }) {
    this.scene = scene;
    this.eventBus = eventBus;
    this.audio = audioManager;
    this.effects = effects;
    this.arena = arena;
    this.player = player;
    this.difficulty = difficulty;
    this.random = random;
    this.group = new THREE.Group();
    this.group.name = 'Enemies';
    this.scene.add(this.group);
    this.enemies = [];
    this.hitMeshes = [];
    this.byId = new Map();
    this.sequence = 0;
    this.aiAccumulator = 0;
    this.attackTokenAccumulator = 0;
    this.maxAttackers = difficulty === 'easy' ? 2 : difficulty === 'hard' ? 4 : 3;
    this.aiFrozen = false;
    this.expeditionAI = false;
    this.breachAI = false;
    this.hazardClock = 0;
    this.disposed = false;
    this.hitReactionIntensity = Number.isFinite(Number(hitReactionIntensity))
      ? THREE.MathUtils.clamp(Number(hitReactionIntensity), 0, 1)
      : 0.85;
    this.hitReactionReducedMotion = reducedMotion === true;
    this.raycaster = new THREE.Raycaster();
    this.projectiles = createProjectilePool(scene);
    this.hazards = createHazardPool(scene);
    this.pickups = createPickupPool(scene);
    this.tempPlayer = new THREE.Vector3();
    this.tempDirection = new THREE.Vector3();
    this.tempMove = new THREE.Vector3();
    this.tempFrom = new THREE.Vector3();
    this.tempPrevious = new THREE.Vector3();
    this.tempCandidate = new THREE.Vector3();
    this.tempSide = new THREE.Vector3();
    this.tempAvoid = new THREE.Vector3();
    this.tempProbeOrigin = new THREE.Vector3();
    this.tempPlanarVelocity = new THREE.Vector3();
    this.tempProjectileToPlayer = new THREE.Vector3();
    this.tempProjectileClosest = new THREE.Vector3();
    this.tempHitDirection = new THREE.Vector3();
    this.tempRadialDirection = new THREE.Vector3();
    this.unsubscribers = [
      this.eventBus?.on?.('combat:shot', (event) => this.onNoise(event)),
      this.eventBus?.on?.('debug:freeze-ai', ({ enabled }) => { this.aiFrozen = enabled; }),
    ].filter(Boolean);
  }

  setExpeditionAI(enabled = false) {
    this.expeditionAI = enabled === true;
  }

  setBreachAI(enabled = false) {
    this.breachAI = enabled === true;
  }

  setDifficulty(difficulty) {
    this.difficulty = difficulty;
    this.maxAttackers = difficulty === 'easy' ? 2 : difficulty === 'hard' ? 4 : 3;
  }

  setHitReactionIntensity(intensity = 0.85, reducedMotion = false) {
    const value = Number(intensity);
    this.hitReactionIntensity = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0.85;
    this.hitReactionReducedMotion = reducedMotion === true;
    if (this.hitReactionIntensity > 0 && !this.hitReactionReducedMotion) return;
    for (const enemy of this.enemies) {
      if (!enemy.hitReaction) continue;
      enemy.hitReaction.remaining = 0;
      enemy.hitReaction.strength = 0;
      if (enemy.dead && enemy.deathTime < 0.7) {
        enemy.deathLeanX = 0;
        enemy.deathLeanZ = 0;
        enemy.root.rotation.x = 0;
        enemy.root.rotation.z = 0;
      }
      updateEnemyVisual(enemy, 0);
    }
  }

  spawn(type = 'trooper', position = null, options = {}) {
    const config = configFor(type);
    const spawnPosition = position?.clone?.()
      ?? this.arena?.getEnemySpawn?.(this.player.position, this.player.forward)
      ?? new THREE.Vector3((this.random() - 0.5) * 20, 0, (this.random() - 0.5) * 20);
    const visual = makeEnemyVisual(type, config, { expeditionAI: this.expeditionAI || this.breachAI });
    const id = `enemy-${++this.sequence}`;
    const difficultyHealth = this.difficulty === 'hard' ? 1.08 : 1;
    const maxHealth = (config.health ?? (isEliteEnemy(type) ? 650 : enemyArchetype(type) === 'hunter' ? 90 : 120)) * difficultyHealth * (options.healthScale ?? 1);
    const enemy = {
      id,
      type,
      config,
      root: visual.root,
      hitMeshes: visual.hitMeshes,
      health: maxHealth,
      maxHealth,
      shield: config.shield ?? 0,
      maxShield: config.shield ?? 0,
      state: options.state ?? 'patrol',
      stateTime: 0,
      thinkIn: this.random() * 0.12,
      attackCooldown: 0.65 + this.random() * 0.5,
      telegraph: 0,
      pendingAttack: null,
      target: spawnPosition.clone(),
      lastKnown: spawnPosition.clone(),
      lastSeenAge: Infinity,
      lastHeardAge: Infinity,
      searchRemaining: 0,
      forward: new THREE.Vector3(0, 0, 1),
      velocity: new THREE.Vector3(),
      lastPosition: spawnPosition.clone(),
      groundOffset: visual.root.userData.groundOffset ?? ENEMY_GROUND_OFFSET,
      surfaceY: null,
      hasSurfaceSupport: false,
      stuckTime: 0,
      flankSign: this.random() < 0.5 ? -1 : 1,
      hasAttackToken: false,
      elitePhase: 1,
      attackSequence: 0,
      abilityCharges: config.evolution?.charges ?? 0,
      abilityCooldown: 1.0,
      rechargeCharges: config.breach?.charges ?? 0,
      rechargeCooldown: 0,
      wardRemaining: 0,
      wardSource: null,
      exposedFor: 0,
      visualTime: 0,
      visualRecovery: null,
      hitReaction: {
        remaining: 0,
        duration: 0.2,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        strength: 0,
        zone: 'body',
      },
      deathLeanX: 0,
      deathLeanZ: 0,
      dead: false,
      deathTime: 0,
      bobOffset: this.random() * Math.PI * 2,
    };
    visual.root.position.copy(spawnPosition);
    this.snapEnemyToSurface(enemy, true);
    enemy.target.copy(visual.root.position);
    enemy.lastKnown.copy(visual.root.position);
    enemy.lastPosition.copy(visual.root.position);
    visual.root.userData.enemyId = id;
    for (const mesh of visual.hitMeshes) {
      mesh.userData.enemyId = id;
      this.hitMeshes.push(mesh);
    }
    this.enemies.push(enemy);
    this.byId.set(id, enemy);
    this.group.add(visual.root);
    const actualSpawn = visual.root.position.clone();
    this.audio?.playEffect?.('spawn', { position: actualSpawn, pitch: isEliteEnemy(type) ? 0.55 : 0.9 + this.random() * 0.2 });
    this.eventBus?.emit?.('enemy:spawned', { id, type, position: actualSpawn, elite: isEliteEnemy(type) });
    return enemy;
  }

  update(dt) {
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updatePickups(dt);

    if (!this.aiFrozen) {
      this.attackTokenAccumulator -= dt;
      if (this.attackTokenAccumulator <= 0) {
        this.attackTokenAccumulator = 0.5;
        this.assignAttackTokens();
      }
    }

    for (const enemy of this.enemies) {
      if (enemy.dead) {
        if (enemy.deathTime >= 0.7) {
          enemy.root.visible = false;
          continue;
        }
        enemy.deathTime += dt;
        enemy.root.position.y -= dt * Math.min(1.5, enemy.deathTime * 2);
        enemy.root.rotation.z -= dt * 1.8 * enemy.deathLeanX;
        enemy.root.rotation.x += dt * 1.2 * enemy.deathLeanZ;
        updateEnemyVisual(enemy, dt);
        if (enemy.deathTime > 0.7) enemy.root.visible = false;
        continue;
      }
      if (this.aiFrozen) {
        updateEnemyVisual(enemy, dt);
        continue;
      }
      enemy.stateTime += dt;
      enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
      if (this.expeditionAI || this.breachAI) {
        enemy.abilityCooldown = Math.max(0, enemy.abilityCooldown - dt);
        enemy.exposedFor = Math.max(0, enemy.exposedFor - dt);
        enemy.rechargeCooldown = Math.max(0, enemy.rechargeCooldown - dt);
        enemy.wardRemaining = this.byId.get(enemy.wardSource)?.dead ? 0 : Math.max(0, enemy.wardRemaining - dt);
      }
      enemy.lastSeenAge += dt;
      enemy.lastHeardAge += dt;
      enemy.thinkIn -= dt;
      if (enemy.thinkIn <= 0) {
        enemy.thinkIn = 0.09 + this.random() * 0.07;
        this.think(enemy);
      }
      this.moveEnemy(enemy, dt);
      this.updateAttack(enemy, dt);
      updateEnemyVisual(enemy, dt);
    }
  }

  think(enemy) {
    this.tempPlayer.copy(this.player.position);
    const eye = this.tempFrom.copy(enemy.root.position).add(new THREE.Vector3(0, isEliteEnemy(enemy.type) ? 2.2 : 1.5, 0));
    const toPlayer = this.tempDirection.subVectors(this.tempPlayer, eye);
    const distance = toPlayer.length();
    const perception = enemy.config.perception ?? {};
    const sightDistance = perception.distance ?? (enemyArchetype(enemy.type) === 'hunter' ? 24 : 32);
    const fovCos = Math.cos(((perception.fov ?? 115) * Math.PI / 180) * 0.5);
    const facing = enemy.forward.dot(toPlayer.clone().setY(0).normalize());
    const lineOfSight = distance <= sightDistance
      && (facing >= fovCos || distance < 7)
      && (this.arena?.hasLineOfSight?.(eye, this.tempPlayer) ?? true);

    if (lineOfSight) {
      enemy.lastKnown.copy(this.tempPlayer);
      enemy.lastSeenAge = 0;
      enemy.searchRemaining = perception.searchTime ?? 5;
      if (enemy.state !== 'combat' && enemy.state !== 'flank' && enemy.state !== 'takeCover') this.setState(enemy, 'combat');
    } else if (enemy.lastSeenAge < (perception.memory ?? 3.5)) {
      if (enemy.state === 'patrol' || enemy.state === 'search') this.setState(enemy, 'investigate');
    } else if (enemy.lastHeardAge < 3) {
      this.setState(enemy, 'investigate');
    } else if (enemy.state === 'combat' || enemy.state === 'flank' || enemy.state === 'takeCover') {
      this.setState(enemy, 'search');
      enemy.searchRemaining = perception.searchTime ?? 4;
    }

    if (this.breachAI && this.thinkBreachRecharge(enemy,lineOfSight)) return;
    if ((this.expeditionAI || this.breachAI) && this.thinkExpeditionSupport(enemy, distance, lineOfSight)) return;
    if (enemyArchetype(enemy.type) === 'hunter') this.thinkHunter(enemy, distance, lineOfSight);
    else if (isEliteEnemy(enemy.type)) this.thinkWarden(enemy, distance, lineOfSight);
    else this.thinkTrooper(enemy, distance, lineOfSight);

    if (enemy.state === 'investigate') {
      enemy.target.copy(this.navigate(enemy, enemy.lastKnown, 'investigate'));
      if (enemy.root.position.distanceToSquared(enemy.lastKnown) < 2.2) this.setState(enemy, 'search');
    } else if (enemy.state === 'search') {
      enemy.searchRemaining -= enemy.thinkIn;
      if (enemy.root.position.distanceToSquared(enemy.target) < 2 || enemy.stateTime > 1.5) {
        enemy.target.copy(enemy.lastKnown).add(new THREE.Vector3((this.random() - 0.5) * 8, 0, (this.random() - 0.5) * 8));
        enemy.stateTime = 0;
      }
      if (enemy.searchRemaining <= 0) this.setState(enemy, 'patrol');
    } else if (enemy.state === 'patrol') {
      if (enemy.root.position.distanceToSquared(enemy.target) < 2 || enemy.stateTime > 7) {
        const patrol = this.arena?.getNavigationTarget?.(enemy.root.position, null, 'patrol');
        enemy.target.copy(patrol?.position ?? patrol ?? enemy.root.position.clone().add(new THREE.Vector3((this.random() - 0.5) * 12, 0, (this.random() - 0.5) * 12)));
        enemy.stateTime = 0;
      }
    }
  }

  thinkBreachRecharge(enemy,visible) {
    const recharge=enemy.config.breach;
    if(enemy.pendingAttack?.selfRecharge)return true;
    if(!recharge || enemy.exposedFor>0 || enemy.rechargeCharges<=0) return false;
    if(!visible || enemy.pendingAttack || enemy.rechargeCooldown>0 || enemy.attackCooldown>0 || enemy.shield>enemy.maxShield*.35)return false;
    enemy.target.copy(enemy.root.position);
    this.beginAttack(enemy,'recharge',recharge.windup);
    Object.assign(enemy.pendingAttack,{selfRecharge:true,lockMovement:true,interruptDamage:0});
    enemy.rechargeCharges--;
    this.eventBus?.emit?.('enemy:signature',{id:enemy.id,type:enemy.type,name:'Перезарядка оболочки',hint:'Прервите заряд щита',duration:recharge.windup,phase:1});
    return true;
  }

  cancelBreachAttack(enemy,cause='interrupted') {
    const attack=enemy.pendingAttack;
    if(!attack?.signature && !attack?.selfRecharge)return false;
    for(const zone of attack.zones??[]){zone.active=false;zone.mesh.visible=false;zone.signature=null;}
    enemy.pendingAttack=null;enemy.telegraph=0;
    enemy.attackCooldown=Math.max(enemy.attackCooldown,1.65);
    enemy.exposedFor=Math.max(enemy.exposedFor,1.6);
    if(attack.selfRecharge)enemy.rechargeCooldown=enemy.config.breach?.rest??7;
    this.eventBus?.emit?.('enemy:interrupted',{id:enemy.id,type:enemy.type,attack:attack.kind,cause});
    return true;
  }

  signatureSurface(point,baseY) {
    if(!finiteVector(point))return null;
    if(!this.arena?.getSurfaceHeight)return baseY;
    const surface=this.arena.getSurfaceHeight(point,{currentY:baseY,above:.8,below:1.0});
    return Number.isFinite(surface)&&Math.abs(surface-baseY)<.8?surface:null;
  }

  beginBreachSignature(enemy) {
    const profile=BREACH_BOSS_SIGNATURES[enemy.type]??BREACH_BOSS_SIGNATURES.warden;
    const target=this.player.position.clone();
    const center=profile.pattern==='orbital'?enemy.root.position.clone():target;
    const baseY=center.y-(profile.pattern==='orbital'?enemy.groundOffset:1);
    const floor=this.signatureSurface(center,baseY);
    if(!Number.isFinite(floor))return false;
    // The pair is oriented across the local encounter; no future target
    // queries occur after this cast, so its danger areas cannot track.
    const delta=target.clone().sub(enemy.root.position).setY(0);
    if(delta.lengthSq()<.01)delta.set(0,0,1);else delta.normalize();
    const axis=new THREE.Vector3(-delta.z,0,delta.x);
    const offsets=profile.pattern==='split'
      ? [axis.clone().multiplyScalar(-3.2),axis.clone().multiplyScalar(3.2)]
      : profile.pattern==='triad'
        ? [0,1,2].map(i=>axis.clone().applyAxisAngle(UP,i*Math.PI*2/3).multiplyScalar(3.05))
        : [new THREE.Vector3()];
    const positions=[];
    for(const offset of offsets){
      const point=center.clone().add(offset);
      const support=this.signatureSurface(point,floor);
      if(!Number.isFinite(support))return false;
      positions.push(point.setY(support+.06));
    }
    const available=this.hazards.items.filter(z=>!z.active);
    if(available.length<positions.length)return false;
    const cast={nextHitAt:0,ownerId:enemy.id};
    const zones=[];
    for(const point of positions){
      const zone=this.hazards.next();
      zone.mesh.geometry=profile.shape==='annulus'?this.hazards.signatureRing:this.hazards.signatureDisk;
      zone.signature=cast;zone.verticalBound=true;zone.armed=false;zone.color=profile.color;
      zone.mesh.position.copy(point);zone.radius=profile.radius;zone.mesh.scale.setScalar(profile.radius);
      zone.innerRadius=profile.shape==='annulus'?profile.radius*.4:0;
      zone.mesh.material.color.set(profile.color);zone.mesh.material.opacity=.26;
      zone.telegraph=profile.windup+.08;zone.warningDuration=profile.windup;
      zone.duration=profile.duration;zone.tick=0;zone.damage=profile.damage;
      zones.push(zone);
    }
    this.beginAttack(enemy,'signature',profile.windup);
    Object.assign(enemy.pendingAttack,{signature:true,zones,profile,lockMovement:true,interruptDamage:0});
    this.eventBus?.emit?.('enemy:signature',{id:enemy.id,type:enemy.type,name:profile.name,hint:profile.hint,phase:enemy.elitePhase,duration:profile.windup});
    enemy.target.copy(enemy.root.position);
    return true;
  }

  expeditionAllies(enemy, range) {
    return this.enemies.filter(ally => ally !== enemy && !ally.dead && !isEliteEnemy(ally.type) &&
      Math.abs(ally.root.position.y-enemy.root.position.y)<3 &&
      ally.root.position.distanceToSquared(enemy.root.position)<=range*range &&
      (this.arena?.hasLineOfSight?.(enemy.root.position,ally.root.position) ?? true));
  }

  thinkExpeditionSupport(enemy, distance, visible) {
    const ability=enemy.config.evolution;
    if (!ability || enemy.abilityCharges<=0) return false;
    if (enemy.pendingAttack?.support) return true;
    if (enemy.pendingAttack || enemy.abilityCooldown>0 || (!visible && enemy.lastSeenAge>3)) return false;
    const allies=this.expeditionAllies(enemy, ability.range);
    let target;
    if(ability.ability==='repair') target=allies.filter(ally=>ally.maxShield-ally.shield>=14).sort((a,b)=>(b.maxShield-b.shield)-(a.maxShield-a.shield))[0];
    else if(ability.ability==='ward') target=allies.find(ally=>ally.wardRemaining<=0);
    else if(ability.ability==='signal' && visible) target=allies.find(ally=>ally.lastSeenAge>1.5 && ally.lastHeardAge>1.5);
    if(!target)return false;
    enemy.target.copy(enemy.root.position);
    this.beginAttack(enemy,ability.ability,ability.windup);
    enemy.pendingAttack.support=true;
    enemy.pendingAttack.targetId=target.id;
    enemy.pendingAttack.interruptDamage=0;
    enemy.pendingAttack.lockMovement=true;
    return true;
  }

  executeExpeditionSupport(enemy, attack) {
    const ability=enemy.config.evolution;
    if(!ability || enemy.abilityCharges<=0)return;
    const allies=this.expeditionAllies(enemy,ability.range);
    const target=allies.find(ally=>ally.id===attack.targetId);
    const affected=[];
    enemy.abilityCooldown=ability.rest;
    enemy.attackCooldown=Math.max(enemy.attackCooldown,1.15);
    if (!target)return;
    if(attack.kind==='repair') {
      const restored=Math.min(32,target.maxShield-target.shield);
      if(restored>0){target.shield+=restored;this.updateShieldVisual(target);affected.push(target);}
    } else if(attack.kind==='ward') {
      for(const ally of [target,...allies.filter(a=>a!==target)].filter(a=>a.wardRemaining<=0).slice(0,2)){
        ally.wardSource=enemy.id;ally.wardRemaining=3.0;affected.push(ally);
      }
    } else if(attack.kind==='signal') {
      const eye=enemy.root.position.clone().add(new THREE.Vector3(0,1.5,0));
      if(!this.player?.position || eye.distanceToSquared(this.player.position)>enemy.config.sightRange**2 ||
        !(this.arena?.hasLineOfSight?.(eye,this.player.position) ?? true))return;
      const relative=this.player.position.clone().sub(eye);
      if(relative.length()>7 && enemy.forward.dot(relative.setY(0).normalize())<Math.cos(enemy.config.fieldOfView*Math.PI/360))return;
      for(const ally of allies.filter(a=>a.lastSeenAge>1.5 && a.lastHeardAge>1.5).slice(0,3)){
        ally.lastKnown.copy(this.player.position);ally.lastHeardAge=0;
        if(['patrol','search','suspicious'].includes(ally.state))this.setState(ally,'investigate');
        affected.push(ally);
      }
    }
    if(!affected.length)return;
    enemy.abilityCharges--;
    this.effects?.spawnShiftPulse?.(enemy.root.position,3.8);
    for(const ally of affected)this.effects?.spawnImpact?.(ally.root.position.clone().add(new THREE.Vector3(0,1,0)),UP,enemy.config.color,5);
    this.eventBus?.emit?.('enemy:support',{id:enemy.id,type:enemy.type,ability:attack.kind,targets:affected.map(a=>a.id)});
  }

  cancelExpeditionAttack(enemy, cause='interrupted') {
    const pending=enemy.pendingAttack;
    if(!pending || (!pending.support && pending.kind!=='breach'))return false;
    if(pending.warning){pending.warning.active=false;pending.warning.mesh.visible=false;}
    enemy.pendingAttack=null;enemy.telegraph=0;
    enemy.attackCooldown=Math.max(enemy.attackCooldown,1.25);
    if(pending.support)enemy.abilityCooldown=Math.max(enemy.abilityCooldown,3.0);
    else enemy.exposedFor=1.6;
    this.eventBus?.emit?.('enemy:interrupted',{id:enemy.id,type:enemy.type,attack:pending.kind,cause});
    return true;
  }

  thinkTrooper(enemy, distance, visible) {
    if(this.breachAI && enemy.exposedFor>0){enemy.target.copy(enemy.root.position);return;}
    if (!visible && enemy.state !== 'combat' && enemy.state !== 'flank' && enemy.state !== 'takeCover') return;
    const preferred = enemy.config.preferredRange ?? 13;
    if (distance < preferred * 0.55) {
      this.setState(enemy, 'retreat');
      const away = enemy.root.position.clone().sub(this.player.position).setY(0).normalize();
      enemy.target.copy(enemy.root.position).addScaledVector(away, 7);
    } else if (distance > preferred * 1.45) {
      this.setState(enemy, 'combat');
      enemy.target.copy(this.navigate(enemy, this.player.position, 'combat'));
    } else {
      if (enemy.stateTime > 2.2 && this.random() < 0.16) {
        this.setState(enemy, 'flank');
        const toPlayer = this.player.position.clone().sub(enemy.root.position).setY(0).normalize();
        const side = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).multiplyScalar(enemy.flankSign * 6);
        enemy.target.copy(this.player.position).add(side);
      } else if (enemy.state !== 'flank') {
        this.setState(enemy, 'takeCover');
        enemy.target.copy(enemy.root.position);
      }
      if (enemy.hasAttackToken && enemy.attackCooldown <= 0 && enemy.pendingAttack == null) {
        this.beginAttack(enemy, 'burst', enemy.config.rift?.windup ?? (this.difficulty === 'hard' ? 0.22 : 0.32));
      }
    }
  }

  thinkHunter(enemy, distance, visible) {
    if(this.breachAI && enemy.exposedFor>0){enemy.target.copy(enemy.root.position);return;}
    if (!visible && enemy.lastSeenAge > 3) return;
    // Skitter's fantasy retreat animation forms a short readable recovery
    // window; the classic hunter keeps its original movement.
    if (enemy.type === 'skitter' && enemy.visualRecovery?.kind === 'melee' && enemy.attackCooldown > .4 && enemy.attackCooldown < .68) {
      this.setState(enemy,'retreat');
      const away=enemy.root.position.clone().sub(this.player.position).setY(0).normalize();
      enemy.target.copy(this.navigate(enemy,enemy.root.position.clone().addScaledVector(away,2.4),'hunter'));
      return;
    }
    if (distance > 2.15) {
      this.setState(enemy, distance < 7 ? 'flank' : 'combat');
      const target = this.player.position.clone();
      if (distance < 7) {
        const toPlayer = target.clone().sub(enemy.root.position).normalize();
        target.add(new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).multiplyScalar(enemy.flankSign * 1.8));
      }
      enemy.target.copy(this.navigate(enemy, target, 'hunter'));
    } else {
      enemy.target.copy(enemy.root.position);
      if (enemy.hasAttackToken && enemy.attackCooldown <= 0 && enemy.pendingAttack == null) this.beginAttack(enemy, 'melee', enemy.config.rift?.windup ?? 0.38);
    }
  }

  thinkWarden(enemy, distance, visible) {
    const healthRatio = enemy.health / enemy.maxHealth;
    const nextPhase = healthRatio < 0.34 ? 3 : healthRatio < 0.67 ? 2 : 1;
    if (nextPhase !== enemy.elitePhase) {
      enemy.elitePhase = nextPhase;
      if(this.expeditionAI || this.breachAI){
        this.cancelBreachAttack(enemy,'phase-transition');
        if(this.breachAI)for(const zone of this.hazards.items)if(zone.signature?.ownerId===enemy.id){zone.active=false;zone.mesh.visible=false;zone.signature=null;}
        this.cancelExpeditionAttack(enemy,'phase-transition');
        enemy.pendingAttack=null;enemy.telegraph=0;enemy.attackSequence=0;
        enemy.attackCooldown=Math.max(enemy.attackCooldown,1.25);enemy.exposedFor=1.25;
      }
      enemy.shield = Math.min(enemy.maxShield * 0.55, enemy.shield + enemy.maxShield * 0.38);
      this.updateShieldVisual(enemy);
      this.effects.spawnShiftPulse(enemy.root.position, 9);
      this.eventBus?.emit?.('enemy:elite-phase', { phase: nextPhase, health: enemy.health, maxHealth: enemy.maxHealth, id: enemy.id, type: enemy.type, name: enemy.config.name });
    }
    if(this.breachAI && (enemy.pendingAttack?.signature || enemy.exposedFor>0)){enemy.target.copy(enemy.root.position);return;}
    if (!visible && enemy.lastSeenAge > 4) {
      enemy.target.copy(this.navigate(enemy, this.player.position, 'hunt'));
      return;
    }
    if (distance > 9) enemy.target.copy(this.navigate(enemy, this.player.position, 'hunt'));
    else if (distance < 5) enemy.target.copy(enemy.root.position).add(enemy.root.position.clone().sub(this.player.position).normalize().multiplyScalar(5));
    else enemy.target.copy(enemy.root.position);
    if (enemy.attackCooldown <= 0 && enemy.pendingAttack == null) {
      const profile=enemy.config.rift;
      if(this.breachAI){
        const special=BREACH_BOSS_SIGNATURES[enemy.type]??BREACH_BOSS_SIGNATURES.warden;
        const pattern=special.stages[enemy.elitePhase-1];
        const kind=pattern[enemy.attackSequence++%pattern.length];
        if(kind==='signature' && visible && this.beginBreachSignature(enemy))return;
        // An unsupported deck or saturated effect pool must never present an
        // invisible signature. Use an existing readable attack instead.
        this.beginAttack(enemy,kind==='hazard'?'hazard':'orbVolley',kind==='hazard'?1.25:Math.max(.7,profile?.windup??.85));
        return;
      }
      if(this.expeditionAI){
        // Expedition telegraphs are distinct from the original boss schedule.
        const pattern=EXPEDITION_BOSS_STAGES[enemy.type]?.[enemy.elitePhase-1] ?? EXPEDITION_BOSS_STAGES.warden[enemy.elitePhase-1];
        const kind=pattern[enemy.attackSequence++%pattern.length];
        if(kind==='breach' && this.beginExpeditionBreach(enemy))return;
        this.beginAttack(enemy,kind==='hazard'?'hazard':'orbVolley',kind==='hazard'?1.25:Math.max(.65,profile?.windup??.85));
        return;
      }
      const attack = profile?.pattern ? profile.pattern[enemy.attackSequence++ % profile.pattern.length] : enemy.elitePhase >= 2 && this.random() < 0.5 ? 'hazard' : 'orbVolley';
      this.beginAttack(enemy, attack, attack === 'hazard' ? (profile?.hazardWindup ?? 1.1) : (profile?.windup ?? 0.55));
      if (attack === 'hazard') this.eventBus?.emit?.('enemy:warden-block', { position: this.player.position.clone(), duration: 5 });
    }
  }

  navigate(enemy, destination, mode) {
    const result = this.arena?.getNavigationTarget?.(enemy.root.position, destination, mode);
    return result?.position ?? result ?? destination;
  }

  getMovementBounds(enemy) {
    const margin = Math.max(0.2, enemy.config.radius ?? 0.45) + OBSTACLE_PADDING;
    const provided = this.arena?.getMovementBounds?.(margin);
    if (provided) return provided;

    const bounds = this.arena?.mapConfig?.bounds ?? this.arena?.bounds;
    if (!bounds) return null;
    if (Number.isFinite(bounds.radius)) {
      return {
        shape: 'disc',
        centerX: bounds.centerX ?? bounds.center?.x ?? 0,
        centerZ: bounds.centerZ ?? bounds.center?.z ?? 0,
        radius: Math.max(0, bounds.radius - margin),
      };
    }
    const minX = bounds.minX ?? bounds.min?.x;
    const maxX = bounds.maxX ?? bounds.max?.x;
    const minZ = bounds.minZ ?? bounds.min?.z;
    const maxZ = bounds.maxZ ?? bounds.max?.z;
    if ([minX, maxX, minZ, maxZ].every(Number.isFinite)) {
      return {
        shape: 'box',
        minX: minX + margin,
        maxX: maxX - margin,
        minZ: minZ + margin,
        maxZ: maxZ - margin,
      };
    }
    return null;
  }

  constrainToMovementBounds(enemy, position) {
    const bounds = this.getMovementBounds(enemy);
    if (!bounds) return position;
    if (bounds.shape === 'box') {
      if (Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX)) {
        position.x = THREE.MathUtils.clamp(position.x, bounds.minX, bounds.maxX);
      }
      if (Number.isFinite(bounds.minZ) && Number.isFinite(bounds.maxZ)) {
        position.z = THREE.MathUtils.clamp(position.z, bounds.minZ, bounds.maxZ);
      }
      return position;
    }

    const radius = bounds.radius;
    if (!Number.isFinite(radius) || radius <= 0) return position;
    const centerX = Number.isFinite(bounds.centerX) ? bounds.centerX : 0;
    const centerZ = Number.isFinite(bounds.centerZ) ? bounds.centerZ : 0;
    const dx = position.x - centerX;
    const dz = position.z - centerZ;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq > radius * radius) {
      const scale = radius / Math.sqrt(distanceSq);
      position.x = centerX + dx * scale;
      position.z = centerZ + dz * scale;
    }
    return position;
  }

  getSurfaceHeight(enemy, position, force = false) {
    if (typeof this.arena?.getSurfaceHeight === 'function') {
      const provided = this.arena.getSurfaceHeight(position, force ? {} : {
        above: SURFACE_PROBE_ABOVE,
        below: SURFACE_PROBE_BELOW,
        currentY: position.y - enemy.groundOffset,
      });
      if (Number.isFinite(provided)) return provided;
      if (Number.isFinite(provided?.height)) return provided.height;
      if (Number.isFinite(provided?.y)) return provided.y;
      if (Number.isFinite(provided?.point?.y)) return provided.point.y;
      return null;
    }
    if (!this.arena?.raycastWorld) return null;

    this.tempProbeOrigin.copy(position);
    const mapMaxY = this.arena?.mapConfig?.bounds?.maxY;
    const probeAbove = force && Number.isFinite(mapMaxY)
      ? Math.max(SURFACE_PROBE_ABOVE, mapMaxY + 1 - position.y)
      : SURFACE_PROBE_ABOVE;
    this.tempProbeOrigin.y += probeAbove;
    const result = this.arena.raycastWorld(
      this.tempProbeOrigin,
      DOWN,
      probeAbove + enemy.groundOffset + SURFACE_PROBE_BELOW,
    );
    if (!rayHit(result)) return null;
    const surfaceData = result.body?.userData ?? {};
    if (surfaceData.arenaWall && !surfaceData.arenaSurface) return null;
    if (finiteVector(result.normal) && result.normal.y < 0.42) return null;
    if (Number.isFinite(result.point?.y)) return result.point.y;
    if (Number.isFinite(result.distance)) return this.tempProbeOrigin.y - result.distance;
    return null;
  }

  snapEnemyToSurface(enemy, force = false, dt = 1 / 60, position = enemy.root.position) {
    const surfaceY = this.getSurfaceHeight(enemy, position, force);
    if (!Number.isFinite(surfaceY)) return false;
    const desiredRootY = surfaceY + enemy.groundOffset;
    const delta = desiredRootY - enemy.root.position.y;
    if (!force && enemy.hasSurfaceSupport && (delta > MAX_STEP_UP || delta < -MAX_STEP_DOWN)) return false;

    if (force || !enemy.hasSurfaceSupport || Math.abs(delta) < 0.16) position.y = desiredRootY;
    else position.y = THREE.MathUtils.damp(enemy.root.position.y, desiredRootY, 18, Math.max(0, dt));
    enemy.surfaceY = surfaceY;
    enemy.hasSurfaceSupport = true;
    return true;
  }

  probeObstacle(enemy, direction, maxDistance) {
    if (!this.arena?.raycastWorld || !finiteVector(direction) || direction.lengthSq() < 1e-8) return null;
    const radius = Math.max(0.2, enemy.config.radius ?? 0.45);
    this.tempSide.set(-direction.z, 0, direction.x).normalize();
    let closest = null;
    for (const offset of [-0.72, 0, 0.72]) {
      this.tempProbeOrigin.copy(enemy.root.position).addScaledVector(this.tempSide, radius * offset);
      this.tempProbeOrigin.y = enemy.root.position.y - Math.min(0.18, enemy.groundOffset * 0.18);
      const hit = this.arena.raycastWorld(this.tempProbeOrigin, direction, maxDistance);
      if (!rayHit(hit) || (Number.isFinite(hit.distance) && hit.distance > maxDistance + 1e-4)) continue;
      const hitData = hit.body?.userData ?? {};
      // Walkable route boxes expose vertical side faces too. Treating those as
      // walls makes an actor dodge the mouth of every ramp; surface support and
      // the step-height guard below already keep it from walking off a ledge.
      if (hitData.arenaSurface && !hitData.arenaWall) continue;
      if (finiteVector(hit.normal) && hit.normal.y > 0.62 && !hitData.arenaWall) continue;
      if (!closest || (hit.distance ?? 0) < (closest.distance ?? 0)) closest = hit;
    }
    return closest;
  }

  avoidObstacle(enemy, desiredDirection, obstacle) {
    const radius = Math.max(0.2, enemy.config.radius ?? 0.45);
    const normal = obstacle?.normal;
    this.tempAvoid.copy(desiredDirection);
    if (finiteVector(normal)) {
      this.tempSide.copy(normal).setY(0);
      if (this.tempSide.lengthSq() > 1e-8) {
        this.tempSide.normalize();
        const inwardSpeed = enemy.velocity.dot(this.tempSide);
        if (inwardSpeed < 0) enemy.velocity.addScaledVector(this.tempSide, -inwardSpeed);
        this.tempAvoid.addScaledVector(this.tempSide, -this.tempAvoid.dot(this.tempSide));
      }
    }
    if (this.tempAvoid.lengthSq() < 0.04) {
      this.tempAvoid.set(-desiredDirection.z * enemy.flankSign, 0, desiredDirection.x * enemy.flankSign);
    }
    this.tempAvoid.setY(0).normalize();

    if (this.probeObstacle(enemy, this.tempAvoid, radius + 0.42)) {
      this.tempAvoid.multiplyScalar(-1);
      if (this.probeObstacle(enemy, this.tempAvoid, radius + 0.42)) this.tempAvoid.set(0, 0, 0);
    }
    return this.tempAvoid;
  }

  moveEnemy(enemy, dt) {
    if (!Number.isFinite(dt) || dt <= 0 || !finiteVector(enemy.root.position)) return;
    if (!finiteVector(enemy.target)) enemy.target.copy(enemy.root.position);
    if (!finiteVector(enemy.velocity)) enemy.velocity.set(0, 0, 0);
    if (enemy.pendingAttack?.lockMovement) {
      enemy.velocity.multiplyScalar(Math.max(0, 1 - dt * 10));
      enemy.velocity.y = 0;
      this.snapEnemyToSurface(enemy, false, dt);
      enemy.lastPosition.copy(enemy.root.position);
      return;
    }
    const direction = this.tempMove.subVectors(enemy.target, enemy.root.position).setY(0);
    const distance = direction.length();
    if (distance < 0.1) {
      enemy.velocity.multiplyScalar(Math.max(0, 1 - dt * 9));
      enemy.velocity.y = 0;
      this.snapEnemyToSurface(enemy, false, dt);
      enemy.lastPosition.copy(enemy.root.position);
      return;
    }
    direction.normalize();
    const baseSpeed = enemy.config.speed ?? (enemyArchetype(enemy.type) === 'hunter' ? 7.4 : isEliteEnemy(enemy.type) ? 3.4 : 4.2);
    const stateMultiplier = enemy.state === 'retreat' ? 1.12 : enemy.state === 'flank' ? 1.15 : 1;
    const radius = Math.max(0.2, enemy.config.radius ?? 0.45);
    const lookAhead = Math.max(1.05, radius + OBSTACLE_PADDING + baseSpeed * dt * 2.2);
    const obstacle = this.probeObstacle(enemy, direction, lookAhead);
    if (obstacle) direction.copy(this.avoidObstacle(enemy, direction, obstacle));

    const targetVelocity = this.tempDirection.copy(direction).multiplyScalar(baseSpeed * stateMultiplier);
    enemy.velocity.lerp(targetVelocity, 1 - Math.exp(-dt * 7));
    enemy.velocity.y = 0;

    const displacement = this.tempPlanarVelocity.copy(enemy.velocity).multiplyScalar(dt).setY(0);
    const displacementLength = displacement.length();
    if (displacementLength > 1e-6) {
      const moveDirection = this.tempFrom.copy(displacement).multiplyScalar(1 / displacementLength);
      const sweep = this.probeObstacle(enemy, moveDirection, displacementLength + radius + OBSTACLE_PADDING);
      if (sweep && Number.isFinite(sweep.distance)) {
        const allowed = Math.max(0, sweep.distance - radius - OBSTACLE_PADDING);
        if (allowed < displacementLength) displacement.multiplyScalar(allowed / displacementLength);
      }
    }

    const candidate = this.tempCandidate.copy(enemy.root.position).add(displacement);
    this.constrainToMovementBounds(enemy, candidate);
    const hadSurfaceSupport = enemy.hasSurfaceSupport;
    const supported = this.snapEnemyToSurface(enemy, false, dt, candidate);
    if (!supported && hadSurfaceSupport) {
      candidate.copy(enemy.root.position);
      enemy.velocity.multiplyScalar(Math.max(0, 1 - dt * 18));
    }
    enemy.root.position.copy(candidate);

    this.tempPlanarVelocity.copy(enemy.velocity).setY(0);
    if (this.tempPlanarVelocity.lengthSq() > 1e-6) {
      this.tempPlanarVelocity.normalize();
      enemy.forward.lerp(this.tempPlanarVelocity, 1 - Math.exp(-dt * 10)).normalize();
      enemy.root.rotation.y = Math.atan2(enemy.forward.x, enemy.forward.z);
    }
    const dx = enemy.root.position.x - enemy.lastPosition.x;
    const dz = enemy.root.position.z - enemy.lastPosition.z;
    const moved = dx * dx + dz * dz;
    enemy.stuckTime = moved < 0.0004 ? enemy.stuckTime + dt : 0;
    if (enemy.stuckTime > 1) {
      enemy.flankSign *= -1;
      enemy.target.add(new THREE.Vector3(enemy.flankSign * 4, 0, -enemy.flankSign * 3));
      enemy.stuckTime = 0;
    }
    enemy.lastPosition.copy(enemy.root.position);
  }

  beginExpeditionBreach(enemy) {
    const target=this.player.position.clone();
    const surface=this.arena?.getSurfaceHeight?.(target,{currentY:target.y-1,above:1.6,below:8});
    if(this.arena?.getSurfaceHeight && !Number.isFinite(surface))return false;
    const warning=this.hazards.next();
    if(!warning)return false;
    const telegraph=1.45;
    const radius=enemy.config.rift?.radius?.[enemy.elitePhase-1]??3.4;
    warning.active=true;warning.mesh.visible=true;warning.verticalBound=true;warning.armed=false;
    warning.color=enemy.config.rift?.hazardColor??enemy.config.color;
    warning.mesh.position.set(target.x,(Number.isFinite(surface)?surface:0)+.055,target.z);
    warning.radius=radius;warning.mesh.scale.setScalar(radius);warning.mesh.material.color.set(warning.color);warning.mesh.material.opacity=.35;
    warning.telegraph=telegraph+.05;warning.duration=1.1;warning.tick=0;warning.damage=Math.min(18,enemy.config.hazardDamage??13);
    this.beginAttack(enemy,'breach',telegraph);
    enemy.pendingAttack.warning=warning;enemy.pendingAttack.lockMovement=true;enemy.pendingAttack.interruptDamage=0;
    return true;
  }

  beginAttack(enemy, kind, telegraph) {
    enemy.pendingAttack = { kind, remaining: telegraph, duration: telegraph, lockMovement: kind === 'hazard' || kind === 'melee' };
    enemy.telegraph = telegraph;
    this.audio?.playEffect?.('enemyTelegraph', { position: enemy.root.position, pitch: kind === 'hazard' ? 0.58 : 1.05 });
    this.eventBus?.emit?.('enemy:telegraph', { id: enemy.id, type: enemy.type, attack: kind, duration: telegraph });
  }

  updateAttack(enemy, dt) {
    if (!enemy.pendingAttack) return;
    enemy.pendingAttack.remaining -= dt;
    enemy.telegraph = Math.max(0, enemy.pendingAttack.remaining);
    if (enemy.pendingAttack.remaining > 0) return;
    const attack=enemy.pendingAttack;
    const kind = attack.kind;
    enemy.pendingAttack = null;
    const recoveryDuration = kind === 'melee' ? 0.26 : kind === 'hazard' ? 0.38 : 0.18;
    enemy.visualRecovery = { kind, duration: recoveryDuration, remaining: recoveryDuration };
    if (this.breachAI && attack.signature) {
      for(const zone of attack.zones){zone.armed=true;zone.telegraph=.01;}
      enemy.exposedFor=attack.profile.recovery;enemy.attackCooldown=attack.profile.recovery+.3;
      this.eventBus?.emit?.('enemy:exposed',{id:enemy.id,type:enemy.type,duration:enemy.exposedFor});
    } else if(this.breachAI && attack.selfRecharge) {
      enemy.shield=Math.min(enemy.maxShield,enemy.shield+enemy.config.breach.recharge);
      this.updateShieldVisual(enemy);
      enemy.rechargeCooldown=enemy.config.breach.rest;enemy.attackCooldown=1.6;enemy.exposedFor=1.5;
      this.effects?.spawnShiftPulse?.(enemy.root.position,1.8);
      this.eventBus?.emit?.('enemy:exposed',{id:enemy.id,type:enemy.type,duration:enemy.exposedFor});
    } else if ((this.expeditionAI || this.breachAI) && attack.support) this.executeExpeditionSupport(enemy,attack);
    else if (this.expeditionAI && kind==='breach') {
      if(attack.warning){attack.warning.armed=true;attack.warning.telegraph=.01;}
      enemy.exposedFor=1.8;enemy.attackCooldown=2.15;
      this.eventBus?.emit?.('enemy:exposed',{id:enemy.id,type:enemy.type,duration:1.8});
    } else if (kind === 'melee') this.executeMelee(enemy);
    else if (kind === 'burst') this.executeBurst(enemy);
    else if (kind === 'orbVolley') this.executeOrbVolley(enemy);
    else if (kind === 'hazard') this.executeHazard(enemy);
  }

  executeMelee(enemy) {
    const distance = enemy.root.position.distanceTo(this.player.position);
    if (distance <= 2.55 && (this.arena?.hasLineOfSight?.(enemy.root.position, this.player.position) ?? true)) {
      this.player.damage?.(enemy.config.damage ?? 18, { source: enemy.type, position: enemy.root.position, cause: 'Клинки охотника' });
      this.eventBus?.emit?.('combat:player-hit', { damage: enemy.config.damage ?? 18, source: enemy.root.position.clone(), cause: 'Клинки охотника' });
    } else if(this.breachAI){
      enemy.exposedFor=enemy.type==='skitter'?.9:.7;
      this.eventBus?.emit?.('enemy:exposed',{id:enemy.id,type:enemy.type,duration:enemy.exposedFor});
    }
    enemy.attackCooldown = Math.max(enemy.exposedFor??0,enemy.config.rift?.rest ?? (this.difficulty === 'hard' ? 0.85 : 1.15));
  }

  executeBurst(enemy) {
    const origin = getEnemyAnchorPosition(enemy, 'muzzle', 1.35);
    const target = this.player.position.clone().add(new THREE.Vector3(0, 1, 0));
    const accuracy = (enemy.config.accuracy ?? 0.78) * (this.difficulty === 'easy' ? 0.72 : this.difficulty === 'hard' ? 1.08 : 1);
    for (let shot = 0; shot < (enemy.config.rift?.burst ?? 3); shot += 1) {
      const direction = target.clone().sub(origin).normalize();
      direction.x += (this.random() - 0.5) * (1 - accuracy) * 0.24;
      direction.y += (this.random() - 0.5) * (1 - accuracy) * 0.18;
      direction.z += (this.random() - 0.5) * (1 - accuracy) * 0.24;
      this.spawnProjectile(origin, direction.normalize(), 19 + shot * 1.2, enemy.config.damage ?? 8, enemy.config.rift ? enemy.config.color : 0xffa43a, 0.16);
    }
    enemy.attackCooldown = enemy.config.rift?.rest ?? (this.difficulty === 'hard' ? 1.15 : 1.65);
  }

  executeOrbVolley(enemy) {
    const origin = getEnemyAnchorPosition(enemy, 'orbAnchor', 1.65);
    const base = this.player.position.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(origin).normalize();
    const count = enemy.config.rift?.count?.[enemy.elitePhase-1] ?? (enemy.elitePhase >= 3 ? 7 : 5);
    for (let index = 0; index < count; index += 1) {
      const angle = (index - (count - 1) / 2) * 0.075;
      const direction = base.clone().applyAxisAngle(UP, angle);
      this.spawnProjectile(origin, direction, enemy.elitePhase >= 3 ? 13 : 10.5, enemy.config.damage ?? 13, enemy.config.rift ? enemy.config.color : 0xb56cff, 0.25);
    }
    enemy.attackCooldown = enemy.config.rift?.rest ?? (enemy.elitePhase >= 3 ? 1.05 : 1.55);
  }

  executeHazard(enemy) {
    const target=this.player.position.clone();
    if(!this.breachAI)target.add(this.player.velocity?.clone?.().multiplyScalar(0.45) ?? new THREE.Vector3());
    const profile=enemy.config.rift;
    const surface=this.breachAI ? this.signatureSurface(target,target.y-1)
      : profile ? this.arena?.getSurfaceHeight?.(target,{currentY:target.y-1,above:1.6,below:8}) : null;
    // On new multilevel maps avoid an invisible field over unsupported voids.
    if((profile||this.breachAI) && this.arena?.getSurfaceHeight && !Number.isFinite(surface)){
      enemy.attackCooldown=(profile?.rest??1.7)+.7;
      return;
    }
    const hazard = this.hazards.next(!this.breachAI&&!this.expeditionAI);
    if(!hazard){enemy.attackCooldown=1.2;return;}
    hazard.mesh.position.set(target.x, Number.isFinite(surface) ? surface+(this.breachAI ? .06 : .055) : .055, target.z);
    hazard.verticalBound=Boolean(profile)||this.breachAI;
    if(this.breachAI){
      hazard.mesh.geometry=this.hazards.signatureDisk;
      hazard.signature={nextHitAt:0,ownerId:enemy.id};hazard.warningDuration=1.5;
    }
    hazard.armed=true;
    hazard.color=profile?.hazardColor ?? 0xb56cff;
    hazard.radius = profile?.radius?.[enemy.elitePhase-1] ?? (enemy.elitePhase >= 3 ? 3.8 : 3.1);
    hazard.mesh.scale.setScalar(hazard.radius);
    hazard.mesh.material.color.set(hazard.color);
    hazard.telegraph = this.breachAI?1.5:1.25;
    hazard.duration = profile?.hazardDuration ?? 4.2;
    hazard.tick = 0;
    hazard.damage = enemy.config.hazardDamage ?? 13;
    enemy.attackCooldown = profile ? profile.rest+.7 : 2.4;
  }

  spawnProjectile(origin, direction, speed, damage, color, radius) {
    const projectile = this.projectiles.next();
    projectile.mesh.position.copy(origin);
    projectile.previous.copy(origin);
    projectile.velocity.copy(direction).multiplyScalar(speed);
    projectile.damage = damage;
    projectile.radius = radius;
    projectile.life = 4;
    projectile.color = color;
    projectile.mesh.material.color.set(color);
    projectile.mesh.scale.setScalar(radius / 0.12);
    this.audio?.playEffect?.('enemyShot', { position: origin, pitch: 0.9 + this.random() * 0.2 });
  }

  updateProjectiles(dt) {
    for (const projectile of this.projectiles.items) {
      if (!projectile.active) continue;
      projectile.life -= dt;
      projectile.previous.copy(projectile.mesh.position);
      projectile.mesh.position.addScaledVector(projectile.velocity, dt);
      projectile.mesh.rotation.x += dt * 7;
      projectile.mesh.rotation.y += dt * 9;
      const delta = this.tempDirection.subVectors(projectile.mesh.position, projectile.previous);
      const distance = delta.length();
      const direction = distance > 0 ? delta.multiplyScalar(1 / distance) : delta;
      const worldHit = distance > 0 ? this.arena?.raycastWorld?.(projectile.previous, direction, distance + projectile.radius) : null;
      const playerPoint = this.tempPlayer.copy(this.player.position);
      playerPoint.y += 0.9;
      const playerAlongSegment = distance > 0
        ? THREE.MathUtils.clamp(this.tempProjectileToPlayer.subVectors(playerPoint, projectile.previous).dot(direction), 0, distance)
        : 0;
      const closestToPlayer = this.tempProjectileClosest.copy(direction).multiplyScalar(playerAlongSegment).add(projectile.previous);
      const playerHit = closestToPlayer.distanceToSquared(playerPoint) <= (projectile.radius + 0.55) ** 2;
      const playerHitDistance = playerHit ? Math.max(0, playerAlongSegment - projectile.radius) : Infinity;
      const worldHitDistance = worldHit?.distance ?? Infinity;

      if (worldHitDistance <= playerHitDistance && worldHitDistance <= distance + projectile.radius) {
        this.effects.spawnImpact(worldHit.point ?? projectile.mesh.position, worldHit.normal ?? UP, projectile.color, 6);
        this.deactivateProjectile(projectile);
        continue;
      }
      if (playerHit) {
        this.player.damage?.(projectile.damage, { source: 'enemyProjectile', position: projectile.previous, cause: 'Импульс противника' });
        this.eventBus?.emit?.('combat:player-hit', { damage: projectile.damage, source: projectile.previous.clone(), cause: 'Импульс противника' });
        this.effects.spawnImpact(closestToPlayer, projectile.velocity.clone().negate().normalize(), 0xff617c, 9);
        this.deactivateProjectile(projectile);
        continue;
      }
      if (projectile.life <= 0) this.deactivateProjectile(projectile);
    }
  }

  deactivateProjectile(projectile) {
    projectile.active = false;
    projectile.mesh.visible = false;
  }

  updateHazards(dt) {
    this.hazardClock+=Math.max(0,dt);
    for (const hazard of this.hazards.items) {
      if (!hazard.active) continue;
      if(!hazard.signature && !this.hitReactionReducedMotion)hazard.mesh.rotation.z += dt * 0.35;
      if (hazard.telegraph > 0) {
        hazard.telegraph = hazard.armed===false ? Math.max(.02,hazard.telegraph-dt) : hazard.telegraph-dt;
        hazard.mesh.material.opacity = hazard.signature ? .22+.18*(1-THREE.MathUtils.clamp(hazard.telegraph/hazard.warningDuration,0,1)) : 0.18 + Math.sin(hazard.telegraph * 18) * 0.12;
        if (hazard.telegraph <= 0) {
          hazard.mesh.material.color.set(hazard.verticalBound ? hazard.color : 0xff446f);
          hazard.mesh.material.opacity = 0.55;
          if(!hazard.signature)this.effects.spawnExplosion?.(hazard.mesh.position, hazard.radius, hazard.color ?? 0xb56cff);
        }
        continue;
      }
      hazard.duration -= dt;
      if(hazard.duration<=0){hazard.active=false;hazard.mesh.visible=false;hazard.signature=null;continue;}
      hazard.tick -= dt;
      hazard.mesh.material.opacity = hazard.signature ? .48 : 0.32 + Math.sin(hazard.duration * 9) * 0.11;
      const dx = this.player.position.x - hazard.mesh.position.x;
      const dz = this.player.position.z - hazard.mesh.position.z;
      const radial=dx*dx+dz*dz;
      const signature=hazard.signature;
      // The overwhelming majority of active fields are remote from the
      // player. Avoid two world raycasts for every such field per frame.
      const cooldownSafe=signature ? this.hazardClock>=signature.nextHitAt : hazard.tick<=0;
      if(!cooldownSafe || radial>hazard.radius*hazard.radius || radial<hazard.innerRadius*hazard.innerRadius)continue;
      let deckSafe=!hazard.verticalBound || Math.abs(this.player.position.y-hazard.mesh.position.y)<2.8;
      if(signature && deckSafe && this.arena?.getSurfaceHeight){
        const playerFloor=this.signatureSurface(this.player.position,this.player.position.y-1);
        deckSafe=Number.isFinite(playerFloor)&&Math.abs(playerFloor-(hazard.mesh.position.y-.06))<.8;
      }
      if(signature && deckSafe && this.arena?.hasLineOfSight){
        const from=this.tempFrom.copy(hazard.mesh.position);from.y+=1;
        deckSafe=this.arena.hasLineOfSight(from,this.player.position);
      }
      if (deckSafe) {
        hazard.tick = .72;
        if(signature)signature.nextHitAt=this.hazardClock+.85;
        const cause=signature?'Резонанс хранителя':'Фазовый разлом';
        this.player.damage?.(hazard.damage, { source: 'wardenHazard', position: hazard.mesh.position, cause });
        this.eventBus?.emit?.('combat:player-hit', { damage: hazard.damage, source: hazard.mesh.position.clone(), cause });
      }
    }
  }

  updatePickups(dt) {
    for (const pickup of this.pickups.items) {
      if (!pickup.active) continue;
      pickup.age += dt;
      pickup.mesh.rotation.y += dt * 1.8;
      pickup.mesh.position.y = pickup.mesh.userData.baseY + Math.sin(pickup.age * 3) * 0.12;
      if (pickup.mesh.position.distanceToSquared(this.player.position) < 1.75) {
        pickup.active = false;
        pickup.mesh.visible = false;
        this.audio?.playUI?.('pickup', { pitch: pickup.type === 'health' ? 1.15 : 0.92 });
        this.eventBus?.emit?.('pickup:collected', { type: pickup.type, value: pickup.value });
      } else if (pickup.age > 20) {
        pickup.active = false;
        pickup.mesh.visible = false;
      }
    }
  }

  spawnPickup(position, guaranteed = false) {
    if (!guaranteed && this.random() > 0.34) return;
    const pickup = this.pickups.next();
    const needsHealth = (this.player.health ?? 100) < (this.player.maxHealth ?? 100) * 0.55;
    pickup.type = needsHealth && this.random() < 0.58 ? 'health' : this.random() < 0.72 ? 'ammo' : 'armor';
    pickup.value = pickup.type === 'health' ? 24 : pickup.type === 'armor' ? 18 : 28;
    pickup.mesh.geometry = this.pickups.geometries[pickup.type];
    pickup.mesh.material.color.set(pickup.type === 'health' ? 0x55f29a : pickup.type === 'armor' ? 0x5ee7ff : 0xffd45b);
    pickup.mesh.material.emissive.set(pickup.mesh.material.color);
    pickup.mesh.position.copy(position).add(new THREE.Vector3(0, 0.55, 0));
    pickup.mesh.userData.baseY = pickup.mesh.position.y;
  }

  onNoise({ origin, loudness = 1 }) {
    if (!origin) return;
    const radiusSq = (24 * loudness) ** 2;
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.root.position.distanceToSquared(origin) > radiusSq) continue;
      enemy.lastKnown.copy(origin);
      enemy.lastHeardAge = 0;
      if (enemy.state === 'patrol' || enemy.state === 'search') this.setState(enemy, 'suspicious');
    }
  }

  assignAttackTokens() {
    if(this.expeditionAI||this.breachAI)for(const enemy of this.enemies)enemy.hasAttackToken=false;
    const candidates = this.enemies
      .filter((enemy) => !enemy.dead && !isEliteEnemy(enemy.type) && ['combat', 'flank', 'takeCover'].includes(enemy.state))
      .sort((a, b) => a.root.position.distanceToSquared(this.player.position) - b.root.position.distanceToSquared(this.player.position));
    candidates.forEach((enemy, index) => { enemy.hasAttackToken = index < this.maxAttackers; });
    for (const enemy of this.enemies) if (isEliteEnemy(enemy.type) && !enemy.dead) enemy.hasAttackToken = true;
  }

  setState(enemy, state) {
    if (enemy.state === state) return;
    const previous = enemy.state;
    enemy.state = state;
    enemy.stateTime = 0;
    this.eventBus?.emit?.('enemy:state', { id: enemy.id, type: enemy.type, previous, state });
  }

  raycast(origin, direction, maxDistance = Infinity) {
    // Raycaster uses matrixWorld rather than local transforms. Enemies are moved
    // during fixed updates, so multiple simulation steps can happen before the
    // renderer gets a chance to refresh those matrices.
    this.group.updateMatrixWorld(true);
    if (!finiteVector(origin) || !finiteVector(direction) || direction.lengthSq() < 1e-8) return null;
    this.tempDirection.copy(direction).normalize();
    this.raycaster.set(origin, this.tempDirection);
    this.raycaster.near = 0;
    this.raycaster.far = Number.isFinite(maxDistance) ? Math.max(0, maxDistance) : Infinity;
    const intersections = this.raycaster.intersectObjects(this.hitMeshes, true);
    for (const intersection of intersections) {
      if (!Number.isFinite(intersection.distance) || !finiteVector(intersection.point)) continue;
      const enemyId = userDataFromAncestors(intersection.object, 'enemyId');
      const enemy = this.byId.get(enemyId);
      if (!enemy || enemy.dead || !enemy.root.visible) continue;
      return {
        enemy,
        point: intersection.point,
        distance: intersection.distance,
        zone: userDataFromAncestors(intersection.object, 'hitZone') ?? 'body',
        normal: intersection.face?.normal?.clone?.(),
      };
    }
    return null;
  }

  updateShieldVisual(enemy) {
    const shield = enemy.root.userData.shield;
    if (!shield) return;
    const shieldMaterial = shield.material;
    const minOpacity = shieldMaterial.userData.minOpacity ?? 0.08;
    const maxOpacity = shieldMaterial.userData.maxOpacity ?? 0.37;
    const ratio = enemy.maxShield > 0 ? THREE.MathUtils.clamp(enemy.shield / enemy.maxShield, 0, 1) : 0;
    shieldMaterial.opacity = minOpacity + ratio * (maxOpacity - minOpacity);
    shield.visible = enemy.shield > 0;
  }

  triggerHitReaction(enemy, amount, context = {}, { shieldOnly = false, killed = false } = {}) {
    if (!enemy?.hitReaction || this.hitReactionReducedMotion || this.hitReactionIntensity <= 0) return false;
    const provided = context.direction;
    const providedLengthSq = finiteVector(provided)
      ? provided.x * provided.x + provided.y * provided.y + provided.z * provided.z
      : 0;
    if (providedLengthSq > 1e-8) {
      this.tempHitDirection.copy(provided);
    } else if (finiteVector(this.player?.position)) {
      this.tempHitDirection.subVectors(enemy.root.position, this.player.position);
    } else {
      this.tempHitDirection.copy(enemy.forward);
    }
    if (!finiteVector(this.tempHitDirection) || this.tempHitDirection.lengthSq() < 1e-8) return false;
    this.tempHitDirection.normalize();

    const reaction = enemy.hitReaction;
    const staggerThreshold = Number(enemy.config.staggerThreshold) || enemy.maxHealth * 0.35;
    const damageRatio = THREE.MathUtils.clamp(Number(amount) / Math.max(1, staggerThreshold), 0, 1);
    const zone = context.zone === 'head' ? 'head' : context.zone === 'limb' ? 'limb' : 'body';
    const zoneScale = zone === 'head' ? 1.22 : zone === 'limb' ? 0.76 : 1;
    const massScale = isEliteEnemy(enemy.type) ? 0.5 : enemyArchetype(enemy.type) === 'hunter' ? 0.86 : 1;
    const shieldScale = shieldOnly ? 0.28 : 1;
    const lethalScale = killed ? 1.18 : 1;
    const impulse = THREE.MathUtils.clamp(
      (0.12 + damageRatio * 0.88)
        * zoneScale
        * massScale
        * shieldScale
        * lethalScale
        * this.hitReactionIntensity,
      0,
      1.2,
    );
    if (impulse <= 0) return false;

    const carry = reaction.remaining > 0 ? reaction.strength * 0.32 : 0;
    let worldX = reaction.worldX * carry + this.tempHitDirection.x * impulse;
    let worldY = reaction.worldY * carry + this.tempHitDirection.y * impulse;
    let worldZ = reaction.worldZ * carry + this.tempHitDirection.z * impulse;
    const length = Math.hypot(worldX, worldY, worldZ);
    if (length > 1e-8) {
      worldX /= length;
      worldY /= length;
      worldZ /= length;
    } else {
      worldX = this.tempHitDirection.x;
      worldY = this.tempHitDirection.y;
      worldZ = this.tempHitDirection.z;
    }
    reaction.worldX = worldX;
    reaction.worldY = worldY;
    reaction.worldZ = worldZ;
    reaction.strength = THREE.MathUtils.clamp(carry + impulse, 0, 1.2);
    reaction.zone = zone;
    reaction.duration = killed ? 0.3 : zone === 'head' ? 0.24 : zone === 'limb' ? 0.17 : 0.2;
    reaction.remaining = reaction.duration;
    return true;
  }

  damage(enemyOrId, amount, context = {}) {
    const enemy = typeof enemyOrId === 'string' ? this.byId.get(enemyOrId) : enemyOrId;
    if (!enemy || enemy.dead || !Number.isFinite(amount) || amount <= 0) return { applied: 0, killed: false };
    if(this.breachAI && (enemy.pendingAttack?.signature || enemy.pendingAttack?.selfRecharge)){
      const attack=enemy.pendingAttack;
      attack.interruptDamage+=amount;
      if(attack.interruptDamage>=(attack.profile?.interrupt??24))this.cancelBreachAttack(enemy);
    }
    if((this.expeditionAI||this.breachAI) && enemy.pendingAttack && (enemy.pendingAttack.support || enemy.pendingAttack.kind==='breach')){
      enemy.pendingAttack.interruptDamage=(enemy.pendingAttack.interruptDamage??0)+amount;
      if(enemy.pendingAttack.interruptDamage>=(enemy.pendingAttack.support?22:95))this.cancelExpeditionAttack(enemy);
    }
    let remaining = amount;
    if((this.expeditionAI||this.breachAI) && enemy.wardRemaining>0 && this.byId.get(enemy.wardSource)?.dead===false)remaining*=.8;
    let absorbed = 0;
    if (enemy.shield > 0) {
      absorbed = Math.min(enemy.shield, remaining);
      enemy.shield -= absorbed;
      remaining -= absorbed;
      this.updateShieldVisual(enemy);
      this.effects.spawnImpact(context.point ?? enemy.root.position, context.direction?.clone?.().negate?.() ?? UP, 0xb56cff, 7);
    }
    const healthDamage=remaining*((this.expeditionAI||this.breachAI)&&enemy.exposedFor>0?1.25:1);
    if (remaining > 0) enemy.health -= healthDamage;
    const applied=(this.expeditionAI||this.breachAI)?absorbed+healthDamage:amount;
    this.setState(enemy, 'combat');
    enemy.lastKnown.copy(this.player.position);
    const killed = enemy.health <= 0;
    this.triggerHitReaction(enemy, applied, context, { shieldOnly: absorbed > 0 && remaining <= 0, killed });
    if (killed) this.kill(enemy, context);
    else this.eventBus?.emit?.('enemy:damaged', { id: enemy.id, type: enemy.type, amount:applied, health: enemy.health, maxHealth: enemy.maxHealth, shield: enemy.shield });
    return { applied, killed, health: Math.max(0, enemy.health), shield: enemy.shield };
  }

  kill(enemy, context = {}) {
    if(this.expeditionAI||this.breachAI){
      this.cancelBreachAttack(enemy,'destroyed');
      this.cancelExpeditionAttack(enemy,'destroyed');
      for(const ally of this.enemies)if(ally.wardSource===enemy.id){ally.wardRemaining=0;ally.wardSource=null;}
      for(const zone of this.hazards.items)if(zone.signature?.ownerId===enemy.id){zone.active=false;zone.mesh.visible=false;zone.signature=null;}
    }
    enemy.dead = true;
    enemy.state = 'dead';
    enemy.health = 0;
    enemy.pendingAttack = null;
    enemy.hasAttackToken = false;
    enemy.velocity.set(0, 0, 0);
    if (this.hitReactionIntensity > 0 && !this.hitReactionReducedMotion) {
      const reaction = enemy.hitReaction;
      const forwardX = Number.isFinite(enemy.forward?.x) ? enemy.forward.x : Math.sin(enemy.root.rotation.y);
      const forwardZ = Number.isFinite(enemy.forward?.z) ? enemy.forward.z : Math.cos(enemy.root.rotation.y);
      const rightX = forwardZ;
      const rightZ = -forwardX;
      const localX = reaction ? reaction.worldX * rightX + reaction.worldZ * rightZ : 0;
      const localZ = reaction ? reaction.worldX * forwardX + reaction.worldZ * forwardZ : 0;
      enemy.deathLeanX = Math.abs(localX) > 0.05 ? localX : enemy.flankSign * 0.35;
      enemy.deathLeanZ = Math.abs(localZ) > 0.05 ? localZ : -0.65;
    } else {
      enemy.deathLeanX = 0;
      enemy.deathLeanZ = 0;
    }
    for (const mesh of enemy.hitMeshes) {
      const index = this.hitMeshes.indexOf(mesh);
      if (index >= 0) this.hitMeshes.splice(index, 1);
    }
    const position = enemy.root.position.clone().add(new THREE.Vector3(0, 1, 0));
    this.effects.spawnEnemyDeath(position, enemy.config.color ?? ENEMY_COLORS[enemy.type], isEliteEnemy(enemy.type) ? 1.8 : 1);
    this.audio?.playEffect?.('enemyDeath', { position, pitch: isEliteEnemy(enemy.type) ? 0.48 : 0.85 + this.random() * 0.3 });
    this.spawnPickup(enemy.root.position, isEliteEnemy(enemy.type));
    this.eventBus?.emit?.('enemy:killed', {
      id: enemy.id,
      type: enemy.type,
      elite: isEliteEnemy(enemy.type),
      headshot: context.zone === 'head',
      airborne: this.player?.grounded === false,
      sliding: this.player?.isSliding === true,
      wallRunning: this.player?.isWallRunning === true || this.player?.wallRunning === true || this.player?.getParkourState?.()?.wallRunning === true,
      explosive: String(context.weapon ?? '').includes('blast') || String(context.weapon ?? '').includes('explosion'),
      weapon: context.weapon,
      position: enemy.root.position.clone(),
      score: enemy.config.score ?? (isEliteEnemy(enemy.type) ? 2500 : enemyArchetype(enemy.type) === 'hunter' ? 250 : 180),
    });
  }

  damageInRadius(position, radius, damage, context = {}) {
    const radiusSq = radius * radius;
    let hits = 0;
    let kills = 0;
    let totalDamage = 0;
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.root.position.distanceToSquared(position) > radiusSq) continue;
      if (!(this.arena?.hasLineOfSight?.(position, enemy.root.position) ?? true)) continue;
      const distance = Math.sqrt(enemy.root.position.distanceToSquared(position));
      const amount = damage * (1 - THREE.MathUtils.clamp(distance / radius, 0, 1) * 0.72);
      this.tempRadialDirection.subVectors(enemy.root.position, position);
      if (this.tempRadialDirection.lengthSq() < 1e-8) this.tempRadialDirection.copy(enemy.forward);
      else this.tempRadialDirection.normalize();
      const outcome = this.damage(enemy, amount, {
        ...context,
        point: enemy.root.position.clone(),
        zone: 'body',
        direction: this.tempRadialDirection,
      });
      hits += 1;
      kills += Number(Boolean(outcome?.killed));
      const applied = Number(outcome?.applied);
      totalDamage += Number.isFinite(applied) ? Math.max(0, applied) : amount;
    }
    return context.returnSummary === true
      ? { hits, kills, damage: totalDamage }
      : hits;
  }

  killAll() {
    for (const enemy of this.enemies) if (!enemy.dead) this.kill(enemy, { source: 'debug', zone: 'body' });
  }

  get activeCount() {
    return this.enemies.reduce((count, enemy) => count + Number(!enemy.dead), 0);
  }

  get eliteAlive() {
    return this.enemies.some((enemy) => !enemy.dead && isEliteEnemy(enemy.type));
  }

  getNearestAIState() {
    return this.enemies
      .filter((enemy) => !enemy.dead)
      .sort((a, b) => a.root.position.distanceToSquared(this.player.position) - b.root.position.distanceToSquared(this.player.position))[0]?.state ?? '—';
  }

  getDebugData() {
    return this.enemies.filter((enemy) => !enemy.dead).map((enemy) => ({
      id: enemy.id,
      type: enemy.type,
      state: enemy.state,
      position: enemy.root.position.clone(),
      target: enemy.target.clone(),
      lastKnown: enemy.lastKnown.clone(),
      attackToken: enemy.hasAttackToken,
    }));
  }

  reset() {
    for (const enemy of this.enemies) {
      this.group.remove(enemy.root);
      disposeEnemyVisual(enemy.root);
    }
    this.enemies.length = 0;
    this.hitMeshes.length = 0;
    this.byId.clear();
    for (const projectile of this.projectiles.items) this.deactivateProjectile(projectile);
    for (const hazard of this.hazards.items) {
      hazard.active = false;
      hazard.mesh.visible = false;
      hazard.signature=null;hazard.innerRadius=0;hazard.mesh.geometry=this.hazards.geometry;
    }
    for (const pickup of this.pickups.items) {
      pickup.active = false;
      pickup.mesh.visible = false;
    }
    this.aiFrozen = false;
    this.expeditionAI = false;
    this.breachAI = false;this.hazardClock=0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.reset();
    this.scene.remove(this.group);
    for (const unsubscribe of this.unsubscribers) unsubscribe?.();
    for (const projectile of this.projectiles.items) {
      this.scene.remove(projectile.mesh);
      projectile.mesh.material.dispose();
    }
    this.projectiles.geometry.dispose();
    for (const hazard of this.hazards.items) {
      this.scene.remove(hazard.mesh);
      hazard.mesh.material.dispose();
    }
    this.hazards.geometry.dispose();this.hazards.signatureDisk.dispose();this.hazards.signatureRing.dispose();
    for (const pickup of this.pickups.items) {
      this.scene.remove(pickup.mesh);
      pickup.mesh.material.dispose();
    }
    Object.values(this.pickups.geometries).forEach(geometry=>geometry.dispose());
  }
}

export default EnemySystem;
