// Additive, collision-backed small scenery clusters. Coordinates are authored
// against the original maps, both shift states, spawn/goal and ramp routes.
// Original geometryBoxes, navigation and daily seed records remain unchanged.
const positions={
  'null-grid':[[-14.5,31],[13.5,34.5],[-11,-32],[20.5,-28.5],[-.5,20.5],[34.5,10],[-21.5,-49.5],[6.5,-35.5]],
  'sky-foundry':[[-23,26],[22.5,26],[-23,-26.5],[22.5,-26.5],[-23,43.5],[22.5,43.5],[-23,-44],[22.5,-44]],
  'sunken-relay':[[-22.5,24.5],[23,24.5],[-22.5,-24.5],[23,-24.5],[-40,21],[23,7],[-22.5,-7],[37,-17.5]],
  'night-district':[[-30.5,28],[36,31.5],[-27,-42],[46.5,-31.5],[-48,31.5],[36,14],[-44.5,-42],[36,-52.5]],
  'iron-foundry':[[-33,40],[30,22.5],[-26,-33.5],[30,-23],[-43.5,19],[12.5,26],[-43.5,-37],[30,-40.5]],
  'frost-station':[[-29.5,33],[26.5,33],[-33,-33.5],[26.5,-26.5],[-8.5,26],[44,33],[-15.5,-37],[51,-33.5]],
  'orbital-rift':[[-47.5,30],[40,30],[-33.5,-43.5],[33,-26],[-33.5,12.5],[33,16],[-19.5,-19],[33,-43.5]],
};
// Additional larger service islands inside the original arenas. Coordinates
// are sampled and validated against every original collider in both phases,
// floor support, clearance to goals/spawns/hazards and existing nav segments.
const densityPositions={
 'null-grid':[[0,-19.25],[-5.25,-33.25],[-35,-5.25],[-35,8.75],[35,-8.75],[12.25,-33.25],[-8.75,33.25],[33.25,3.5],[-54.25,0],[54.25,0]],
 'sky-foundry':[[-5,-17.25],[-17.25,.25],[-5,17.75],[16,12.5],[16,-13.75],[-1.5,-24.25],[-22.5,-5],[-12,-20.75],[-1.5,24.75],[12.5,-20.75]],
 'sunken-relay':[[.5,-8.25],[-10,.5],[7.5,.5],[.5,9.25],[-10,-8.25],[-10,9.25],[11,-8.25],[11,9.25],[-1.25,16.25],[7.5,16.25]],
 'night-district':[[7.75,-1],[-8,-1],[.75,13],[7.75,-13.25],[13,-6.25],[9.5,7.75],[16.5,2.5],[7.75,16.5],[-9.75,-13.25],[25.25,4.25]],
 'iron-foundry':[[-7,0],[0,-7],[-1.75,7],[-10.5,-12.25],[10.5,-12.25],[0,24.5],[17.5,-14],[22.75,1.75],[-24.5,0],[7,-28]],
 'frost-station':[[0,-8.75],[-7,-1.75],[7,-1.75],[10.5,5.25],[-10.5,-12.25],[10.5,-12.25],[-12.25,3.5],[0,24.5],[17.5,-14],[26.25,1.75]],
 'orbital-rift':[[-.5,17],[6.5,-16.25],[-5.75,24],[10,24],[11.75,-21.5],[24,-7.5],[-.5,31],[10,32.75],[-11,32.75],[25.75,25.75]],
};
const themes={
  'null-grid':['RELAY_TERMINAL','DATA_CASE','POWER_UNIT'],
  'sky-foundry':['SMELTER_CONTROL','PARTS_PALLET','COMPRESSOR'],
  'sunken-relay':['CARGO_PALLET','RELAY_LOCKER','UTILITY_CRATE'],
  'night-district':['STREET_KIOSK','DELIVERY_PALLET','SERVICE_CABINET'],
  'iron-foundry':['PUMP_UNIT','FORGE_PARTS','TOOL_CABINET'],
  'frost-station':['LAB_CONSOLE','SAMPLE_PALLET','CRYO_CABINET'],
  'orbital-rift':['DOCK_TERMINAL','CARGO_CELL','LIFE_SUPPORT'],
};
export function createWorldProps(mapId,foundation){
  const coords=positions[mapId];if(!coords)return [];
  const floor=foundation.y+foundation.depth/2,parts=[];
  const series=themes[mapId];
  for(const [index,[x,z]] of coords.entries()){
    const style=index%3,angle=index%2?Math.PI/2:0,c=Math.cos(angle),s=Math.sin(angle);
    const group=series[style]+'_'+String(index+1).padStart(2,'0');
    // Every visible component is an actual box collider; no false silhouette.
    const add=(part,dx,dy,dz,w,h,d,material)=>{
      parts.push({name:'WORLD_PROP_'+group+'_'+part,group,kind:series[style],role:'world-prop',
        position:[x+c*dx+s*dz,floor+dy+h/2,z-s*dx+c*dz],size:[w,h,d],rotationY:angle,material,wall:true});
    };
    if(style===0){
      // Low service console, stepped shape with readable cover face.
      add('PLINTH',0,0,0,2.85,.30,1.85,'structure');
      add('HOUSING',0,.30,0,2.35,1.35,1.52,'cover');
      add('CAP',0,1.65,0,2.70,.20,1.72,'structure');
      add('DISPLAY',0,1.85,-.22,1.44,.38,.80,'trim');
    }else if(style===1){
      // Two separate shipping cases on a physical pallet. Asymmetry reads as
      // stored equipment rather than another generic cube.
      add('PALLET',0,0,0,2.90,.22,1.82,'structure');
      add('CASE_A',-.70,.22,0,1.27,1.10,1.47,'cover');
      add('CASE_B',.70,.22,0,1.25,.78,1.40,'structure');
      add('LID_A',-.70,1.32,0,1.35,.17,1.54,'structure');
      add('LID_B',.70,1.00,0,1.33,.16,1.49,'cover');
    }else{
      // Tall cabinet with grounded foot, ribbed face and vent cap.
      add('FOOT',0,0,0,1.90,.25,1.60,'structure');
      add('BODY',0,.25,0,1.66,1.95,1.38,'cover');
      add('VENT',0,2.20,0,1.83,.24,1.50,'structure');
    }
  }
  // Four layered silhouettes: freight, industrial generation, an open
  // canopy/service stand and a tall information terminal with luminous cap.
  for(const [index,[x,z]] of densityPositions[mapId].entries()){
    const style=index%4,angle=index%2?Math.PI/2:0,c=Math.cos(angle),ss=Math.sin(angle);
    const group='DENSITY_'+series[index%3]+'_'+String(index+1).padStart(2,'0');
    const add=(part,dx,dy,dz,w,h,d,material)=>{
      parts.push({name:'WORLD_PROP_'+group+'_'+part,group,kind:series[index%3],role:'world-prop',density:true,
        position:[x+c*dx+ss*dz,floor+dy+h/2,z-ss*dx+c*dz],size:[w,h,d],rotationY:angle,material,wall:true});
    };
    if(style===0){
      add('BASE',0,0,0,4,.28,2.8,'structure');
      add('FREIGHT_A',-.95,.28,0,1.75,1.55,2.25,'cover');
      add('FREIGHT_B',.95,.28,0,1.72,1.25,2.25,'structure');
      add('STACKED',-.95,1.83,-.12,1.55,.88,1.85,'structure');
      add('STRAP',.95,1.53,0,1.81,.20,2.32,'trim');
    }else if(style===1){
      add('PLINTH',0,0,0,3.65,.24,2.7,'structure');
      add('GENERATOR',0,.24,0,3.20,1.72,2.20,'cover');
      add('CONTROL',-.6,1.96,0,1.4,.62,1.8,'structure');
      add('EXHAUST',.85,1.96,0,.62,1.06,1.70,'structure');
      add('LIGHT',-.6,2.58,0,1.42,.16,1.78,'trim');
      add('PIPE',-1.6,.24,0,.44,1.08,1.7,'structure');
    }else if(style===2){
      add('POST_A',-1.75,0,-.96,.28,2.72,.28,'structure');
      add('POST_B',1.75,0,-.96,.28,2.72,.28,'structure');
      add('POST_C',-1.75,0,.96,.28,2.72,.28,'structure');
      add('POST_D',1.75,0,.96,.28,2.72,.28,'structure');
      add('CANOPY',0,2.72,0,4.1,.35,2.65,'cover');
      add('SERVICE_DESK',0,0,.70,2.56,1.12,.84,'cover');
      add('LIGHT',0,2.5,-.9,2.4,.17,.22,'trim');
    }else{
      add('BASE',0,0,0,2.75,.28,2.25,'structure');
      add('CABINET',0,.28,0,2.38,1.95,1.92,'cover');
      add('HEAD',0,2.23,0,1.80,.70,1.50,'structure');
      add('LIGHT',0,2.93,0,1.94,.18,1.62,'trim');
      add('SIDE',-.9,.28,0,.47,1.58,2.1,'structure');
    }
  }
  return parts;
}
