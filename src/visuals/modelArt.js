import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Original geometric art only. No external assets, no gameplay dimensions.
// A bevel is constructed from clipped corners; normals stay planar so the
// small highlight facets read even at low resolution.
export const VIEWMODEL_LAYER = 1;
const WHITE = new THREE.Color(1, 1, 1);
const noRaycast = () => {};

export function tintGeometry(geometry, tint = WHITE, shade = false) {
  const pos = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const n = normal ? Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))) : 1;
    const value = shade && n < 0.99 ? 1.17 : 1;
    colors.set([tint.r * value, tint.g * value, tint.b * value], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function clippedBox(size, fraction, tint = WHITE) {
  const [x,y,z] = size.map(v => v / 2);
  const c = Math.min(x,y,z) * fraction;
  const points = [];
  for (const sx of [-1,1]) for (const sy of [-1,1]) for (const sz of [-1,1]) {
    points.push(new THREE.Vector3(sx*x,sy*(y-c),sz*(z-c)));
    points.push(new THREE.Vector3(sx*(x-c),sy*y,sz*(z-c)));
    points.push(new THREE.Vector3(sx*(x-c),sy*(y-c),sz*z));
  }
  const geo = new ConvexGeometry(points);
  // A consistent per-face projection also supports future surface maps.
  const positions=geo.attributes.position, normals=geo.attributes.normal;
  const uv=new Float32Array(positions.count*2);
  for(let i=0;i<positions.count;i++){
    const nx=Math.abs(normals.getX(i)), ny=Math.abs(normals.getY(i)), nz=Math.abs(normals.getZ(i));
    if(nx>=ny&&nx>=nz){uv[i*2]=positions.getZ(i)/(z*2)+.5;uv[i*2+1]=positions.getY(i)/(y*2)+.5;}
    else if(ny>=nz){uv[i*2]=positions.getX(i)/(x*2)+.5;uv[i*2+1]=positions.getZ(i)/(z*2)+.5;}
    else {uv[i*2]=positions.getX(i)/(x*2)+.5;uv[i*2+1]=positions.getY(i)/(y*2)+.5;}
  }
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  tintGeometry(geo,tint,true);
  return geo;
}

export function sculptedBox(size, { bevel=.27, panel=false, normalize=false, style='ceramic' }={}) {
  const [w,h,d]=size;
  if(!size.every(n=>Number.isFinite(n)&&n>0)) throw new TypeError('Invalid decorative box size');
  const components=[];
  const add=(dims,offset,tint,cut=bevel)=>{
    const g=clippedBox(dims,cut,new THREE.Color(tint));
    g.translate(...offset);components.push(g);
  };
  if(panel && Math.min(w,h,d)>.035){
    // Angular layered painted armour; all features fit the original envelope.
    add([w*.96,h*.90,d*.98],[0,-h*.025,0],0xffffff);
    const topTint=style==='carbon'?0x999faa:style==='alloy'?0xc9d2dc:0xf7fbff;
    add([w*.84,h*.16,d*.78],[0,h*.42,-d*.025],topTint,.35);
    const sideTint=style==='carbon'?0x596573:0x9ca8b6;
    for(const side of [-1,1]){
      add([w*.10,h*.62,d*.72],[side*w*.45,-h*.01,-d*.02],sideTint,.38);
      for(let index=0;index<2;index++){
        add([w*.026,h*.26,d*.14],[side*w*.487,h*.07,d*(.15-index*.25)],0x3e4650,.25);
      }
    }
  } else add(size,[0,0,0],0xffffff);
  const result=components.length===1 ? components[0] : mergeGeometries(components);
  if(components.length>1)components.forEach(g=>g.dispose());
  if(normalize)result.scale(1/w,1/h,1/d);
  result.computeBoundingBox();result.computeBoundingSphere();
  result.name=panel?'ART_PANELLED_ARMOUR':'ART_FACETED_SHELL';
  return result;
}

export function cosmeticMesh(parent, geometry, material, name, position=[0,0,0], rotation=[0,0,0], scale=[1,1,1]){
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=name;mesh.position.set(...position);mesh.rotation.set(...rotation);mesh.scale.set(...scale);
  mesh.userData.visualOnly=true;mesh.raycast=noRaycast;
  parent.add(mesh);return mesh;
}

// Same topology and same draw-call count as a single authored model piece.
export function segmentedSleeve(radiusStart,radiusEnd,length){
  const sections=[];
  const shell=new THREE.CylinderGeometry(radiusEnd,radiusStart,length,10,1,false);
  tintGeometry(shell,new THREE.Color(0x9ca6b1),true);sections.push(shell.toNonIndexed());shell.dispose();
  for(let i=0;i<3;i++){
    const t=.28+i*.19, r=THREE.MathUtils.lerp(radiusStart,radiusEnd,t);
    const ring=new THREE.CylinderGeometry(r*1.065,r*1.065,length*.105,10,1,false);
    ring.translate(0,(t-.5)*length,0);
    tintGeometry(ring,new THREE.Color(i===1?0xf0f6ff:0xb8c3d0),true);
    sections.push(ring.toNonIndexed());ring.dispose();
  }
  const g=mergeGeometries(sections);sections.forEach(part=>part.dispose());
  g.name='ART_SEGMENTED_SLEEVE';return g;
}

// A small geometric icon nested in a faceted pickup capsule. Each type is
// distinguishable by shape even for players who cannot distinguish colours.
export function pickupArt(kind){
  const parts=[];
  const attach=(geometry,x=0,y=0,z=0,color=0xffffff)=>{
    const g=geometry.index?geometry.toNonIndexed():geometry;
    if(g!==geometry)geometry.dispose();
    tintGeometry(g,new THREE.Color(color),true);
    g.translate(x,y,z);parts.push(g);
  };
  if(kind==='health'){
    attach(clippedBox([.27,.61,.22],.32),0,0,0);
    attach(clippedBox([.60,.26,.22],.32),0,0,0);
  }else if(kind==='armor'){
    const shield=new THREE.CylinderGeometry(.27,.20,.21,6);
    shield.rotateX(Math.PI/2);attach(shield);
    attach(clippedBox([.19,.24,.07],.42),0,.02,.12,0xb7d2df);
    attach(clippedBox([.19,.24,.07],.42),0,.02,-.12,0xb7d2df);
  }else{
    for(let i=-1;i<=1;i++)attach(clippedBox([.15,.42,.18],.49),i*.19,0,0);
  }
  const halo=new THREE.TorusGeometry(.36,.025,5,24);
  halo.rotateX(Math.PI/2);attach(halo,0,-.31,0,0x8293ad);
  const merged=mergeGeometries(parts);parts.forEach(g=>g.dispose());
  merged.name='ART_PICKUP_'+kind.toUpperCase();return merged;
}

// Long-form silhouettes for the five fictional energy devices. The exterior
// is an abstract sculpt, not a component drawing; only the visual envelope
// is shared with the existing game rig and animation.
export function profileShell(size, style){
  const [w,h,d]=size;
  const profiles={
    carbine:[[-.5,.75,.66],[-.30,1,.95],[.20,1,1],[.5,.77,.83]],
    scatter:[[-.5,.92,.72],[-.29,1,1],[.24,1,1],[.5,.76,.80]],
    rail:[[-.5,.53,.61],[-.12,.79,.78],[.31,1,1],[.5,.85,.77]],
    plasma:[[-.5,.80,.62],[-.15,1,1],[.20,1,1],[.5,.64,.70]],
    nova:[[-.5,.58,.74],[-.23,1,.95],[.24,1,1],[.5,.84,.83]],
  }[style]??[[-.5,.75,.75],[0,1,1],[.5,.80,.80]];
  const points=[];
  for(const [z,sx,sy] of profiles){
    const x=w*sx*.5,y=h*sy*.5;
    for(const [dx,dy] of [[-.64,-1],[.64,-1],[1,-.60],[1,.60],[.64,1],[-.64,1],[-1,.60],[-1,-.60]]){
      points.push(new THREE.Vector3(dx*x,dy*y,z*d));
    }
  }
  const main=new ConvexGeometry(points);
  // ConvexGeometry does not include UVs. Geometry merging requires a
  // consistent attribute set even though this art uses baked vertex colours.
  main.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(main.attributes.position.count*2),2));
  tintGeometry(main,WHITE,true);
  const parts=[main];
  const add=(dims,offset,tint)=>{
    const g=clippedBox(dims,.4,new THREE.Color(tint));g.translate(...offset);parts.push(g);
  };
  // Deliberately small asymmetrical ceramic label and inset stripes.
  add([w*.56,h*.17,d*.62],[0,h*.415,d*.08],0xdde8f1);
  for(const side of [-1,1]){
    add([w*.08,h*.42,d*.55],[side*w*.46,-h*.04,d*.04],0x75899c);
    for(let i=0;i<3;i++)add([w*.025,h*.28,d*.075],[side*w*.487,0,d*(.15-i*.115)],0x273b4d);
    add([w*.023,h*.095,d*.28],[side*w*.488,h*.18,d*.11],0xc7d7e5);
  }
  const result=mergeGeometries(parts);parts.forEach(g=>g.dispose());
  result.scale(1/w,1/h,1/d);
  result.computeBoundingBox();result.computeBoundingSphere();
  result.name='ART_PROFILE_'+style.toUpperCase();return result;
}

