import * as THREE from 'three';
import { VIEWMODEL_LAYER } from '../visuals/modelArt.js';

const RIFT_LIGHTING = Object.freeze({
  'night-city': { sky:0xb6e5ec, ground:0x516071, key:0xffe6c6, fill:0x8acff4, cyan:0x5de9e1, magenta:0xf9a95e, fog:0x234656 },
  'night-district': { sky:0xb8c9ff, ground:0x394263, key:0xb9cfff, fill:0x68b4ff, cyan:0x44c6ff, magenta:0xb163ff, fog:0x172a49 },
  'iron-foundry': { sky:0xffe6ce, ground:0x6a4432, key:0xffdcad, fill:0xe98e4c, cyan:0x7ddef0, magenta:0xff6844, fog:0x573d35 },
  'frost-station': { sky:0xd9f4ff, ground:0x657f90, key:0xe9f9ff, fill:0x8db7e5, cyan:0x73eed9, magenta:0xb7b8ff, fog:0x466578 },
  'orbital-rift': { sky:0xc9d2ff, ground:0x3c2b5e, key:0xe3e1ff, fill:0x899cff, cyan:0x55ddff, magenta:0xc852ff, fog:0x111f39 },
});
const CLASSIC_LIGHTING={sky:0xc9e8ff,ground:0x46566b,key:0xf4f8ff,fill:0x78b8dd,cyan:0x20dce5,magenta:0xa83cff};

