import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Arena } from '../src/world/Arena.js';
import { CityInteractionSystem } from '../src/world/CityInteractionSystem.js';
import { PlayerController } from '../src/player/PlayerController.js';
import { ExplosivePropSystem } from '../src/world/ExplosivePropSystem.js';
import { NIGHT_CITY } from '../src/configs/nightCity.js';

function setup({map='night-city',player=true}={}) {
  const events=[];
  const eventBus={emit(type,payload){events.push({type,payload});}};
  const scene=new THREE.Scene();
  const world=new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)});
  world.defaultContactMaterial.friction=0;
  const arena=new Arena({scene,map,scenery:false,eventBus});
  arena.build(world);
  const controller=player?new PlayerController({world,spawn:arena.getSafePlayerSpawn()}):null;
  const enemySystem={enemies:[]};
  const city=new CityInteractionSystem({scene,world,arena,eventBus,player:controller,enemySystem});
  function step(input={},dt=1/60){
    controller?.fixedUpdate(input,dt);
    city.fixedUpdate(dt,controller?.position);
    arena.fixedUpdatePlatforms(dt);world.step(dt);arena.update(dt,controller?.position??new THREE.Vector3());
  }
  function advance(seconds,input={},hz=60){for(let i=0;i<Math.round(seconds*hz);i++)step(input,1/hz);}
  function dispose(){city.dispose();controller?.dispose();arena.dispose();}
  return {scene,world,arena,controller,city,enemySystem,events,step,advance,dispose};
}
const actorAt=(door,distance=2,side=1)=>new THREE.Vector3(door.position.x+side*distance,.95,door.position.z);
const castDoor=(arena,door)=>{
  const origin=actorAt(door,2,1);const dir=new THREE.Vector3(-1,0,0);
  return arena.raycastWorld(origin,dir,4);
};
const doorState=(city,door)=>city.getState().doors.find(d=>d.id===door.id);

test('authored optional city doors are real world blockers, reveal a walkable portal, and safely restore the exact blocker',()=>{
  const {arena,city,world,controller,advance,events,dispose}=setup();
  assert.equal(city.doors.length,NIGHT_CITY.cityInteractions.doors.length);
  assert.equal(city.doors.length,4);
  for(const door of city.doors){
    const from=actorAt(door);
    controller.teleport(from);
    assert.equal(castDoor(arena,door).body,door.body,door.id);
    assert.equal(city.getPrompt(from).id,door.id);
    assert.equal(city.interact(from).ok,true);
    assert.equal(doorState(city,door).state,'opening');
    advance(.3);
    assert.equal(castDoor(arena,door).body,door.body,'opening retains the safe blocker');
    advance(.4);
    assert.equal(doorState(city,door).open,true);
    assert.ok(!world.bodies.includes(door.body));
    assert.notEqual(castDoor(arena,door).body,door.body);
    assert.equal(city.interact(from).ok,true);
    assert.equal(doorState(city,door).state,'closing');
    advance(.7);
    assert.equal(doorState(city,door).state,'closed');
    assert.equal(castDoor(arena,door).body,door.body);
  }
  assert.equal(events.filter(e=>e.type==='city:door-moving').length,8);
  assert.equal(events.filter(e=>e.type==='city:door-settled').length,8);
  dispose();
});

test('actual Cannon player walks through open city aperture but is physically stopped by closed panel',()=>{
  const {controller,city,advance,dispose}=setup();
  const door=city.doors[0];
  const from=actorAt(door,2,1);
  controller.teleport(from);controller.setLook(Math.PI/2,0);
  advance(.65,{moveForward:1});
  assert.ok(controller.position.x>door.position.x+.3,'closed panel retains player on original side');
  controller.teleport(from);
  assert.equal(city.interact(from).ok,true);advance(.7);
  advance(.8,{moveForward:1});
  assert.ok(controller.position.x<door.position.x-1,'open panel must permit the real capsule to cross');
  dispose();
});

test('player or AI occupying closing prism prevents closure; moving into aperture mid-animation reopens without adding collider',()=>{
  const {city,controller,advance,enemySystem,events,world,dispose}=setup();
  const door=city.doors[0],from=actorAt(door);
  controller.teleport(from);
  city.interact(from);advance(.7);
  controller.teleport(actorAt(door,0));
  const blocked=city.interact(controller.position);
  assert.equal(blocked.ok,false);assert.equal(doorState(city,door).open,true);
  controller.teleport(from);
  enemySystem.enemies.push({dead:false,root:{position:new THREE.Vector3(door.position.x,0,door.position.z)},config:{radius:.6,height:1.9}});
  assert.equal(city.interact(from).ok,false);
  enemySystem.enemies.length=0;
  assert.equal(city.interact(from).ok,true);advance(.2);
  assert.equal(doorState(city,door).state,'closing');
  controller.teleport(actorAt(door,0));
  advance(.75);
  assert.equal(doorState(city,door).open,true);
  assert.ok(!world.bodies.includes(door.body));
  assert.ok(events.some(e=>e.type==='city:interaction-blocked'&&e.payload.reason==='occupied'));
  dispose();
});

