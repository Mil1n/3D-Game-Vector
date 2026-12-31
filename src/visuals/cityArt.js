import * as THREE from 'three';
import {exteriorLandmarkGuard} from './evolutionScenery.js';
import {createCityDetail} from './cityDetail.js';

const TAU=Math.PI*2;
const NO_RAYCAST=()=>{};
const hash=(n)=>((Math.imul(n^(n>>>16),0x45d9f3b)>>>0)%997)/997;
const nameHash=(s)=>Array.from(String(s)).reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
const normalName=(s)=>String(s).toUpperCase().replace(/[^A-Z0-9]+/g,'_');

export function cityPhaseAt(elapsed=0, reducedMotion=false){
  const t=reducedMotion?0:Math.max(0,Number(elapsed)||0);
  // A slow active-play night -> blue hour -> dawn -> night cycle; no
  // flashes and no effect on gameplay exposure, collision or visibility rules.
  const day=.5-.5*Math.cos(t*TAU/240);
  return {time:t,daylight:day,weather:.48+.23*Math.cos(t*TAU/173)};
}

function texture(data,w,h,name,{color=true,repeat=false}={}){
  const t=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);
  t.name=name;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;
  return t;
}

const TILE=128,COLUMNS=3,ROWS=2;
const PALETTES=[
  {wall:[47,66,79],frame:[25,43,59],glass:[55,101,125],light:[84,216,239]}, // office
  {wall:[121,102,88],frame:[66,48,44],glass:[72,81,91],light:[255,190,115]}, // hotel
  {wall:[36,74,78],frame:[27,37,48],glass:[48,97,103],light:[52,255,194]}, // arcade
  {wall:[109,117,129],frame:[65,78,94],glass:[66,84,108],light:[255,211,154]}, // apartment
  {wall:[72,91,98],frame:[33,49,56],glass:[40,81,94],light:[102,212,240]}, // station
  {wall:[81,94,105],frame:[46,59,68],glass:[45,67,81],light:[87,162,183]}, // interior
];
function facadeAtlas(){
  const w=TILE*COLUMNS,h=TILE*ROWS,albedo=new Uint8Array(w*h*4),glow=new Uint8Array(w*h*4),rough=new Uint8Array(w*h*4);
  for(let id=0;id<PALETTES.length;id++){
    const p=PALETTES[id],ox=id%COLUMNS*TILE,oy=Math.floor(id/COLUMNS)*TILE;
    for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
      const n=(hash(x+y*TILE+id*17311)-.5)*13;
      const col=Math.floor(x/32),row=Math.floor(y/42),u=x%32,v=y%42;
      const edge=x<4||x>=TILE-4||y<4||y>=TILE-4;
      let rgb=p.wall,emit=[0,0,0],finish=210;
      if(id===5){
        const gutter=x%32<2||y%32<2,strip=y%32>=4&&y%32<=6&&x%32>5&&x%32<27;
        rgb=gutter?p.frame:p.wall;
        if(strip){rgb=p.glass;emit=p.light.map(c=>c*.36);}
      }else if(id===4){
        const ribs=x%12<2||y%42<3;
        rgb=ribs?p.frame:p.wall;
        const inset=(y%42)>9&&(y%42)<28&&u>4&&u<28;
        if(inset){rgb=p.glass;finish=110;if(row%2===1&&col%2===0)emit=p.light.map(c=>c*.53);}
      }else{
        const seam=u<3||v<4;
        const frame=u>=5&&u<=26&&v>=9&&v<=33;
        const glass=frame&&u>7&&u<24&&v>11&&v<31;
        rgb=seam?p.frame:p.wall;
        if(frame)rgb=p.frame;
        if(glass){
          rgb=p.glass;finish=94;
          const mullion=(u===15||u===16||id===0&&v===22);
          if(mullion)rgb=p.frame;
          else if(hash(col*733+row*111+id*567)>.36)emit=p.light.map(c=>c*(.69+.20*hash(col+row*23)));
        }
        // Layered ledge / facade bands.
        if(v===36||v===37)rgb=p.frame.map(c=>c*1.35);
        if(id===2&&y>109&&y<116&&x>8&&x<119){rgb=p.glass;emit=[48,216,189];finish=128;}
      }
      if(edge){rgb=p.wall;emit=[0,0,0];finish=210;}
      const i=((oy+y)*w+ox+x)*4;
      for(let k=0;k<3;k++){
        albedo[i+k]=Math.max(0,Math.min(255,Math.round(rgb[k]+n)));
        glow[i+k]=Math.round(emit[k]);
        rough[i+k]=finish;
      }
      albedo[i+3]=glow[i+3]=rough[i+3]=255;
    }
  }
  return {map:texture(albedo,w,h,'NIGHT_CITY_ARCHITECTURE'),
    emissiveMap:texture(glow,w,h,'NIGHT_CITY_WINDOW_LIGHTS'),
    roughnessMap:texture(rough,w,h,'NIGHT_CITY_GLASS_FINISH',{color:false})};
}

