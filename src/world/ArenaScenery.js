import * as THREE from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { makeEnvironmentProbe, makeSurfaceDetail } from '../visuals/environmentArt.js';
import { buildEvolutionLandmarks, createEvolutionTransport, evolutionFacadeFinish } from '../visuals/evolutionScenery.js';
import { createCityArt, buildCitySkyline } from '../visuals/cityArt.js';
import { buildWorldDetail, makeWorldDetailFinish } from '../visuals/worldDetail.js';
import { createArchitectureDetail } from '../visuals/cityDetail.js';

// The scenery layer is deliberately cosmetic: no physics objects, no nav data,
// no gameplay markers. Near-surface details sit a few millimetres above the
// original mesh; all large decorative objects live behind the arena boundary.
const TAU = Math.PI * 2;
const SURFACE_LIFT = 0.018;
const SCRATCH = new THREE.Object3D();
const PLANE_ROTATION = new THREE.Quaternion();
const NO_RAYCAST = () => {};
const THEMES = {
  'null-grid': { trim: 0x8be4e6, stripe: 0x547382, dark: 0x283e51, light: 0x7793a9, skyline: 0x26374d, distantGlow: 0x4ab4c0, print: 0xbaf5fb, zenith: 0x09162d, haze: 0x21445d, variant: 0 },
  'sky-foundry': { trim: 0xffc478, stripe: 0xa58460, dark: 0x49392c, light: 0xa3937a, skyline: 0x504137, distantGlow: 0xcb8247, print: 0xffddb4, zenith: 0x2a2330, haze: 0x5c4235, variant: 1 },
  'sunken-relay': { trim: 0x80e6c6, stripe: 0x557c74, dark: 0x263d3d, light: 0x8b9b91, skyline: 0x284648, distantGlow: 0x69b7a3, print: 0xc3e6db, zenith: 0x0a272c, haze: 0x294e53, variant: 2 },
  'night-district': { trim: 0xe180fb, stripe: 0x435f83, dark: 0x151d35, light: 0x627dba, skyline: 0x24243e, distantGlow: 0x9b57d7, print: 0xf3b5ff, zenith: 0x100b27, haze: 0x512855, horizon: 0x342454, variant: 3 },
  'iron-foundry': { trim: 0xff9f58, stripe: 0x786052, dark: 0x382921, light: 0xaea39a, skyline: 0x453123, distantGlow: 0xdc6224, print: 0xffd5aa, zenith: 0x30202a, haze: 0x9f4d36, horizon: 0x6a392a, variant: 4 },
  'frost-station': { trim: 0xb9f9ff, stripe: 0x7896b3, dark: 0x314962, light: 0xc3e0ee, skyline: 0x596f8c, distantGlow: 0x7ae1db, print: 0xd3fcff, zenith: 0x0d253f, haze: 0x476a88, horizon: 0x8097b5, variant: 5 },
  'night-city': { trim: 0x79f5dd, stripe: 0x66879b, dark: 0x263345, light: 0xa2bdc7, skyline: 0x263448, distantGlow: 0x50c9e5, print: 0xffdb9b, zenith: 0x081521, haze: 0x28505e, horizon: 0x143948, variant: 7 },
  'orbital-rift': { trim: 0xe5bcff, stripe: 0x5c6e96, dark: 0x252f47, light: 0x8e9dc0, skyline: 0x1e2943, distantGlow: 0x9c6bfd, print: 0xf4deff, zenith: 0x080a21, haze: 0x2d1f58, horizon: 0x151d3d, variant: 6 },

};

const selectQuality = (value) => ['low', 'medium', 'high'].includes(value) ? value : 'medium';

function hash(n) {
  // Deterministic integer hash, no Math.random() or asynchronous asset load.
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

function textureFor(theme) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash(x + y * size + theme.variant * 71237) % 17;
      const panelX=x%64,panelY=y%64;
      const edge=Math.min(panelX,panelY,63-panelX,63-panelY);
      const bolt=(panelX-6)**2+(panelY-6)**2<6 || (panelX-57)**2+(panelY-57)**2<6;
      let tone = 226 + n;
      if (theme.variant === 0) {
        // Cold ceramic tiles with machined seams and subtle protective coating.
        tone += (Math.floor(x/64)+Math.floor(y/64))%2===0 ? -8 : 10;
        if(edge===0)tone=110;
        else if(edge===1)tone=245;
        else if(edge<4)tone-=27;
        if(bolt)tone=104;
      } else if (theme.variant === 1) {
        // Warm foundry: brushed alloy, inset seams, bands and corner rivets.
        tone-=hash(y+91)%24;
        if(y%32===0)tone=112;
        if(y%32===1)tone=248;
        if(x%64<2)tone-=53;
        if(bolt)tone=95;
      } else if (theme.variant >= 3) {
        const seam = theme.variant === 3 ? (x%32===0 || y%64===0)
          : theme.variant === 4 ? (y%16===0 || x%64===0)
          : theme.variant === 5 ? (edge===0) : (x%32===0 || y%32===0);
        if (theme.variant===3) tone-=hash((x>>2)+31*(y>>2))%18;
        if (theme.variant===4) tone-=hash(y+482)%31+(x%12===0?38:0);
        if (theme.variant===5) tone = 239 - hash((x>>3)+23*(y>>3))%25 + n/3;
        if (theme.variant===6) tone-= (x+y)%8===0 ? 14 : 0;
        if(seam)tone=111;
        else if(bolt)tone=100;
      } else {
        // Salt-worn relay panels and individual enamel scuffs.
        tone-=hash((x>>3)+((y>>3)*29))%37;
        if(edge===0)tone=104;
        if(edge===1)tone=238;
        if((x-y+size)%41===0)tone-=19;
        if(bolt)tone=98;
      }
      tone=Math.max(0,Math.min(255,tone));
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = tone;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = 'ARENA_SURFACE_FINISH';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function reactorFinish(theme) {
  // The existing taper remains the same mesh; these are painted panel and
  // emissive masks, so its spin and collision remain untouched.
  const size=128;
  const albedo=new Uint8Array(size*size*4), lights=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const panel=(x%16),course=y%32;
    const seam=panel<2||course<2;
    const channel=(panel===3||panel===12)&&course>5&&course<28;
    const reg=(course===4||course===28)&&panel>=5&&panel<=10;
    const accent=theme.variant===1 ? (course%7===0&&panel>5&&panel<11) : (course>12&&course<20&&panel===8);
    const tone=seam?68:channel||reg?248:accent?205:150+hash(x+y*size)%33;
    const glow=channel||reg?235:accent?155:seam?20:42;
    const i=(y*size+x)*4;
    albedo[i]=albedo[i+1]=albedo[i+2]=tone;albedo[i+3]=255;
    lights[i]=lights[i+1]=lights[i+2]=glow;lights[i+3]=255;
  }
  const make=(data,name)=>{const tex=new THREE.DataTexture(data,size,size);tex.name=name;tex.wrapS=THREE.RepeatWrapping;tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;return tex;};
  return { map:make(albedo,'REACTOR_PANEL_FINISH'),emissiveMap:make(lights,'REACTOR_CHANNELS') };
}

function mountainGeometry() {
  const count=10,rings=[];
  for(let row=0;row<3;row++){
    const ring=[];
    for(let i=0;i<count;i++){
      const angle=i/count*TAU;
      const r=[1,.72,.34][row]*(.88+(hash(i+row*79)%24)/100);
      const y=[-.5,-.05,.26][row]+(row?((hash(i+row*61)%17)-8)*.009:0);
      ring.push([Math.cos(angle)*r+(row*.055),y,Math.sin(angle)*r-row*.07]);
    }
    rings.push(ring);
  }
  const pos=[],add=(a,b,c)=>pos.push(...a,...b,...c);
  for(let j=0;j<count;j++){
    const k=(j+1)%count;
    add([0,-.5,0],rings[0][j],rings[0][k]);
    for(let r=0;r<2;r++){
      add(rings[r][j],rings[r+1][j],rings[r+1][k]);
      add(rings[r][j],rings[r+1][k],rings[r][k]);
    }
    add(rings[2][j],[.19,.5,-.14],rings[2][k]);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.computeVertexNormals();g.computeBoundingSphere();return g;
}

function standard(color, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.18 });
}

