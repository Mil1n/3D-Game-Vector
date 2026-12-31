// Authored district layouts, shared construction helpers. All coordinates are
// world metres. Roofs are real colliders; broad ramps connect both floors.
const box=(name,x,z,w,d,h,role='structure')=>({name,role,size:[w,h,d],position:[x,h/2,z],material:role==='cover'?'cover':'structure',wall:true});
const deck=(name,x,z,w,d,top)=>({name,role:'surface',size:[w,1,d],position:[x,top-.5,z],material:'elevated',surface:true});
const ramp=(name,x,z,w,length,top,sign)=>{
  const theta=Math.atan2(top,length), t=.65;
  return {name:name+'_RAMP',role:'surface',size:[w,t,Math.hypot(length,top)],position:[x,top/2-t/2*Math.cos(theta),z-sign*t/2*Math.sin(theta)],rotation:[sign*theta,0,0],material:'bridge',surface:true};
};
const palette=(foundation,floor,elevated,trim,structure,cover,door,spire,objective)=>({
  foundation,floor,elevated,trim,trimEmissive:trim,structure,cover,coverEmissive:cover,bridge:trim,bridgeEmissive:trim,door,doorEmissive:door,spire,spireEmissive:spire,objective,objectiveEmissive:objective,hologram:trim,hologramEmissive:trim
});
// South-wing rooms replace solid blocks at their existing footprints. Two
// opposite 5m portals, thick walls, and a real roof preserve clearance while
// turning the old obstruction into an indoor route.
const indoorNames = new Set(['NEON_HOTEL','MARKET_BAY','FURNACE_A','FURNACE_B','MED_BAY','ANTENNA_HOUSE','AIRLOCK','COMMS_STACK']);
function indoor([name,x,z,w,d,height]) {
  const door=5, thickness=.7, wing=(w-door)/2;
  const wall=(suffix,a,b,c,e,h)=>box(name+'_'+suffix,a,b,c,e,h);
  const ceiling={...deck(name+'_CEILING',x,z,w,d,height),role:'ceiling'};
  return [wall('WEST',x-w/2+thickness/2,z,thickness,d,height-1),
    wall('EAST',x+w/2-thickness/2,z,thickness,d,height-1),
    ...[-1,1].flatMap(sign=>[-1,1].map(side=>wall((sign<0?'N':'S')+(side<0?'W':'E'),
      x+side*(door/2+wing/2),z+sign*(d/2-thickness/2),wing,thickness,height-1))),
    ceiling,
    // Side benches are low cover, leaving the central passage entirely clear.
    box(name+'_BENCH',x-w/2+2,z,1.3,Math.min(d-3,4),.9,'cover')
  ];
}
const layouts=[
  {id:'night-district',name:'Ночной район',shortName:'НОЧНОЙ РАЙОН',description:'Неоновый квартал: проулки, крыши, подземный переход и закрытые дворы.',w:168,d:142,theme:'neon',sectors:['NEON','TRANSIT','MARKET','ROOFS','UNDERPASS','VAULT'],p:palette(0x15243a,0x354763,0x7183a6,0x378fa7,0x3e456c,0x63517d,0xab6443,0x775da5,0xcba74d),
   roofs:[['TRANSIT_TUNNEL',-34,-20,22,28,5,1],['MARKET_SKYWAY',34,-20,22,28,5,-1]],
   boxes:[['MARKET_BAY',-34,29,18,8,4,'cover'],['NEON_HOTEL',32,29,16,14,9],['TOWER_NW',-55,-44,14,11,13],['TOWER_NE',55,-43,12,16,14],['ARCADE',48,17,13,7,5],['TRANSIT_WALL',-45,-20,1,18,4],['LOBBY',-19,32,8,4,3,'cover']],
   secret:[-57,26,1],hazards:[[-19,15],[21,-43]],core:10},
  {id:'iron-foundry',name:'Стальная литейная',shortName:'СТАЛЬНАЯ ЛИТЕЙНАЯ',description:'Цеха, высокие производственные площадки, эстакады и фазовые ворота.',w:180,d:132,theme:'industrial',sectors:['FORGE','SMELTER','CRANE','CONVEYOR','COOLING','STORE'],p:palette(0x3d312c,0x615347,0x929083,0xb28b55,0x534b47,0x756052,0xb26b31,0xb37e49,0xe6b55e),
   roofs:[['CONVEYOR',-37,-10,24,32,6,1],['COOLING_DECK',37,-10,24,32,6,1]],
   boxes:[['FURNACE_A',-38,40,19,9,7],['FURNACE_B',38,40,18,9,8],['ORE_SILO_W',-64,-38,11,13,12],['ORE_SILO_E',64,-38,13,14,12],['PIPE_BANK_W',-55,5,5,14,3,'cover'],['PIPE_BANK_E',55,5,5,14,3,'cover'],['COOLER',-18,-43,10,7,3,'cover']],
   secret:[62,28,1],hazards:[[-20,18],[21,-40]],core:14},
  {id:'frost-station',name:'Полярная станция',shortName:'ПОЛЯРНАЯ СТАНЦИЯ',description:'Снежная исследовательская станция с утеплёнными коридорами и крытыми лабораториями.',w:166,d:146,theme:'snow',sectors:['LAB','DOME','MED','ANTENNA','ICE','ARCHIVE'],p:palette(0x4e6378,0x8eabbc,0xb1cadb,0x60b6d2,0x678098,0x6e8fa7,0x968179,0x688dae,0xe5c77a),
   roofs:[['LAB_SKYCOURT',-30,-26,24,25,4.7,1],['OBSERVATORY',35,-26,19,24,6.8,-1]],
   boxes:[['LAB_WALL_N',-30,-38,18,1,3.8],['LAB_WALL_W',-41,-26,1,17,3.8],['MED_BAY',-34,32,21,12,6],['ANTENNA_HOUSE',35,33,12,17,7],['ICE_STACK_W',-59,-43,8,16,3,'cover'],['ICE_STACK_E',59,-40,9,15,3,'cover'],['SUPPLY',-15,33,6,6,2.4,'cover']],
   secret:[55,28,1],hazards:[[20,18],[-18,-43]],core:12},
  {id:'orbital-rift',name:'Орбитальный разлом',shortName:'ОРБИТАЛЬНЫЙ РАЗЛОМ',description:'Орбитальный узел: переходы между герметичными секциями, верхние платформы и изменчивые фазовые мосты.',w:174,d:138,theme:'orbit',sectors:['AIRLOCK','HABITAT','REACTOR','DOCK','COMMS','CARGO'],p:palette(0x202c42,0x475974,0x8a9baa,0x6593bc,0x42546d,0x635a7b,0x91709b,0x7972b1,0xd3b46b),
   roofs:[['HABITAT_DECK',-39,-18,24,27,6.5,1],['DOCK_DECK',39,-18,24,27,6.5,1]],
   boxes:[['AIRLOCK',-36,29,17,9,5],['COMMS_STACK',36,29,14,12,13],['CARGO_W',-61,-39,12,9,5,'cover'],['CARGO_E',61,-39,11,10,6,'cover'],['HAB_WALL',-48,-18,1,18,5.4],['DOCK_WALL',48,-18,1,18,5.4],['BULKHEAD',19,37,8,2,4,'cover']],
   secret:[-58,28,1],hazards:[[-20,13],[22,-40]],core:13},
];