export function armouredTorso(width,height,depth,style='trooper'){
  const shapes={
    trooper:[[-.5,.58,.72],[-.25,.78,.85],[.18,1,1],[.40,.94,.92],[.5,.64,.69]],
    hunter:[[-.5,.46,.60],[-.24,.68,.85],[.08,1,1],[.34,.83,.94],[.5,.48,.73]],
    warden:[[-.5,.70,.81],[-.28,.92,.94],[.18,1,1],[.42,.90,.93],[.5,.63,.74]],
  }[style];
  const points=[];
  for(const [y,sx,sz] of shapes){
    for(const [x,z] of [[-.67,-1],[.67,-1],[1,-.60],[1,.60],[.67,1],[-.67,1],[-1,.60],[-1,-.60]]){
      points.push(new THREE.Vector3(x*width*sx*.5,y*height,z*depth*sz*.5));
    }
  }
  const geo=new ConvexGeometry(points);tintGeometry(geo,WHITE,true);
  geo.name='ART_TORSO_'+style.toUpperCase();return geo;
}

// Armoured robotic head profiles: a segmented alloy shell, squared-off jaw,
// sloped brow and tapered rear. Each is a visual-only replacement of its
// established hit proxy, not a change to the rig's target dimensions.
export function robotHelmet(width,height,depth,style='trooper'){
  const profiles={
    trooper:[[-.5,.52,.70],[-.32,.82,.89],[.02,1,1],[.28,.97,.92],[.5,.69,.65]],
    hunter:[[-.5,.42,.76],[-.22,.72,1],[.08,1,.97],[.35,.86,.75],[.5,.50,.53]],
    warden:[[-.5,.57,.62],[-.25,.84,.83],[.07,1,1],[.38,.84,.92],[.5,.53,.70]],
  }[style]??[];
  const points=[];
  for(const [y,sx,sz] of profiles){
    for(const [x,z] of [[-.67,-1],[.67,-1],[1,-.60],[1,.54],[.52,1],[-.52,1],[-1,.54],[-1,-.60]])
      points.push(new THREE.Vector3(x*width*sx*.5,y*height,z*depth*sz*.5));
  }
  const geo=new ConvexGeometry(points);tintGeometry(geo,WHITE,true);
  geo.name='ART_MECH_HELMET_'+style.toUpperCase();return geo;
}