// Compact original 5x7 bitmap lettering. A single procedural atlas and a
// single mesh hold all signs, rather than one canvas and draw call per sign.
const FONT = {
  A: ['01110','10001','10001','11111','10001','10001','10001'], B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01111','10000','10000','10000','10000','10000','01111'], D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'], F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01111','10000','10000','10011','10001','10001','01111'], H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['11111','00100','00100','00100','00100','00100','11111'], J: ['00111','00010','00010','00010','10010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'], L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'], N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'], P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'], R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'], T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'], V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','11011','10001'], X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'], Z: ['11111','00001','00010','00100','01000','10000','11111'],
  '0': ['01110','10001','10011','10101','11001','10001','01110'], '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00010','00100','01000','11111'], '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'], '5': ['11111','10000','10000','11110','00001','00001','11110'],
  '6': ['01110','10000','10000','11110','10001','10001','01110'], '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'], '9': ['01110','10001','10001','01111','00001','00001','01110'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'], ' ': ['00000','00000','00000','00000','00000','00000','00000'],
};

function atlasSigns(signs, color) {
  const cellW = 128, cellH = 24;
  const rows = 2 ** Math.ceil(Math.log2(Math.max(1, signs.length)));
  const height = cellH * rows;
  const rgba = new Uint8Array(cellW * height * 4);
  const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  const pixel = (x, y, alpha) => {
    if (x < 0 || x >= cellW || y < 0 || y >= height) return;
    const offset = (y * cellW + x) * 4;
    rgba[offset] = rgb[0]; rgba[offset + 1] = rgb[1]; rgba[offset + 2] = rgb[2]; rgba[offset + 3] = alpha;
  };
  for (let i = 0; i < signs.length; i++) {
    const text = signs[i].text.slice(0, 20);
    const textWidth = text.length * 6 - 1;
    const offset = Math.floor((cellW - textWidth) / 2);
    const top = i * cellH;
    for (let j = 0; j < text.length; j++) {
      const glyph = FONT[text[j]] || FONT[' '];
      for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) {
        if (glyph[y][x] === '1') pixel(offset + j * 6 + x, top + 8 + (6 - y), 255);
      }
    }
    // Quiet graphic rules make the floating letters read as real signage.
    for (let x = 9; x < cellW - 9; x++) {
      pixel(x, top + 3, 180);
      if (x < 28 || x >= cellW - 28) pixel(x, top + 20, 180);
    }
    for (let y = 3; y < 21; y++) { pixel(8, top + y, 170); pixel(cellW - 9, top + y, 170); }
  }
  const texture = new THREE.DataTexture(rgba, cellW, height);
  texture.name = 'ARENA_SECTOR_SIGN_ATLAS';
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const positions = [], uvs = [], indices = [];
  signs.forEach((sign, i) => {
    const { frame, width, height: signH, offset } = sign;
    const verts = [[-width/2,-signH/2,0],[width/2,-signH/2,0],[width/2,signH/2,0],[-width/2,signH/2,0]];
    for (const [x,y,z] of verts) {
      const v = framePoint(frame, [offset[0]+x,offset[1]+y,offset[2]+z]);
      positions.push(...v);
    }
    uvs.push(0, i*cellH/height, 1, i*cellH/height, 1, (i+1)*cellH/height, 0, (i+1)*cellH/height);
    const j = i*4;
    indices.push(j,j+1,j+2,j,j+2,j+3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.45, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SECTOR_SIGNAGE';
  mesh.raycast = NO_RAYCAST;
  mesh.userData.visualOnly = true;
  return { mesh, texture, material, geometry };
}

function framePoint(frame, offset) {
  const c = Math.cos(frame.angle), s = Math.sin(frame.angle);
  return [frame.position[0] + c * offset[0] + s * offset[2], frame.position[1] + offset[1], frame.position[2] - s * offset[0] + c * offset[2]];
}

function radialFrame(radius, y, angle, tangent = true) {
  return { position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius], angle: -angle - (tangent ? Math.PI/2 : 0) };
}

// Actual render transforms are reused for the cosmetic ramp clearance test;
// this remains correct when physical connections are re-authored. The box
// padding includes the maximum decorative depth, not gameplay clearance.
function boxOBB(position,size,rotation,padding=0) {
  const basis=new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(rotation));
  return new OBB(position.clone(),size.clone().multiplyScalar(.5).addScalar(padding),basis);
}

export function rampDecorationClearance(root,config) {
  const obbs=[], matrix=new THREE.Matrix4();
  const add=(position,size,rotation)=>obbs.push(boxOBB(position,size,rotation,.06));
  for(const connection of config.connections??[]){
    const mesh=root.getObjectByName(connection.id.toUpperCase()+'_ROUTES');
    if(mesh?.isInstancedMesh){
      for(let i=0;i<mesh.count;i++){
        const pos=new THREE.Vector3(),size=new THREE.Vector3(),rot=new THREE.Quaternion();
        mesh.getMatrixAt(i,matrix);matrix.decompose(pos,rot,size);add(pos,size,rot);
      }
    }else{
      // Supports isolated previews/test fixtures without an Arena instance.
      for(let i=0;i<connection.count;i++){
        const angle=(i+(connection.angleOffset??0))/connection.count*TAU;
        const slope=-Math.atan2(connection.rise,connection.length);
        const radial=connection.radius+Math.sin(-slope)*connection.depth/2;
        const pos=new THREE.Vector3(Math.cos(angle)*radial,connection.y-Math.cos(slope)*connection.depth/2,Math.sin(angle)*radial);
        add(pos,new THREE.Vector3(connection.width,connection.depth,Math.hypot(connection.length,connection.rise)),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(slope,Math.PI/2-angle,0,'YXZ')));
      }
    }
  }
  for(const box of config.geometryBoxes??[]){
    if(!box.surface||!box.rotation||(!box.rotation[0]&&!box.rotation[2]))continue;
    const mesh=root.getObjectByName(box.name);
    if(mesh?.isMesh)add(mesh.position,mesh.scale,mesh.quaternion);
    else add(new THREE.Vector3(...box.position),new THREE.Vector3(...box.size),new THREE.Quaternion().setFromEuler(new THREE.Euler(...box.rotation)));
  }
  return (position,size,angle)=>{
    const candidate=boxOBB(new THREE.Vector3(...position),new THREE.Vector3(...size),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,angle,0)),.04);
    return !obbs.some(ramp=>ramp.intersectsOBB(candidate,1e-6));
  };
}

export class ArenaScenery {
  constructor(root, config, arenaMaterials, { quality = 'medium', reducedMotion = false } = {}) {
    this.config = config;
    this.theme = THEMES[config.id] ?? THEMES['null-grid'];
    const theme = this.theme;
    this.root = new THREE.Group();
    this.root.name = `SCENERY_${config.id.toUpperCase().replace(/-/g, '_')}`;
    this.root.userData.visualOnly = true;
    this.layers = Object.fromEntries(['base', 'detail', 'high'].map((tier) => {
      const group = new THREE.Group(); group.name = 'SCENERY_' + tier.toUpperCase(); this.root.add(group); return [tier, group];
    }));
    this.geometries = { box: new THREE.BoxGeometry(1,1,1), plane: new THREE.PlaneGeometry(1,1), cylinder: new THREE.CylinderGeometry(1,1,1,8) };
    if(theme.variant===5)this.geometries.peak=mountainGeometry();
    if(theme.variant===6)this.geometries.orbit=new THREE.TorusGeometry(1,.018,5,40);
    this.materials = {
      dark: standard(theme.dark), light: standard(theme.light), stripe: standard(theme.stripe),
      trim: new THREE.MeshBasicMaterial({ color: theme.trim, toneMapped: true }),
      facade: standard(theme.skyline), distant: standard(theme.distantGlow),
      pulse: new THREE.MeshStandardMaterial({ color: theme.distantGlow, emissive: theme.distantGlow, emissiveIntensity: 0.38, roughness: 0.9, metalness: 0.08 }),
    };
    if(theme.variant>=3){
      this.materials.distant.emissive.setHex(theme.distantGlow);this.materials.distant.emissiveIntensity=.9;
      // The mountain backdrop deliberately keeps its unpainted rock material.
      if(theme.variant!==5){
        this.facadeFinish=evolutionFacadeFinish(theme);
        Object.assign(this.materials.facade,this.facadeFinish);
        this.materials.facade.emissive.setHex(theme.distantGlow);
        this.materials.facade.emissiveIntensity=.65;
        this.materials.facade.needsUpdate=true;
      }
    }
    this.batches = new Map();
    this.signs = [];
    this.boundMaterials = [];
    this.surfaceTexture = textureFor(theme);
    for (const key of ['foundation','floor','elevated','structure','cover','bridge','door']) {
      const material = arenaMaterials[key];
      if (!material || material.map) continue;
      material.map = this.surfaceTexture;
      material.needsUpdate = true;
      this.boundMaterials.push(material);
    }
    if(theme.variant>=3) this._overdriveMaterials(arenaMaterials);
    this.reactorMaterial=arenaMaterials.spire;
    if(this.reactorMaterial && !this.reactorMaterial.map && !this.reactorMaterial.emissiveMap) {
      this.reactorMaps=reactorFinish(theme);
      Object.assign(this.reactorMaterial,this.reactorMaps);
      this.reactorMaterial.needsUpdate=true;
    }
    if(theme.variant!==7)this._routes();
    this._walls();
    if(theme.variant!==7)this._architecture(rampDecorationClearance(root,config));
    if(theme.variant===7){
      this._riftDeckMarks();this._interiorDetails();
      this.cityArt=createCityArt(this,atlasSigns);
      this.landmarkProfile=buildCitySkyline(this);
    }else if(theme.variant>=3) {
      this._riftDeckMarks(); this._riftSkyline(); this._interiorDetails();
      this.landmarkProfile=buildEvolutionLandmarks(this);
    } else this._skyline();
    if (!this.config.workshop) this._spireDetails();
    if(theme.variant!==7&&!config.workshop){
      buildWorldDetail(this);
      this.districtArchitecture=createArchitectureDetail(this);
      this.worldDetailFinish=makeWorldDetailFinish(THREE,config,arenaMaterials);
    }
    this._assemble();
    if(this.landmarkProfile)this.ambientTransit=createEvolutionTransport(this,this.landmarkProfile);
    this._atmosphere();
    if (!this.config.workshop) this._reactorDais();
    root.add(this.root);
    this.applySettings({ quality, reducedMotion });
    this.update(0);
  }

