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
  return parts;
}
