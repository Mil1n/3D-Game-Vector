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
  city:{buildings,roads:[{id:'boulevard',position:[0,0,0],size:[52,188]},{id:'cross-street',position:[0,0,24],size:[224,12]},{id:'cross-north',position:[0,0,-24],size:[224,12]}],plazas:[{id:'central',position:[0,0,0],size:[36,30]},{id:'market',position:[-59,0,0],size:[30,20]},{id:'transit',position:[59,0,0],size:[30,20]}]},
  cityInteractions:{doors,props:[]},
  raid:{caches:raidItems([['hotel','Гостиница',-54,-48],['office','Офис',54,-48],['arcade','Аркада',-54,48],['residence','Апартаменты',54,48],['market','Рынок',-59,0],['transit','Транспорт',59,0]]),artifacts:raidItems([['north','Северный бульвар',0,-84],['south','Южный бульвар',0,58]]),exits:raidItems([['west','Западный проезд',-103,0],['east','Восточный проезд',103,0]])},
  rift:{atmosphere:'neon',area:w*d,roofCount:4,platforms,interiors:buildings,undercrofts:[],breakables,districts:buildings.map(b=>({id:b.id.toLowerCase(),name:b.name,position:b.position})),secrets:[{id:id+'-archive',name:'Скрытый архив',position:secret,radius:4,gateIndex:0}]}
};