  _overdriveMaterials(arenaMaterials) {
    this.overdriveProbe=makeEnvironmentProbe(this.theme);
    this.overdriveFinish=makeSurfaceDetail(this.surfaceTexture);
    // Foundation spans up to 180 metres, so the shared UV repeat for small
    // cover/doors would stretch every panel to several metres. Clone maps
    // (not pixel arrays) at physical scale only for that massive deck.
    this.foundationFinish={};
    for(const [key,texture] of Object.entries({map:this.surfaceTexture,...this.overdriveFinish})){
      const clone=texture.clone();clone.name=texture.name+'_DECK';
      const [width,,length]=this.config.foundation.size;
      clone.repeat.set(Math.max(8,Math.round(width/8)),Math.max(8,Math.round(length/8)));
      clone.needsUpdate=true;this.foundationFinish[key]=clone;
    }
    const foundation=arenaMaterials.foundation;
    if(foundation?.map===this.surfaceTexture){foundation.map=this.foundationFinish.map;foundation.needsUpdate=true;}

    this.overdriveBindings=[];
    for(const key of ['foundation','floor','elevated','structure','cover','bridge','door','spire']){
      const m=arenaMaterials[key];
      if(!m?.isMeshStandardMaterial || m.envMap || m.normalMap || m.roughnessMap)continue;
      this.overdriveBindings.push({m,key,baseline:{envMap:m.envMap,envMapIntensity:m.envMapIntensity,
        roughness:m.roughness,metalness:m.metalness,normalMap:m.normalMap,roughnessMap:m.roughnessMap,
        normalScale:m.normalScale.clone()}});
    }
  }

  _applyOverdriveMaterials() {
    if(!this.overdriveBindings)return;
    const quality=this.quality, wet=this.theme.variant===3;
    for(const {m,key,baseline:b} of this.overdriveBindings){
      const on=quality!=='low', high=quality==='high', floor=key==='foundation'||key==='floor';
      const targetRoughness=wet && floor ? .40 : floor ? .66 : key==='spire' ? .40 : .51;
      const targetMetalness=wet&&floor ? .33 : floor ? .25 : key==='spire' ? .50 : .42;
      const envMap=on?this.overdriveProbe:b.envMap;
      const finish=key==='foundation'?this.foundationFinish:this.overdriveFinish;
      const roughMap=on&&key!=='spire'?finish.roughnessMap:b.roughnessMap;
      const normalMap=high&&key!=='spire'?finish.normalMap:b.normalMap;
      const changed=m.envMap!==envMap||m.roughnessMap!==roughMap||m.normalMap!==normalMap;
      m.envMap=envMap;m.roughnessMap=roughMap;m.normalMap=normalMap;
      m.envMapIntensity=on?(wet ? .64 : .52):b.envMapIntensity;
      m.roughness=on?targetRoughness:b.roughness;
      m.metalness=on?targetMetalness:b.metalness;
      m.normalScale.copy(b.normalScale).multiplyScalar(high ? .50 : 1);
      if(changed)m.needsUpdate=true;
    }
  }

  _interiorDetails() {
    // Recessed overhead fixture graphics on *existing* deck undersides.
    // Absolutely no suspended solids or new silhouettes in the play volume.
    const type=this.theme.variant;
    for(const box of this.config.geometryBoxes){
      if(!['surface','ceiling'].includes(box.role)||box.rotation||box.rotationY||box.size[1]>1.05)continue;
      const [x,y,z]=box.position,[w,h,d]=box.size;
      const ceiling=y-h/2-SURFACE_LIFT;
      if(ceiling<2.6||Math.min(w,d)<6)continue;
      const panel=(tier,material,dx,dz,sx,sz,lift=0)=>
        this._piece(tier,material,[x+dx,ceiling-lift,z+dz],[sx,.008,sz],[0,0,0],'box',[0,-1,0]);
      // Long channels frame the through route and read as built-in lighting.
      for(const side of [-1,1]){
        panel('base','dark',w*.29*side,0,.62,d*.88);
        panel('detail','trim',w*.29*side,0,.075,d*.82,.006);
        for(let i=0;i<5;i++){
          const zz=(i-2)*d*.16;
          panel('detail','light',w*.29*side,zz,.31,.52,.008);
        }
      }
      for(let i=0;i<Math.max(3,Math.min(7,Math.floor(d/4)));i++){
        const count=Math.max(3,Math.min(7,Math.floor(d/4)));
        const zz=(i+.5-count/2)/count*d*.88;
        panel('base','stripe',0,zz,w*.88,.12,.004);
        if(type===4){
          // Foundry duct grilles: broad shallow metal slats.
          for(let j=0;j<3;j++)panel('high','dark',0,zz+(j-1)*.26,w*.22,.08,.008);
        }else if(type===5){
          panel('detail','light',0,zz,w*.20,.28,.009);
        }else{
          panel('detail','trim',0,zz,w*.13,.09,.009);
        }
      }
    }

    // Interior wayfinding and equipment panels remain flush to real walls;
    // a walkable 5m-wide corridor stays clear. Signs share the existing atlas.
    const floorY=this.config.foundation.y+this.config.foundation.depth/2+SURFACE_LIFT+.012;
    for(const [index,room] of (this.config.rift?.interiors??[]).entries()){
      const [x,,z]=room.position,[w,h,d]=room.size;
      for(const side of [-1,1]){
        // In-floor guiding strips: clear passage through both portals.
        this._piece('base','dark',[x+side*2.15,floorY,z],[.28,.008,d*.91]);
        this._piece('detail','trim',[x+side*2.15,floorY+.006,z],[.075,.008,d*.86]);
        for(let j=0;j<5;j++)this._piece('detail','light',[x+side*2.45,floorY+.010,z+(j-2)*d*.16],[.27,.008,.38]);
        // Eye-level consoles on the inner side of each long wall.
        const wallX=x+side*(w/2-.7);
        const frame={position:[wallX,1.9,z],angle:-side*Math.PI/2};
        const face=SURFACE_LIFT+.036;
        const panelWidth=Math.min(3.9,d*.44);
        this._onFrame('base','dark',frame,[0,0,face],[panelWidth,1.5,.008]);
        this._onFrame('base','trim',frame,[0,.78,face+.007],[panelWidth*.92,.065,.008]);
        this._onFrame('detail','stripe',frame,[-panelWidth*.18,.12,face+.005],[panelWidth*.49,.88,.008]);
        this._sign(frame,room.id.replaceAll('_',' '),panelWidth*.95,.68,face+.017,.26);
        for(let row=0;row<3;row++){
          const length=panelWidth*(.21+((index+row+side+6)%3)*.07);
          this._onFrame('detail','pulse',frame,[panelWidth*.27,-.55+row*.16,face+.022],[length,.06,.008]);
        }
        // Door-edge markers integrated into the permanent wall segments.
        for(const portal of [-1,1]){
          const faceZ=z+portal*(d/2-.7);
          const doorFrame={position:[x+side*(room.doorWidth/2+.24),1.85,faceZ],angle:portal>0?Math.PI:0};
          this._onFrame('base','dark',doorFrame,[0,0,.026],[.28,Math.min(3.4,h-.55),.008]);
          this._onFrame('detail','trim',doorFrame,[0,0,.037],[.09,Math.min(3.15,h-.7),.008]);
        }
      }
    }
  }