const DEFAULT_SETTINGS = Object.freeze({
  antialias: true,
  shadows: true,
  shadowMapSize: 1024,
  pixelRatio: 1,
  maxPixelRatio: 1.75,
  fov: 76,
  near: 0.06,
  far: 180,
  exposure: 1.12,
  fogNear: 54,
  fogFar: 142,
  clearColor: 0x172536,
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function disposeMaterial(material) {
  if (!material) return;
  const materials = Array.isArray(material) ? material : [material];
  for (const entry of materials) {
    for (const value of Object.values(entry)) {
      if (value?.isTexture) value.dispose();
    }
    entry.dispose?.();
  }
}

/** Owns the render-facing half of VECTOR//NULL. Physics and gameplay stay elsewhere. */
export class SceneManager {
  constructor(canvasOrOptions = {}, legacySettings = {}) {
    const options = canvasOrOptions?.getContext
      ? { canvas: canvasOrOptions, settings: legacySettings }
      : canvasOrOptions;

    const { canvas, eventBus = null } = options ?? {};
    if (!canvas) throw new Error('[SceneManager] A canvas is required.');

    this.canvas = canvas;
    this.eventBus = eventBus;
    const providedSettings = options?.settings ?? {};
    const flattenedSettings = providedSettings.graphics
      ? {
          ...providedSettings.graphics,
          reducedMotion: Boolean(providedSettings.accessibility?.reducedMotion),
          ...(providedSettings.gameplay?.fov != null ? { fov: providedSettings.gameplay.fov } : {}),
        }
      : providedSettings;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...flattenedSettings,
    };
    if (flattenedSettings.resolutionScale != null && flattenedSettings.pixelRatio == null) {
      this.settings.pixelRatio = flattenedSettings.resolutionScale;
    }
    if (typeof flattenedSettings.shadowQuality === 'string' && flattenedSettings.shadowMapSize == null) {
      this.settings.shadowMapSize = { off: 256, low: 512, medium: 1024, high: 2048 }[flattenedSettings.shadowQuality] ?? 1024;
      if (flattenedSettings.shadowQuality === 'off') this.settings.shadows = false;
    }
    this._disposed = false;
    this._elapsed = 0;
    this._frameAccumulator = 0;
    this._frameSamples = 0;
    this._resizeObserver = null;
    this._resizeInitialized = false;

    this.stats = {
      fps: 0,
      frameTime: 0,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      width: 1,
      height: 1,
      pixelRatio: 1,
    };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: Boolean(this.settings.antialias),
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.settings.exposure;
    this.renderer.shadowMap.enabled = Boolean(this.settings.shadows);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    this.scene = new THREE.Scene();
    this.scene.name = 'VECTOR_NULL_WORLD';
    this.scene.background = new THREE.Color(this.settings.clearColor);
    this.scene.fog = new THREE.Fog(
      this.settings.clearColor,
      this.settings.fogNear,
      this.settings.fogFar,
    );

    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      1,
      this.settings.near,
      this.settings.far,
    );
    this.camera.name = 'PLAYER_CAMERA';
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.environment = new THREE.Group();
    this.environment.name = 'SCENE_LIGHTING';
    this.scene.add(this.environment);
    this._createLighting();
    // Stable studio lighting for the first-person art; independent of the
    // arena's world lighting and phase colours.
    const soft = new THREE.HemisphereLight(0xe4f3ff, 0x4d5574, 1.65);
    const key = new THREE.DirectionalLight(0xfaf5eb, 2.0);
    key.position.set(-2,3,1);key.target.position.set(0,0,-1);
    const rim = new THREE.DirectionalLight(0x88c8ff,1.15);
    rim.position.set(2,1,-2);rim.target.position.set(0,0,-1);
    for(const object of [soft,key,key.target,rim,rim.target]) {
      object.layers.set(VIEWMODEL_LAYER);this.camera.add(object);
    }

    this._onResize = () => this.resize();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize, { passive: true });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(canvas);
    }
    this.resize();
  }

  _createLighting() {
    // Broad cool daylight is the arena's readability layer.  The brighter
    // ground colour deliberately fills ramp undersides and cover faces that
    // the directional key cannot reach, without adding another shadow pass.
    const hemisphere = new THREE.HemisphereLight(0xc9e8ff, 0x46566b, 2.25);
    hemisphere.name = 'LATTICE_SKYLIGHT';
    this.environment.add(hemisphere);

    const key = new THREE.DirectionalLight(0xf4f8ff, 3.1);
    key.name = 'LATTICE_KEY';
    key.position.set(-28, 46, 22);
    key.target.position.set(0, 0, 0);
    key.castShadow = Boolean(this.settings.shadows);
    const shadowSize = clamp(Number(this.settings.shadowMapSize) || 1024, 256, 2048);
    key.shadow.mapSize.set(shadowSize, shadowSize);
    key.shadow.camera.left = -52;
    key.shadow.camera.right = 52;
    key.shadow.camera.top = 52;
    key.shadow.camera.bottom = -52;
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 105;
    key.shadow.bias = -0.00018;
    key.shadow.normalBias = 0.025;
    this.environment.add(key, key.target);

    // A shadowless counter-key separates silhouettes on the far side of the
    // spire.  Directional fill is cheaper and more even than a field of lamps.
    const fill = new THREE.DirectionalLight(0x78b8dd, 1.05);
    fill.name = 'LATTICE_FILL';
    fill.position.set(31, 19, -28);
    fill.target.position.set(0, 2, 0);
    this.environment.add(fill, fill.target);

    // Phase lights remain accents rather than the arena's primary exposure.
    // Their lower energy prevents cyan/magenta VFX from clipping into white.
    const cyan = new THREE.PointLight(0x20dce5, 18, 58, 2);
    cyan.name = 'PHASE_CYAN';
    cyan.position.set(16, 11, -17);
    this.environment.add(cyan);

    const magenta = new THREE.PointLight(0xa83cff, 14, 50, 2);
    magenta.name = 'PHASE_MAGENTA';
    magenta.position.set(-20, 8, 14);
    this.environment.add(magenta);

    this.lights = { hemisphere, key, fill, cyan, magenta };
  }

  resize(width, height, pixelRatio) {
    if (this._disposed) return this.stats;
    const rect = this.canvas.getBoundingClientRect?.();
    const nextWidth = Math.max(1, Math.floor(width ?? rect?.width ?? this.canvas.clientWidth ?? 1));
    const nextHeight = Math.max(1, Math.floor(height ?? rect?.height ?? this.canvas.clientHeight ?? 1));
    const deviceRatio = pixelRatio ?? (
      clamp((typeof window !== 'undefined' ? window.devicePixelRatio : 1) * this.settings.pixelRatio, .5, this.settings.maxPixelRatio) * (this.adaptiveResolution ?? 1)
    );
    const ratio = clamp(deviceRatio || 1, 0.5, this.settings.maxPixelRatio);

    const sizeChanged = !this._resizeInitialized || this.stats.width !== nextWidth || this.stats.height !== nextHeight;
    const ratioChanged = !this._resizeInitialized || this.stats.pixelRatio !== ratio;
    if (!sizeChanged && !ratioChanged) return this.stats;
    if (ratioChanged) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(nextWidth, nextHeight, false);
    this.camera.aspect = nextWidth / nextHeight;
    this.camera.updateProjectionMatrix();
    this._resizeInitialized = true;

    Object.assign(this.stats, {
      width: nextWidth,
      height: nextHeight,
      pixelRatio: ratio,
    });
    return this.stats;
  }

  setAdaptiveResolution(factor=1) {
    const next=clamp(Number(factor)||1,.72,1);
    if((this.adaptiveResolution??1)===next)return this.stats;
    this.adaptiveResolution=next;
    return this.resize();
  }

  applySettings(partial = {}) {
    if (this._disposed) return this.settings;
    if (partial.graphics) {
      partial = {
        ...partial.graphics,
        ...(partial.accessibility?.reducedMotion != null ? { reducedMotion: Boolean(partial.accessibility.reducedMotion) } : {}),
        ...(partial.gameplay?.fov != null ? { fov: partial.gameplay.fov } : {}),
      };
    }
    if (partial.resolutionScale != null && partial.pixelRatio == null) {
      partial = { ...partial, pixelRatio: partial.resolutionScale };
    }
    if (typeof partial.shadowQuality === 'string' && partial.shadowMapSize == null) {
      partial = {
        ...partial,
        shadowMapSize: { off: 256, low: 512, medium: 1024, high: 2048 }[partial.shadowQuality] ?? 1024,
        ...(partial.shadowQuality === 'off' ? { shadows: false } : {}),
      };
    }
    Object.assign(this.settings, partial);

    this.renderer.toneMappingExposure = clamp(Number(this.settings.exposure) || 1, 0.25, 2.5);
    const shadowEnabled = Boolean(this.settings.shadows);
    const shadowsChanged = this.renderer.shadowMap.enabled !== shadowEnabled;
    this.renderer.shadowMap.enabled = shadowEnabled;
    this.lights.key.castShadow = shadowEnabled;
    const shadowSize = clamp(Number(this.settings.shadowMapSize) || 1024, 256, 2048);
    const shadow = this.lights.key.shadow;
    const mapSizeChanged = shadow.mapSize.x !== shadowSize || shadow.mapSize.y !== shadowSize;
    if (mapSizeChanged) shadow.mapSize.set(shadowSize, shadowSize);
    // Audio/UI/other sliders must not allocate a new GPU shadow map.
    if (mapSizeChanged || (shadowsChanged && !shadowEnabled)) {
      shadow.map?.dispose();
      shadow.map = null;
    }

    this.camera.fov = clamp(Number(this.settings.fov) || DEFAULT_SETTINGS.fov, 55, 110);
    this.camera.near = Math.max(0.01, Number(this.settings.near) || DEFAULT_SETTINGS.near);
    this.camera.far = Math.max(this.camera.near + 1, Number(this.settings.far) || DEFAULT_SETTINGS.far);
    this.camera.updateProjectionMatrix();

    const clearColor = new THREE.Color(this.settings.clearColor);
    this.scene.background.copy(clearColor);
    if (this.scene.fog) {
      this.scene.fog.color.copy(clearColor);
      this.scene.fog.near = Math.max(0, Number(this.settings.fogNear) || 0);
      this.scene.fog.far = Math.max(
        this.scene.fog.near + 1,
        Number(this.settings.fogFar) || DEFAULT_SETTINGS.fogFar,
      );
    }
    if(this.mapPresentation) this._applyMapDistance();
    this.resize();
    this._emit('graphics:changed', { ...this.settings });
    return this.settings;
  }

  setMapPresentation(mapConfig) {
    this.worldAtmosphere=null;this.weatherSky=null;
    this.mapPresentation=mapConfig??null;
    this.cityScenery=mapConfig?.id==='night-city'?this.scene.getObjectByName('SCENERY_NIGHT_CITY'):null;
    const profile=RIFT_LIGHTING[mapConfig?.id]??CLASSIC_LIGHTING;
    this.lights.hemisphere.color.setHex(profile.sky);
    this.lights.hemisphere.groundColor.setHex(profile.ground);
    this.lights.key.color.setHex(profile.key);
    this.lights.fill.color.setHex(profile.fill);
    this.lights.cyan.color.setHex(profile.cyan);
    this.lights.magenta.color.setHex(profile.magenta);
    const isRift=!!RIFT_LIGHTING[mapConfig?.id];
    this.lights.hemisphere.intensity=isRift?2.45:2.25;
    this.lights.key.intensity=isRift?2.72:3.1;
    this.lights.fill.intensity=isRift?1.35:1.05;
    this._applyMapDistance();
  }

  _applyMapDistance() {
    const profile=RIFT_LIGHTING[this.mapPresentation?.id];
    const dims=this.mapPresentation?.foundation?.size;
    const extent=profile && Array.isArray(dims)?Math.max(Number(dims[0])||0,Number(dims[2])||0):0;
    const span=extent?Math.max(52,extent*.53):52;
    const shadowCam=this.lights.key.shadow.camera;
    shadowCam.left=-span;shadowCam.right=span;shadowCam.top=span;shadowCam.bottom=-span;
    shadowCam.far=extent?Math.max(105,extent*1.15):105;
    shadowCam.updateProjectionMatrix();
    this.camera.far=Math.max(Number(this.settings.far)||DEFAULT_SETTINGS.far,extent*1.55);
    this.camera.updateProjectionMatrix();
    const color=new THREE.Color(profile?.fog??this.settings.clearColor);
    this.scene.background.copy(color);
    if(this.scene.fog){
      this.scene.fog.color.copy(color);
      this.scene.fog.near=Math.max(0,Number(this.settings.fogNear)||0,extent*.36);
      this.scene.fog.far=Math.max(this.scene.fog.near+1,Number(this.settings.fogFar)||DEFAULT_SETTINGS.fogFar,extent*1.18);
    }
  }

  setWorldAtmosphere(value) {
    const valid=value&&Number.isFinite(value.color)&&Number.isFinite(value.light)&&Number.isFinite(value.weather)&&Number.isFinite(value.time)&&Number.isFinite(value.kind);
    const previous=this.worldAtmosphere;
    if(!valid){
      this.worldAtmosphere=null;
      if(previous&&this.mapPresentation)this.setMapPresentation(this.mapPresentation);
      const uniforms=this.scene?.getObjectByName?.('ARENA_BACKGROUND')?.material?.uniforms;
      if(uniforms?.breachKind)uniforms.breachKind.value=0;
      return;
    }
    this.worldAtmosphere={color:Math.max(0,Math.min(0xffffff,Math.round(value.color))),light:clamp(value.light,.9,1.13),weather:clamp(value.weather,0,.8),time:Math.max(0,value.time),kind:clamp(value.kind,1,4)};
  }

  _applyWorldAtmosphere() {
    const weather=this.worldAtmosphere;if(!weather||!this.mapPresentation)return;
    const profile=RIFT_LIGHTING[this.mapPresentation.id]??CLASSIC_LIGHTING;
    const isRift=!!RIFT_LIGHTING[this.mapPresentation.id];
    this._weatherColor??=new THREE.Color();this._weatherColor.setHex(weather.color);
    // Reset each frame to the authored baseline before multiplying. Night
    // City's day/night cycle already supplies its own baseline intensities.
    if(this.mapPresentation.id!=='night-city'){
      this.lights.hemisphere.intensity=isRift?2.45:2.25;
      this.lights.key.intensity=isRift?2.72:3.1;
      this.lights.fill.intensity=isRift?1.35:1.05;
      if(this.scene.fog)this.scene.fog.color.setHex(profile.fog??this.settings.clearColor);
    }
    this.lights.hemisphere.intensity*=.98+(weather.light-1)*.52;
    this.lights.key.intensity*=weather.light;
    // Near/far fog planes stay fixed, and the sky only changes tone, so
    // presentation never conceals hazards or reduces the playable sightline.
    this.scene.fog?.color?.lerp(this._weatherColor,.14+weather.weather*.18);
    if(!this.weatherSky?.parent)this.weatherSky=this.scene.getObjectByName('ARENA_BACKGROUND');
    const uniforms=this.weatherSky?.material?.uniforms;
    if(uniforms?.breachKind){
      uniforms.breachKind.value=weather.kind;
      uniforms.breachWeather.value=weather.weather;
      uniforms.breachTime.value=this.settings?.reducedMotion||this.settings?.quality==='low'?0:weather.time;
      uniforms.breachTint.value.copy(this._weatherColor);
    }
  }

  setSettings(partial = {}) {
    return this.applySettings(partial);
  }

  render(deltaSeconds = 0, elapsedSeconds = deltaSeconds) {
    if (this._disposed) return this.stats;
    const dt = clamp(Number(deltaSeconds) || 0, 0, 0.25);
    this._elapsed += dt;

    // A nearly imperceptible phase-light drift keeps the procedural scene alive.
    const animateLights=!this.settings?.reducedMotion && this.settings?.quality!=='low';
    this.lights.cyan.intensity = 18 + (animateLights?Math.sin(this._elapsed * 1.7) * 2.5:0);
    this.lights.magenta.intensity = 14 + (animateLights?Math.sin(this._elapsed * 1.17 + 1.8) * 2:0);
    if(this.mapPresentation?.id==='night-city'){
      if(!this.cityScenery?.parent)this.cityScenery=this.scene.getObjectByName('SCENERY_NIGHT_CITY');
      const phase=this.cityScenery?.userData.cityAtmosphere,day=phase?.daylight??0;
      // Preserve silhouettes and readability indoors throughout a slow cycle.
      this.lights.hemisphere.intensity=2.15+.65*day;
      this.lights.key.intensity=2.42+.70*day;
      this.lights.fill.intensity=1.46;
      this.lights.cyan.intensity*=1-day*.34;
      this.lights.magenta.intensity*=1-day*.40;
      if(this.scene.fog){
        this._cityFogDay??=new THREE.Color(0x7794ad);
        this.scene.fog.color.setHex(RIFT_LIGHTING['night-city'].fog).lerp(this._cityFogDay,day*.72);
      }
    }

    this._applyWorldAtmosphere?.();
    const started = typeof performance !== 'undefined' ? performance.now() : 0;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    const rigVisible=this.camera.children.some(o=>o.userData.artDirection && o.visible);
    if(rigVisible) {
      const background=this.scene.background, mask=this.camera.layers.mask;
      const autoClear=this.renderer.autoClear, shadowUpdate=this.renderer.shadowMap.autoUpdate;
      try {
        this.scene.background=null;
        this.renderer.autoClear=false;
        this.renderer.shadowMap.autoUpdate=false;
        this.renderer.clearDepth();
        this.camera.layers.set(VIEWMODEL_LAYER);
        this.renderer.render(this.scene,this.camera);
      } finally {
        this.camera.layers.mask=mask;
        this.scene.background=background;
        this.renderer.autoClear=autoClear;
        this.renderer.shadowMap.autoUpdate=shadowUpdate;
      }
    }
    const elapsedMs = typeof performance !== 'undefined' ? performance.now() - started : 0;
    this._frameAccumulator += Math.max(0, Number(elapsedSeconds) || 0);
    this._frameSamples += 1;
    if (this._frameAccumulator >= 0.5) {
      this.stats.fps = this._frameAccumulator > 0
        ? this._frameSamples / this._frameAccumulator
        : 0;
      this._frameAccumulator = 0;
      this._frameSamples = 0;
    }

    const info = this.renderer.info;
    Object.assign(this.stats, {
      frameTime: elapsedMs,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
    });
    return this.stats;
  }

  getStats() {
    return { ...this.stats };
  }

  add(...objects) {
    this.scene.add(...objects);
    return objects.length === 1 ? objects[0] : objects;
  }

  remove(...objects) {
    this.scene.remove(...objects);
  }

  _emit(type, payload) {
    if (typeof this.eventBus?.emit === 'function') this.eventBus.emit(type, payload);
    else if (typeof this.eventBus?.dispatchEvent === 'function') {
      this.eventBus.dispatchEvent({ type, ...payload });
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (typeof window !== 'undefined') window.removeEventListener('resize', this._onResize);
    this._resizeObserver?.disconnect();

    this.scene.traverse((object) => {
      object.geometry?.dispose?.();
      disposeMaterial(object.material);
    });
    this.renderer.renderLists?.dispose?.();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.scene.clear();
  }
}

export { DEFAULT_SETTINGS as SCENE_DEFAULT_SETTINGS };
export default SceneManager;