export function curledGlove(size){
  const [w,h,d]=size;
  const parts=[];
  for(let i=0;i<4;i++){
    const g=clippedBox([w*.223,h*(i===0?.85:1),d*(i===3?.79:1)],.65,new THREE.Color(i%2?0xc2cbd5:0xe6edf2));
    g.translate(w*((i+.5)/4-.5),0,d*(i===3?.035:0));
    parts.push(g);
  }
  const geo=mergeGeometries(parts);parts.forEach(g=>g.dispose());geo.scale(1/w,1/h,1/d);
  geo.name='ART_GLOVE_FINGERS';return geo;
}

// Bake only non-interactive sibling decorations into one mesh per material.
// Animated parents, hit proxies, animation anchors and their transforms remain
// intact. This keeps the new sculpted enemy details cheap in crowded scenes.
export function batchCosmeticChildren(root){
  const nodes=[];root.traverse(o=>{if(o.children.length)nodes.push(o);});
  for(const parent of nodes){
    const groups=new Map();
    for(const child of parent.children){
      if(!child.isMesh || !child.userData.visualOnly || child.children.length || Array.isArray(child.material))continue;
      if(!groups.has(child.material))groups.set(child.material,[]);
      groups.get(child.material).push(child);
    }
    for(const [material,meshes] of groups){
      if(meshes.length<2)continue;
      const parts=meshes.map(mesh=>{
        const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
        if(!geo.hasAttribute('uv'))geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count*2),2));
        if(!geo.hasAttribute('color'))tintGeometry(geo);
        mesh.updateMatrix();geo.applyMatrix4(mesh.matrix);
        return geo;
      });
      const merged=mergeGeometries(parts);
      parts.forEach(g=>g.dispose());
      if(!merged)continue;
      for(const mesh of meshes){parent.remove(mesh);mesh.geometry.dispose();}
      const batch=cosmeticMesh(parent,merged,material,'ART_BATCH');
      batch.userData.sourcePieces=meshes.length;
    }
  }
}
