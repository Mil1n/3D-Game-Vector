import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU=Math.PI*2;
const NO_RAYCAST=()=>{};
const hash=(n)=>((Math.imul(n^(n>>>16),0x45d9f3b)>>>0)%997)/997;

/**
 * Facade pixels are authored locally, rather than a collection of thousands of
 * window meshes. Albedo + emission use the same planar UV grid, and the light
 * mask keeps night windows luminous without extra point lights/shadow passes.
 */
export function evolutionFacadeFinish(theme) {
  const size=128,albedo=new Uint8Array(size*size*4),emission=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const col=Math.floor(x/16),row=Math.floor(y/16),u=x%16,v=y%16;
    const seam=u<2||v<2,frame=u>3&&u<13&&v>4&&v<12;
    const panel=(col+row)%3===0;
    let lit=frame&&hash(row*113+col*733+theme.variant*67)>.42;
    if(theme.variant===4)lit=frame&&(row===2||row===5)&&col%3!==1;
    if(theme.variant===6)lit=frame&&row%3!==0&&col%4===1;
    const n=seam?68:frame?105+hash(col*17+row)*38:panel?176:216;
    const i=4*(y*size+x);
    albedo[i]=albedo[i+1]=albedo[i+2]=n;albedo[i+3]=255;
    emission[i]=emission[i+1]=emission[i+2]=lit?200+Math.round(hash(row+col*89)*55):0;emission[i+3]=255;
  }
  const tex=(pixels,name,colorSpace)=>{
    const map=new THREE.DataTexture(pixels,size,size);
    map.name=name;map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.colorSpace=colorSpace;map.generateMipmaps=true;
    map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
    map.needsUpdate=true;return map;
  };
  return {map:tex(albedo,'EVOLUTION_ARCHITECTURAL_GRID',THREE.SRGBColorSpace),
    emissiveMap:tex(emission,'EVOLUTION_WINDOW_LIGHTS',THREE.NoColorSpace)};
}

/** Transform-aware exterior guard: no decorative volume may enter the arena. */
export function exteriorLandmarkGuard(config) {
  const [width,,length]=config.foundation.size;
  const matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
  const scratch=new THREE.Box3();
  return (geometry,position,size,rotation)=>{
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    q.setFromEuler(new THREE.Euler(...rotation));
    matrix.compose(new THREE.Vector3(...position),q,new THREE.Vector3(...size));
    scratch.copy(geometry.boundingBox).applyMatrix4(matrix);
    if(!(scratch.min.x>width/2+1.5||scratch.max.x<-width/2-1.5||
      scratch.min.z>length/2+1.5||scratch.max.z<-length/2-1.5))return null;
    return {min:scratch.min.toArray(),max:scratch.max.toArray()};
  };
}

/**
 * Four recognisable silhouettes complement the playable architecture.
 * The landmark parts reuse the scenery instancing batches; only original
 * geometry and materials, no downloaded assets or collision changes.
 */
