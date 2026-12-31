// Named, authored modular architecture. All components use actual box
// colliders and matching instanced surfaces. Coordinates are placements
// surveyed against the two phase states and original navigation graph.
const models={
  gantry:[
    ['foot_a',-3.5,.20,0,1.05,.40,1.25,'structure'],['foot_b',3.5,.20,0,1.05,.40,1.25,'structure'],
    ['column_a',-3.5,2.52,0,.62,4.24,.78,'structure'],['column_b',3.5,2.52,0,.62,4.24,.78,'structure'],
    ['beam',0,4.93,0,8.0,.62,1.3,'cover'],['sign',0,4.13,0,3.8,.76,.35,'trim'],
    ['cap_a',-3.5,5.43,0,1.3,.38,1.65,'structure'],['cap_b',3.5,5.43,0,1.3,.38,1.65,'structure'],
  ],
  canopy:[
    ...[-1,1].flatMap(x=>[-1,1].map(z=>['post_'+x+'_'+z,x*2.85,2.05,z*1.95,.42,4.1,.42,'structure'])),
    ['roof',0,4.33,0,6.6,.46,4.75,'cover'],['roof_cap',0,4.70,0,5.3,.28,3.75,'structure'],
    ['directory',0,3.70,2.20,3.2,.56,.25,'trim'],
    ['side_console',-2.12,.62,0,.80,1.24,2.4,'cover'],
  ],
  machinery:[
    ['base',0,.21,0,5.8,.42,4.75,'structure'],
    ['housing',0,1.74,0,5.4,2.64,4.2,'cover'],
    ['hood',0,3.30,0,5.6,.48,4.4,'structure'],
    ['tower_l',-1.6,4.18,-.4,1.35,1.28,1.4,'structure'],
    ['tower_r',1.6,4.18,-.4,1.35,1.28,1.4,'structure'],
    ['control',0,3.37,2.02,2.45,.64,.64,'trim'],
    ['pipe_l',-2.78,1.40,0,.48,2.20,3.45,'structure'],
    ['pipe_r',2.78,1.40,0,.48,2.20,3.45,'structure'],
  ],
  cargo:[
    ['base_l',-1.3,.18,0,2.5,.36,4.6,'structure'],['base_r',1.3,.18,0,2.5,.36,4.6,'structure'],
    ['rack_l',-1.3,1.70,0,2.35,2.68,4.4,'cover'],['rack_r',1.3,1.70,0,2.35,2.68,4.4,'cover'],
    ['stack_l',-1.3,3.65,0,2.3,1.24,4.0,'structure'],
    ['stack_r',1.3,3.32,0,2.25,.60,4.0,'structure'],
    ['label_l',-1.3,2.94,2.24,1.6,.50,.12,'trim'],['label_r',1.3,2.94,2.24,1.6,.50,.12,'trim'],
  ],
  screen:[
    ['foot',0,.27,0,2.2,.54,1.9,'structure'],
    ['mast',0,2.30,0,.65,3.6,.75,'structure'],
    ['screen',0,4.72,0,5.2,1.94,.38,'cover'],
    ['cap',0,5.86,0,5.4,.34,.62,'structure'],
  ],
  tower:[
    ['base',0,.24,0,3.4,.48,3.4,'cover'],['column',0,2.36,0,2.38,3.76,2.38,'structure'],
    ['level',0,4.42,0,3.18,.36,3.18,'cover'],['vent',0,5.04,0,1.54,.88,1.54,'structure'],
    ['signal',0,5.61,0,1.7,.26,1.7,'trim'],
  ],
};
export const DISTRICT_TYPES=Object.freeze(Object.keys(models));
export function makeDistrictParts(kind,x,y,z,turn,group='SURVEY'){
  return models[kind].map(([part,dx,dy,dz,w,h,d,material])=>({
    name:'WORLD_PROP_DISTRICT_'+group+'_'+part.toUpperCase(),group:'DISTRICT_'+group,kind,part,district:true,role:'world-prop',material,
    position:[x+(turn?dz:dx),y+dy,z+(turn?-dx:dz)],size:[turn?d:w,h,turn?w:d],wall:true,
  }));
}
const layouts={
  "null-grid":[["gantry",-32,-1.1,-8,true],["screen",4,-1.1,-17,true],["machinery",-53,-1.1,7,true],["screen",1,-1.1,7,false],["canopy",-53,-1.1,-11,true],["screen",28,2.55,-8,false],["screen",-8,2.55,28,false],["screen",16,-1.1,10,true],["cargo",-14,-1.1,-53,false],["screen",4,-1.1,-32,true],["screen",-29,2.55,4,true],["tower",46,0.05,13,false],["screen",-17,-1.1,-8,true],["screen",37,-1.1,-2,false],["tower",-14,-1.1,52,false],["gantry",13,-1.1,34,false],["screen",-8,-1.1,-32,true],["tower",52,-1.1,-14,false],["gantry",-50,-1.1,19,true],["canopy",34,-1.1,7,false],["screen",-23,-1.1,-29,false],["gantry",46,0.05,-2,false],["screen",-20,-1.1,28,true],["screen",22,2.55,19,true],["screen",-44,0.05,-17,true],["screen",25,-1.1,-29,false],["screen",-38,-1.1,7,false],["screen",37,0.05,31,false]],
  "sky-foundry":[["gantry",-30,-1.1,-9,true],["canopy",33,-1.1,-6,false],["machinery",-18,-1.1,27,false],["cargo",12,-1.1,15,true],["canopy",-21,-1.1,-27,true],["machinery",18,-1.1,-27,false],["cargo",-12,-1.1,18,false],["screen",24,4.05,12,true],["machinery",-30,-1.1,-24,false],["cargo",18,-1.1,-18,false],["screen",-3,0.05,12,false],["tower",18,-1.1,27,false],["cargo",-6,-1.1,-24,false],["screen",6,-1.1,-33,true],["tower",-3,-1.1,33,false],["gantry",6,-1.1,33,true],["screen",-3,0.05,-12,false],["tower",15,-1.1,-36,false],["gantry",-12,0.05,0,true],["canopy",39,-1.1,3,true],["tower",-3,-1.1,-39,false],["gantry",36,-1.1,-15,true],["canopy",-27,-1.1,27,true],["machinery",30,-1.1,3,true],["gantry",-18,-1.1,-36,true],["canopy",27,-1.1,-30,false],["machinery",-33,-1.1,6,false],["cargo",21,-1.1,12,false]],
  "sunken-relay":[["gantry",-6,0,-3,true],["canopy",18,0,-9,false],["machinery",-9,0,18,false],["cargo",6,0,9,false],["canopy",-30,0,-6,false],["machinery",33,0,-3,false],["cargo",-33,0,3,false],["screen",12,0,0,false],["machinery",-27,0,-21,false],["cargo",42,0,-6,false],["screen",-3,0,6,false],["tower",12,0,18,false],["cargo",-24,0,-30,false],["screen",6,0,-9,false],["tower",-15,0,6,false],["gantry",24,0,6,false],["screen",-12,0,-15,false],["tower",15,0,-18,false],["gantry",-18,0,15,false],["canopy",27,0,18,false],["tower",-15,0,-33,false],["gantry",24,0,-18,false],["canopy",-6,0,27,true],["machinery",33,0,6,false],["gantry",-36,0,-15,false],["canopy",18,0,-30,false],["machinery",-3,0,45,true],["cargo",27,0,27,false]],
  "night-district":[["gantry",-1,0,-6,false],["canopy",14,0,-12,false],["machinery",-1,0,30,false],["cargo",26,0,39,false],["canopy",-10,0,-45,true],["machinery",44,0,-39,true],["cargo",-10,0,33,false],["screen",2,0,6,false],["cargo",-19,0,-15,false],["screen",8,0,-30,false],["screen",-10,0,9,false],["tower",29,0,6,false],["screen",-10,0,-9,false],["screen",11,0,-42,true],["tower",-28,0,3,false],["gantry",14,0,9,true],["screen",-16,0,-30,false],["gantry",53,0,-30,false],["gantry",-34,0,12,false],["canopy",44,0,24,false],["tower",-28,0,-45,false],["gantry",20,0,-66,false],["canopy",-28,0,21,false],["machinery",8,0,66,false],["gantry",-52,0,-12,false],["screen",47,0,-6,true],["machinery",-19,0,39,false],["cargo",44,0,33,false]],
  "iron-foundry":[["gantry",-7,0,-1,true],["canopy",65,0,-28,false],["machinery",-16,0,44,false],["cargo",23,0,8,false],["canopy",-28,0,-10,false],["machinery",74,0,-37,false],["cargo",-49,0,8,false],["screen",2,0,17,false],["machinery",-43,0,-43,true],["cargo",29,0,-10,false],["screen",-10,0,11,false],["tower",29,0,17,false],["cargo",-22,0,-34,true],["screen",11,0,-19,false],["tower",-19,0,53,false],["gantry",14,0,11,false],["screen",-10,0,-16,false],["tower",23,0,-22,false],["gantry",-19,0,11,false],["canopy",5,0,44,false],["tower",-61,0,-1,false],["gantry",17,0,-49,true],["cargo",-61,0,8,false],["machinery",83,0,2,true],["gantry",-22,0,-1,true],["canopy",83,0,-7,true],["screen",-31,0,17,true],["cargo",47,0,8,false]],
  "frost-station":[["gantry",-24,0,-2,true],["canopy",0,0,-35,false],["machinery",-39,0,31,true],["cargo",45,0,37,false],["canopy",-9,0,-17,false],["machinery",27,0,-53,true],["cargo",-6,0,64,false],["screen",6,0,1,true],["machinery",-45,0,-17,true],["cargo",9,0,-17,false],["screen",-12,0,10,true],["tower",15,0,4,false],["cargo",-36,0,-44,false],["screen",15,0,-8,true],["tower",-36,0,1,false],["gantry",30,0,4,true],["screen",-6,0,-5,false],["tower",9,0,-35,false],["gantry",-3,0,22,false],["canopy",18,0,61,true],["tower",-36,0,-8,false],["gantry",0,0,-68,false],["canopy",-15,0,43,true],["machinery",6,0,64,false],["gantry",-15,0,-26,true],["screen",18,0,-17,false],["machinery",-15,0,64,false],["cargo",39,0,46,false]],
  "orbital-rift":[["gantry",-19,0,-10,false],["canopy",50,0,-37,true],["machinery",-22,0,53,true],["cargo",5,0,59,true],["canopy",-31,0,-49,true],["machinery",59,0,-31,false],["cargo",-7,0,59,false],["screen",14,0,5,false],["machinery",-46,0,-46,false],["cargo",32,0,-49,false],["screen",-10,0,5,true],["tower",8,0,29,false],["cargo",-58,0,-31,false],["screen",14,0,-46,false],["tower",-1,0,23,false],["gantry",23,0,32,false],["screen",-10,0,-46,false],["tower",11,0,-13,false],["gantry",-1,0,32,false],["canopy",17,0,56,true],["tower",-43,0,-55,false],["gantry",44,0,-46,true],["canopy",-16,0,62,false],["machinery",26,0,59,false],["gantry",-10,0,-19,true],["canopy",59,0,-49,false],["machinery",-31,0,59,false],["cargo",35,0,59,false]],
};
export function createDistrictArchitecture(mapId){
  return (layouts[mapId]??[]).flatMap(([kind,x,y,z,turn],i)=>makeDistrictParts(kind,x,y,z,turn,String(i+1).padStart(2,'0')));
}