  _piece(tier, material, position, size, rotation = [0,0,0], geometry = 'box', localFace = null) {
    // Flush marks need only the exposed face, not a thin 12-triangle cube.
    // Orient them per instance so all surface directions share one plane batch.
    let quaternion = null;
    if(geometry==='box' && Math.min(...size)<0.03) {
      const axis=size.indexOf(Math.min(...size));
      const sign=localFace && localFace[axis]<0?-1:1;
      quaternion=new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
      const localEuler = axis===0 ? new THREE.Euler(0,sign*Math.PI/2,0)
        : axis===1 ? new THREE.Euler(-sign*Math.PI/2,0,0)
          : new THREE.Euler(0,sign===-1?Math.PI:0,0);
      PLANE_ROTATION.setFromEuler(localEuler);
      quaternion.multiply(PLANE_ROTATION);
      size=axis===0?[size[2],size[1],1]:axis===1?[size[0],size[2],1]:[size[0],size[1],1];
      geometry='plane';
    }
    const key = `${tier}:${material}:${geometry}`;
    if (!this.batches.has(key)) this.batches.set(key, { tier, material, geometry, items: [] });
    this.batches.get(key).items.push({ position, size, rotation, quaternion });
  }

  _onFrame(tier, material, frame, offset, size, twist = 0) {
    this._piece(tier, material, framePoint(frame, offset), size, [0, frame.angle, twist], 'box', offset);
  }

  _wallPanel(frame, width, height, depth, index, mode = this.theme.variant) {
    // The local +Z face points toward the arena. All overlays stay shallow.
    const face = depth * 0.5 + SURFACE_LIFT;
    const add = (tier, material, x, y, w, h, lift = 0) => this._onFrame(tier, material, frame, [x,y,face+lift], [w,h,0.009]);
    add('base','dark',0,0,width*0.88,height*0.68);
    add('base','light',0,height*0.34,width*0.91,0.085,0.009);
    add('base','light',0,-height*0.34,width*0.91,0.085,0.009);
    add('base','stripe',-width*0.43,0,0.075,height*0.68,0.011);
    add('base','stripe',width*0.43,0,0.075,height*0.68,0.011);
    add('base','trim',0,height*0.39,width*0.48,0.055,0.008);
    if (mode === 0) {
      // Geometric data panels and off-centre vertical light slit.
      add('detail','stripe',0.15,-height*0.1,width*0.58,height*0.35,0.015);
      for (const sign of [-1,1]) add('detail','light',sign*width*0.29,-height*0.1,0.15,height*0.35,0.019);
      add('base','trim',-width*0.37,0,0.055,height*0.46,0.018);
      for (let k=0;k<3;k++) add('high','dark',width*0.1+k*width*0.075,-height*0.19,width*0.04,0.12,0.025);
    } else if (mode === 1) {
      // Dark machinery grille, offset from the upper signage.
      for (let k=0;k<6;k++) add('detail',k%2?'stripe':'light',0,-height*0.20+k*height*0.055,width*0.57,0.11,0.018);
      add('base','trim',width*0.365,-height*0.1,0.07,height*0.37,0.016);
      add('base','pulse',-width*0.365,-height*0.1,0.10,height*0.37,0.016);
      for (let k=0;k<4;k++) add('high','light',-width*0.31+k*width*0.07,-height*0.27,0.065,0.065,0.024);
    } else {
      // Stacked weathered bulkhead faces and staggered reinforcement lines.
      add('detail','stripe',0,height*0.10,width*0.68,height*0.26,0.015);
      add('detail','stripe',0,-height*0.18,width*0.68,height*0.18,0.015);
      for (let k=0;k<5;k++) add('detail','dark',(k-2)*width*0.13,-height*0.18,0.08,height*0.17,0.024);
      if (index % 2 === 0) add('base','trim',width*0.32,height*0.1,0.07,height*0.25,0.025);
      for (const sign of [-1,1]) add('high','light',sign*width*0.33,-height*0.26,0.09,0.09,0.026);
    }
  }

  _sign(frame, text, width, height, z, y) {
    this.signs.push({ frame, text, width, height, offset: [0,y,z] });
    this._onFrame('base','dark',frame,[0,y,z-0.007],[width,height,0.008]);
  }

  _walls() {
    const { foundation, sectors } = this.config;
    if (foundation.shape === 'disc') {
      const { count, radius, size, y } = foundation.boundary;
      const sectorIndices = new Map(sectors.names.map((name,i) => [Math.round(i*count/sectors.count)%count, `${String(i+1).padStart(2,'0')} ${name}`]));
      for (let i=0;i<count;i++) {
        const frame = radialFrame(radius,y,i/count*TAU);
        this._wallPanel(frame,...size,i);
        if (sectorIndices.has(i)) this._sign(frame,sectorIndices.get(i),size[0]*0.79,1.12,size[2]/2+0.046,size[1]*0.20);
      }
    } else {
      // Derive the panel grid from actual outer-wall sizes and positions.
      const walls = this.config.geometryBoxes.filter((b)=>b.role==='boundary');
      const names = { NORTH_WALL:'04 GANTRY', SOUTH_WALL:'02 BREACH', WEST_WALL:'03 STACKS', EAST_WALL:'01 DEPOT' };
      const rotation = { NORTH_WALL:0,SOUTH_WALL:Math.PI,WEST_WALL:Math.PI/2,EAST_WALL:-Math.PI/2 };
      let signCursor=0;
      for (const wall of walls) {
        const length = Math.max(wall.size[0],wall.size[2]);
        const depth = Math.min(wall.size[0],wall.size[2]);
        const count = Math.ceil(length/(this.theme.variant>=3?13:9.3)), width=length/count;
        const rift=this.theme.variant>=3;
        const inward=wall.size[0]>wall.size[2] ? (wall.position[2]>0?Math.PI:0) : (wall.position[0]>0?-Math.PI/2:Math.PI/2);
        const frame = { position:wall.position,angle:rift?inward:rotation[wall.name] ?? 0 };
        for (let i=0;i<count;i++) {
          const part = { position:framePoint(frame,[(i+0.5)*width-length/2,0,0]),angle:frame.angle };
          this._wallPanel(part,width,wall.size[1],depth,i);
          if(rift){
            const signCount=Math.floor(sectors.names.length/walls.length)+(walls.indexOf(wall)<sectors.names.length%walls.length?1:0);
            for(let j=0;j<signCount;j++){
              if(i!==Math.floor((j+.5)*count/signCount))continue;
              const name=sectors.names[signCursor++];
              if(name)this._sign(part,`${String(signCursor).padStart(2,'0')} ${name}`,width*.82,1.15,depth/2+.045,wall.size[1]*.22);
            }
          }else if (i===Math.floor(count/2)) this._sign(part,names[wall.name] || 'RELAY',width*0.82,1.15,depth/2+0.045,wall.size[1]*0.22);
        }
      }
    }
  }

