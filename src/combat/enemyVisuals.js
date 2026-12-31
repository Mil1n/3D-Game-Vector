import * as THREE from 'three';
import { enemyArchetype, isEliteEnemy } from '../configs/enemyConfigs.js';
import { sculptedBox, tintGeometry, cosmeticMesh, armouredTorso, robotHelmet, batchCosmeticChildren } from '../visuals/modelArt.js';

const FALLBACK_COLORS = Object.freeze({
  trooper: 0xffa43a,
  hunter: 0xca69ff,
  warden: 0xf34c8f,
});

// Arena spawn/navigation points use the same body-centre convention as the
// player capsule: their Y coordinate sits one metre above the supporting
// surface. Keep that gameplay root stable and lower only the authored rig so
// the feet, shields and death animation meet the actual floor.
export const ENEMY_GROUND_OFFSET = 1;

const clamp01 = (value) => THREE.MathUtils.clamp(value, 0, 1);

function rememberTransform(object) {
  object.userData.basePosition = object.position.clone();
  object.userData.baseRotation = object.rotation.clone();
  object.userData.baseScale = object.scale.clone();
  return object;
}

function restoreTransform(object) {
  if (!object) return;
  object.position.copy(object.userData.basePosition);
  object.rotation.copy(object.userData.baseRotation);
  object.scale.copy(object.userData.baseScale);
}

function place(object, position = null, rotation = null, scale = null) {
  if (position) object.position.set(...position);
  if (rotation) object.rotation.set(...rotation);
  if (scale) object.scale.set(...scale);
  return rememberTransform(object);
}

function makeMaterials(type, accentValue) {
  const accent = new THREE.Color(accentValue ?? FALLBACK_COLORS[type] ?? 0xff684d);
  const armorColors = {
    trooper: 0xa2a9ae,
    hunter: 0x4d386b,
    warden: 0x5d4667,
  };
  const armorLightColors = {
    trooper: 0xd7d3ba,
    hunter: 0xafa0c9,
    warden: 0xcaa7a8,
  };
  const armor = new THREE.MeshStandardMaterial({
    color: armorColors[type] ?? armorColors.trooper,
    emissive: accent,
    emissiveIntensity: type === 'hunter' ? 0.24 : 0.16,
    roughness: 0.38,
    metalness: 0.34,
  });
  const armorLight = new THREE.MeshStandardMaterial({
    color: armorLightColors[type] ?? armorLightColors.trooper,
    roughness: 0.34,
    metalness: 0.48,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x11191e,
    roughness: 0.7,
    metalness: 0.36,
  });
  const glow = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: type === 'warden' ? 2.1 : 1.7,
    roughness: 0.2,
    metalness: 0.22,
  });
  glow.userData.baseEmissiveIntensity = glow.emissiveIntensity;
  const proxy = new THREE.MeshBasicMaterial({visible:false});
  for (const material of [armor, armorLight, dark, glow]) material.vertexColors = true;
  return { armor, armorLight, dark, glow, proxy, all: [armor, armorLight, dark, glow, proxy] };
}

function makeBuilder(root, visualRoot, hitMeshes, materials) {
  const mesh = (parent, geometry, material, options = {}) => {
    const box = geometry.type === 'BoxGeometry';
    const panel = box && material !== materials.glow && material !== materials.dark;
    const sculpt = options.artGeometry ?? (box ? sculptedBox([
      geometry.parameters.width,geometry.parameters.height,geometry.parameters.depth,
    ],{panel,bevel: material === materials.dark ? .64 : .46,style:panel?'alloy':'carbon'}) : null);
    const artMaterial=options.artMaterial ?? material;
    // Keep an identical raycast proxy for the original registered hit volume.
    // The sculpted outer surface and added details never participate in hits.
    let object;
    if(sculpt && options.hitZone){
      object = new THREE.Mesh(geometry, materials.proxy);
      cosmeticMesh(object,sculpt,artMaterial,'ART_'+(options.name??'armour'));
    } else {
      const art = sculpt ?? geometry;
      if(sculpt) geometry.dispose();
      if(artMaterial.vertexColors && !art.hasAttribute('color')) tintGeometry(art);
      object = new THREE.Mesh(art,artMaterial);
    }
    object.name = options.name ?? geometry.type;
    object.castShadow = options.castShadow ?? false;
    object.receiveShadow = options.receiveShadow ?? false;
    place(object, options.position, options.rotation, options.scale);
    if (options.hitZone) {
      object.userData.hitZone = options.hitZone;
      hitMeshes.push(object);
    }
    parent.add(object);
    return object;
  };
  const group = (parent = visualRoot, name = 'part', options = {}) => {
    const object = new THREE.Group();
    object.name = name;
    place(object, options.position, options.rotation, options.scale);
    parent.add(object);
    return object;
  };
  const anchor = (parent, name, position) => {
    const object = new THREE.Object3D();
    object.name = name;
    object.position.set(...position);
    parent.add(object);
    return object;
  };
  const plate=(parent,size,pos,material=materials.armorLight,rot=[0,0,0],name='ART_plate')=>
    cosmeticMesh(parent,sculptedBox(size,{bevel:.38,panel:size[0]>.25&&size[1]>.22&&size[2]>.18,style:'alloy'}),material,name,pos,rot);
  const oval=(parent,radius,pos,material=materials.armor,scale=[1,1,1],name='ART_joint')=>
    cosmeticMesh(parent,tintGeometry(new THREE.SphereGeometry(radius,12,8)),material,name,pos,[0,0,0],scale);
  const jewel=(parent,radius,pos,material=materials.glow,scale=[1,1,1],name='ART_sensor')=>
    cosmeticMesh(parent,tintGeometry(new THREE.IcosahedronGeometry(radius,0)),material,name,pos,[0,0,0],scale);
  return { mesh, group, anchor, plate, jewel, oval, root };
}