export function buildEvolutionLandmarks(scenery) {
  const cfg=scenery.config,variant=scenery.theme.variant;
  const [w,,d]=cfg.foundation.size,outer=-d/2-31;
  const guard=exteriorLandmarkGuard(cfg),bounds=[];
  if(variant===4)scenery.geometries.coolingTower=new THREE.CylinderGeometry(3.0,5.5,1,16,1);
  if(variant===6)scenery.geometries.keplerRing=new THREE.TorusGeometry(1,.052,8,56);
  if(variant===5)scenery.geometries.dome=new THREE.SphereGeometry(1,20,10,0,TAU,0,Math.PI/2);
  const piece=(tier,material,p,size,rotation=[0,0,0],geometry='box')=>{
    const limit=guard(scenery.geometries[geometry],p,size,rotation);
    if(!limit)return false;
    bounds.push({tier,geometry,...limit});scenery._piece(tier,material,p,size,rotation,geometry);return true;
  };
  const b=(m,x,y,z,sx,sy,sz,tier='base')=>piece(tier,m,[x,y,z],[sx,sy,sz]);
  const c=(m,x,y,z,sx,sy,sz,tier='base',rotation=[0,0,0])=>piece(tier,m,[x,y,z],[sx,sy,sz],rotation,'cylinder');
  const line=(m,a,b,width,tier='detail')=>{
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),delta=B.clone().sub(A);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());
    const rot=new THREE.Euler().setFromQuaternion(q);
    return piece(tier,m,A.add(B).multiplyScalar(.5).toArray(),[width,delta.length(),width],rot.toArray().slice(0,3),'box');
  };
  if(variant===3){
    // Transit Exchange: paired art-deco towers, elevated transport deck,
    // rooftop light crowns, side fins and a deterministic moving monorail.
    for(const side of [-1,1]){
      const x=side*18;
      b('facade',x,31,outer,22,63,15);
      b('facade',x,69,outer-1,16,14,12);
      b('facade',x,80,outer-2,10,9,9);
      b('distant',x,85,outer-2,10.5,.75,9,'detail');
      b('facade',x,90,outer-2,1.8,9,1.8,'detail');
      for(const wing of [-1,1]){
        b('dark',x+wing*11.4,34,outer,1.0,54,13,'detail');
        b('distant',x+wing*10.9,44,outer+7.7,.34,43,.18,'detail');
      }
      for(let j=0;j<4;j++)b('distant',x,18+j*13.2,outer+7.58,14,.32,.11,'high');
    }
    b('dark',0,47,outer+1,19,3.8,11);
    b('distant',0,48.3,outer+6.6,18,.32,.12,'detail');
    b('facade',0,17,outer+9,118,2.4,7);
    for(const x of [-49,-27,27,49])b('facade',x,7.5,outer+9,2.1,15,2.1);
    b('distant',0,18.3,outer+12.6,116,.21,.08,'detail');
    b('stripe',0,18.7,outer+9,116,.13,.4,'detail');
    scenery.landmarkName='TRANSIT EXCHANGE';
  } else if(variant===4){
    // Refinery crown: cast-metal furnace towers, coolant vessels and a
    // suspended loading gantry. The diagonal lattice is behind the wall.
    for(const side of [-1,1]){
      const x=side*20;
      piece('base','facade',[x,29,outer-2],[2.5,60,2.5],[0,0,0],'coolingTower');
      c('facade',x,59.4,outer-2,8.2,2.2,8.2,'detail');
      c('distant',x,54.8,outer-2,8.0,.38,8.0,'detail');
      c('facade',x+side*14,22,outer-2,4.0,44,4.0);
      c('distant',x+side*14,40,outer-2,4.2,.5,4.2,'detail');
      b('facade',x,9,outer+9,21,18,8);
      b('distant',x,13,outer+13.2,17,.6,.18,'detail');
      for(let j=0;j<3;j++)b('stripe',x,4+j*3,outer+13.18,18,.36,.15,'detail');
    }
    for(const x of [-46,46]){
      b('facade',x,17,outer+5,3.7,35,3.7);
      b('facade',x,33,outer+5,6.6,3,6.6,'detail');
    }
    b('facade',0,34,outer+5,95,2.5,4.8);
    b('distant',0,35.35,outer+7.43,91,.25,.13,'detail');
    for(let i=0;i<8;i++){
      const a=-45+i*11.25;
      line('stripe',[a,31,outer+7.3],[a+11.25,34,outer+7.3],.38,'detail');
      line('stripe',[a,34,outer+7.3],[a+11.25,31,outer+7.3],.31,'detail');
    }
    scenery.landmarkName='REFINERY CROWN';
  } else if(variant===5){
    // Aurora Observatory: hemispheric radome, glazed research hall, antenna
    // masts and a constellation of station lights among the mountain peaks.
    b('facade',0,5,outer-3,53,12,28);
    c('light',0,11.3,outer-2,24.5,2.6,24.5);
    piece('base','light',[0,12.6,outer-2],[24.0,26.5,24.0],[0,0,0],'dome');
    c('distant',0,13,outer-2,24.55,.65,24.55,'detail');
    for(const x of [-42,42]){
      b('facade',x,7.7,outer+2,14,16,13);
      c('dark',x,22,outer+2,1.35,28,1.35,'detail');
      b('distant',x,36,outer+2,3.3,.55,3.3,'detail');
      for(let i=0;i<3;i++)b('distant',x,5+i*4,outer+8.6,11,.48,.12,'detail');
      for(const side of [-1,1])line('stripe',[x+side*6,7,outer+8],[x,27,outer+3],.22,'high');
    }
    b('dark',0,6,outer+11.2,30,3.1,.18,'detail');
    for(let j=0;j<9;j++)b('distant',(j-4)*3.25,6,outer+11.35,2.75,2.12,.09,'detail');
    scenery.landmarkName='AURORA OBSERVATORY';
  } else {
    // Kepler Gate: a station-sized orbital docking ring, visible solar wings,
    // inner spokes, service modules and a gliding inspection shuttle.
    const z=outer-2,cy=36;
    piece('base','light',[0,cy,z],[29,29,29],[0,0,0],'keplerRing');
    piece('detail','distant',[0,cy,z+1.5],[29,29,29],[0,0,0],'orbit');
    piece('detail','facade',[0,cy,z],[23.0,23.0,23.0],[0,0,0],'orbit');
    c('facade',0,cy,z,6.5,13,6.5,'base',[Math.PI/2,0,0]);
    c('distant',0,cy,z+6.6,6.7,.42,6.7,'detail',[Math.PI/2,0,0]);
    for(let i=0;i<8;i++){
      const a=i/8*TAU,x=Math.cos(a),y=Math.sin(a);
      line('facade',[x*6.4,cy+y*6.4,z],[x*27.4,cy+y*27.4,z],1.2,'base');
      b('facade',x*29,cy+y*29,z,5,4.2,4.6,'detail');
      b('distant',x*29,cy+y*29,z+2.35,1.7,.48,.15,'high');
    }
    for(const side of [-1,1]){
      b('facade',side*46,cy,z,28,1.2,2);
      b('facade',side*49,cy,z,26,13,1.0);
      for(let j=0;j<7;j++)b('distant',side*(37+j*4),cy,z+.55,.18,12.5,.14,'detail');
      for(const y of [-4,0,4])b('stripe',side*49,cy+y,z+.56,25,.1,.012,'detail');
    }
    scenery.landmarkName='KEPLER GATE';
  }
  scenery.landmarkBounds=bounds;
  return {outer,variant,width:w,length:d};
}

