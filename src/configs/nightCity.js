// Night City: authored streets and physically accessible floors. All geometry
// records generate matching meshes and colliders through Arena.build.
const id='night-city', w=224,d=188,hw=w/2,hd=d/2;
const geom=[],buildings=[],platforms=[],doors=[],rampPaths=[],upperPaths=[];
const addBox=(name,x,y,z,width,height,depth,role='structure',material='structure',wall=true,surface=false,rotation)=>{
  const box={name,role,size:[width,height,depth],position:[x,y,z],material,wall,surface};
  if(rotation)box.rotation=rotation;
  geom.push(box);return box;
};
const floor=(name,x,z,width,depth,top,role='ceiling')=>addBox(name,x,top-.4,z,width,.8,depth,role,'elevated',false,true);
const wall=(name,x,z,width,depth,h,bottom=0)=>addBox(name,x,bottom+h/2,z,width,h,depth,bottom===0?'structure':'upper-wall','structure');
const groundCover=(name,x,z,width,depth,height)=>addBox(name,x,height/2,z,width,height,depth,'cover','cover');
const boundaries=[['NORTH',0,-hd,w,1],['SOUTH',0,hd,w,1],['WEST',-hw,0,1,d],['EAST',hw,0,1,d]];
for(const [name,x,z,width,depth] of boundaries)addBox(name+'_WALL',x,5,z,width,10,depth,'boundary','structure');
const roof=10.4,upper=5.2,buildingW=32,buildingD=28,doorW=5.2,th=.7;
function facade(name,x,z,width,depth,bottom,height,sideOpen){
  // Opposite north/south portals; a side portal looks onto the boulevard.
  for(const sign of [-1,1]){
    const span=(width-doorW)/2;
    for(const side of [-1,1])wall(name+'_WALL_'+sign+'_'+side,x+side*(doorW/2+span/2),z+sign*(depth/2-th/2),span,th,height,bottom);
    if(sign===sideOpen){
      const segment=(depth-doorW)/2;
      for(const side of [-1,1])wall(name+'_WALL_SIDE_'+sign+'_'+side,x+sign*(width/2-th/2),z+side*(doorW/2+segment/2),th,segment,height,bottom);
    }else wall(name+'_WALL_SIDE_'+sign,x+sign*(width/2-th/2),z,th,depth,height,bottom);
  }
}
function ramp(name,x,highZ,lowZ,lowY,highY,width=4.8){
  const length=Math.abs(highZ-lowZ),rise=highY-lowY,sgn=Math.sign(lowZ-highZ),theta=Math.atan2(rise,length),t=.65;
  addBox(name+'_RAMP',x,(lowY+highY)/2-t/2*Math.cos(theta),(highZ+lowZ)/2-sgn*t/2*Math.sin(theta),width,t,Math.hypot(length,rise),'surface','bridge',false,true,[sgn*theta,0,0]);
  const points=Array.from({length:Math.ceil(length/2.5)+1},(_,i)=>{
    const a=i/Math.ceil(length/2.5);return [x,lowY+rise*a+1.05,lowZ+(highZ-lowZ)*a];
  });
  rampPaths.push({name,points,width,lowY,highY});return points;
}
const names=[['HOTEL','Гостиница',-54,-48],['OFFICE','Офисный центр',54,-48],['ARCADE','Аркада',-54,48],['RESIDENCE','Апартаменты',54,48]];
for(const [key,name,x,z] of names){
  const inward=-Math.sign(x),outerZ=Math.sign(z),innerZ=-outerZ;
  buildings.push({id:key,name,position:[x,0,z],size:[buildingW,roof,buildingD],floors:[0,upper,roof],doorWidth:doorW});
  facade(key+'_L1',x,z,buildingW,buildingD,0,upper-.8,inward);
  // Upper floor side entrance leads to a balcony and the second roof ramp.
  facade(key+'_L2',x,z,buildingW,buildingD,upper,roof-upper-.8,inward);
  floor(key+'_FLOOR_2',x,z,buildingW,buildingD,upper);
  floor(key+'_CEILING',x,z,buildingW,buildingD,roof);
  groundCover(key+'_LOBBY_DESK',x+Math.sign(x)*8,z+4,3.8,2.4,1);
  addBox(key+'_L2_DESK',x+Math.sign(x)*8,upper+.5,z+4,3.8,1,2.4,'upper-wall','cover');
  // Broad outer access ramp joins the upper-floor doorway; ground entrance
  // stays open beneath its tall end.
  const outerEdge=z+outerZ*buildingD/2,outerFoot=outerEdge+outerZ*16.5;
  const first=ramp(key+'_UPPER',x,outerEdge,outerFoot,0,upper);
  const innerEdge=z+innerZ*buildingD/2,innerFoot=innerEdge+innerZ*16.5;
  const balconyX=x+inward*(buildingW/2+3);
  floor(key+'_BALCONY',balconyX,(z+innerFoot)/2,6,Math.abs(z-innerFoot)+6,upper);
  floor(key+'_LANDING',(x+balconyX)/2,innerFoot,Math.abs(x-balconyX)+6,6,upper);
  const second=ramp(key+'_ROOF',x,innerEdge,innerFoot,upper,roof);
  upperPaths.push({key,first,second,upper:[x,upper+1.05,z],upperOuter:[x,upper+1.05,outerEdge-outerZ*2],portal:[x+inward*(buildingW/2-.8),upper+1.05,z],balcony:[balconyX,upper+1.05,z],turn:[balconyX,upper+1.05,innerFoot],roof:[x,roof+1.05,z],roofEntry:[x,roof+1.05,innerEdge-innerZ*2]});
  doors.push({id:key.toLowerCase()+'-portal',name:name,position:[x+inward*(buildingW/2-th/2),1.9,z],size:[.5,3.8,doorW-.2],axis:'y'});
  platforms.push({id:key.toLowerCase()+'-lift',name:name+' / лифт',size:[5,.55,6],position:[x-inward*(buildingW/2+2.5),0,z],topY:roof,travelSeconds:roof/1.35,dwellSeconds:3,startOffset:1});
}
// Two low public halls in the central cross-street.
for(const [key,name,x] of [['MARKET','Рынок',-59],['TRANSIT','Транспортный узел',59]]){
  buildings.push({id:key,name,position:[x,0,0],size:[30,4.8,20],floors:[0],doorWidth:doorW});
  facade(key,x,0,30,20,0,4,0);floor(key+'_CEILING',x,0,30,20,4.8);
  groundCover(key+'_COUNTER',x-8,3,4,2,1.1);
}
// Roof-level skybridges join the two districts on each side of the cross-road.
for(const z of [-48,48])floor('SKYBRIDGE_'+(z<0?'N':'S'),0,z,76,6,roof,'ceiling');
// Gated archive is a real roofed room, accessible when phase gate opens.
const secret=[-90,0,-12];
wall('ARCHIVE_WALL_W',-97,-12,.8,14,4.3);
wall('ARCHIVE_WALL_E',-83,-12,.8,14,4.3);
wall('ARCHIVE_WALL_N',-90,-19,14,.8,4.3);
wall('ARCHIVE_WALL_SW',-95.2,-5.5,3.6,.8,4.3);
wall('ARCHIVE_WALL_SE',-84.8,-5.5,3.6,.8,4.3);
floor('ARCHIVE_CEILING',-90,-12,14,14,5.1);
const coverEntries=[];
for(const [x,z] of [[-18,-66],[18,-66],[-18,-36],[18,-36],[-18,36],[18,36],[-18,66],[18,66],[-88,30],[88,30],[-88,-30],[88,-30]]){
  coverEntries.push({position:[x,1.15,z],alternate:[x+(x<0?-2.4:2.4),1.15,z],rotationY:0});
}
const gateEntries=[{position:[-90,2,-5.5],startOpen:false,rotationY:0},{position:[-9,2,-23],startOpen:true,rotationY:0},{position:[9,2,23],startOpen:false,rotationY:0},{position:[92,2,0],startOpen:true,rotationY:Math.PI/2}];
const bridges=[{position:[0,.35,-74],rotationY:Math.PI/2,activeY:.35,inactiveY:-4.2,size:[5.5,.7,14],startActive:true},{position:[0,.35,74],rotationY:Math.PI/2,activeY:.35,inactiveY:-4.2,size:[5.5,.7,14],startActive:false}];
const breakables=[[-92,-65],[92,-65],[-92,65],[92,65],[-94,16],[94,16]].map(([x,z],i)=>({id:id+'-scenery-'+i,position:[x,0,z],kind:i%2?'crate':'glass'}));
const objectives=[[-48,.6,-43],[48,upper+.6,-43],[-53,.6,5],[65,.6,-5],[-48,roof+.6,53],[48,.6,53],[-10,.6,-33],[10,.6,33]].map(position=>({position,y:position[1]}));
// Collision-backed urban fixtures. Layout is checked against authored
// routes and reserved interactables before the ground navigation grid is
// generated. Each visual component has an identically sized Cannon box.
const cityProps=[];
const routeSamples=[];
function reserveSegment(a,b){
  const n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/.6));
  for(let i=0;i<=n;i++)routeSamples.push(a.map((x,j)=>x+(b[j]-x)*i/n));
}
for(const building of buildings){
  const [x,,z]=building.position,[bw,,bd]=building.size;
  reserveSegment([x,1.05,z-bd/2-3],[x,1.05,z+bd/2+3]);
  reserveSegment([x,1.05,z],[x-Math.sign(x)*(bw/2+7),1.05,z]);
}
for(const r of upperPaths){
  for(const path of [r.first,r.second])for(let i=1;i<path.length;i++)reserveSegment(path[i-1],path[i]);
  const path=[r.upperOuter,r.upper,r.portal,r.balcony,r.turn,r.second[0],r.roofEntry,r.roof];
  for(let i=1;i<path.length;i++)reserveSegment(path[i-1],path[i]);
}
for(const z of [-48,48])reserveSegment([-54,roof+1.05,z],[54,roof+1.05,z]);
for(const lift of platforms){
  reserveSegment([lift.position[0],1.05,lift.position[2]],[lift.position[0],lift.topY+1.05,lift.position[2]]);
  reserveSegment([lift.position[0],lift.topY+1.05,lift.position[2]],[lift.position[0]-Math.sign(lift.position[0])*10,lift.topY+1.05,lift.position[2]]);
}
const forbidden=[
  ...objectives.map(o=>({p:o.position,r:2.8})),...breakables.map(b=>({p:b.position,r:3.1})),
  ...doors.map(b=>({p:b.position,r:4.2})),...gateEntries.map(b=>({p:b.position,r:5.0})),
  ...coverEntries.flatMap(b=>[{p:b.position,r:3},{p:b.alternate,r:3}]),
  ...bridges.map(b=>({p:b.position,r:6})),...platforms.map(b=>({p:b.position,r:4.2})),
  ...buildings.map(b=>({p:b.position,r:3.2})),
  {p:[0,0,0],r:8},{p:[0,0,-50],r:6},{p:[102,0,60],r:5},{p:[102,0,48],r:6},
  {p:[-102,0,60],r:6},{p:[-22,0,-12],r:3},{p:[22,0,12],r:3},{p:[0,0,-82],r:3.5},
  {p:[0,0,85],r:5},{p:[-100,0,82],r:5},{p:[100,0,82],r:5},{p:[0,0,-84],r:4},{p:[0,0,58],r:4},
  {p:[-103,0,0],r:4},{p:[103,0,0],r:4},{p:secret,r:6}
];
function extent(box){
  const [sx,sy,sz]=box.size,theta=box.rotation?.[0]??0,c=Math.abs(Math.cos(theta)),s=Math.abs(Math.sin(theta));
  return [sx/2,(c*sy+s*sz)/2,(c*sz+s*sy)/2];
}
function unobstructedProp(candidate){
  const p=candidate.position,e=extent(candidate),bottom=p[1]-e[1],top=p[1]+e[1],pad=.6;
  if(Math.abs(p[0])+e[0]>hw-3||Math.abs(p[2])+e[2]>hd-3)return false;
  if(forbidden.some(({p:q,r})=>q[1]+1.8>bottom&&q[1]-1<top&&Math.hypot(Math.max(0,Math.abs(p[0]-q[0])-e[0]),Math.max(0,Math.abs(p[2]-q[2])-e[2]))<r))return false;
  if(routeSamples.some(q=>q[1]+.9>bottom&&q[1]-.9<top&&Math.abs(q[0]-p[0])<e[0]+1.05&&Math.abs(q[2]-p[2])<e[2]+1.05))return false;
  return !geom.some(box=>{
    const q=box.position,f=extent(box);
    // Exact contact with a supporting roof/floor is permitted; any genuine
    // overlapping volume, or obstructed neighboring face, is rejected.
    return bottom<q[1]+f[1]-.04&&top>q[1]-f[1]+.04&&
      Math.abs(p[0]-q[0])<e[0]+f[0]+pad&&Math.abs(p[2]-q[2])<e[2]+f[2]+pad;
  });
}
function prop(id,kind,x,y,z,parts){
  const candidates=parts.map(([part,dx,dy,dz,sx,sy,sz,material='structure'])=>({
    name:'URBAN_'+id.toUpperCase()+'_'+part.toUpperCase(),part,position:[x+dx,y+dy,z+dz],size:[sx,sy,sz],material
  }));
  if(!candidates.every(unobstructedProp))return false;
  for(const c of candidates){
    addBox(c.name,...c.position,...c.size,'city-prop',c.material,true,false);
    cityProps.push({id,kind,part:c.part,name:c.name,position:c.position,size:c.size,material:c.material});
  }
  return true;
}
const solid=(part,sx,sy,sz,material='cover')=>[[part,0,sy/2,0,sx,sy,sz,material]];
const benchParts=[['seat',0,.42,0,1.15,.84,3.0,'cover'],['back',-.43,1.06,0,.24,.68,3.0,'structure']];
const lampParts=[['base',0,.17,0,.76,.34,.76],['post',0,2.4,0,.35,4.4,.35],['head',0,4.62,0,1.3,.34,.76]];
const signalParts=[['post',0,1.64,0,.28,3.1,.28],['head',0,3.43,0,.63,.88,.40]];
for(const sign of [-1,1]){
  const side=sign<0?'W':'E';
  for(const z of [-72,-44,-10,10,44,72])prop(side+'_lamp_'+z,'streetlight',sign*30,0,z,lampParts);
  for(const z of [-31,31])prop(side+'_signal_'+z,'traffic',sign*28.5,0,z,signalParts);
  for(const z of [-55,-15,15,55])prop(side+'_bench_'+z,'bench',sign*33,0,z,benchParts);
  for(const z of [-70,70])prop(side+'_planter_'+z,'planter',sign*35.5,0,z,solid('bed',2.4,1.02,2.6));
  prop(side+'_kiosk','kiosk',sign*34,0,2.8,solid('cabinet',2.8,2.35,2.3,'structure'));
  for(const z of [-42,42])prop(side+'_bollards_'+z,'barrier',sign*84,0,z,solid('barrier',.75,.95,3.3));
}
// Low planted islands frame the plaza without blocking the central reactor
// or north-south boulevard. Their lush hedge boxes are real solid cover.
for(const sx of [-1,1])for(const sz of [-1,1]){
  const edge=sx<0?'W':'E',key=edge+'_'+(sz<0?'N':'S');
  prop('plaza_'+key,'planter',sx*14.2,0,sz*11.2,[['bed',0,.38,0,3.8,.76,3.0,'cover'],['hedge',0,1.02,0,3.15,.52,2.4,'cover']]);
  prop('plaza_seat_'+key,'bench',sx*19.5,0,sz*11.2,benchParts);
  prop('avenue_planter_'+key,'planter',sx*11.8,0,sz*52,[['bed',0,.36,0,3.5,.72,2.8,'cover'],['hedge',0,.98,0,2.9,.52,2.22,'cover']]);
}
for(const b of buildings){
  const [x,,z]=b.position,[bw,,bd]=b.size,side=Math.sign(x),ix=bw*.33,iz=bd*.33;
  const type=b.id==='HOTEL'||b.id==='TRANSIT'?'vending':b.id==='OFFICE'?'terminal':b.id==='ARCADE'?'arcade':b.id==='RESIDENCE'?'cabinet':'stock';
  prop(b.id+'_ground_'+type,type,x+side*ix,0,z-iz,solid(type,1.75,2.15,1.05,'structure'));
  prop(b.id+'_ground_seat','bench',x-side*ix,0,z+iz,benchParts);
  prop(b.id+'_ground_desk','desk',x-side*ix,0,z-iz,solid('table',2.8,.96,1.45));
  prop(b.id+'_ground_storage','cabinet',x+side*ix,0,z+iz,solid('cabinet',1.8,1.9,1.0,'structure'));
  if(b.floors.length===3){
    prop(b.id+'_upper_station','terminal',x+side*ix,upper,z-iz,solid('console',2.8,1.18,1.35));
    prop(b.id+'_upper_storage','cabinet',x-side*ix,upper,z+iz,solid('cabinet',1.8,2.0,1.0,'structure'));
    prop(b.id+'_upper_seat','bench',x-side*ix,upper,z-iz,benchParts);
    prop(b.id+'_roof_ac','vent',x+side*ix,roof,z-iz,solid('unit',3.3,1.25,2.0,'structure'));
    prop(b.id+'_roof_antenna','antenna',x-side*ix,roof,z+iz,[['foot',0,.2,0,1.3,.4,1.3],['mast',0,1.75,0,.38,3.2,.38],['head',0,3.42,0,1.12,.34,.62]]);
    prop(b.id+'_roof_vent','vent',x-side*ix,roof,z-iz,solid('unit',2.2,.9,1.45,'structure'));
    prop(b.id+'_roof_ac2','vent',x+side*ix,roof,z+iz,solid('unit',2.5,1.08,1.7,'structure'));
  }
}
// The previous layout was deliberately spacious. These substantial street
// islands establish human-scale neighborhoods inside the playable space:
// each piece remains a collision-backed component, with open lanes between
// groups. The same guard protects lifts, raid points and all authored routes.
const densityStart=cityProps.length;
const streetModels={
  shuttle:[['skirt',0,.23,0,2.95,.46,5.6,'structure'],['body',0,.97,0,3.15,1.04,5.3,'cover'],['hood',0,1.58,-1.58,2.72,.38,1.66,'structure'],['cabin',0,1.83,.48,2.52,1.12,2.70,'structure'],['roof',0,2.48,.48,2.7,.18,2.82,'cover'],['pod_l',-1.42,.40,0,.49,.52,3.85,'structure'],['pod_r',1.42,.40,0,.49,.52,3.85,'structure']],
  shelter:[['post_a',-2.0,1.43,-1.0,.32,2.86,.34],['post_b',2.0,1.43,-1.0,.32,2.86,.34],['post_c',-2.0,1.43,1.0,.32,2.86,.34],['post_d',2.0,1.43,1.0,.32,2.86,.34],['canopy',0,3.05,0,4.7,.36,2.6,'cover'],['seat',0,.43,.70,3.4,.86,.8,'cover'],['back',0,1.05,1.04,3.35,.62,.22,'structure'],['sign',0,2.52,-1.05,3.3,.52,.24,'structure']],
  tree:[['base',0,.35,0,3.20,.70,3.20,'cover'],['trunk',0,1.92,0,.53,2.44,.53,'structure'],['foliage',0,3.9,0,3.10,1.62,3.10,'cover'],['foliage_top',0,4.91,0,2.08,.88,2.08,'cover']],
  stall:[['counter',0,.62,.72,3.4,1.24,1.20,'cover'],['storage',0,.88,-1.00,3.4,1.76,.85,'structure'],['post_left',-1.60,1.48,-.10,.28,2.96,.28],['post_right',1.60,1.48,-.10,.28,2.96,.28],['awning',0,3.12,-.1,3.85,.32,3.0,'cover'],['sign',0,2.68,.7,2.7,.65,.25,'structure']],
  freight:[['base',0,.22,0,4.30,.44,2.8,'structure'],['case_l',-1.0,1.0,0,1.9,1.12,2.36,'cover'],['case_r',.98,1.25,0,1.86,1.62,2.36,'structure'],['lid',.98,2.18,0,1.92,.24,2.42,'cover'],['crate_top',-1.0,1.85,.08,1.45,.58,1.64,'structure']],
  wayfinder:[['post_l',-.97,.95,0,.25,1.9,.25],['post_r',.97,.95,0,.25,1.9,.25],['sign',0,2.16,0,2.75,1.20,.22,'cover']],
  monument:[['base',0,.30,0,3.4,.6,3.4,'cover'],['column',0,1.18,0,1.26,1.75,1.26,'structure'],['light',0,2.28,0,2.10,.45,2.10,'cover'],['cap',0,2.65,0,1.62,.29,1.62,'structure']],
};
const densityPlaced=[];
function addDistrict(kind,x,z,key){
  const parts=streetModels[kind];
  // Never occupy the main straight boulevard (at least 10m total clearance).
  const tries=[[0,0],[0,4],[0,-4],[4,0],[-4,0],[4,4],[-4,-4],[6,-4],[-6,4]];
  for(const [dx,dz] of tries){
    const px=x+dx,pz=z+dz;
    if(Math.abs(px)<7.8||densityPlaced.some(p=>Math.hypot(p[0]-px,p[1]-pz)<6.8))continue;
    if(prop('density_'+key,kind,px,0,pz,parts)){densityPlaced.push([px,pz]);return true;}
  }
  return false;
}
for(const sx of [-1,1])for(const sz of [-1,1]){
  const key=(sx<0?'W':'E')+(sz<0?'N':'S');
  [
    ['tree',9.8,19.5],['shelter',20.5,23.5],['shuttle',12.1,39.6],
    ['tree',26.2,38.2],['stall',22.4,6.6],['freight',13.5,70.0],
    ['wayfinder',26.5,57.5],['monument',12.0,10.5],
    ['shuttle',88.5,47.5],['freight',75.4,24.5],['tree',91,80],['stall',80,72],
  ].forEach(([kind,x,z],i)=>addDistrict(kind,sx*x,sz*z,key+'_'+i));
}
// Four compact street facilities between the public halls and the boulevard.
for(const side of [-1,1]){
  addDistrict('shelter',side*40,16,'hall_shelter_'+side);
  addDistrict('freight',side*43,-18,'hall_freight_'+side);
  addDistrict('wayfinder',side*18,2,'plaza_sign_'+side);
}
// Roof equipment turns otherwise flat roof margins into service areas,
// without narrowing the actual two skybridge/takeoff routes.
for(const b of buildings.filter(b=>b.floors.length===3)){
 const [x,,z]=b.position,side=Math.sign(x),outer=Math.sign(z);
 prop('density_'+b.id+'_roof_module','freight',x+side*7.5,roof,z-outer*7.5,streetModels.freight);
}
const densityProps=cityProps.slice(densityStart);
// DISTRICT WORKS: build substantial, human-scale neighborhoods inside the
// existing city. The footprint is unchanged. Every solid architectural piece
// goes through the same reserved-route / collision guard as street furniture.
const districtStart=cityProps.length;
const districtModels={
  pavilion:[
    ['foot_a',-3.8,.3,-2.8,1.2,.6,1.2],['foot_b',3.8,.3,-2.8,1.2,.6,1.2],
    ['foot_c',-3.8,.3,2.8,1.2,.6,1.2],['foot_d',3.8,.3,2.8,1.2,.6,1.2],
    ...[-1,1].flatMap(x=>[-1,1].map(z=>['column_'+x+'_'+z,x*3.8,2.75,z*2.8,.52,4.9,.52])),
    ['canopy',0,5.25,0,9.2,.35,7.2,'cover'],['roof_ridge',0,5.64,0,8.0,.38,5.8,'structure'],
    ['directory',0,4.56,3.55,5.7,.68,.26,'cover'],['bench_l',-3.0,.53,0,1.2,1.06,2.8,'cover'],
    ['bench_r',3.0,.53,0,1.2,1.06,2.8,'cover'],
  ],
  servicehall:[
    ['foundation',0,.22,0,7.9,.44,6.1,'structure'],
    ['glazed_body',0,2.77,0,7.5,4.66,5.7,'structure'],
    ['roof',0,5.37,0,8.2,.52,6.4,'cover'],
    ['roof_machine',-1.6,6.25,0,2.5,1.24,2.7,'structure'],
    ['roof_vent',1.8,5.96,0,2.3,.66,2.3,'structure'],
    ['shade',0,3.65,3.17,6.8,.22,1.7,'cover'],
    ['mark',0,4.40,2.94,5.5,.7,.14,'cover'],
    ['column_l',-3.55,2.68,3.0,.28,4.8,.32,'structure'],
    ['column_r',3.55,2.68,3.0,.28,4.8,.32,'structure'],
  ],
  freightcourt:[
    ['rack_a',-2.65,1.66,0,2.7,3.32,5.8,'structure'],
    ['rack_b',2.65,1.66,0,2.7,3.32,5.8,'structure'],
    ['rack_a_top',-2.65,3.7,0,2.8,.76,5.9,'cover'],
    ['rack_b_top',2.65,3.7,0,2.8,.76,5.9,'cover'],
    ['gantry_l',-3.75,4.5,-2.7,.35,3.0,.35,'structure'],
    ['gantry_r',3.75,4.5,-2.7,.35,3.0,.35,'structure'],
    ['crossbeam',0,5.83,-2.7,8.0,.35,.55,'cover'],
    ['label',0,5.2,-2.7,3.6,.64,.20,'cover'],
  ],
  garden:[
    ['island',0,.34,0,7.6,.68,5.0,'cover'],
    ['tree_l',-2.1,2.04,0,.62,2.72,.62,'structure'],
    ['tree_r',2.1,2.04,0,.62,2.72,.62,'structure'],
    ['crown_l',-2.1,4.38,0,3.8,2.0,3.6,'cover'],
    ['crown_r',2.1,4.38,0,3.8,2.0,3.6,'cover'],
    ['crown_top_l',-2.1,5.66,0,2.8,.70,2.8,'cover'],
    ['crown_top_r',2.1,5.66,0,2.8,.70,2.8,'cover'],
    ['seat_a',0,.48,-2.86,5.8,.96,.8,'structure'],
    ['seat_b',0,.48,2.86,5.8,.96,.8,'structure'],
  ],
  billboard:[
    ['foot_l',-2.7,.24,0,1.25,.48,1.55],['foot_r',2.7,.24,0,1.25,.48,1.55],
    ['mast_l',-2.7,2.8,0,.50,5.1,.50],['mast_r',2.7,2.8,0,.50,5.1,.50],
    ['screen',0,5.48,0,6.2,2.45,.42,'cover'],['cap',0,6.82,0,6.5,.24,.68,'structure'],
  ],
};
const largeDistricts=[];
const swapParts=parts=>parts.map(([n,x,y,z,w,h,d,m])=>[n,z,y,-x,d,h,w,m]);
function district(kind,x,z,tag,turn=false){
  if(Math.abs(x)<8||largeDistricts.some(p=>Math.hypot(p[0]-x,p[1]-z)<11.5))return false;
  if(!prop('district_'+tag,kind,x,0,z,turn?swapParts(districtModels[kind]):districtModels[kind]))return false;
  largeDistricts.push([x,z]);return true;
}
// Four neighborhoods, each with a distinct mix of facilities and pedestrian
// spaces; the boulevard, east/west cross-road and original gates remain open.
for(const sx of [-1,1])for(const sz of [-1,1]){
 const key=(sx<0?'W':'E')+(sz<0?'N':'S');
 const requests=[
   ['pavilion',13,82],['servicehall',26,82],['garden',24,51],
   ['pavilion',19,19],['billboard',14,63],['freightcourt',83,83],
   ['servicehall',97,37],['garden',92,67],['billboard',38,35],
   ['pavilion',78,14],['servicehall',90,20],['freightcourt',102,73],
 ];
 for(const [i,[kind,x,z]] of requests.entries()){
   const shifts=[[0,0],[0,-5],[4,0],[-4,0],[0,5],[5,4],[-5,4],[5,-4],[-5,-4],[0,-9]];
   for(const [dx,dz] of shifts)if(district(kind,sx*(x+dx),sz*(z+dz),key+'_'+i,i%2===1))break;
 }
}
// Fill further gaps near public halls and the wide avenue, where high
// signage and open colonnades make the empty width visually readable.
for(const sx of [-1,1]){
 for(const [i,[kind,x,z]] of [['pavilion',13,-3],['billboard',27,0],['garden',35,6],['freightcourt',77,-4],['servicehall',102,-19]].entries()){
   for(const dz of [0,5,-5,9,-9])if(district(kind,sx*x,z+dz,'MID_'+sx+'_'+i,i%2===0))break;
 }
}
const districtProps=cityProps.slice(districtStart);