function addShield(type, config, visualRoot, materials, builder) {
  if (!(config.shield > 0)) return null;
  const shieldMaterial = new THREE.MeshBasicMaterial({
    color: config.rift ? config.color : type === 'warden' ? 0xb56cff : config.color ?? FALLBACK_COLORS[type],
    transparent: true,
    opacity: type === 'warden' ? 0.18 : 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  shieldMaterial.userData.minOpacity = type === 'warden' ? 0.08 : 0.035;
  shieldMaterial.userData.maxOpacity = shieldMaterial.opacity;
  materials.all.push(shieldMaterial);
  return builder.mesh(visualRoot, new THREE.SphereGeometry(1, 18, 12), shieldMaterial, {
    name: `${type}-shield`,
    position: type === 'warden' ? [0, 1.72, 0] : [0, 1.13, 0],
    scale: type === 'warden' ? [1.58, 1.7, 1.35] : [0.82, 1.1, 0.74],
    castShadow: false,
  });
}

function buildTrooper(root, visualRoot, config, materials, builder) {
  const { mesh, group, anchor, plate, jewel, oval } = builder;
  const legs = [];
  const legGeometry = new THREE.BoxGeometry(0.24, 0.82, 0.28);
  for (const side of [-1, 1]) {
    const leg = group(visualRoot, side < 0 ? 'left-leg' : 'right-leg', { position: [side * 0.24, 0.42, 0] });
    mesh(leg, legGeometry, materials.dark, { name: 'leg-armor', hitZone: 'limb' });
    plate(leg,[.28,.34,.29],[0,.12,.02],materials.armorLight,[.10,0,0],'ART_shin');
    plate(leg,[.29,.15,.38],[0,-.335,.066],materials.dark,[0,0,0],'ART_boot');
    jewel(leg,.066,[0,.13,.175],materials.glow,[1,.68,.42],'ART_knee-sensor');
    legs.push(leg);
  }

  mesh(visualRoot, new THREE.BoxGeometry(0.62, 0.3, 0.4), materials.dark, {
    name: 'pelvis', position: [0, 0.82, 0], hitZone: 'body',
  });
  const body = mesh(visualRoot, new THREE.BoxGeometry(0.82, 0.82, 0.48), materials.armor, {
    name: 'torso', position: [0, 1.3, 0], hitZone: 'body', artGeometry: armouredTorso(.83,.82,.50,'trooper'),
  });
  mesh(visualRoot, new THREE.BoxGeometry(0.58, 0.27, 0.11), materials.armorLight, {
    name: 'chest-plate', position: [0, 1.4, 0.29],
  });
  const shoulderGeometry = new THREE.BoxGeometry(0.32, 0.25, 0.38);
  for (const side of [-1, 1]) {
    mesh(visualRoot, shoulderGeometry, materials.armorLight, {
      name: 'shoulder', position: [side * 0.55, 1.48, 0], rotation: [0, 0, side * 0.08],
    });
  }
  // Armoured operator silhouette: pale chest plates over a graphite underbody.
  for(const side of [-1,1]){
    oval(visualRoot,.20,[side*.48,1.27,.04],materials.dark,[.66,1,.73],'ART_upper-arm');
    plate(visualRoot,[.25,.30,.32],[side*.45,1.12,.28],materials.armorLight,[-.65,0,side*.12],'ART_forearm');
    oval(visualRoot,.102,[side*.44,1.02,.37],materials.dark,[.8,1,.9],'ART_hand');
    plate(visualRoot,[.16,.19,.15],[side*.33,.91,.08],materials.dark,[0,0,side*.14],'ART_hip-guard');
    plate(visualRoot,[.31,.17,.1],[side*.23,1.51,.245],materials.armorLight,[0,0,side*.20],'ART_chevron-chest');
  }
  plate(visualRoot,[.54,.18,.18],[0,1.71,-.12],materials.dark,[0,0,0],'ART_collar');
  plate(visualRoot,[.43,.58,.18],[0,1.31,-.29],materials.armorLight,[0,0,0],'ART_packshell');
  const head = mesh(visualRoot, new THREE.BoxGeometry(0.43, 0.34, 0.4), materials.dark, {
    name: 'helmet', position: [0, 1.91, 0], hitZone: 'head', artGeometry: robotHelmet(.48,.39,.45), artMaterial: materials.armorLight,
  });
  const visor = mesh(visualRoot, new THREE.BoxGeometry(0.34, 0.085, 0.055), materials.glow, {
    name: 'visor', position: [0, 1.94, 0.227],
  });

  oval(visualRoot,.20,[0,2.015,-.02],materials.armor,[1.03,.44,1.08],'ART_helmet-crown');
  plate(visualRoot,[.29,.10,.12],[0,1.815,.17],materials.dark,[.12,0,0],'ART_jaw');
  for(const side of [-1,1]) oval(visualRoot,.115,[side*.216,1.91,-.018],materials.dark,[.36,1,.92],'ART_ear-guard');

  const weapon = group(visualRoot, 'burst-rifle', { position: [0.46, 1.25, 0.27], rotation: [-0.04, -0.08, 0] });
  mesh(weapon, new THREE.BoxGeometry(0.25, 0.22, 0.72), materials.dark, {
    name: 'receiver', position: [0, 0, 0.24], hitZone: 'limb',
  });
  mesh(weapon, new THREE.CylinderGeometry(0.055, 0.075, 0.82, 7), materials.armorLight, {
    name: 'barrel', position: [0, 0.01, 0.91], rotation: [Math.PI / 2, 0, 0],
  });
  plate(weapon,[.30,.16,.50],[0,.025,.39],materials.armorLight,[0,0,0],'ART_energy-housing');
  plate(weapon,[.12,.12,.17],[0,-.07,.62],materials.dark,[0,0,0],'ART_grip-shell');
  const telegraphLights = [];
  for (let index = 0; index < 3; index += 1) {
    telegraphLights.push(mesh(weapon, new THREE.BoxGeometry(0.075, 0.06, 0.1), materials.glow, {
      name: `burst-light-${index + 1}`, position: [0, 0.13, 0.36 + index * 0.18], scale: [0.72, 0.72, 0.72],
    }));
  }
  const muzzle = anchor(weapon, 'muzzle', [0, 0.01, 1.34]);
  return { body, head, visor, legs, weapon, telegraphLights, muzzle };
}

function buildHunter(root, visualRoot, config, materials, builder) {
  const { mesh, group, anchor, plate, jewel, oval } = builder;
  const body = mesh(visualRoot, new THREE.OctahedronGeometry(0.62, 0), materials.armor, {
    name: 'hunter-body', position: [0, 1.05, 0], scale: [0.86, 1.12, 0.76], hitZone: 'body', artGeometry: armouredTorso(1.0,1.16,.90,'hunter'),
  });
  mesh(visualRoot, new THREE.BoxGeometry(0.62, 0.22, 0.48), materials.armorLight, {
    name: 'carapace', position: [0, 1.18, -0.2], rotation: [-0.16, 0, 0],
  });
  const head = mesh(visualRoot, new THREE.ConeGeometry(0.34, 0.64, 3), materials.glow, {
    name: 'hunter-head', position: [0, 1.57, 0.34], rotation: [Math.PI / 2, 0, 0], hitZone: 'head', artGeometry: robotHelmet(.63,.60,.48), artMaterial: materials.armor,
  });
  // Low forward silhouette, asymmetric armour fins and a faceted luminous eye.
  for (const side of [-1,1]) {
    plate(visualRoot,[.23,.38,.43],[side*.3,1.29,-.10],materials.armorLight,[.18,side*.32,side*.3],'ART_hunter-pauldron');
    plate(visualRoot,[.15,.21,.40],[side*.21,1.53,.22],materials.dark,[.20,side*.36,side*.18],'ART_hunter-face');
    jewel(visualRoot,.078,[side*.13,1.58,.60],materials.glow,[1.24,.5,.5],'ART_hunter-eye');
    oval(visualRoot,.125,[side*.32,1.24,.11],materials.dark,[.8,1,.8],'ART_hunter-joint');
  }
  const core = mesh(visualRoot, new THREE.OctahedronGeometry(0.18, 0), materials.glow, {
    name: 'phase-core', position: [0, 1.08, 0.5],
  });

  const legs = [];
  const legGeometry = new THREE.BoxGeometry(0.18, 0.86, 0.2);
  for (const side of [-1, 1]) {
    const leg = group(visualRoot, side < 0 ? 'left-stilt' : 'right-stilt', {
      position: [side * 0.34, 0.52, -0.02], rotation: [0.08, 0, side * -0.2],
    });
    mesh(leg, legGeometry, materials.dark, { name: 'stilt', hitZone: 'limb' });
    plate(leg,[.20,.30,.27],[0,.11,.015],materials.armorLight,[.12,0,0],'ART_hunter-joint');
    plate(leg,[.23,.15,.34],[0,-.33,.06],materials.armor,[0,0,0],'ART_hunter-foot');
    legs.push(leg);
  }

  const blades = [];
  const bladeTips = [];
  const bladeGeometry = new THREE.ConeGeometry(0.115, 1.08, 4);
  for (const side of [-1, 1]) {
    const blade = group(visualRoot, side < 0 ? 'left-blade' : 'right-blade', {
      position: [side * 0.58, 1.14, 0.26], rotation: [0.08, 0, side * 0.46],
    });
    mesh(blade, bladeGeometry, materials.glow, { name: 'phase-blade', position: [0, -0.17, 0.12], hitZone: 'limb' });
    plate(blade,[.28,.38,.29],[0,.18,.08],materials.armorLight,[0,0,0],'ART_hunter-blade-guard');
    plate(blade,[.20,.23,.27],[0,.35,-.04],materials.dark,[0,0,0],'ART_hunter-claw-joint');
    bladeTips.push(anchor(blade, 'blade-tip', [0, -0.73, 0.12]));
    blade.userData.side = side;
    blades.push(blade);
  }

  const fins = [];
  const finGeometry = new THREE.BoxGeometry(0.07, 0.48, 0.24);
  for (const side of [-1, 0, 1]) {
    const fin = mesh(visualRoot, finGeometry, materials.glow, {
      name: 'phase-fin', position: [side * 0.25, 1.27 + Math.abs(side) * 0.03, -0.43], rotation: [-0.22, 0, side * -0.2],
    });
    fin.userData.side = side;
    fins.push(fin);
  }
  const coreAnchor = anchor(core, 'core-anchor', [0, 0, 0.22]);
  return { body, head, core, coreAnchor, legs, blades, bladeTips, fins };
}

function buildWarden(root, visualRoot, config, materials, builder) {
  const { mesh, group, anchor, plate, jewel, oval } = builder;
  const body = mesh(visualRoot, new THREE.BoxGeometry(1.46, 1.42, 0.82), materials.armor, {
    name: 'citadel-body', position: [0, 1.42, 0], scale: [1, 1, 0.92], hitZone: 'body', artGeometry: armouredTorso(1.46,1.42,.90,'warden'),
  });
  const head = mesh(visualRoot, new THREE.OctahedronGeometry(0.39, 0), materials.glow, {
    name: 'warden-head', position: [0, 2.38, 0.06], scale: [1, 1.1, 0.85], hitZone: 'head', artGeometry: robotHelmet(.73,.72,.69), artMaterial: materials.armor,
  });
  plate(visualRoot,[.74,.19,.68],[0,2.10,.01],materials.armorLight,[0,0,0],'ART_warden-neck');
  plate(visualRoot,[.62,.13,.14],[0,2.51,.32],materials.dark,[0,0,0],'ART_warden-visor-frame');
  plate(visualRoot,[.37,.07,.07],[0,2.48,.41],materials.glow,[0,0,0],'ART_warden-visor');
  for (const side of [-1,1]){
    plate(visualRoot,[.37,.64,.25],[side*.56,1.65,.43],materials.armorLight,[0,side*.28,side*.2],'ART_warden-chest-frame');
    plate(visualRoot,[.48,.46,.54],[side*.66,1.97,-.02],materials.armorLight,[0,0,side*.16],'ART_warden-shoulder');
    plate(visualRoot,[.27,.52,.24],[side*.52,1.29,-.44],materials.dark,[0,0,side*.08],'ART_warden-back-frame');
    jewel(visualRoot,.10,[side*.29,2.38,.39],materials.glow,[1,.50,.40],'ART_warden-optic');
    oval(visualRoot,.17,[side*.71,1.84,.12],materials.dark,[1,1,1],'ART_warden-joint');
  }
  const coreMaterial = materials.glow.clone();
  coreMaterial.emissiveIntensity = 2.35;
  coreMaterial.userData.baseEmissiveIntensity = coreMaterial.emissiveIntensity;
  materials.all.push(coreMaterial);
  const core = mesh(visualRoot, new THREE.IcosahedronGeometry(0.34, 1), coreMaterial, {
    name: 'rift-reactor', position: [0, 1.47, 0.55],
  });
  const orbAnchor = anchor(core, 'orb-origin', [0, 0, 0.42]);

  const legs = [];
  const legGeometry = new THREE.BoxGeometry(0.46, 0.92, 0.52);
  for (const side of [-1, 1]) {
    const leg = group(visualRoot, side < 0 ? 'left-pillar-leg' : 'right-pillar-leg', { position: [side * 0.43, 0.48, 0] });
    mesh(leg, legGeometry, materials.dark, { name: 'pillar-leg', hitZone: 'limb' });
    plate(leg,[.48,.43,.57],[0,.04,.05],materials.armorLight,[.04,0,0],'ART_warden-shin');
    plate(leg,[.49,.18,.68],[0,-.36,.10],materials.dark,[0,0,0],'ART_warden-foot');
    jewel(leg,.11,[0,.19,.35],materials.glow,[1,.62,.34],'ART_warden-knee');
    legs.push(leg);
  }

  const pylons = [];
  const telegraphLights = [];
  const pylonGeometry = new THREE.BoxGeometry(0.34, 1.18, 0.42);
  const nodeGeometry = new THREE.OctahedronGeometry(0.11, 0);
  for (const side of [-1, 1]) {
    const pylon = group(visualRoot, side < 0 ? 'left-pylon' : 'right-pylon', { position: [side * 1.02, 1.66, -0.03] });
    mesh(pylon, pylonGeometry, materials.armorLight, { name: 'pylon-armor', hitZone: 'limb' });
    plate(pylon,[.37,.77,.18],[0,-.05,-.2],materials.dark,[0,0,0],'ART_pylon-back');
    plate(pylon,[.44,.19,.46],[0,.49,0],materials.armor,[0,0,0],'ART_pylon-cap');
    for (let index = 0; index < 2; index += 1) {
      const light = mesh(pylon, nodeGeometry, materials.glow, {
        name: `orb-node-${index + 1}`, position: [0, 0.28 - index * 0.52, 0.26], scale: [0.72, 0.72, 0.72],
      });
      telegraphLights.push(light);
    }
    pylon.userData.side = side;
    pylons.push(pylon);
  }

  const panels = [];
  for (const side of [-1, 1]) {
    const panel = group(visualRoot, side < 0 ? 'left-panel' : 'right-panel', {
      position: [side * 0.7, 1.58, 0.12], rotation: [0, side * -0.12, side * 0.06],
    });
    mesh(panel, new THREE.BoxGeometry(0.38, 0.86, 0.16), materials.armorLight, { name: 'phase-panel' });
    panel.userData.side = side;
    panels.push(panel);
  }

  const crown = group(visualRoot, 'broken-crown', { position: [0, 2.82, 0] });
  const crownGeometry = new THREE.TorusGeometry(0.55, 0.075, 5, 14, Math.PI * 0.48);
  for (let index = 0; index < 3; index += 1) {
    mesh(crown, crownGeometry, materials.glow, {
      name: `crown-segment-${index + 1}`, rotation: [0, 0, index * (Math.PI * 2 / 3)],
    });
  }
  return { body, head, core, orbAnchor, legs, pylons, panels, crown, telegraphLights };
}

// Distinctive, original low-poly silhouettes for the RIFTWORLDS robots.
// Decorative objects never register hit zones; shared rig anchors and animations
// remain intact. Each parent is batched by material after its sculpt is complete.
function applyRiftArt(config, root, parts, m, builder) {
  const visual=config.rift?.visual;
  if(!visual)return;
  const {plate,jewel,oval}=builder;
  const palettes={
    sentinel:[0x224b56,0xaccbd1],
    skitter:[0x493d12,0xd4bb56],
    night:[0x182b48,0x436d99],
    foundry:[0x693b29,0xb87d4c],
    frost:[0x2a6478,0xc0e1e9],
    orbital:[0x342c53,0xa9a5d5],
    relay:[0x254842,0x88cdb7],
    prism:[0x243761,0xa3b9dd],
    bulwark:[0x604324,0xb6a375],
  };
  m.armor.color.setHex(palettes[visual][0]);m.armorLight.color.setHex(palettes[visual][1]);
  const torus=(parent,radius,tube,pos,rotation,arc=Math.PI*2)=>cosmeticMesh(parent,tintGeometry(new THREE.TorusGeometry(radius,tube,5,20,arc)),m.glow,'ART_rift-ring',pos,rotation);
  const spike=(parent,radius,height,pos,rotation,material=m.armorLight)=>cosmeticMesh(parent,tintGeometry(new THREE.ConeGeometry(radius,height,4)),material,'ART_rift-prism',pos,rotation);
  if(visual==='sentinel'){
    root.scale.set(1.13,1.04,1.08);
    for(const side of [-1,1]){
      plate(root,[.34,.66,.28],[side*.54,1.3,.24],m.armor,[0,side*.18,side*.12],'ART_sentinel-guard');
      plate(root,[.17,.54,.06],[side*.54,1.3,.4],m.glow,[0,0,side*.12],'ART_sentinel-light');
    }
    torus(root,.28,.035,[0,1.40,.42],[0,0,0],Math.PI*1.7);
  }else if(visual==='skitter'){
    root.scale.set(.78,.81,1.14);
    for(const side of [-1,1]){
      spike(root,.16,.55,[side*.43,1.11,-.33],[-.85,0,side*.65]);
      jewel(root,.12,[side*.32,1.36,.3],m.glow,[1,.38,.7],'ART_skitter-sensor');
    }
    plate(root,[.53,.18,.48],[0,1.18,-.22],m.armorLight,[-.14,0,0],'ART_skitter-carapace');
  }else if(visual==='relay'){
    root.scale.set(.85,1.02,.92);
    torus(root,.39,.034,[0,2.13,-.04],[Math.PI*.5,0,0]);
    jewel(root,.14,[0,2.17,-.04],m.glow,[.7,1.6,.7],'ART_relay-antenna');
    for(const side of [-1,1]){
      plate(root,[.20,.52,.24],[side*.48,1.37,-.21],m.armorLight,[0,0,side*.12],'ART_relay-cells');
      torus(root,.14,.026,[side*.48,1.43,-.35],[0,0,0]);
    }
  }else if(visual==='prism'){
    root.scale.set(.76,.80,1.08);
    spike(root,.17,.48,[0,1.88,-.14],[0,0,0],m.glow);
    for(const side of [-1,1]){
      spike(root,.15,.57,[side*.37,1.26,-.31],[.6,0,side*.65]);
      jewel(root,.13,[side*.38,1.31,.27],m.glow,[.7,1.1,.7],'ART_prism-optics');
    }
  }else if(visual==='bulwark'){
    root.scale.set(1.17,1.0,1.08);
    for(const side of [-1,1]){
      plate(root,[.38,.68,.28],[side*.59,1.34,.14],m.armorLight,[0,side*.24,side*.08],'ART_bulwark-laminates');
      plate(root,[.16,.52,.052],[side*.59,1.34,.31],m.glow,[0,0,side*.08],'ART_bulwark-strips');
    }
    torus(root,.30,.043,[0,1.40,.43],[0,0,0]);
  }else if(visual==='night'){
    root.scale.set(.91,1.15,.95);
    for(const side of [-1,1]){
      spike(root,.19,1.05,[side*.68,2.38,-.2],[0,0,side*-.24],m.armor);
      torus(root,.37,.025,[side*.64,2.12,-.24],[0,side*.55,0],Math.PI*1.4);
      plate(root,[.10,.88,.08],[side*.67,1.60,.45],m.glow,[0,0,side*.12],'ART_night-traces');
    }
  }else if(visual==='foundry'){
    root.scale.set(1.15,1.01,1.18);
    for(const side of [-1,1]){
      oval(root,.42,[side*.8,1.95,-.16],m.armor,[1.15,.77,1.1],'ART_forge-shoulder');
      torus(root,.38,.075,[side*.8,1.94,.13],[0,side*.42,0]);
      plate(root,[.48,.78,.28],[side*.43,1.12,-.38],m.armorLight,[.1,0,0],'ART_forge-bracing');
    }
  }else if(visual==='frost'){
    root.scale.set(.94,1.08,1.02);
    for(const side of [-1,1]){
      spike(root,.23,.95,[side*.82,2.05,-.13],[0,0,side*-.54]);
      spike(root,.14,.66,[side*.61,1.84,.49],[.15,0,side*-.42],m.glow);
    }
    spike(root,.25,.71,[0,2.70,-.16],[0,0,0],m.armorLight);
  }else if(visual==='orbital'){
    root.scale.set(1.04,.98,1.12);
    torus(root,1.20,.045,[0,1.91,-.36],[Math.PI*.26,0,.24],Math.PI*1.85);
    for(const side of [-1,1]){
      torus(root,.46,.05,[side*.82,1.80,-.12],[.3,.51*side,side*.6],Math.PI*1.8);
      jewel(root,.2,[side*.98,2.18,-.09],m.glow,[.8,1.3,.8],'ART_orbital-satellite');
    }
  }
  // Existing elite shield intercept geometry already covers the rig; recolour
  // the visual response so the boss identity stays recognizable.
}

export function makeEnemyVisual(type, config, { expeditionAI = false } = {}) {
  const root = new THREE.Group();
  root.name = `${config.name ?? type}`;
  const visualRoot = new THREE.Group();
  visualRoot.name = `${type}-visual-root`;
  visualRoot.position.y = -ENEMY_GROUND_OFFSET;
  rememberTransform(visualRoot);
  root.add(visualRoot);
  const hitMeshes = [];
  const archetype=enemyArchetype(type);
  const materials = makeMaterials(archetype, config.color);
  const builder = makeBuilder(root, visualRoot, hitMeshes, materials);

  let visualParts;
  if (archetype === 'hunter') visualParts = buildHunter(root, visualRoot, config, materials, builder);
  else if (archetype === 'warden') visualParts = buildWarden(root, visualRoot, config, materials, builder);
  else visualParts = buildTrooper(root, visualRoot, config, materials, builder);

  const shield = addShield(archetype, config, visualRoot, materials, builder);
  applyRiftArt(config,visualRoot,visualParts,materials,builder);
  rememberTransform(visualRoot);
  visualParts.visualRoot = visualRoot;
  visualParts.shield = shield;
  root.userData.materials = materials.all;
  root.userData.shield = shield;
  root.userData.visualParts = visualParts;
  root.userData.glowMaterial = materials.glow;
  root.userData.groundOffset = ENEMY_GROUND_OFFSET;
  batchCosmeticChildren(visualRoot);
  if(expeditionAI){
    const indicator=cosmeticMesh(root,tintGeometry(new THREE.RingGeometry(.70,1.0,24)),new THREE.MeshBasicMaterial({color:0x72ffc2,side:THREE.DoubleSide,transparent:true,opacity:.8,depthWrite:false}),'ART_evolution-status',[0,-ENEMY_GROUND_OFFSET+.08,0],[-Math.PI/2,0,0]);
    indicator.visible=false;
    visualParts.evolutionIndicator=indicator;
  }
  return { root, hitMeshes };
}

function windupFor(enemy, kind) {
  const pending = enemy.pendingAttack;
  if (!pending || pending.kind !== kind) return 0;
  return clamp01(1 - pending.remaining / Math.max(0.001, pending.duration ?? enemy.telegraph ?? 0.001));
}

function recoveryFor(enemy, kind) {
  if (!enemy.visualRecovery || enemy.visualRecovery.kind !== kind) return 0;
  return clamp01(enemy.visualRecovery.remaining / Math.max(0.001, enemy.visualRecovery.duration));
}

function animateLegs(legs, time, motion, amplitude, rate) {
  const stride = Math.sin(time * rate) * amplitude * motion;
  legs?.forEach((leg, index) => {
    restoreTransform(leg);
    leg.rotation.x += index % 2 === 0 ? stride : -stride;
  });
}

function animateTrooper(enemy, parts, time, motion) {
  animateLegs(parts.legs, time, motion, 0.42, 8.4);
  const windup = windupFor(enemy, 'burst');
  const recoil = recoveryFor(enemy, 'burst');
  restoreTransform(parts.weapon);
  parts.weapon.rotation.x += -windup * 0.15 + recoil * 0.17;
  parts.weapon.position.y -= Math.sin(windup * Math.PI) * 0.045;
  const charge = windup * parts.telegraphLights.length;
  parts.telegraphLights.forEach((light, index) => {
    restoreTransform(light);
    const active = clamp01(charge - index);
    light.scale.multiplyScalar(0.72 + active * 0.72 + recoil * 0.18);
  });
  restoreTransform(parts.visor);
  parts.visor.scale.x *= 0.92 + Math.sin(time * 3.2) * 0.08 + windup * 0.18;
}

function animateHunter(enemy, parts, time, motion) {
  animateLegs(parts.legs, time, motion, 0.58, 11.5);
  const windup = windupFor(enemy, 'melee');
  const strike = recoveryFor(enemy, 'melee');
  parts.visualRoot.rotation.x -= 0.08 + motion * 0.12;
  parts.blades.forEach((blade) => {
    restoreTransform(blade);
    const side = blade.userData.side;
    blade.rotation.z += side * (windup * 0.58 - strike * 0.92);
    blade.rotation.x += Math.sin(time * 4 + side) * 0.035;
  });
  parts.fins.forEach((fin, index) => {
    restoreTransform(fin);
    fin.rotation.y += Math.sin(time * 5.4 + index * 0.8) * (0.14 + motion * 0.08);
  });
  restoreTransform(parts.core);
  const pulse = 1 + Math.sin(time * 7.5) * 0.08 + windup * 0.35 + strike * 0.16;
  parts.core.scale.multiplyScalar(pulse);
}

function animateWarden(enemy, parts, time, motion) {
  animateLegs(parts.legs, time, motion, 0.19, 5.1);
  const orbWindup = windupFor(enemy, 'orbVolley');
  const hazardWindup = Math.max(windupFor(enemy, 'hazard'), windupFor(enemy,'breach'));
  const recovery = Math.max(recoveryFor(enemy, 'orbVolley'), recoveryFor(enemy, 'hazard'));
  const phase = enemy.elitePhase ?? 1;
  restoreTransform(parts.crown);
  parts.crown.position.y += (phase - 1) * 0.12 + hazardWindup * 0.1;
  parts.crown.rotation.z += time * (0.28 + phase * 0.14) + hazardWindup * 0.7;
  parts.pylons.forEach((pylon) => {
    restoreTransform(pylon);
    const side = pylon.userData.side;
    pylon.position.x += side * ((phase - 1) * 0.1 + orbWindup * 0.15);
    pylon.rotation.z += side * (orbWindup * 0.1 + hazardWindup * 0.06);
  });
  parts.panels.forEach((panel) => {
    restoreTransform(panel);
    panel.rotation.y += panel.userData.side * ((phase - 1) * 0.2 + hazardWindup * 0.12);
  });
  restoreTransform(parts.core);
  const corePulse = 1 + Math.sin(time * (4.2 + phase)) * (0.06 + phase * 0.015) + Math.max(orbWindup, hazardWindup) * 0.42 + recovery * 0.12;
  parts.core.scale.multiplyScalar(corePulse);
  parts.core.material.emissiveIntensity = parts.core.material.userData.baseEmissiveIntensity + (phase - 1) * 0.35 + Math.max(orbWindup, hazardWindup) * 2.4;
  const charge = orbWindup * parts.telegraphLights.length;
  parts.telegraphLights.forEach((light, index) => {
    restoreTransform(light);
    const orbCharge = clamp01(charge - index);
    const hazardPulse = hazardWindup > 0 ? 0.35 + Math.sin(time * 16 + index) * 0.18 : 0;
    light.scale.multiplyScalar(0.72 + orbCharge * 0.76 + hazardPulse);
  });
}

export function updateEnemyVisual(enemy, dt) {
  const parts = enemy.root.userData.visualParts;
  if (!parts) return;
  enemy.visualTime = (enemy.visualTime ?? 0) + dt;
  if (enemy.visualRecovery) {
    enemy.visualRecovery.remaining = Math.max(0, enemy.visualRecovery.remaining - dt);
    if (enemy.visualRecovery.remaining <= 0) enemy.visualRecovery = null;
  }
  const speed = enemy.velocity?.length?.() ?? 0;
  const motion = clamp01(speed / Math.max(0.1, enemy.config.speed ?? 4));
  restoreTransform(parts.visualRoot);
  parts.visualRoot.position.y += Math.sin(enemy.visualTime * (enemyArchetype(enemy.type) === 'hunter' ? 5.6 : 3.8) + enemy.bobOffset) * (enemyArchetype(enemy.type) === 'hunter' ? 0.035 : 0.015);
  if (enemyArchetype(enemy.type) === 'hunter') animateHunter(enemy, parts, enemy.visualTime, motion);
  else if (enemyArchetype(enemy.type) === 'warden') animateWarden(enemy, parts, enemy.visualTime, motion);
  else animateTrooper(enemy, parts, enemy.visualTime, motion);

  const reaction = enemy.hitReaction;
  if (reaction?.remaining > 0 && reaction.strength > 0) {
    reaction.remaining = Math.max(0, reaction.remaining - Math.max(0, dt));
    const life = clamp01(reaction.remaining / Math.max(0.001, reaction.duration));
    const envelope = life * life;
    const forwardX = Number.isFinite(enemy.forward?.x) ? enemy.forward.x : Math.sin(enemy.root.rotation.y);
    const forwardZ = Number.isFinite(enemy.forward?.z) ? enemy.forward.z : Math.cos(enemy.root.rotation.y);
    const localX = reaction.worldX * forwardZ - reaction.worldZ * forwardX;
    const localZ = reaction.worldX * forwardX + reaction.worldZ * forwardZ;
    const kick = reaction.strength * envelope;
    parts.visualRoot.position.x += localX * kick * 0.085;
    parts.visualRoot.position.y += reaction.worldY * kick * 0.04;
    parts.visualRoot.position.z += localZ * kick * 0.075;
    parts.visualRoot.rotation.x += (localZ * 0.14 - reaction.worldY * 0.055) * kick;
    parts.visualRoot.rotation.y += localX * localZ * kick * 0.045;
    parts.visualRoot.rotation.z -= localX * kick * 0.13;
    if (reaction.remaining <= 0) reaction.strength = 0;
  }

  const activeWindup = enemy.pendingAttack
    ? clamp01(1 - enemy.pendingAttack.remaining / Math.max(0.001, enemy.pendingAttack.duration ?? 0.001))
    : 0;
  const indicator=parts.evolutionIndicator;
  if(indicator){
    const windup=enemy.pendingAttack?.support===true;
    const exposed=(enemy.exposedFor??0)>0;
    const warded=(enemy.wardRemaining??0)>0;
    indicator.visible=!enemy.dead&&(windup||exposed||warded);
    if(indicator.visible){
      indicator.material.color.set(exposed?0xffde80:windup?enemy.config.color:0xffca76);
      indicator.material.opacity=windup ? .45+activeWindup*.5 : .8;
      indicator.scale.setScalar((isEliteEnemy(enemy.type)?1.45:.73)*(windup ? .9+activeWindup*.35 : 1));
    }
  }
  const glow = enemy.root.userData.glowMaterial;
  if (glow) glow.emissiveIntensity = glow.userData.baseEmissiveIntensity + activeWindup * 2.1;
}

export function getEnemyAnchorPosition(enemy, key, fallbackHeight) {
  const anchor = enemy.root.userData.visualParts?.[key];
  if (!anchor?.getWorldPosition) return enemy.root.position.clone().add(new THREE.Vector3(0, fallbackHeight, 0));
  enemy.root.updateMatrixWorld(true);
  return anchor.getWorldPosition(new THREE.Vector3());
}

export function disposeEnemyVisual(root) {
  const geometries = new Set();
  const materials = new Set(root.userData.materials ?? []);
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material));
    else if (object.material) materials.add(object.material);
  });
  geometries.forEach((geometry) => geometry.dispose?.());
  materials.forEach((material) => material.dispose?.());
}
