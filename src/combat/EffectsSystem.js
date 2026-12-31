import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

function makePool(size, factory) {
  const items = Array.from({ length: size }, (_, index) => {
    const object = factory(index);
    object.visible = false;
    object.userData.life = 0;
    object.userData.duration ??= 1;
    return object;
  });
  let cursor = 0;
  return {
    items,
    limit: items.length,
    setLimit(count) {
      this.limit = Math.max(1, Math.min(items.length, Math.floor(count)));
      cursor %= this.limit;
      for (let i=this.limit; i<items.length; i++) items[i].visible=false;
    },
    next() {
      const item = items[cursor];
      cursor = (cursor + 1) % this.limit;
      item.visible = true;
      item.userData.life = item.userData.duration;
      return item;
    },
  };
}

export class EffectsSystem {
  constructor({ scene, camera, eventBus, quality = 'high', reducedMotion = false, screenFlash = 0.65 }) {
    this.scene = scene;
    this.camera = camera;
    this.eventBus = eventBus;
    this._quality = quality;
    this.reducedMotion = Boolean(reducedMotion);
    this.screenFlash = Math.min(1, Math.max(0, Number.isFinite(screenFlash) ? screenFlash : .65));
    this.group = new THREE.Group();
    this.group.name = 'Pooled effects';
    this.scene.add(this.group);

    const tracerGeometry = new THREE.CylinderGeometry(0.012, 0.026, 1, 5, 1, true);
    const particleGeometry = new THREE.IcosahedronGeometry(0.045, 0);
    const flashParts=[new THREE.IcosahedronGeometry(.15,0), ...[0,1,2].map(axis=>{
      const g=new THREE.OctahedronGeometry(.28,0);
      if(axis===0)g.scale(1,.17,.17);
      if(axis===1)g.scale(.17,1,.17);
      if(axis===2)g.scale(.17,.17,1);
      return g;
    })];
    const flashGeometry=mergeGeometries(flashParts);flashParts.forEach(g=>g.dispose());
    const ringParts=[new THREE.RingGeometry(.19,.225,36),new THREE.RingGeometry(.12,.145,36)];
    for(let i=0;i<8;i++)ringParts.push(new THREE.RingGeometry(.25,.28,4,1,i*Math.PI/4,.24));
    const ringGeometry=mergeGeometries(ringParts);ringParts.forEach(g=>g.dispose());

    this.tracers = makePool(34, () => {
      const mesh = new THREE.Mesh(
        tracerGeometry,
        new THREE.MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      mesh.userData.duration = 0.075;
      this.group.add(mesh);
      return mesh;
    });

    this.particles = makePool(110, () => {
      const mesh = new THREE.Mesh(
        particleGeometry,
        new THREE.MeshBasicMaterial({ color: 0xffb34e, transparent: true, opacity: 1, depthWrite: false }),
      );
      mesh.userData.duration = 0.45;
      mesh.userData.velocity = new THREE.Vector3();
      mesh.userData.gravity = 7;
      this.group.add(mesh);
      return mesh;
    });

    this.flashes = makePool(20, () => {
      const mesh = new THREE.Mesh(
        flashGeometry,
        new THREE.MeshBasicMaterial({ color: 0xa7f6ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      mesh.userData.duration = 0.11;
      this.group.add(mesh);
      return mesh;
    });

    this.rings = makePool(18, () => {
      const mesh = new THREE.Mesh(
        ringGeometry,
        new THREE.MeshBasicMaterial({ color: 0xe960ff, side: THREE.DoubleSide, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      mesh.userData.duration = 0.55;
      this.group.add(mesh);
      return mesh;
    });

    // Distinct impact halos are deliberately budgeted apart from event and
    // progression rings, so crowded combat cannot overwrite map feedback.
    const haloGeometry = new THREE.RingGeometry(.19, .23, 16, 1);
    this.impactHalos = makePool(12, () => {
      const mesh = new THREE.Mesh(haloGeometry, new THREE.MeshBasicMaterial({
        color: 0xbaf5ff, side: THREE.DoubleSide, transparent: true,
        opacity: .46, depthWrite: false,
      }));
      mesh.userData.duration = .19;
      this.group.add(mesh);
      return mesh;
    });
    this.quality=quality;
    this.tempStart = new THREE.Vector3();
    this.tempEnd = new THREE.Vector3();
    this.tempDirection = new THREE.Vector3();
    this.tempMid = new THREE.Vector3();
    this.unsubscribeSettings = this.eventBus?.on?.('settings:changed', ({ settings }) => {
      this.applySettings(settings);
    });
  }

  get quality() { return this._quality; }
  set quality(value) {
    this._quality = ['low','medium','high'].includes(value) ? value : 'medium';
    if (!this.impactHalos) return;
    // Pools are allocated once, with a live budget. Changes can both lower
    // and restore density without rebuilding the scene or touching saves.
    const budget = this._quality==='low' ? .42 : this._quality==='medium' ? .7 : 1;
    for (const pool of [this.tracers,this.particles,this.flashes,this.rings,this.impactHalos]) pool.setLimit(pool.items.length*budget);
  }

  applySettings(settings={}) {
    if (settings.graphics?.particles) this.quality=settings.graphics.particles;
    if (typeof settings.accessibility?.reducedMotion==='boolean') this.reducedMotion=settings.accessibility.reducedMotion;
    if (Number.isFinite(settings.accessibility?.screenFlash)) this.screenFlash=Math.min(1,Math.max(0,settings.accessibility.screenFlash));
    if (this.reducedMotion || this.screenFlash===0) {
      for (const item of this.impactHalos.items) item.visible=false;
    }
    for (const flash of this.flashes.items) {
      if (this.screenFlash===0) flash.visible=false;
      else if(flash.visible){
        flash.userData.startOpacity=Math.min(flash.userData.startOpacity??1,this._flashOpacity(.95));
        flash.material.opacity=Math.min(flash.material.opacity,flash.userData.startOpacity);
      }
    }
  }

  _flashOpacity(multiplier=1) {
    return this.screenFlash * (this.reducedMotion ? .42 : 1) * multiplier;
  }

  spawnMuzzle(position, direction, color = 0xa7f6ff, intensity = 1) {
    if (this.screenFlash===0) return;
    const flash = this.flashes.next();
    // Death flashes share this pool and use a longer lifetime. Restore the
    // muzzle duration whenever a pooled item changes role.
    flash.userData.duration = 0.11;
    flash.userData.life = flash.userData.duration;
    flash.position.copy(position).addScaledVector(direction, 0.16);
    flash.material.color.set(color);
    flash.scale.setScalar((0.65 + Math.min(2,Math.max(0,intensity))*.45)*(this.reducedMotion ? .72:1));
    flash.userData.startOpacity=this._flashOpacity(.95);
    flash.material.opacity=flash.userData.startOpacity;
  }

  spawnTracer(start, end, color = 0x5ee7ff, width = 1) {
    const tracer = this.tracers.next();
    this.tempStart.copy(start);
    this.tempEnd.copy(end);
    this.tempDirection.subVectors(this.tempEnd, this.tempStart);
    const length = Math.max(0.01, this.tempDirection.length());
    this.tempMid.addVectors(this.tempStart, this.tempEnd).multiplyScalar(0.5);
    tracer.position.copy(this.tempMid);
    tracer.scale.set(width, length, width);
    tracer.quaternion.setFromUnitVectors(UP, this.tempDirection.normalize());
    tracer.material.color.set(color);
    tracer.material.opacity = 0.92;
    tracer.userData.life = tracer.userData.duration;
  }

  spawnImpact(point, normal = UP, color = 0xffb34e, count = 7) {
    const strength = this.quality==='low' ? .42 : this.quality==='medium' ? .72 : 1;
    const max = Math.min(28,Math.max(0,Math.ceil((Number(count)||0)*strength*(this.reducedMotion ? .35:1))));
    if (max && !this.reducedMotion && this.screenFlash>0 && this.quality!=='low' && count>=6) {
      const halo=this.impactHalos.next();
      this.tempDirection.copy(normal);
      if (this.tempDirection.lengthSq()<1e-8) this.tempDirection.copy(UP);
      this.tempDirection.normalize();
      halo.position.copy(point).addScaledVector(this.tempDirection,.035);
      halo.quaternion.setFromUnitVectors(FORWARD,this.tempDirection);
      halo.material.color.set(color);
      halo.scale.setScalar(.42);
      halo.userData.startOpacity=this._flashOpacity(.48);
      halo.material.opacity=halo.userData.startOpacity;
      halo.userData.life=halo.userData.duration;
    }
    for (let index = 0; index < max; index += 1) {
      const particle = this.particles.next();
      particle.position.copy(point).addScaledVector(normal, 0.03);
      particle.material.color.set(color);
      particle.material.opacity = this.reducedMotion ? .36 : .8;
      particle.userData.startOpacity=particle.material.opacity;
      const width=.48+Math.random()*.55;
      // Compact fragments stretch briefly along their motion, then fade.
      particle.scale.set(width,this.reducedMotion?width:width*(1.15+Math.random()*1.25),width);
      particle.userData.life = this.reducedMotion ? .15 : .18 + Math.random() * .28;
      particle.userData.duration = particle.userData.life;
      particle.userData.gravity = 4 + Math.random() * 5;
      particle.userData.velocity
        .copy(normal)
        .multiplyScalar((1.4 + Math.random() * 4)*(this.reducedMotion ? .25:1));
      const velocity=particle.userData.velocity, scatter=this.reducedMotion ? .3:1;
      velocity.x+=(Math.random()-.5)*4*scatter;
      velocity.y+=Math.random()*2.5*scatter;
      velocity.z+=(Math.random()-.5)*4*scatter;
      this.tempDirection.copy(velocity);
      if(this.tempDirection.lengthSq()>1e-8) particle.quaternion.setFromUnitVectors(UP,this.tempDirection.normalize());
      else particle.quaternion.identity();
    }
  }

  spawnEnemyDeath(position, color = 0xff4e86, scale = 1) {
    if (this.screenFlash>0) {
      const flash = this.flashes.next();
      flash.position.copy(position);
      flash.material.color.set(color);
      flash.scale.setScalar(1.4*Math.min(2,Math.max(.15,scale))*(this.reducedMotion ? .65:1));
      flash.userData.duration = this.reducedMotion ? .14 : .24;
      flash.userData.life = flash.userData.duration;
      flash.userData.startOpacity=this._flashOpacity(.9);
      flash.material.opacity=flash.userData.startOpacity;
    }
    this.spawnImpact(position, UP, color, Math.floor(18 * scale));
  }

  spawnExplosion(position, radius = 3, color = 0xff7b3d) {
    const ring = this.rings.next();
    ring.position.copy(position);
    ring.rotation.set(-Math.PI / 2, 0, 0);
    ring.material.color.set(color);
    ring.material.opacity=this.reducedMotion ? .38:.8;
    ring.scale.setScalar(this.reducedMotion?Math.max(.1,radius*3):.1);
    ring.userData.maxScale = radius * 4;
    ring.userData.duration = 0.55;
    ring.userData.life = ring.userData.duration;
    this.spawnEnemyDeath(position, color, Math.min(1.6, radius / 2));
    this.eventBus?.emit?.('effects:explosion', { position: position.clone(), radius });
  }

  spawnTraversalPulse(position, direction = FORWARD, color = 0x5ee7ff, type = 'boost') {
    const launch = type === 'launch';
    const ring = this.rings.next();
    ring.position.copy(position);
    ring.position.y += launch ? 0.14 : 0.65;
    ring.rotation.set(0, 0, 0);
    ring.quaternion.identity();
    if (launch) {
      ring.rotation.x = -Math.PI / 2;
    } else {
      this.tempDirection.copy(direction).setY(0);
      if (this.tempDirection.lengthSq() < 1e-8) this.tempDirection.copy(FORWARD);
      ring.quaternion.setFromUnitVectors(FORWARD, this.tempDirection.normalize());
    }
    ring.material.color.setHex(Number.isFinite(Number(color)) ? Number(color) : 0x5ee7ff);
    ring.material.opacity = 0.9;
    ring.scale.setScalar(0.08);
    ring.userData.maxScale = launch ? 9 : 7;
    ring.userData.duration = launch ? 0.42 : 0.3;
    ring.userData.life = ring.userData.duration;
    return ring;
  }

  spawnShiftPulse(position, radius = 30) {
    const ring = this.rings.next();
    ring.position.copy(position);
    ring.position.y+=.08;
    ring.rotation.set(-Math.PI / 2, 0, 0);
    ring.material.color.set(0xd36bff);
    ring.material.opacity = 0.9;
    ring.scale.setScalar(0.2);
    ring.userData.maxScale = radius * 4;
    ring.userData.duration = 1.25;
    ring.userData.life = ring.userData.duration;
  }

  spawnOverdrivePulse(position, phase = 'start', intensity = 1) {
    const ending = phase === 'end' || phase === 'ended' || phase === false;
    const strength = Math.max(0.25, Number(intensity) || 1);
    const ring = this.rings.next();
    ring.position.copy(position);
    ring.position.y += 0.08;
    ring.rotation.set(-Math.PI / 2, 0, 0);
    ring.material.color.set(ending ? 0x64f4ff : 0xff48c7);
    ring.material.opacity = ending ? 0.68 : 0.95;
    ring.scale.setScalar(ending ? 0.7 : 0.12);
    ring.userData.maxScale = (ending ? 7 : 12) * strength;
    ring.userData.duration = ending ? 0.48 : 0.82;
    ring.userData.life = ring.userData.duration;
    this.eventBus?.emit?.('effects:overdrive-pulse', {
      phase: ending ? 'end' : 'start',
      intensity: strength,
      position: position.clone?.() ?? { ...position },
    });
    return ring;
  }

  update(dt) {
    for (const tracer of this.tracers.items) {
      if (!tracer.visible) continue;
      tracer.userData.life -= dt;
      tracer.material.opacity = Math.max(0, tracer.userData.life / tracer.userData.duration);
      if (tracer.userData.life <= 0) tracer.visible = false;
    }

    for (const particle of this.particles.items) {
      if (!particle.visible) continue;
      particle.userData.life -= dt;
      particle.userData.velocity.y -= particle.userData.gravity * dt;
      particle.position.addScaledVector(particle.userData.velocity, dt);
      particle.material.opacity = Math.max(0, particle.userData.life / particle.userData.duration) * particle.userData.startOpacity;
      particle.scale.multiplyScalar(Math.max(0.92, 1 - dt * 3));
      if (particle.userData.life <= 0) particle.visible = false;
    }

    for (const flash of this.flashes.items) {
      if (!flash.visible) continue;
      flash.userData.life -= dt;
      const ratio = Math.max(0, flash.userData.life / flash.userData.duration);
      flash.material.opacity = ratio * (flash.userData.startOpacity??1);
      if (!this.reducedMotion) flash.scale.multiplyScalar(1 + dt * 5);
      if (flash.userData.life <= 0) flash.visible = false;
    }

    for (const ring of this.rings.items) {
      if (!ring.visible) continue;
      ring.userData.life -= dt;
      const elapsed = 1 - Math.max(0, ring.userData.life / ring.userData.duration);
      const target = ring.userData.maxScale ?? 12;
      ring.scale.setScalar(Math.max(.01, target * (this.reducedMotion ? .76 : 1-Math.pow(1-elapsed,2))));
      ring.material.opacity = Math.max(0, (1 - elapsed) * (this.reducedMotion ? .36:.8));
      if (ring.userData.life <= 0) ring.visible = false;
    }
    for (const halo of this.impactHalos.items) {
      if(!halo.visible)continue;
      halo.userData.life-=dt;
      const ratio=Math.max(0,halo.userData.life/halo.userData.duration);
      halo.material.opacity=ratio*halo.userData.startOpacity;
      halo.scale.setScalar(.42+(.86*(1-ratio)));
      if(halo.userData.life<=0)halo.visible=false;
    }
  }

  get activeCount() {
    let count=0;
    for(const pool of [this.tracers,this.particles,this.flashes,this.rings,this.impactHalos]) for(const item of pool.items) count+=Number(item.visible);
    return count;
  }

  reset() {
    for (const pool of [this.tracers, this.particles, this.flashes, this.rings, this.impactHalos]) {
      for (const object of pool.items) object.visible = false;
    }
  }

  dispose() {
    this.reset();
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    this.scene.remove(this.group);
    for (const pool of [this.tracers, this.particles, this.flashes, this.rings, this.impactHalos]) {
      for (const object of pool.items) object.material.dispose();
      pool.items[0]?.geometry?.dispose();
    }
  }
}

export default EffectsSystem;
