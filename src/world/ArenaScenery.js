import * as THREE from 'three';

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
    this.materials = {
      dark: standard(theme.dark), light: standard(theme.light), stripe: standard(theme.stripe),
      trim: new THREE.MeshBasicMaterial({ color: theme.trim, toneMapped: true }),
      facade: standard(theme.skyline), distant: standard(theme.distantGlow),
      pulse: new THREE.MeshStandardMaterial({ color: theme.distantGlow, emissive: theme.distantGlow, emissiveIntensity: 0.38, roughness: 0.9, metalness: 0.08 }),
    };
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
    this.reactorMaterial=arenaMaterials.spire;
    if(this.reactorMaterial && !this.reactorMaterial.map && !this.reactorMaterial.emissiveMap) {
      this.reactorMaps=reactorFinish(theme);
      Object.assign(this.reactorMaterial,this.reactorMaps);
      this.reactorMaterial.needsUpdate=true;
    }
    this._routes();
    this._walls();
    this._architecture();
    this._skyline();
    this._spireDetails();
    this._assemble();
    this._atmosphere();
    this._reactorDais();
    root.add(this.root);
    this.applySettings({ quality, reducedMotion });
    this.update(0);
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
      for (const wall of walls) {
        const length = Math.max(wall.size[0],wall.size[2]);
        const depth = Math.min(wall.size[0],wall.size[2]);
        const count = Math.ceil(length/9.3), width=length/count;
        const frame = { position:wall.position,angle:rotation[wall.name] ?? 0 };
        for (let i=0;i<count;i++) {
          const part = { position:framePoint(frame,[(i+0.5)*width-length/2,0,0]),angle:frame.angle };
          this._wallPanel(part,width,wall.size[1],depth,i);
          if (i===Math.floor(count/2)) this._sign(part,names[wall.name] || 'RELAY',width*0.82,1.15,depth/2+0.045,wall.size[1]*0.22);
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
        this._onFrame('detail','dark',frame,[0,SURFACE_LIFT,segmentLength*0.40],[ring.width*0.64,0.009,0.035]);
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

  _architecture() {
    const { sectors,geometryBoxes } = this.config;
    // Pylon faces get flush bands, not wider collision shapes.
    for (let sector=0;sector<sectors.count;sector++) {
      const center=sector/sectors.count*TAU;
      for (const [index,band] of sectors.pillarBands.entries()) {
        const angle=center+(band.angleOffset??(((index+sector)%2)?0.08:-0.08));
        const frame=radialFrame(band.radius,band.y,angle,false);
        const [w,h,d]=band.size;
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
      if (box.role==='boundary' || box.role==='surface' || box.rotation || box.rotationY) continue;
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
        const ribs=Math.min(20,Math.max(2,Math.floor(width/0.75)));
        for (let j=0;j<ribs;j++) this._onFrame('detail','stripe',frame,[((j+0.5)/ribs-0.5)*width*0.86,0,face+0.014],[0.075,y*0.68,0.008]);
        if (width>=4) this._onFrame('base','trim',frame,[0,y*0.31,face+0.019],[width*0.27,0.065,0.007]);
        if (this.theme.variant===1 && width>=6) for(let j=0;j<5;j++) this._onFrame('high','light',frame,[0,-y*0.22+j*y*0.1,face+0.024],[width*0.6,0.095,0.008]);
      }
    }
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
        horizon: { value: new THREE.Color(this.theme.variant===1?0x594137:this.theme.variant===2?0x2d5157:0x293f65) },
        atmosphereVariant: { value: this.theme.variant },
        atmosphereDetail: { value: 1 },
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
        uniform float atmosphereVariant; uniform float atmosphereDetail;
        float hash21(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float noise2(vec2 p) {
          vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);
        }
        float mistBands(vec2 p) { return .55*noise2(p)+.28*noise2(p*2.08)+.12*noise2(p*4.1); }
        void main() {
          vec3 ray = normalize(vDirection);
          float height = clamp(ray.y, 0.0, 1.0);
          vec3 color = mix(horizon, zenith, smoothstep(0.0, 1.0, height));
          vec2 angular=vec2(atan(ray.z,ray.x),ray.y);
          float hazeBand=smoothstep(-.04,.05,ray.y)*(1.0-smoothstep(.22,.62,height));
          float clouds=atmosphereDetail>.5?mistBands(vec2(angular.x*3.0, angular.y*12.0))-.26:0.14;
          color=mix(color,haze,clamp(clouds*hazeBand*1.35,0.0,.62));
          vec3 orbDir=normalize(vec3(-.44,.27,-.88));
          if(atmosphereVariant>1.5) orbDir=normalize(vec3(.58,.30,-.71));
          if(atmosphereVariant>.5&&atmosphereVariant<1.5) orbDir=normalize(vec3(-.70,.22,-.62));
          float angle=acos(clamp(dot(ray,orbDir),-1.0,1.0));
          float radius=atmosphereVariant>.5&&atmosphereVariant<1.5?.075:.046;
          vec3 lightColor=atmosphereVariant<.5?vec3(.24,.47,.8):atmosphereVariant<1.5?vec3(.95,.37,.11):vec3(.30,.75,.66);
          color+=lightColor*exp(-angle*angle/0.024)*(.19+.22*atmosphereVariant/2.0);
          float edge=1.0-smoothstep(radius-.004,radius+.002,angle);
          vec3 orbCol=atmosphereVariant>.5&&atmosphereVariant<1.5?vec3(1.0,.58,.24):vec3(.26,.39,.61);
          orbCol*=atmosphereDetail>.5?.56+.44*noise2(angular*74.0):.8;
          color=mix(color,orbCol,edge*.90);
          float rim=(angle-radius)*85.0;
          color+=lightColor*exp(-rim*rim)*.31;
          if(atmosphereVariant<.5 && atmosphereDetail>.5) {
            vec2 starGrid=angular*160.0, cell=floor(starGrid);
            float star=step(.992,hash21(cell))*max(0.0,1.0-length(fract(starGrid)-.5)*7.0);
            color+=vec3(.54,.70,1.0)*star*smoothstep(.10,.4,height)*(1.0-edge);
          }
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
    this.layers.detail.visible=this.quality!=='low';
    this.layers.high.visible=this.quality==='high';
    if(this.sky) this.sky.material.uniforms.atmosphereDetail.value=this.quality==='low'?0:1;
    if(this.reducedMotion || this.quality==='low') this.materials.pulse.emissiveIntensity=0.38;
  }

  update(elapsed) {
    // A very slow ambient modulation, never a strobe or a gameplay cue.
    if(this.reducedMotion || this.quality==='low') return;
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
    for(const material of this.boundMaterials) {
      if(material.map!==this.surfaceTexture)continue;
      material.map=null;
      material.needsUpdate=true;
    }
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