function styleFor(building){
  const id=normalName(building?.id??building?.name??'');
  if(id.includes('OFFICE'))return 0;
  if(id.includes('HOTEL'))return 1;
  if(id.includes('ARCADE'))return 2;
  if(id.includes('APART')||id.includes('RESIDENCE'))return 3;
  return 4;
}

class QuadBatch {
  constructor(){this.positions=[];this.uv=[];this.colors=[];this.indices=[];}
  add(vertices,uvs=null,color=null){
    const start=this.positions.length/3,shade=color??new THREE.Color(0xffffff);
    for(let i=0;i<4;i++){this.positions.push(...vertices[i]);this.uv.push(...(uvs?.[i]??[0,0]));this.colors.push(shade.r,shade.g,shade.b);}
    this.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  horizontal(x1,z1,x2,z2,y,color,uvScale=1){
    const pts=[[x1,y,z1],[x1,y,z2],[x2,y,z2],[x2,y,z1]];
    this.add(pts,pts.map(([x,,z])=>[x/uvScale,z/uvScale]),color);
  }
  mesh(name,material){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geo.setIndex(this.indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new THREE.Mesh(geo,material);
    mesh.name=name;mesh.userData.visualOnly=true;mesh.raycast=NO_RAYCAST;
    mesh.castShadow=false;mesh.receiveShadow=true;
    return mesh;
  }
}
function framePoint(origin,yaw,x,y,z){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return [origin[0]+c*x+s*z,origin[1]+y,origin[2]-s*x+c*z];
}
function rectFor(item){
  const p=item.position??item.center,sz=item.size??item.dimensions;
  if(!Array.isArray(p)||!Array.isArray(sz))return null;
  const x=p[0],z=p.length===2?p[1]:p[2],w=sz[0],d=sz.length===2?sz[1]:sz[2];
  if(![x,z,w,d].every(Number.isFinite)||w<=0||d<=0)return null;
  return {id:item.id,x,z,w,d,x1:x-w/2,x2:x+w/2,z1:z-d/2,z2:z+d/2,plaza:false};
}
function inside(r,x,z){return x>r.x1&&x<r.x2&&z>r.z1&&z<r.z2;}
function facadeBuffer(scenery,atlasSigns){
  const config=scenery.config,buildings=config.city?.buildings??[],batch=new QuadBatch();
  const candidates=new Map(),covered=[];
  for(const box of config.geometryBoxes??[]){
    if(box.role==='boundary'||box.role==='city-prop'||box.surface||!box.wall||box.rotation||box.rotationY||box.size[1]<1.5)continue;
    const [sx,h,sz]=box.size,origin=box.position;
    const matching=buildings.find(b=>normalName(box.name).startsWith(normalName(b.id)+'_')||
      (Math.abs(origin[0]-b.position[0])<=b.size[0]/2+.2&&Math.abs(origin[2]-b.position[2])<=b.size[2]/2+.2));
    if(!matching)continue;
    const id=styleFor(matching);
    for(const [yaw,width,depth] of [[0,sx,sz],[Math.PI,sx,sz],[Math.PI/2,sz,sx],[-Math.PI/2,sz,sx]]){
      if(width<1.65)continue;
      const face=depth/2+.023,normal=[Math.sin(yaw),0,Math.cos(yaw)];
      const center=framePoint(origin,yaw,0,0,face);
      const outward=(center[0]-matching.position[0])*normal[0]+(center[2]-matching.position[2])*normal[2]>.5;
      const style=outward?id:5;
      const nx=Math.max(1,Math.ceil(width/8)),ny=Math.max(1,Math.ceil(h/5.8));
      const usableW=width-.055,usableH=h-.055;
      const tint=new THREE.Color().setScalar(.89+hash(nameHash(box.name)+Math.round(yaw*17))*.10);
      let u0=(style%COLUMNS*TILE+2)/(COLUMNS*TILE),u1=((style%COLUMNS+1)*TILE-2)/(COLUMNS*TILE),
        v0=(Math.floor(style/COLUMNS)*TILE+2)/(ROWS*TILE),v1=((Math.floor(style/COLUMNS)+1)*TILE-2)/(ROWS*TILE);
      for(let ix=0;ix<nx;ix++)for(let iy=0;iy<ny;iy++){
        const a=-usableW/2+ix*usableW/nx,b=-usableW/2+(ix+1)*usableW/nx,c=-usableH/2+iy*usableH/ny,d=-usableH/2+(iy+1)*usableH/ny;
        batch.add([[a,c],[b,c],[b,d],[a,d]].map(([x,y])=>framePoint(origin,yaw,x,y,face)),[[u0,v0],[u1,v0],[u1,v1],[u0,v1]],tint);
      }
      covered.push({name:box.name,face:yaw,width,height:h,depthOffset:.023});
      if(outward&&width>6){
        const frame={position:origin,angle:yaw};
        scenery._onFrame('detail','trim',frame,[0,h*.445,face+.013],[width*.82,.065,.008]);
      }
      if(!outward||width<4.8)continue;
      const inwardToBoulevard=normal[0]*matching.position[0]<-.1;
      const score=width+(inwardToBoulevard?20:0)+(origin[1]>h/2+.5?4:0);
      const prev=candidates.get(matching.id);
      if(!prev||score>prev.score)candidates.set(matching.id,{matching,origin,yaw,face,width,h,score});
    }
  }
  const maps=facadeAtlas();
  const material=new THREE.MeshStandardMaterial({map:maps.map,emissiveMap:maps.emissiveMap,roughnessMap:maps.roughnessMap,emissive:0xffffff,
    emissiveIntensity:.9,roughness:.72,metalness:.18,vertexColors:true});
  const mesh=batch.mesh('CITY_AUTHORED_FACADES',material);
  scenery.layers.base.add(mesh);
  const signGroups=[[],[]];
  const titles={0:'NEXUS OFFICE',1:'HOTEL AURORA',2:'PULSE ARCADE',3:'HORIZON RESIDENCE',4:'METRO MARKET'};
  for(const {matching,origin,yaw,face,width,h} of candidates.values()){
    const style=styleFor(matching),text=String(matching.label??titles[style]).replace(/[^A-Z0-9 -]/gi,'').toUpperCase()||titles[style];
    const y=h*.24,signWidth=Math.min(width*.82,10.5),signHeight=Math.min(1.05,Math.max(.75,h*.20));
    const frame={position:origin,angle:yaw};
    // Thin opaque backing along the real wall face, then an original bitmap
    // sign. Both stay within the physical box silhouette.
    scenery._onFrame('base','dark',frame,[0,y,face+.012],[signWidth,signHeight,.008]);
    signGroups[style===1||style===3?1:0].push({frame,text,width:signWidth,height:signHeight,offset:[0,y,face+.024]});
  }
  const signs=[];
  for(let i=0;i<signGroups.length;i++)if(signGroups[i].length){
    const atlas=atlasSigns(signGroups[i],i===0?0x81f6ed:0xffc28f);
    atlas.mesh.name='CITY_NEON_DIRECTORY_'+i;scenery.layers.base.add(atlas.mesh);signs.push(atlas);
  }
  return {mesh,maps,material,covered,signs};
}

function streetBuffer(scenery){
  const cfg=scenery.config,city=cfg.city??{},[w,,d]=cfg.foundation.size;
  const roads=(city.roads??[]).map(rectFor).filter(Boolean);
  const plazas=(city.plazas??[]).map(rectFor).filter(Boolean).map(r=>({...r,plaza:true}));
  // Some maps define only the physical blocks; keep a deterministic city
  // street plan aligned with the authored boulevard and cross streets.
  if(!roads.length)roads.push(rectFor({position:[0,0,0],size:[29,0,d-8]}));
  const rects=[...roads,...plazas].map(r=>({...r,x1:Math.max(-w/2+.08,r.x1),x2:Math.min(w/2-.08,r.x2),z1:Math.max(-d/2+.08,r.z1),z2:Math.min(d/2-.08,r.z2)}));
  const y=cfg.foundation.y+cfg.foundation.depth/2+.022;
  const roadBatch=new QuadBatch(),markBatch=new QuadBatch(),roadColor=new THREE.Color(0x435361),plazaColor=new THREE.Color(0x758790);
  const xx=[...new Set(rects.flatMap(r=>[r.x1,r.x2]))].sort((a,b)=>a-b),zz=[...new Set(rects.flatMap(r=>[r.z1,r.z2]))].sort((a,b)=>a-b);
  // Union of disjoint planar cells: crossing roads cannot z-fight one another.
  for(let i=0;i<xx.length-1;i++)for(let j=0;j<zz.length-1;j++){
    const x=(xx[i]+xx[i+1])/2,z=(zz[j]+zz[j+1])/2;
    const list=rects.filter(r=>inside(r,x,z));if(!list.length)continue;
    roadBatch.horizontal(xx[i],zz[j],xx[i+1],zz[j+1],y,list.some(r=>r.plaza)?plazaColor:roadColor,3.8);
  }
  const tone=new THREE.Color(0xc3bba3),edgeTone=new THREE.Color(0x90a7b0),lineY=y+.008;
  for(const r of roads){
    const alongZ=r.d>=r.w,len=alongZ?r.d:r.w;
    const dash=(x,z,w,d,color=tone)=>{
      if(x-w/2<=-cfg.foundation.size[0]/2+.1||x+w/2>=cfg.foundation.size[0]/2-.1||z-d/2<=-cfg.foundation.size[2]/2+.1||z+d/2>=cfg.foundation.size[2]/2-.1)return;
      if(roads.some(other=>other!==r&&inside(other,x,z)&&((other.d>=other.w)!==alongZ)))return;
      markBatch.horizontal(x-w/2,z-d/2,x+w/2,z+d/2,lineY,color);
    };
    for(let t=-len/2+3;t<len/2-2;t+=7){
      if(alongZ)dash(r.x,r.z+t,.14,3.8);else dash(r.x+t,r.z,3.8,.14);
      for(const side of [-1,1]){
        if(alongZ)dash(r.x+side*(r.w/2-.8),r.z+t,.13,5.6,edgeTone);
        else dash(r.x+t,r.z+side*(r.d/2-.8),5.6,.13,edgeTone);
      }
    }
  }
  // Painted zebra crossings at actual junctions, never physical raised strips.
  for(const a of roads.filter(r=>r.d>=r.w))for(const b of roads.filter(r=>r.w>r.d)){
    if(!inside(a,b.x,b.z)||!inside(b,a.x,a.z))continue;
    const width=Math.min(a.w*.8,22);
    for(const side of [-1,1])for(let x=-width/2;x<=width/2-.6;x+=1.35){
      const zz=b.z+side*(b.d/2+1.6);
      if(zz-1.2<a.z1||zz+1.2>a.z2)continue;
      markBatch.horizontal(a.x+x,zz-1.05,a.x+x+.66,zz+1.05,lineY+.004,tone);
    }
  }
  const data=new Uint8Array(64*64*4);
  for(let i=0;i<64*64;i++){
    let n=i^0x52edc21b;n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);n=(n^(n>>>16))>>>0;
    const value=207+Math.round((n%1000)/1000*18)-(n%103===0?18:0);
    data[i*4]=data[i*4+1]=data[i*4+2]=value;data[i*4+3]=255;
  }
  const asphalt=texture(data,64,64,'CITY_ASPHALT_GRAIN',{repeat:true});asphalt.anisotropy=4;
  const pavement=new THREE.MeshStandardMaterial({map:asphalt,vertexColors:true,roughness:.76,metalness:.06});
  const markMaterial=new THREE.MeshBasicMaterial({vertexColors:true});
  const mesh=roadBatch.mesh('CITY_STREET_PAVEMENT',pavement),marks=markBatch.mesh('CITY_STREET_MARKINGS',markMaterial);
  scenery.layers.base.add(mesh,marks);
  return {mesh,marks,asphalt,pavement,markMaterial,roadCount:roads.length};
}

export function buildCitySkyline(scenery){
  const cfg=scenery.config,[w,,d]=cfg.foundation.size,outer=-d/2-28;
  const guard=exteriorLandmarkGuard(cfg),bounds=[];
  const box=(tier,material,p,size,rotation=[0,0,0])=>{
    const limit=guard(scenery.geometries.box,p,size,rotation);if(!limit)return false;
    bounds.push(limit);scenery._piece(tier,material,p,size,rotation);return true;
  };
  // Broad outer skyline with irregular heights; no silhouettes inside playable
  // streets. The north train exchange and towers establish a distinct horizon.
  for(let side=0;side<4;side++)for(let i=0;i<11;i++){
    const along=((i+.5)/11-.5)*(side<2?w:d);
    if(side===0&&Math.abs(along)<48)continue;
    const x=side<2?along:(side===2?w/2+28:-w/2-28);
    const z=side<2?(side===0?outer:d/2+28):along;
    const n=hash(side*317+i*187),h=22+n*48,yaw=side<2?0:Math.PI/2;
    const width=10+hash(i+side*7)*6;
    box('base','facade',[x,h/2-2,z],[width,h,12],[0,yaw,0]);
    if(i%3===0)box('detail','facade',[x,h+1,z],[width*.62,8,7],[0,yaw,0]);
    const inward=side===0?[0,0,6.1]:side===1?[0,0,-6.1]:side===2?[-6.1,0,0]:[6.1,0,0];
    box('detail','distant',[x+inward[0],h*.82,z+inward[2]],[side<2?width*.72:.13,.22,side<2?.13:width*.72]);
  }
  for(const side of [-1,1]){
    const x=side*20;
    box('base','facade',[x,33,outer-3],[25,67,15]);
    box('detail','facade',[x,72,outer-4],[17,12,10]);
    box('detail','facade',[x,82,outer-4],[9,9,7]);
    box('detail','distant',[x,87,outer-4],[9,.4,7]);
    box('detail','distant',[x+side*11,46,outer+4.6],[.26,40,.12]);
  }
  box('base','facade',[0,44,outer-3],[20,5,12]);
  box('detail','distant',[0,45,outer+3.1],[18,.35,.12]);
  box('base','facade',[0,16,outer+9],[130,2.0,6.0]);
  for(const x of [-55,-30,30,55])box('base','facade',[x,7,outer+9],[2.5,15,2.5]);
  box('detail','distant',[0,17.1,outer+12.1],[126,.25,.12]);
  scenery.cityExteriorBounds=bounds;
  return {outer,variant:3,width:w,length:d};
}

export function createCityArt(scenery,atlasSigns){
  const facades=facadeBuffer(scenery,atlasSigns),streets=streetBuffer(scenery),detail=createCityDetail(scenery);
  const atmosphere=cityPhaseAt(0);scenery.root.userData.cityAtmosphere=atmosphere;
  return {facades,streets,detail,atmosphere,
    update:(elapsed,reducedMotion,quality)=>{
      const state=cityPhaseAt(elapsed,reducedMotion||quality==='low');Object.assign(atmosphere,state);detail.update(quality,state.daylight);
      facades.material.emissiveIntensity=(quality==='low' ? .46 : .93)*(1-state.daylight*.70);
      const rough=quality==='high'?facades.maps.roughnessMap:null;
      if(facades.material.roughnessMap!==rough){facades.material.roughnessMap=rough;facades.material.needsUpdate=true;}
      const env=quality==='low'?null:scenery.overdriveProbe;
      if(streets.pavement.envMap!==env){streets.pavement.envMap=env;streets.pavement.envMapIntensity=.50;streets.pavement.needsUpdate=true;}
      // Preserve geometrically accurate neon signage at all presets.
      streets.pavement.roughness=.80-state.weather*.20;
    },
    dispose:()=>{
      detail.dispose();
      for(const mesh of [facades.mesh,streets.mesh,streets.marks])mesh.geometry.dispose();
      for(const m of [facades.material,streets.pavement,streets.markMaterial])m.dispose();
      for(const t of Object.values(facades.maps))t.dispose();streets.asphalt.dispose();
      for(const atlas of facades.signs){atlas.texture.dispose();atlas.geometry.dispose();atlas.material.dispose();}
    }};
}