const blocked=(x,z,margin=1.15)=>{
  if(objectives.some(({position:p})=>p[1]<2&&Math.hypot(x-p[0],z-p[2])<1.4+margin))return true;
  if(Math.hypot(x,z)<6)return true;
  if(geom.some(b=>b.wall&&b.position[1]-b.size[1]/2<1.6&&Math.abs(x-b.position[0])<b.size[0]/2+margin&&Math.abs(z-b.position[2])<b.size[2]/2+margin))return true;
  if(rampPaths.some(r=>r.lowY===0&&r.points.some(p=>p[1]<4.1&&Math.abs(x-p[0])<r.width/2+margin&&Math.abs(z-p[2])<1.9)))return true;
  if(platforms.some(p=>Math.abs(x-p.position[0])<p.size[0]/2+margin&&Math.abs(z-p.position[2])<p.size[2]/2+margin))return true;
  if(doors.some(p=>Math.abs(x-p.position[0])<p.size[0]/2+margin&&Math.abs(z-p.position[2])<p.size[2]/2+margin))return true;
  if(breakables.some(p=>Math.abs(x-p.position[0])<1.6+margin&&Math.abs(z-p.position[2])<1.6+margin))return true;
  if(coverEntries.some(e=>[e.position,e.alternate].some(p=>Math.abs(x-p[0])<3&&Math.abs(z-p[2])<1.7)))return true;
  if(gateEntries.some(e=>Math.abs(x-e.position[0])<5&&Math.abs(z-e.position[2])<5))return true;
  if(bridges.some(e=>Math.abs(x-e.position[0])<e.size[2]/2+margin&&Math.abs(z-e.position[2])<e.size[0]/2+margin))return true;
  return false;
};
const navigation={nodes:[],edges:[]},nodes=new Map(),edges=new Set();
const node=(key,position)=>{if(!nodes.has(key)){const n={id:key,position};navigation.nodes.push(n);nodes.set(key,n);}return key;};
const link=(a,b,kind='route')=>{if(a===b)return;const k=[a,b].sort().join('|');if(!edges.has(k)){edges.add(k);navigation.edges.push([a,b,kind]);}};
const sampleSegment=(a,b,trim=0)=>{
  const len=Math.hypot(a[0]-b[0],a[2]-b[2]),n=Math.max(1,Math.ceil(len));
  for(let i=0;i<=n;i++){if(len*(1-i/n)<trim)continue;const t=i/n;if(blocked(a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t))return false;}return true;
};
const grid=[];
for(let x=-hw+7;x<hw-5;x+=8)for(let z=-hd+7;z<hd-5;z+=8)if(!blocked(x,z)){const p=[x,1.05,z],key=node('g'+grid.length,p);grid.push({key,p});}
for(let i=0;i<grid.length;i++)for(let j=i+1;j<grid.length;j++)if(Math.hypot(grid[i].p[0]-grid[j].p[0],grid[i].p[2]-grid[j].p[2])<12&&sampleSegment(grid[i].p,grid[j].p))link(grid[i].key,grid[j].key);
function connectGround(key,p,trim=0){
  const candidates=grid.filter(g=>Math.hypot(g.p[0]-p[0],g.p[2]-p[2])<18).sort((a,b)=>Math.hypot(a.p[0]-p[0],a.p[2]-p[2])-Math.hypot(b.p[0]-p[0],b.p[2]-p[2]));
  for(const g of candidates)if(sampleSegment(g.p,p,trim)){link(g.key,key);break;}
}
for(const b of buildings){
  const [x,,z]=b.position,half=b.size[2]/2,center=node(b.id+'_GROUND',[x,1.05,z]);
  for(const sign of [-1,1]){
    const p=[x,1.05,z+sign*(half+1.6)],k=node(b.id+'_GROUND_PORTAL_'+sign,p);
    if(sampleSegment([x,1.05,z],p)){link(center,k,'interior');connectGround(k,p);}
  }
}
for(const route of upperPaths){
  const {key,first,second}=route;
  for(const [suffix,points] of [['a',first],['b',second]])for(let i=0;i<points.length;i++){
    const k=node(key+'_'+suffix+i,points[i]);if(i)link(key+'_'+suffix+(i-1),k,'ramp');
  }
  connectGround(key+'_a0',first[0],3.2);
  const order=['upperOuter','upper','portal','balcony','turn'];
  let last=key+'_a'+(first.length-1);
  for(const suffix of order){const k=node(key+'_'+suffix,route[suffix]);link(last,k,'interior');last=k;}
  link(last,key+'_b0','balcony');
  link(key+'_b'+(second.length-1),node(key+'_roofEntry',route.roofEntry),'roof');
  link(key+'_roofEntry',node(key+'_roof',route.roof),'roof');
}
for(const [a,b,z] of [['HOTEL','OFFICE',-48],['ARCADE','RESIDENCE',48]]){
  let last=a+'_roof';
  for(let x=-36;x<=36;x+=12){const k=node(a+'_SKY_'+x,[x,roof+1.05,z]);link(last,k,'skybridge');last=k;}
  link(last,b+'_roof','skybridge');
}
// Prune isolated grid specks but retain authored routes when verified connected.
const adjacency=new Map(navigation.nodes.map(n=>[n.id,[]]));
for(const [a,b] of navigation.edges){adjacency.get(a).push(b);adjacency.get(b).push(a);}
const seen=new Set(),sets=[];
for(const n of navigation.nodes){
  if(seen.has(n.id))continue;
  const component=new Set([n.id]),queue=[n.id];seen.add(n.id);
  while(queue.length)for(const k of adjacency.get(queue.shift()))if(!seen.has(k)){seen.add(k);queue.push(k);component.add(k);}
  sets.push(component);
}
const connected=sets.sort((a,b)=>b.size-a.size)[0];navigation.nodes=navigation.nodes.filter(n=>connected.has(n.id));navigation.edges=navigation.edges.filter(([a,b])=>connected.has(a)&&connected.has(b));
const enemyPoints=grid.filter(g=>connected.has(g.key)&&g.p[2]<hd-22).filter((_,i)=>i%6===0).map(g=>g.p);
for(const r of upperPaths)enemyPoints.push(r.upper,r.roof);