  _routes() {
    for (const [ri,ring] of this.config.rings.entries()) {
      const segmentLength=TAU*ring.radius/ring.segments*1.06;
      for (let i=0;i<ring.segments;i++) {
        const angle=i/ring.segments*TAU+(ring.angleOffset??0);
        const frame=radialFrame(ring.radius,ring.top,angle,false);
        // Small surface markers align to existing joints without narrowing routes.
        for (const sign of [-1,1]) {
          this._onFrame('base','stripe',frame,[sign*(ring.width*0.43),SURFACE_LIFT,0],[0.12,0.008,segmentLength*0.82]);
          this._onFrame('base','dark',frame,[sign*(ring.width/2+SURFACE_LIFT),-0.46,0],[0.009,0.36,segmentLength*0.74]);
          this._onFrame('detail','light',frame,[sign*(ring.width/2+SURFACE_LIFT+0.009),-0.30,0],[0.008,0.045,segmentLength*0.68]);
          this._onFrame('detail','light',frame,[sign*(ring.width*0.38),SURFACE_LIFT+0.005,segmentLength*0.28],[0.28,0.008,0.33]);
        }
        this._onFrame('detail','dark',frame,[0,SURFACE_LIFT+0.006,segmentLength*0.40],[ring.width*0.64,0.009,0.035]);
        if ((i+ri)%3===0) this._onFrame('high','stripe',frame,[ring.width*0.22,SURFACE_LIFT,0],[0.085,0.009,segmentLength*0.60]);
      }
    }
    if (this.config.foundation.shape !== 'box') return;
    const [width,,length]=this.config.foundation.size;
    const y=this.config.foundation.y+this.config.foundation.depth/2+SURFACE_LIFT;
    // Low-contrast deck seams, no new raised surfaces or hazard markings.
    for (let x=-Math.floor(width/20)*10;x<=width/2;x+=10) this._piece('base','dark',[x,y,0],[0.07,0.008,length-2]);
    for (let z=-Math.floor(length/20)*10;z<=length/2;z+=10) this._piece('base','dark',[0,y,z],[width-2,0.008,0.07]);
    for (const sign of [-1,1]) {
      const x=sign*(width/2-5.8), z=sign*(length/2-5.8);
      this._piece('base','stripe',[x,y+0.004,0],[0.12,0.008,length-12]);
      this._piece('base','stripe',[0,y+0.004,z],[width-12,0.008,0.12]);
      for(let i=0;i<10;i++) this._piece('detail','light',[x,y+0.010,(i-4.5)*(length-14)/10],[0.35,0.008,0.80]);
    }
  }

  _architecture(clearance) {
    const { sectors,geometryBoxes } = this.config;
    // Pylon faces get flush bands, not wider collision shapes.
    for (let sector=0;sector<sectors.count;sector++) {
      const center=sector/sectors.count*TAU;
      for (const [index,band] of sectors.pillarBands.entries()) {
        const angle=center+(band.angleOffset??(((index+sector)%2)?0.08:-0.08));
        const frame=radialFrame(band.radius,band.y,angle,false);
        const [w,h,d]=band.size;
        if(!clearance(frame.position,band.size,frame.angle))continue;
        for (const sign of [-1,1]) {
          this._onFrame('detail','light',frame,[0,h*0.29,sign*(d/2+SURFACE_LIFT)],[w*0.86,0.18,0.009]);
          this._onFrame('base','dark',frame,[0,-h*0.04,sign*(d/2+SURFACE_LIFT)],[w*0.67,h*0.45,0.009]);
          this._onFrame('base','trim',frame,[0,-h*0.04,sign*(d/2+SURFACE_LIFT+0.012)],[0.045,h*0.40,0.008]);
        }
      }
    }
    for (let sector=0;sector<sectors.count;sector++) {
      const center=sector/sectors.count*TAU;
      for (const band of sectors.coverBands) {
        const angle=center+(band.angleOffset??0), [w,h,d]=band.size;
        const frame=radialFrame(band.radius,band.y,angle,true);
        if(!clearance(frame.position,band.size,frame.angle))continue;
        for (const sign of [-1,1]) {
          const face=sign*(d/2+SURFACE_LIFT);
          this._onFrame('base','dark',frame,[0,-h*0.06,face],[w*0.83,h*0.66,0.009]);
          this._onFrame('base','light',frame,[0,h*0.32,face+sign*0.01],[w*0.83,0.055,0.009]);
          this._onFrame('base','stripe',frame,[0,-h*0.36,face+sign*0.01],[w*0.83,0.065,0.009]);
          for (const x of [-w*0.33,w*0.33]) this._onFrame('detail','stripe',frame,[x,-h*0.04,face+sign*0.015],[0.07,h*0.54,0.009]);
          this._onFrame('detail','trim',frame,[0,h*0.21,face+sign*0.018],[w*0.29,0.036,0.009]);
        }
      }
    }
    for (const box of geometryBoxes) {
      if (box.role==='boundary' || box.role==='surface' || box.role==='ceiling' || box.surface || box.rotation || box.rotationY) continue;
      if(!clearance(box.position,box.size,0))continue;
      if(this.theme.variant>=3 && (box.size[1]<1.4 || Math.max(box.size[0],box.size[2])<1.2))continue;
      const [x,y,z]=box.size;
      const base = { position:box.position,angle:0 };
      // Cargo/industrial facades have vertical ribs and recessed panels on
      // the four original vertical faces. No volumetric attachments protrude.
      const sides=[[0,x,z],[Math.PI,x,z],[Math.PI/2,z,x],[-Math.PI/2,z,x]];
      for (const [angle,width,depth] of sides) {
        const frame={...base,angle};
        const face=depth/2+SURFACE_LIFT;
        this._onFrame('base','dark',frame,[0,0,face],[width*0.92,y*0.72,0.012]);
        this._onFrame('base','light',frame,[0,y*0.38,face+0.012],[width*0.93,0.11,0.01]);
        this._onFrame('base','stripe',frame,[0,-y*0.38,face+0.009],[width*0.93,0.11,0.01]);
        const ribs=Math.min(this.theme.variant>=3?4:20,Math.max(2,Math.floor(width/0.75)));
        for (let j=0;j<ribs;j++) this._onFrame('detail','stripe',frame,[((j+0.5)/ribs-0.5)*width*0.86,0,face+0.014],[0.075,y*0.68,0.008]);
        if (width>=4) this._onFrame('base','trim',frame,[0,y*0.31,face+0.019],[width*0.27,0.065,0.007]);
        if(this.theme.variant>=3 && width>=4 && y>=2.6){
          const mode=this.theme.variant;
          if(mode===3 && y>3.5) {
            // Lighted windows on tall structures, flush to the wall face.
            for(let row=0;row<Math.min(4,Math.floor(y/1.6));row++){
              this._onFrame('detail','stripe',frame,[0,y*(.20-row*.14),face+.020],[width*.64,.22,.009]);
              this._onFrame('detail','light',frame,[-width*.19,y*(.20-row*.14),face+.024],[width*.17,.14,.009]);
            }
          } else if(mode===4){
            for(let row=0;row<3;row++)this._onFrame('detail','dark',frame,[0,y*(.19-row*.16),face+.02],[width*.60,.085,.009]);
          } else if(mode===5){
            this._onFrame('detail','stripe',frame,[0,y*.11,face+.019],[width*.63,y*.25,.009]);
            this._onFrame('detail','light',frame,[0,y*.22,face+.022],[width*.63,.065,.009]);
          } else if(mode===6){
            for(const sign of [-1,1])this._onFrame('detail','light',frame,[sign*width*.26,0,face+.02],[width*.36,y*.31,.009]);
          }
        }
        if (this.theme.variant===1 && width>=6) for(let j=0;j<5;j++) this._onFrame('high','light',frame,[0,-y*0.22+j*y*0.1,face+0.024],[width*0.6,0.095,0.008]);
      }
    }
  }

  _riftDeckMarks() {
    // All markings are flush with actual walkable roof decks. Thin planes
    // use existing material batches and carry no collision or navigation.
    for(const box of this.config.geometryBoxes){
      if(box.role!=='surface'||box.rotation||box.rotationY||box.size[1]>1.05)continue;
      const [x,y,z]=box.position,[w,h,d]=box.size,level=y+h/2+SURFACE_LIFT+.002;
      const paint=(tier,material,dx,dz,sx,sz,ry=0)=>
        this._piece(tier,material,[x+dx,level,z+dz],[sx,.008,sz],[0,ry,0]);
      for(const side of [-1,1]){
        paint('base','stripe',side*(w*.44),0,.12,d*.94);
        paint('base','trim',side*(w*.46),0,.045,d*.91);
        for(let i=0;i<5;i++){
          const dz=(i-2)*d*.17;
          paint('detail','light',side*w*.40,dz,.37,.45);
        }
      }
      // A deck has a clear central route; markings are stylistic, never an
      // active hazard cue. Each world gets a recognisable motif.
      if(this.theme.variant===3){
        for(let i=0;i<6;i++)paint('base','stripe',0,(i-2.5)*d*.14,.16,d*.052);
        for(const side of [-1,1])paint('detail','trim',side*w*.16,0,.06,d*.62);
      }else if(this.theme.variant===4){
        for(let i=0;i<9;i++)paint('detail','stripe',0,(i-4)*d*.085,w*.52,.10,.045);
        for(const side of [-1,1])paint('base','light',side*w*.26,0,.07,d*.68);
      }else if(this.theme.variant===5){
        for(const side of [-1,1]){
          paint('base','light',0,side*d*.24,w*.55,.08);
          paint('detail','stripe',side*w*.21,0,.12,d*.42);
        }
        paint('base','trim',0,0,.07,d*.45);
      }else{
        const radius=Math.min(w,d)*.23;
        for(let i=0;i<24;i++){
          const a=i/24*Math.PI*2;
          paint('detail','trim',Math.cos(a)*radius,Math.sin(a)*radius,.10,radius*.21,Math.PI/2-a);
        }
        paint('base','stripe',0,0,.12,d*.72);
      }
    }
  }

