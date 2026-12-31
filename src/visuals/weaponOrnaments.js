import * as THREE from 'three';
import { VIEWMODEL_LAYER, tintGeometry } from './modelArt.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ORNAMENT_CATALOG, DEFAULT_ORNAMENTS, sanitizeWeaponOrnaments } from '../configs/ornamentConfigs.js';
import { ALL_SKIN_BY_ID } from '../configs/skinConfigs.js';

// Fictional projected heraldry, isolated from the original rig and motion parts.
// A selected emblem adds exactly two non-raycast planar visual meshes.
const activeAccents=new WeakMap();
const placements={carbine:[.144,.035,-.19,.071],scatter:[.181,.065,-.25,.078],rail:[.223,.022,-.34,.080],plasma:[.240,.055,-.44,.076],nova:[.326,.025,-.43,.092]};
const noRaycast=()=>{};
function polygon(shape,points) {
  shape.moveTo(...points[0]);points.slice(1).forEach(p=>shape.lineTo(...p));shape.closePath();
}
function radial(count,inner,outer=1,start=Math.PI/2) {
  return Array.from({length:count},(_,i)=>{const a=start+i*Math.PI*2/count;const r=i%2?inner:outer;return [Math.cos(a)*r,Math.sin(a)*r]});
}
function emblemGeometry(id) {
  const shape=new THREE.Shape();
  if(id==='nova')polygon(shape,radial(16,.40));
  else if(id==='rift'){
    polygon(shape,[[0,1],[.75,0],[0,-1],[-.75,0]]);
    const hole=new THREE.Path();polygon(hole,[[0,.54],[-.33,0],[0,-.54],[.33,0]]);shape.holes.push(hole);
  }else if(id==='crown')polygon(shape,[[-1,-.60],[-.9,.45],[-.47,-.02],[0,.92],[.47,-.02],[.9,.45],[1,-.60]]);
  else if(id==='orbit'){
    polygon(shape,radial(32,1));const hole=new THREE.Path();polygon(hole,radial(32,.58,.58).reverse());shape.holes.push(hole);
  }else return null;
  const emblem=tintGeometry(new THREE.ShapeGeometry(shape,12),new THREE.Color(1,1,1));
  emblem.translate(0,0,.006);
  const backing=tintGeometry(new THREE.CircleGeometry(1.13,24),new THREE.Color(.045,.065,.09));
  const merged=mergeGeometries([backing,emblem]);backing.dispose();emblem.dispose();return merged;
}
function accentColor(model,customization) {
  const choice=ORNAMENT_CATALOG.accent.find(item=>item.id===customization.accent);
  if(customization.accent!=='skin')return choice.color;
  return model.userData.materials.find(material=>material.name==='weapon-glow')?.color ?? '#86e8ff';
}
export function restoreOrnamentAccent(model) {
  const accents=activeAccents.get(model);
  if(!accents)return;
  for(const {material,color,emissive} of accents){material.color.copy(color);if(emissive)material.emissive.copy(emissive);}
  activeAccents.delete(model);
}
function clearEmblem(model) {
  const ornament=model.userData.ornamentVisual;
  if(!ornament)return;
  for(const mesh of ornament.meshes)model.remove(mesh);
  ornament.geometry.dispose();ornament.material.dispose();delete model.userData.ornamentVisual;
}
export function applyWeaponOrnaments(model,value=DEFAULT_ORNAMENTS) {
  if(!model?.userData?.materials)return false;
  const selected=sanitizeWeaponOrnaments(value);
  restoreOrnamentAccent(model);
  if(selected.accent!=='skin'){
    const color=accentColor(model,selected);
    const accents=model.userData.materials.filter(m=>['weapon-glow','weapon-accent'].includes(m.name)).map(material=>({material,color:material.color.clone(),emissive:material.emissive?.clone()}));
    activeAccents.set(model,accents);
    for(const {material} of accents){material.color.set(color);material.emissive?.set(color);}
  }
  if(model.userData.ornamentVisual?.id!==selected.emblem)clearEmblem(model);
  if(selected.emblem!=='none'&&!model.userData.ornamentVisual){
    const geometry=emblemGeometry(selected.emblem);
    const material=new THREE.MeshBasicMaterial({color:accentColor(model,selected),transparent:false,toneMapped:false,vertexColors:true,side:THREE.DoubleSide,depthWrite:true});
    const [x,y,z,scale]=placements[model.userData.ornamentModelId]??placements.carbine;
    const meshes=[-1,1].map(side=>{
      const mesh=new THREE.Mesh(geometry,material);mesh.name='REBIRTH decorative emblem';mesh.position.set(side*x,y,z);mesh.rotation.y=side*Math.PI/2;mesh.scale.setScalar(scale);mesh.layers.set(VIEWMODEL_LAYER);mesh.raycast=noRaycast;mesh.userData.visualOnly=true;model.add(mesh);return mesh;
    });
    model.userData.ornamentVisual={id:selected.emblem,geometry,material,meshes,scale};
  }
  model.userData.ornamentVisual?.material.color.set(accentColor(model,selected));
  model.userData.ornaments=selected;
  return true;
}
export function animateWeaponOrnaments(model,elapsed,reducedMotion=false) {
  const ornament=model?.userData?.ornamentVisual;
  if(!ornament)return;
  const rarity=ALL_SKIN_BY_ID[model.userData.skinId]?.rarity;
  const amount=reducedMotion ? 0 : rarity==='legendary' ? .075 : rarity==='epic' ? .04 : 0;
  const scale=ornament.scale*(1+Math.sin(elapsed*2.7)*amount);
  ornament.meshes.forEach(mesh=>mesh.scale.setScalar(scale));
}
export function disposeWeaponOrnaments(model) {
  if(!model)return;
  restoreOrnamentAccent(model);clearEmblem(model);
}