/** One draw for the tiny background transit fleet. No physics or AI. */
export function createEvolutionTransport(scenery,{outer,variant,width,length}){
  const color=new THREE.Color(scenery.theme.trim),base=new THREE.Color(scenery.theme.dark).lerp(new THREE.Color(0xd0d8e6),.42),dark=new THREE.Color(0x152030);
  const parts=[];
  const append=(geo,position,rotation,tint)=>{
    geo.rotateX(rotation[0]);geo.rotateY(rotation[1]);geo.rotateZ(rotation[2]);geo.translate(...position);
    const n=geo.attributes.position.count,colors=new Float32Array(n*3);
    for(let i=0;i<n;i++)tint.toArray(colors,3*i);
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    // Both indexed and non-indexed source geometries become non-indexed.
    parts.push(geo.index?geo.toNonIndexed():geo);
    if(geo.index)geo.dispose();
  };
  const box=(size,pos,tint)=>append(new THREE.BoxGeometry(...size),pos,[0,0,0],tint);
  if(variant===3){
    box([5.4,1.5,1.6],[0,0,0],base);box([4.7,.65,1.63],[0,.28,0],dark);
    box([4.85,.13,1.69],[0,-.55,0],color);box([.28,.72,1.45],[2.79,0,0],color);
  }else if(variant===4){
    box([2.9,1.4,2.0],[0,0,0],base);box([2.6,.18,2.1],[0,-.73,0],color);
    box([.16,4.6,.16],[0,-2.8,0],dark);box([1.2,.43,1.2],[0,-5.22,0],color);
  }else{
    box([3.5,.64,1.3],[0,0,0],base);box([1.25,.16,3.6],[0,-.05,0],dark);
    box([.18,.24,3.64],[.08,-.05,0],color);
    box([1.25,.36,.9],[.7,.5,0],dark);box([.24,.23,1.05],[1.84,0,0],color);
  }
  const geometry=mergeGeometries(parts,false);
  for(const part of parts)part.dispose();
  geometry.computeBoundingSphere();
  const material=new THREE.MeshBasicMaterial({vertexColors:true});
  const mesh=new THREE.InstancedMesh(geometry,material,2);
  mesh.name='EVOLUTION_AMBIENT_TRANSIT';
  mesh.userData.visualOnly=true;mesh.raycast=NO_RAYCAST;mesh.castShadow=false;mesh.receiveShadow=false;
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scenery.layers.high.add(mesh);
  const span=Math.min(width*.29,49),z=outer+(variant===3?9:variant===4?5:variant===5?4:-6);
  // Complete paths remain outside the arena by construction, including wings.
  if(z+8>=-length/2-1.5)throw new Error('Unprotected exterior transport path');
  const dummy=new THREE.Object3D();
  const update=(time)=>{
    for(let i=0;i<2;i++){
      const phase=time*(variant===3 ? .135 : variant===4 ? .09 : .075)+i*Math.PI;
      const x=Math.sin(phase)*span,y=variant===3?19.9:variant===4?32:variant===5?32:45;
      dummy.position.set(x,y+(variant>=5?Math.sin(phase*1.6)*2:0),z);
      dummy.rotation.set(0,Math.cos(phase)>=0?0:Math.PI,0);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
  update(0);mesh.computeBoundingSphere();
  return {mesh,update,dispose:()=>{geometry.dispose();material.dispose();}};
}