  _riftSkyline() {
    // All silhouette objects lie beyond the outer foundation and cannot be
    // mistaken for accessible geometry. No colliders, shadows or raycasts.
    const variant=this.theme.variant,[w,,l]=this.config.foundation.size;
    const banks=[{n:9,width:w,z:l/2+28,angle:Math.PI},{n:9,width:w,z:-l/2-28,angle:0},
      {n:8,width:l,z:w/2+28,angle:-Math.PI/2},{n:8,width:l,z:-w/2-28,angle:Math.PI/2}];
    banks.forEach((b,bi)=>{
      for(let i=0;i<b.n;i++){
        const along=((i+.5)/b.n-.5)*b.width;
        // Clear the centre of the north silhouette for its authored landmark.
        if(bi===1 && Math.abs(along)<(variant===6?67:variant===5?61:54))continue;
        const frame={position:bi<2?[along,0,b.z]:[b.z,0,along],angle:b.angle};
        const k=hash(i+bi*173+variant*911)%13;
        const p=(tier,material,offset,size,rot=[0,frame.angle,0],geo='box')=>this._piece(tier,material,framePoint(frame,offset),size,rot,geo);
        if(variant===3){
          const h=35+k*3.1, width=9+(k%4);
          p('base','facade',[0,h/2-2,0],[width,h,11]);
          p('detail','facade',[0,h-2,0],[width*.63,6,8]);
          // Distinct two-tone neon skyline signs, not gameplay prompts.
          for(let j=0;j<4;j++)p('detail','distant',[0,h*(.2+j*.16),5.58],[width*.72,.19,.075]);
          for(let row=0;row<5;row++)for(const side of [-1,1]){
            p('high','distant',[side*width*.20,h*(.13+row*.16),5.60],[width*.17,.32,.045]);
          }
          p('high','distant',[width*.3,h*.51,5.64],[.24,h*.5,.1]);
          if(i%3===0)p('detail','facade',[0,h+3,0],[1.2,11,1.2]);
        } else if(variant===4){
          const h=28+k*1.6;
          p('base','facade',[0,h/2-2,0],[3.6,h,3.6],[0,b.angle,0],'cylinder');
          p('detail','facade',[0,h-2,0],[4.3,1.4,4.3],[0,b.angle,0],'cylinder');
          p('detail','distant',[0,h*.53,0],[3.68,.42,3.68],[0,b.angle,0],'cylinder');
          if(i%2===0){
            p('base','facade',[5,8,2],[9,20,7]);
            p('detail','distant',[5,17,5.55],[7,.4,.06]);
          }
        } else if(variant===5){
          // Mountain ridges: broad faceted silhouettes with a pale snow cap.
          const h=36+k*3.6;
          p('base','facade',[0,h/2-6,-6],[13,h,15],[0,b.angle,0],'peak');
          p('detail','light',[0,h*.80-6,-6],[4.6,h*.4,5.3],[0,b.angle,0],'peak');
          if(i%3===0){
            p('base','facade',[0,5,5],[8,10,8]);
            p('detail','distant',[0,7,9.1],[5,.25,.1]);
          }
        } else {
          // Docked station modules, segmented rings and solar banks.
          const h=12+k;
          p('base','facade',[0,h+7,0],[4.5,15,4.5],[Math.PI/2,b.angle,0],'cylinder');
          p('detail','distant',[0,h+7,0],[4.65,.35,4.65],[Math.PI/2,b.angle,0],'cylinder');
          p('base','facade',[0,h+7,0],[1.1,7,18]);
          p('detail','distant',[0,h+7,-7],[9,.36,7]);
          p('high','distant',[0,h+7,7],[9,.36,7]);
          if(i%2===0)p('detail','facade',[0,h+7,0],[12,12,12],[0,b.angle,0],'orbit');
        }
      }
    });
  }

  _skyline() {
    const variant=this.theme.variant;
    if (this.config.foundation.shape==='box') {
      // Far dock infrastructure beyond the actual walls, not playable geometry.
      const [w,,l]=this.config.foundation.size;
      const banks=[{n:Math.ceil(w/16),w,z:l/2+14,angle:0},{n:Math.ceil(w/16),w,z:-l/2-14,angle:0},{n:Math.ceil(l/16),w:l,z:w/2+14,angle:Math.PI/2},{n:Math.ceil(l/16),w:l,z:-w/2-14,angle:Math.PI/2}];
      banks.forEach((bank,b)=>{
        for(let i=0;i<bank.n;i++) {
          const t=(i+0.5)/bank.n-0.5, k=hash(i+b*137)%7;
          const pos=bank.angle?[bank.z,4+k*0.65,t*bank.w]:[t*bank.w,4+k*0.65,bank.z];
          const h=12+k*1.3;
          this._piece('base','facade',pos,[9,h,7],[0,bank.angle,0]);
          this._piece('detail','distant',[pos[0],7+k*1.3,pos[2]],[9.1,0.3,7.1],[0,bank.angle,0]);
          if(i%3===0) this._piece('detail','facade',[pos[0],14+k,pos[2]],[1.5,10,1.5],[0,bank.angle,0]);
        }
      });
      // Bridge-like gantries span only the inaccessible distant dock banks.
      for (const z of [-l/2-16,l/2+16]) for (const x of [-36,0,36]) {
        this._piece('detail','facade',[x-6,9,z],[1.4,22,1.4]);
        this._piece('detail','facade',[x+6,9,z],[1.4,22,1.4]);
        this._piece('detail','facade',[x,20,z],[15,1.25,1.5]);
      }
      return;
    }
    const safeRadius=this.config.foundation.radius+12;
    const count=variant===1?15:18;
    for(let i=0;i<count;i++) {
      const a=i/ count*TAU+Math.PI/9;
      const n=hash(i+121*variant)%9;
      const frame=radialFrame(safeRadius+(i%2)*6,0,a);
      if(variant===0) {
        const h=13+n*1.9;
        this._onFrame('base','facade',frame,[0,h/2-1,0],[5.2,h,7.2]);
        this._onFrame('detail','facade',frame,[2.8,h*0.35,-1],[2.5,h*0.72,5.1]);
        this._onFrame('detail','distant',frame,[0,h*0.69,3.62],[3.6,0.23,0.09]);
        this._onFrame('high','distant',frame,[-1.28,h*0.34,3.63],[0.12,h*0.44,0.08]);
        if(i%3===0) this._onFrame('detail','facade',frame,[0,h-0.4,0],[1.3,4,1.3]);
      } else {
        const h=18+n*2.35;
        this._piece('base','facade',framePoint(frame,[0,h/2-1,0]),[3.1,h,3.1],[0,frame.angle,0],'cylinder');
        this._piece('detail','facade',framePoint(frame,[0,h-1,0]),[3.45,1.1,3.45],[0,frame.angle,0],'cylinder');
        this._piece('detail','distant',framePoint(frame,[0,h*0.65,0]),[3.18,0.35,3.18],[0,frame.angle,0],'cylinder');
        if(i%3===0) this._onFrame('base','facade',frame,[4.1,h*0.27,-1.7],[5.7,h*0.54,8.2]);
        if(i%2===0) this._piece('high','distant',framePoint(frame,[0,h*0.9,0]),[3.18,0.18,3.18],[0,frame.angle,0],'cylinder');
      }
    }
  }