test('closed city lift call shortens endpoint dwell only, genuine Cannon platform rises and returns (no teleport)',()=>{
  const {arena,city,controller,step,advance,events,dispose}=setup();
  const platform=arena.platforms[0],body=platform.body;
  const {config}=platform;
  const from=new THREE.Vector3(body.position.x,.95,body.position.z);
  controller.teleport(from);
  const initialY=body.position.y,initialClock=platform.clock;
  assert.equal(city.getPrompt(from).kind,'lift');
  assert.match(city.getPrompt(from).label,/Отправить/);
  const result=city.interact(from);
  assert.equal(result.ok,true);
  assert.ok(platform.clock>initialClock);
  assert.equal(body.position.y,initialY,'call does not teleport');
  step();
  assert.ok(body.position.y>initialY);
  assert.ok(body.position.y<initialY+.1);
  // Move the capsule aside to monitor lift travel uninterrupted.
  controller.teleport(new THREE.Vector3(body.position.x+6,.95,body.position.z));
  advance(config.travelSeconds+.1);
  assert.ok(Math.abs(body.position.y+config.size[1]/2-config.topY)<.06);
  controller.teleport(from);
  assert.match(city.getPrompt(from).label,/Вызвать/);
  assert.equal(city.interact(from).ok,true);
  const atTop=body.position.y;
  // Player standing under the lift causes Arena's existing physical safety.
  advance(.2);assert.ok(body.position.y<=atTop);
  assert.equal(events.filter(e=>e.type==='city:lift-called').length,2);
  controller.teleport(new THREE.Vector3(body.position.x+6,.95,body.position.z));
  advance(config.travelSeconds+.5);
  assert.ok(Math.abs(body.position.y+config.size[1]/2-.05)<.06);
  dispose();
});

test('night-city contains real breakable clutter and shattering it removes only the prop collider; restart restores it',()=>{
  const {scene,world,arena,dispose}=setup();
  const props=new ExplosivePropSystem({scene,world,arena,mapConfig:arena.mapConfig});
  assert.equal(props.breakables.length,NIGHT_CITY.rift.breakables.length);
  assert.ok(props.breakables.length>=4);
  const item=props.breakables[0];
  assert.ok(world.bodies.includes(item.body));
  assert.equal(props.damageBody(item.body,item.maxHealth),true);
  assert.equal(item.state,'spent');assert.equal(item.visual.visible,false);
  assert.ok(!world.bodies.includes(item.body));
  assert.ok(props.breakables.slice(1).every(p=>world.bodies.includes(p.body)));
  props.reset();assert.equal(item.state,'idle');assert.ok(world.bodies.includes(item.body));assert.equal(item.visual.visible,true);
  props.dispose();dispose();
});

test('map swap and repeated reset/dispose keep old maps unchanged, no orphan bodies or resources',()=>{
  const {city,arena,world,controller,scene,advance,dispose}=setup();
  const old=city.doors.map(d=>d.body);
  const door=city.doors[0],from=actorAt(door);
  controller.teleport(from);city.interact(from);advance(.7);
  controller.teleport(arena.getSafePlayerSpawn());
  city.reset();
  assert.ok(city.getState().doors.every(d=>d.solid&&d.state==='closed'));
  city.reset();assert.equal(old.filter(b=>world.bodies.includes(b)).length,4);
  arena.setMap('null-grid');city.setMap(arena.mapConfig);
  assert.equal(city.getState().enabled,false);assert.equal(city.getPrompt(from),null);
  assert.ok(old.every(body=>!world.bodies.includes(body)));
  assert.equal(city.interact(from),false);
  assert.equal(city.group.children.length,0);
  arena.setMap('night-city');city.setMap(arena.mapConfig);
  assert.equal(city.doors.length,4);
  const next=city.doors.map(d=>d.body);
  city.dispose();city.dispose();
  assert.ok(next.every(body=>!world.bodies.includes(body)));
  assert.ok(!scene.children.includes(city.group));
  dispose();
});

test('door timing is deterministic at 60/120Hz, distant controls ignored, immediate reversals never leave stale state',()=>{
  let progress;
  for(const hz of [60,120]) {
    const {city,controller,arena,advance,dispose}=setup();
    const door=city.doors[0],from=actorAt(door);
    controller.teleport(arena.getSafePlayerSpawn());
    assert.equal(city.interact(controller.position),false);
    controller.teleport(from);
    city.interact(from);city.interact(from);
    assert.equal(doorState(city,door).state,'closed');
    city.interact(from);advance(.35,{},hz);
    if(progress===undefined)progress=doorState(city,door).progress;
    else assert.ok(Math.abs(doorState(city,door).progress-progress)<1e-8);
    advance(.3,{},hz);assert.equal(doorState(city,door).open,true);
    city.interact(from);city.interact(from);
    assert.equal(doorState(city,door).state,'open');
    controller.teleport(actorAt(door,0));
    city.reset();
    assert.equal(doorState(city,door).open,true,'reset must not materialize a blocker around a standing player');
    dispose();
  }
});

test('operator can use G on all four city lifts, ride the actual deck, and walk onto each roof',()=>{
  const {arena,city,controller,advance,dispose}=setup();
  for(const platform of arena.platforms){
    arena.reset();
    const [x,,z]=platform.config.position;
    controller.teleport(new THREE.Vector3(x,1.05,z));
    assert.equal(city.interact(controller.position).ok,true,platform.config.id);
    advance(platform.config.travelSeconds+.1);
    assert.ok(Math.abs(controller.position.y-platform.config.topY-.9)<.17,platform.config.id+' actual rider reaches roof height');
    controller.setLook(x<0?-Math.PI/2:Math.PI/2,0);
    advance(1.25,{moveForward:1});
    assert.ok(Math.abs(controller.position.x)<Math.abs(x)-5,platform.config.id+' traverses onto roof');
    assert.ok(Math.abs(controller.position.y-platform.config.topY-.9)<.22,platform.config.id+' remains on roof');
  }
  dispose();
});