const sectors=['HOTEL','OFFICE','MARKET','TRANSIT','ARCADE','RESIDENCE','ARCHIVE','BOULEVARD'];
const palette={foundation:0x263344,floor:0x4a5368,elevated:0x8b9bb4,trim:0x54a5c1,trimEmissive:0x429fc3,structure:0x515c76,cover:0x6d557f,coverEmissive:0x683f84,bridge:0x5ca7a8,bridgeEmissive:0x168e8d,door:0xad804b,doorEmissive:0xb96c24,spire:0x695b97,spireEmissive:0xa65eff,objective:0xceaf68,objectiveEmissive:0xe9b864,hologram:0x4ec8ef,hologramEmissive:0x4ec8ef};
const raidItems=(items)=>items.map(([id,name,x,z])=>({id,name,position:[x,0,z]}));
export const NIGHT_CITY={
  id,name:'Night City',shortName:'НОЧНОЙ ГОРОД',description:'Целый неоновый город: улицы, рынки, жилые и офисные здания, два этажа, крыши, лифты и небесные мосты.',
  palette,bounds:{radius:118,minY:0,maxY:30},foundation:{shape:'box',size:[w,1.2,d],depth:1.2,y:-.6,glowRadius:0,boundary:{count:0,radius:0,size:[0,0,0],y:0}},
  rings:[],connections:[],sectors:{count:sectors.length,names:sectors,radius:36,pillarBands:[],coverBands:[],beacon:{radius:80,y:2.4,scale:[.16,3,.16]}},geometryBoxes:geom,
  central:{position:[0,0],dais:{radius:4.2,bottomRadius:5,height:.9,y:.45},core:{topRadius:1.1,bottomRadius:2,colliderRadius:1.5,height:13,y:7.4},halos:{count:4,startRadius:2,startY:3,radiusStep:.65,yStep:1.7},objectives},
  shifts:{bridges:{entries:bridges},doors:{count:4,angleOffset:0,radius:14,closedY:2,openY:-3.2,size:[7,4,.8],entries:gateEntries},cover:{count:12,angleOffset:0,radii:[55,26],baseY:1.15,elevatedEvery:99,elevatedY:1.15,tangentDistance:2.4,size:[3.8,2.3,1],entries:coverEntries}},
  traversal:{launchPads:[{id:id+'-arc',position:[102,0,60],radius:2,triggerHeight:2.5,direction:[0,0,-1],verticalSpeed:12,forwardSpeed:12,sustain:.25,cooldown:.65,landingTarget:{position:[102,.9,48],radius:6.5}}],speedBoosters:[{id:id+'-flow',position:[-102,0,60],size:[3.5,8],triggerHeight:2.4,direction:[0,0,-1],speed:18,sustain:.42,cooldown:.55}]},
  hazards:{zones:[{id:id+'-surge',name:'Фазовый разряд',cause:'Нестабильная зона',position:[0,0,-50],radius:3,triggerHeight:2.6,initialDelay:6,telegraphDuration:1.5,activeDuration:2.5,cooldown:9,tickInterval:.75,damage:8}]},
  explosives:[{id:id+'-cell-a',position:[-22,0,-12]},{id:id+'-cell-b',position:[22,0,12]},{id:id+'-cell-c',position:[0,0,-82]}],
  spawns:{player:[[0,1.05,85],[-100,1.05,82],[100,1.05,82]],enemyPoints,enemyBands:[]},navigation,
  city:{buildings,props:cityProps,districts:{groups:new Set(districtProps.map(p=>p.id)).size,components:districtProps.length},density:{groups:new Set(densityProps.map(p=>p.id)).size,components:densityProps.length},roads:[{id:'boulevard',position:[0,0,0],size:[52,188]},{id:'cross-street',position:[0,0,24],size:[224,12]},{id:'cross-north',position:[0,0,-24],size:[224,12]}],plazas:[{id:'central',position:[0,0,0],size:[36,30]},{id:'market',position:[-59,0,0],size:[30,20]},{id:'transit',position:[59,0,0],size:[30,20]}]},
  cityInteractions:{doors,props:[]},
  raid:{caches:raidItems([['hotel','Гостиница',-54,-48],['office','Офис',54,-48],['arcade','Аркада',-54,48],['residence','Апартаменты',54,48],['market','Рынок',-59,0],['transit','Транспорт',59,0]]),artifacts:raidItems([['north','Северный бульвар',0,-84],['south','Южный бульвар',0,58]]),exits:raidItems([['west','Западный проезд',-103,0],['east','Восточный проезд',103,0]])},
  rift:{atmosphere:'neon',area:w*d,roofCount:4,platforms,interiors:buildings,undercrofts:[],breakables,districts:buildings.map(b=>({id:b.id.toLowerCase(),name:b.name,position:b.position})),secrets:[{id:id+'-archive',name:'Скрытый архив',position:secret,radius:4,gateIndex:0}]}
};