  _spireDetails() {
    // Layered graphic accents on the existing central landmark; no collision
    // changes. All pieces sit near its tapered surface and share existing batches.
    const {core,dais,position}=this.config.central;
    for(let i=0;i<10;i++){
      const angle=i*TAU/10;
      const centerY=core.y-core.height*.18;
      const radius=THREE.MathUtils.lerp(core.bottomRadius,core.topRadius,.32);
      const frame=radialFrame(radius,centerY,angle,true);
      frame.position[0]+=position[0];frame.position[2]+=position[1];
      this._onFrame('detail','dark',frame,[0,0,0],[.30,core.height*.29,.14]);
      this._onFrame('detail','trim',frame,[0,0,.085],[.06,core.height*.22,.012]);
    }
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      const f=radialFrame(dais.radius*.94,dais.y+dais.height*.5+.027,a,true);
      f.position[0]+=position[0];f.position[2]+=position[1];
      this._onFrame('base','trim',f,[0,0,0],[.62,.009,.16]);
    }
  }

  _assemble() {
    for (const [key,batch] of this.batches) {
      const mesh=new THREE.InstancedMesh(this.geometries[batch.geometry],this.materials[batch.material],batch.items.length);
      mesh.name='DECOR_'+key.toUpperCase().replaceAll(':','_');
      mesh.userData.visualOnly=true;
      mesh.castShadow=false;
      mesh.receiveShadow=false;
      mesh.raycast=NO_RAYCAST;
      batch.items.forEach((piece,index)=>{
        SCRATCH.position.fromArray(piece.position);
        if(piece.quaternion) SCRATCH.quaternion.copy(piece.quaternion);
        else SCRATCH.rotation.set(...piece.rotation);
        SCRATCH.scale.fromArray(piece.size);
        SCRATCH.updateMatrix();
        mesh.setMatrixAt(index,SCRATCH.matrix);
      });
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
      this.layers[batch.tier].add(mesh);
    }
    this.batches.clear();
    if(this.signs.length) {
      this.signAtlas=atlasSigns(this.signs,this.theme.print);
      this.layers.base.add(this.signAtlas.mesh);
    }
    this.signs.length=0;
  }

  _reactorDais() {
    const {dais,position}=this.config.central;
    const geometry=new THREE.RingGeometry(dais.radius*0.88,dais.radius*0.912,56);
    geometry.rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(geometry,this.materials.trim);
    mesh.name='DAIS_CERAMIC_INLAY'; mesh.userData.visualOnly=true; mesh.raycast=NO_RAYCAST;
    mesh.position.set(position[0],dais.y+dais.height/2+SURFACE_LIFT,position[1]);
    this.reactorInlay=geometry;
    this.layers.base.add(mesh);
  }

  _atmosphere() {
    // Sky direction (not world position) is used by this camera-centred
    // background. It costs one unlit draw and never affects scene fog/lights.
    const geometry = new THREE.SphereGeometry(1, 16, 10);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: {
        horizon: { value: new THREE.Color(this.theme.horizon ?? (this.theme.variant===1?0x594137:this.theme.variant===2?0x2d5157:0x293f65)) },
        atmosphereVariant: { value: this.theme.variant },
        atmosphereDetail: { value: 1 },
        atmosphereTime: {value:0},
        cityDaylight:{value:0},
        cityWeather:{value:.71},
        breachTint:{value:new THREE.Color(0x87a9bf)},
        breachWeather:{value:0},breachKind:{value:0},breachTime:{value:0},
        zenith: { value: new THREE.Color(this.theme.zenith) },
        haze: { value: new THREE.Color(this.theme.haze) },
      },
      vertexShader: `varying vec3 vDirection;
        void main() {
          vDirection = position;
          vec4 clip = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 8.0, 1.0);
          gl_Position = clip.xyww;
        }`,
      fragmentShader: `varying vec3 vDirection;
        uniform vec3 horizon; uniform vec3 zenith; uniform vec3 haze;
        uniform float atmosphereVariant; uniform float atmosphereDetail; uniform float atmosphereTime; uniform float cityDaylight; uniform float cityWeather;
        uniform vec3 breachTint; uniform float breachWeather; uniform float breachKind; uniform float breachTime;
        float hash21(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float noise2(vec2 p) {
          vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
        }
        float mistBands(vec2 p) { return .55*noise2(p)+.28*noise2(p*2.08)+.12*noise2(p*4.1); }
        vec3 breachSky(vec3 color,vec2 directionUV,float azimuth,float height){
          if(breachKind<.5)return color;
          float amount=clamp(breachWeather,0.0,1.0);
          float hazeFactor=exp(-pow((height-.12)*4.0,2.0));
          // Smooth cloud cover remains legible even with low graphics.
          float cloud=atmosphereDetail>.5?mistBands(directionUV*vec2(11.,16.)+vec2(breachTime*.014,0.)):0.4;
          color=mix(color,breachTint*.58,amount*clamp(cloud*.75+hazeFactor*.18,0.0,.62));
          color+=breachTint*.035*hazeFactor;
          if(atmosphereDetail>.5&&amount>.03){
            // Weather lives exclusively in the sky, not a screen overlay or
            // a particle collider: roofs and gameplay silhouettes stay clear.
            float speed=breachKind<1.5?.7:breachKind<2.5?-.08:.13;
            vec2 grid=vec2(azimuth*(breachKind<1.5?1024.:540.)+height*32.,height*(breachKind<1.5?24.:113.)+breachTime*speed);
            vec2 cell=floor(grid),f=fract(grid);
            float hit=step(1.-amount*.025,hash21(cell));
            float shape=breachKind<1.5?(1.-smoothstep(.025,.12,abs(f.x-.5)))*smoothstep(.12,.45,f.y)*(1.-smoothstep(.6,.95,f.y)):
              (1.-smoothstep(.04,breachKind>3.5?.25:.14,length(f-.5)));
            color+=breachTint*hit*shape*amount*(breachKind>3.5?.62:.44);
          }
          return color;
        }
        void main() {
          vec3 ray = normalize(vDirection);
          float height = clamp(ray.y, 0.0, 1.0);
          vec3 color = mix(horizon, zenith, smoothstep(0.0, 1.0, height));
          vec2 angular=vec2(atan(ray.z,ray.x),ray.y);
          vec2 directionUV=vec2(ray.x*1.18+ray.z*.57,ray.y+ray.z*.32);
          float azimuth=(angular.x+3.14159265359)/6.28318530718;
          float hazeBand=smoothstep(-.04,.05,ray.y)*(1.0-smoothstep(.22,.62,height));
          float clouds=atmosphereDetail>.5?mistBands(directionUV*vec2(8.0,12.0))-.26:0.14;
          color=mix(color,haze,clamp(clouds*hazeBand*1.35,0.0,.62));
          if(atmosphereVariant>=3.0) {
            // Different worlds painted in direction-space, one draw; reduced
            // motion freezes atmosphereTime and low quality skips fine noise.
            float t=atmosphereTime;
            if(atmosphereVariant<3.5) {
              float band=exp(-((height-.15)*4.0)*((height-.15)*4.0));
              color+=vec3(.11,.025,.18)*band;
              color+=vec3(.07,.08,.23)*pow(max(0.0,dot(ray,normalize(vec3(.8,.15,-.6)))),3.0)*band;
              if(atmosphereDetail>.5) {
                vec2 rain=vec2(azimuth*1382.0+height*60.0,height*14.0+t*.27);
                vec2 f=fract(rain), cell=floor(rain);cell.x=mod(cell.x,1382.0);float streak=step(.987,hash21(cell))*(1.0-smoothstep(.02,.07,abs(f.x-.5)))*smoothstep(.15,.55,f.y);
                color+=vec3(.36,.44,.60)*streak*.24;
              }
            } else if(atmosphereVariant<4.5) {
              float glow=exp(-((height-.035)*4.3)*((height-.035)*4.3));
              color+=vec3(.31,.085,.018)*glow;
              if(atmosphereDetail>.5)color+=vec3(.18,.065,.025)*mistBands(vec2(directionUV.x*10.0,directionUV.y*8.0-t*.035))*glow;
            } else if(atmosphereVariant<5.5) {
              float wave=.42+.10*sin(angular.x*3.0+t*.04)+.06*sin(angular.x*7.0);
              float ribbon=exp(-((height-wave)*12.0)*((height-wave)*12.0));
              color+=vec3(.045,.29,.19)*ribbon*(.65+.35*sin(angular.x*13.0));
              color+=vec3(.08,.14,.23)*exp(-((height-wave-.09)*12.0)*((height-wave-.09)*12.0));
              if(atmosphereDetail>.5){
                vec2 flake=vec2(azimuth*534.0,height*45.0)+vec2(t*.06,t*.13);vec2 cell=floor(flake);cell.x=mod(cell.x,534.0);
                float fleck=step(.985,hash21(cell))*(1.0-smoothstep(.06,.22,length(fract(flake)-.5)));
                color+=vec3(.52,.67,.78)*fleck*.55;
              }
            } else if(atmosphereVariant>6.5){
              // Night City changes gradually over active game time: blue-hour
              // haze, warm dawn horizon, and sparse rain in the high sky.
              vec3 dusk=mix(vec3(.26,.12,.065),vec3(.11,.24,.39),smoothstep(.0,.72,height));
              color=mix(color,dusk,cityDaylight*.84);
              float cityGlow=exp(-pow((height-.085)*5.0,2.0));
              color+=mix(vec3(.025,.16,.17),vec3(.20,.10,.045),cityDaylight)*cityGlow;
              vec3 sunDirection=normalize(vec3(.72,.19,-.66));
              float sunDot=max(0.0,dot(ray,sunDirection));
              color+=vec3(.48,.25,.10)*pow(sunDot,18.0)*cityDaylight;
              if(atmosphereDetail>.5){
                float weather=mistBands(directionUV*vec2(12.,18.)+vec2(t*.012,0.0));
                color=mix(color,vec3(.12,.25,.33),clamp((weather-.32)*cityWeather*hazeBand*.9,0.0,.38));
                vec2 rain=vec2(azimuth*1120.0+height*48.0,height*14.0+t*.27);
                vec2 f=fract(rain),cell=floor(rain);cell.x=mod(cell.x,1120.0);
                float streak=step(.987,hash21(cell))*(1.0-smoothstep(.02,.07,abs(f.x-.5)))*smoothstep(.12,.58,f.y);
                color+=vec3(.24,.43,.49)*streak*cityWeather*.25;
              }
            } else {
              vec3 direction=normalize(vec3(-.6,.32,-.7));
              float a=acos(clamp(dot(ray,direction),-1.0,1.0));
              float planet=1.0-smoothstep(.22,.225,a);
              float atmosphere=exp(-((a-.225)*55.0)*((a-.225)*55.0));
              vec3 planetColor=mix(vec3(.05,.07,.17),vec3(.13,.25,.48),smoothstep(.02,.31,height));
              if(atmosphereDetail>.5)planetColor*=.65+.35*mistBands(directionUV*28.0);
              color=mix(color,planetColor,planet);
              color+=vec3(.13,.21,.53)*atmosphere;
              if(atmosphereDetail>.5){
                vec2 sg=vec2(azimuth*1162.0,height*210.0);vec2 f=fract(sg), cell=floor(sg);cell.x=mod(cell.x,1162.0);
                float spark=step(.986,hash21(cell))*(1.0-smoothstep(.03,.14,length(f-.5)));
                color+=vec3(.78,.84,1.0)*spark*(1.0-planet);
              }
            }
            color=breachSky(color,directionUV,azimuth,height);
            gl_FragColor=vec4(color,1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
          vec3 orbDir=normalize(vec3(-.44,.27,-.88));
          if(atmosphereVariant>1.5) orbDir=normalize(vec3(.58,.30,-.71));
          if(atmosphereVariant>.5&&atmosphereVariant<1.5) orbDir=normalize(vec3(-.70,.22,-.62));
          float angle=acos(clamp(dot(ray,orbDir),-1.0,1.0));
          float radius=atmosphereVariant>.5&&atmosphereVariant<1.5?.075:.046;
          vec3 lightColor=atmosphereVariant<.5?vec3(.24,.47,.8):atmosphereVariant<1.5?vec3(.95,.37,.11):vec3(.30,.75,.66);
          color+=lightColor*exp(-angle*angle/0.024)*(.19+.22*atmosphereVariant/2.0);
          float edge=1.0-smoothstep(radius-.004,radius+.002,angle);
          vec3 orbCol=atmosphereVariant>.5&&atmosphereVariant<1.5?vec3(1.0,.58,.24):vec3(.26,.39,.61);
          orbCol*=atmosphereDetail>.5?.56+.44*noise2(directionUV*74.0):.8;
          color=mix(color,orbCol,edge*.90);
          float rim=(angle-radius)*85.0;
          color+=lightColor*exp(-rim*rim)*.31;
          if(atmosphereVariant<.5 && atmosphereDetail>.5) {
            vec2 starGrid=vec2(azimuth*1005.0,height*160.0), cell=floor(starGrid);cell.x=mod(cell.x,1005.0);
            float star=step(.992,hash21(cell))*max(0.0,1.0-length(fract(starGrid)-.5)*7.0);
            color+=vec3(.54,.70,1.0)*star*smoothstep(.10,.4,height)*(1.0-edge);
          }
          color=breachSky(color,directionUV,azimuth,height);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name='ARENA_BACKGROUND'; mesh.renderOrder=-2000; mesh.frustumCulled=false;
    mesh.raycast=NO_RAYCAST; mesh.userData.visualOnly=true;
    this.sky = { mesh, material, geometry };
    this.layers.base.add(mesh);
  }

  applySettings({ quality = this.quality, reducedMotion = this.reducedMotion } = {}) {
    this.quality=selectQuality(quality);
    this.reducedMotion=Boolean(reducedMotion);
    this._applyOverdriveMaterials();
    this.layers.detail.visible=this.quality!=='low';
    this.layers.high.visible=this.quality==='high';
    if(this.sky) this.sky.material.uniforms.atmosphereDetail.value=this.quality==='low'?0:1;
    if(this.reducedMotion || this.quality==='low') {this.materials.pulse.emissiveIntensity=0.38;if(this.sky)this.sky.material.uniforms.atmosphereTime.value=0;}
    if(this.facadeFinish){
      const on=this.quality!=='low';
      const m=this.materials.facade,mapped=on?this.facadeFinish.map:null,emission=on?this.facadeFinish.emissiveMap:null;
      if(m.map!==mapped||m.emissiveMap!==emission){m.map=mapped;m.emissiveMap=emission;m.needsUpdate=true;}
      m.emissiveIntensity=on ? .65 : 0;
    }
    if(this.reducedMotion||this.quality!=='high')this.ambientTransit?.update(0);
    if(this.cityArt)this._updateCityAtmosphere(this.cityArt.atmosphere.time);
  }

  _updateCityAtmosphere(elapsed){
    this.cityArt.update(elapsed,this.reducedMotion,this.quality);
    if(this.sky){
      this.sky.material.uniforms.cityDaylight.value=this.cityArt.atmosphere.daylight;
      this.sky.material.uniforms.cityWeather.value=this.cityArt.atmosphere.weather;
    }
  }

  update(elapsed) {
    if(this.cityArt)this._updateCityAtmosphere(elapsed);
    // A very slow ambient modulation, never a strobe or a gameplay cue.
    if(this.reducedMotion || this.quality==='low') return;
    if(this.sky)this.sky.material.uniforms.atmosphereTime.value=elapsed;
    if(this.quality==='high')this.ambientTransit?.update(elapsed);
    this.materials.pulse.emissiveIntensity=0.38+Math.sin(elapsed*0.65)*0.065;
  }

  dispose() {
    if(this.disposed)return;
    this.disposed=true;
    this.root.removeFromParent();
    for(const layer of Object.values(this.layers)) {
      for(const child of layer.children) if(child.isInstancedMesh) child.dispose();
      layer.clear();
    }
    this.worldDetailFinish?.dispose();
    this.districtArchitecture?.dispose();
    for(const material of this.boundMaterials) {
      if(material.map!==this.surfaceTexture&&material.map!==this.foundationFinish?.map)continue;
      material.map=null;
      material.needsUpdate=true;
    }
    for(const {m,baseline:b} of this.overdriveBindings??[]){
      const {normalScale,...props}=b;Object.assign(m,props);m.normalScale.copy(normalScale);m.needsUpdate=true;
    }
    this.ambientTransit?.dispose();
    this.cityArt?.dispose();
    for(const texture of Object.values(this.facadeFinish??{}))texture.dispose();
    this.overdriveProbe?.dispose();
    for(const texture of Object.values(this.overdriveFinish??{}))texture.dispose();
    for(const texture of Object.values(this.foundationFinish??{}))texture.dispose();
    this.surfaceTexture.dispose();
    if(this.reactorMaps) {
      for(const [key,map] of Object.entries(this.reactorMaps)) {
        if(this.reactorMaterial[key]===map)this.reactorMaterial[key]=null;
        map.dispose();
      }
      this.reactorMaterial.needsUpdate=true;
    }
    this.reactorInlay?.dispose();
    if(this.sky) { this.sky.material.dispose(); this.sky.geometry.dispose(); }
    Object.values(this.materials).forEach((m)=>m.dispose());
    Object.values(this.geometries).forEach((g)=>g.dispose());
    if(this.signAtlas) {
      this.signAtlas.texture.dispose(); this.signAtlas.material.dispose(); this.signAtlas.geometry.dispose();
    }
  }
}