function makeMap(l){
  const {w,d,id}=l, hw=w/2,hd=d/2,geom=[
    box('NORTH_WALL',0,-hd,w,1,7,'boundary'),box('SOUTH_WALL',0,hd,w,1,7,'boundary'),
    box('WEST_WALL',-hw,0,1,d,7,'boundary'),box('EAST_WALL',hw,0,1,d,7,'boundary'),
    ...l.boxes.flatMap(a=>indoorNames.has(a[0])?indoor(a):[box(...a)]),
  ];
  const rampNodes=[];
  const interiors=l.boxes.filter(a=>indoorNames.has(a[0])).map(([name,x,z,w,d,h])=>({id:name,position:[x,0,z],size:[w,h,d],doorWidth:5}));
  const platforms=l.roofs.map(([name,x,z,width,depth,top],i)=>({
    id:id+'-lift-'+i, name:'Подъёмник '+(i+1), size:[5,.55,6],
    position:[x+(i===0?-1:1)*(width/2+2.5),0,z],
    topY:top, travelSeconds:top/1.35, dwellSeconds:2.5, startOffset:i*1.1
  }));
  for(const [name,x,z,width,depth,top,side] of l.roofs){
    geom.push(deck(name,x,z,width,depth,top));
    // corner columns leave a walkable undercroft, and each roof has ramps
    // both ends. Two short spans at an accessible incline.
    for(const dx of [-1,1]) for(const dz of [-1,1])geom.push(box(name+'_COLUMN_'+dx+'_'+dz,x+dx*(width/2-1.6),z+dz*(depth/2-1.6),1.5,1.5,top-1,'support'));
    // Partial inner walls create two covered alcoves without sealing the
    // undercroft or interfering with the north/south ramps. The open span
    // between them is an alternate route directly beneath the roof deck.
    const inner=x-Math.sign(x)*(width/2-3);
    for(const side of [-1,1])geom.push(box(name+'_UNDERCROFT_'+side,inner,z+side*5.7,.65,5,top-1,'structure'));
    const length=top*3.1;
    for(const s of [-1,1]){
      const zz=z+s*(depth/2+length/2);
      // One of the access ramps can be wider, reflecting the entrance side.
      geom.push(ramp(name+(s===1?'_S':'_N'),x,zz,s===side?7:5.5,length,top,s));
      const outer=z+s*(depth/2+length);
      const points=Array.from({length:Math.ceil(length/3)+1});
      for(let i=0;i<points.length;i++){const t=i/(points.length-1);points[i]=[x,1.05+top*t,outer-s*length*t];}
      points.push([x,top+1.05,z+s*(depth/2-3)]);
      rampNodes.push({name:name+'_'+s,points,roof:name,top,x,z});
    }
  }
  const [sx,sz]=l.secret, gate=[sx,2,sz+5.5];
  geom.push(box('VAULT_REAR',sx,sz-6,13,1,4.6),box('VAULT_LEFT',sx-6,sz,1,12,4.6),box('VAULT_RIGHT',sx+6,sz,1,12,4.6),box('VAULT_FRONT_LEFT',sx-4.9,sz+5.5,2.4,1,4.6),box('VAULT_FRONT_RIGHT',sx+4.9,sz+5.5,2.4,1,4.6));
  geom.push({...deck('VAULT_CEILING',sx,sz,13,13,5.6),role:'ceiling'});
  const secretCenter=[sx,0,sz];
  const bridgeTop=Math.min(...l.roofs.map(r=>r[5]));
  // A pair of retractable raised links between the upper routes, with a
  // floor route below. The active bridge deck joins matching roof heights
  // when available; the other is a moving ledge in the central square.
  const bridges=l.id==='iron-foundry'||l.id==='orbital-rift'? [
    {position:[0,bridgeTop-.35,l.roofs[0][2]],rotationY:Math.PI/2,activeY:bridgeTop-.35,inactiveY:-4.2,size:[6,.7,Math.abs(l.roofs[0][1]-l.roofs[1][1])-(l.roofs[0][3]+l.roofs[1][3])/2+1],startActive:true},
    {position:[0,.35,37],rotationY:Math.PI/2,activeY:.35,inactiveY:-4.2,size:[5.5,.7,14],startActive:false},
  ]:[
    {position:[0,.35,-41],rotationY:Math.PI/2,activeY:.35,inactiveY:-4.2,size:[5.5,.7,14],startActive:true},
    {position:[0,.35,37],rotationY:Math.PI/2,activeY:.35,inactiveY:-4.2,size:[5.5,.7,14],startActive:false},
  ];
  const doorEntries=[{position:gate,rotationY:0,startOpen:false},{position:[0,2,20],rotationY:0,startOpen:true},{position:[-14,2,-14],rotationY:Math.PI/2,startOpen:true},{position:[14,2,-14],rotationY:Math.PI/2,startOpen:false}];
  const shifts={bridges:{entries:bridges},doors:{count:4,angleOffset:0,radius:14,closedY:2,openY:-3.2,size:[7,4,.8],entries:doorEntries},cover:{count:12,angleOffset:.2,radii:[55,26],baseY:1.15,elevatedEvery:99,elevatedY:1.15,tangentDistance:2.4,size:[3.8,2.3,1]}};
  // Place shifting panels explicitly on the open central lanes, rather than
  // generating a radial pattern that can intersect a lab or a roof ramp.
  shifts.cover.entries=Array.from({length:12},(_,i)=>{
    const x=(i%2===0?-1:1)*(9+(i%3)*3), z=[-50,-50,-32,-32,7,7,29,29,48,48,55,55][i];
    return {position:[x,1.15,z],alternate:[x+(i%2?2.4:-2.4),1.15,z],rotationY:0};
  });
  const breakables=[[-hw+18,-hd+10],[-hw+28,-hd+10],[hw-28,-hd+10],[hw-18,hd-24],[-hw+18,18],[hw-18,12]].map(([x,z],i)=>({id:id+'-scenery-'+i,position:[x,0,z],kind:i%3===0?'glass':'crate'}));
  const blocked=(x,z,margin=1.2)=>{
    if(breakables.some(b=>Math.abs(x-b.position[0])<1.6+margin&&Math.abs(z-b.position[2])<1.6+margin))return true;
    if(Math.hypot(x,z)<6)return true;
    if(platforms.some(p=>Math.abs(x-p.position[0])<p.size[0]/2+margin&&Math.abs(z-p.position[2])<p.size[2]/2+margin))return true;
    if(geom.some(b=>b.wall&&Math.abs(x-b.position[0])<b.size[0]/2+margin&&Math.abs(z-b.position[2])<b.size[2]/2+margin))return true;
    // Ground navigation avoids descending under ramps at their contact
    // region; upper paths are represented explicitly below.
    if(rampNodes.some(r=>r.points.some(p=>Math.abs(p[0]-x)<4.5+margin&&Math.abs(p[2]-z)<2&&p[1]<4.2)))return true;
    if(doorEntries.some(e=>Math.abs(e.position[0]-x)<5&&Math.abs(e.position[2]-z)<5))return true;
    if(bridges.some(e=>e.activeY<1&&Math.abs(x-e.position[0])<e.size[2]/2+margin&&Math.abs(z-e.position[2])<e.size[0]/2+margin))return true;
    if(shifts.cover.entries.some(e=>[e.position,e.alternate].some(p=>Math.abs(x-p[0])<3&&Math.abs(z-p[2])<1.6)))return true;
    // Keep active route markers free of ground paths.
    return false;
  };
  const nav={nodes:[],edges:[]},nodes=new Map();
  const add=(name,position)=>{if(!nodes.has(name)){const n={id:name,position};nav.nodes.push(n);nodes.set(name,n);}return name;};
  const link=(a,b,kind='route')=>{if(a!==b&&!nav.edges.some(e=>e[0]===a&&e[1]===b||e[0]===b&&e[1]===a))nav.edges.push([a,b,kind]);};
  const segment=(a,b)=>{const len=Math.hypot(a[0]-b[0],a[2]-b[2]), n=Math.ceil(len/1.5);for(let k=0;k<=n;k++){let t=k/(n||1);if(blocked(a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t))return false;}return true;};
  const grid=[];
  for(let x=-hw+7;x<hw-5;x+=9)for(let z=-hd+7;z<hd-5;z+=9){if(!blocked(x,z)){const p=[x,1.05,z],key=add('g'+grid.length,p);grid.push({key,p});}}
  for(let i=0;i<grid.length;i++)for(let j=i+1;j<grid.length;j++){const a=grid[i],b=grid[j];if(Math.hypot(a.p[0]-b.p[0],a.p[2]-b.p[2])<13&&segment(a.p,b.p))link(a.key,b.key);}
  // Attach ramp foot to nearby unobstructed ground nodes, route up to roof.
  for(const r of rampNodes){
    let last=null;
    for(let i=0;i<r.points.length;i++){const a=add(r.name+'_'+i,r.points[i]);if(last)link(last,a,'ramp');last=a;}
    const foot=r.points[0];
    const candidates=grid.filter(g=>Math.hypot(g.p[0]-foot[0],g.p[2]-foot[2])<18).sort((a,b)=>Math.hypot(a.p[0]-foot[0],a.p[2]-foot[2])-Math.hypot(b.p[0]-foot[0],b.p[2]-foot[2]));
    // Foot itself is on the narrow approach, exempt its final two metres.
    for(const g of candidates){const dx=foot[0]-g.p[0],dz=foot[2]-g.p[2],dist=Math.hypot(dx,dz);const near=[foot[0]-dx/Math.max(1,dist)*3,1.05,foot[2]-dz/Math.max(1,dist)*3];if(segment(g.p,near)){link(g.key,r.name+'_0','ramp');break;}}
    const roof=add(r.roof+'_CENTER',[r.x,r.top+1.05,r.z]);link(roof,last,'roof');
  }
  // Explicitly connect each portal and indoor center to the open graph,
  // even where the coarse nine-metre sampling misses a narrow doorway.
  for(const room of interiors){
    const [x,,z]=room.position,half=room.size[2]/2;
    const center=add(room.id+'_INDOOR',[x,1.05,z]);
    for(const sign of [-1,1]){
      const door=[x,1.05,z+sign*(half+1.6)],key=add(room.id+'_PORTAL_'+sign,door);
      if(segment([x,1.05,z],door))link(center,key,'interior');
      for(const g of grid.filter(g=>Math.hypot(g.p[0]-door[0],g.p[2]-door[2])<15).sort((a,b)=>Math.hypot(a.p[0]-door[0],a.p[2]-door[2])-Math.hypot(b.p[0]-door[0],b.p[2]-door[2])).slice(0,8)){
        if(segment(door,g.p)){link(key,g.key,'interior');break;}
      }
    }
  }
  // Choose spawns from the largest actual ground component; unreachable
  // little spaces are not used by enemy navigation. Roof nodes stay linked.
  const neighbours=new Map(nav.nodes.map(n=>[n.id,[]]));for(const [a,b] of nav.edges){neighbours.get(a).push(b);neighbours.get(b).push(a);}
  const seen=new Set(),components=[];for(const node of nav.nodes){if(seen.has(node.id))continue;const component=new Set([node.id]),queue=[node.id];seen.add(node.id);while(queue.length){for(const k of neighbours.get(queue.shift()))if(!seen.has(k)){seen.add(k);component.add(k);queue.push(k);}}components.push(component);}
  const connected=components.sort((a,b)=>b.size-a.size)[0];nav.nodes=nav.nodes.filter(n=>connected.has(n.id));nav.edges=nav.edges.filter(e=>connected.has(e[0])&&connected.has(e[1]));
  const usable=grid.filter(g=>connected.has(g.key));
  const player=[[0,1.05,hd-9],[-hw+9,1.05,hd-10],[hw-9,1.05,hd-10]];
  const enemyPoints=usable.filter(g=>g.p[2]<hd-22&&g.p[2]>-hd+5).filter((_,i)=>i%5===0).map(g=>g.p);
  for(const r of l.roofs) enemyPoints.push([r[1],r[5]+1.05,r[2]+3]);
  const laneX=hw-10;
  const launch={id:id+'-arc',position:[laneX,0,hd-24],radius:2,triggerHeight:2.5,direction:[0,0,-1],verticalSpeed:12,forwardSpeed:12,sustain:.25,cooldown:.65,landingTarget:{position:[laneX,.9,hd-36],radius:6.5}};
  const boost={id:id+'-flow',position:[-hw+9,0,0],size:[3.5,8],triggerHeight:2.4,direction:[0,0,-1],speed:18,sustain:.42,cooldown:.55};
  const hazardZones=l.hazards.map(([x,z],i)=>({id:id+'-surge-'+i,name:l.theme==='snow'?'Криоразряд':'Фазовый разряд',cause:'Нестабильная зона',position:[x,0,z],radius:3,triggerHeight:2.6,initialDelay:6+i*2,telegraphDuration:1.5,activeDuration:2.5,cooldown:9,tickInterval:.75,damage:8}));
  const objectives=[[-hw+13,.6,-hd+13],[hw-13,.6,-hd+13],[0,.6,-24],[-hw+12,.6,hd-28],[hw-13,.6,hd-13],[l.roofs[0][1]-5,l.roofs[0][5]+.6,l.roofs[0][2]]];
  return {id,name:l.name,shortName:l.shortName,description:l.description,palette:l.p,bounds:{radius:Math.max(hw,hd)+5,minY:0,maxY:23},foundation:{shape:'box',size:[w,1.2,d],depth:1.2,y:-.6,glowRadius:0,boundary:{count:0,radius:0,size:[0,0,0],y:0}},
    rings:[],connections:[],sectors:{count:l.sectors.length,names:l.sectors,radius:36,pillarBands:[],coverBands:[],beacon:{radius:48,y:2.4,scale:[.16,3,.16]}},geometryBoxes:geom,
    central:{position:[0,0],dais:{radius:4.2,bottomRadius:5,height:.9,y:.45},core:{topRadius:1.1,bottomRadius:2,colliderRadius:1.5,height:l.core,y:l.core/2+.9},halos:{count:4,startRadius:2,startY:3,radiusStep:.65,yStep:1.7},objectives:objectives.map(position=>({position,y:position[1]}))},
    shifts,traversal:{launchPads:[launch],speedBoosters:[boost]},hazards:{zones:hazardZones},explosives:[{id:id+'-cell-a',position:[-hw+16,0,hd-23]},{id:id+'-cell-b',position:[hw-17,0,-hd+18]},{id:id+'-cell-c',position:[0,0,-hd+10]}],
    spawns:{player,enemyPoints,enemyBands:[]},navigation:nav,
    rift:{atmosphere:l.theme,platforms,interiors,undercrofts:l.roofs.map(([name,x,z])=>({id:name+'-undercroft',position:[x,0,z]})),breakables,districts:l.sectors.map((name,i)=>({name,id:name.toLowerCase(),position:[Math.cos(i*Math.PI*2/l.sectors.length)*36,0,Math.sin(i*Math.PI*2/l.sectors.length)*36]})),secrets:[{id:id+'-vault',name:'Скрытый архив',position:secretCenter,radius:4,gateIndex:0}],area:w*d,roofCount:l.roofs.length}}
}
export const RIFT_MAPS=layouts.map(makeMap);
