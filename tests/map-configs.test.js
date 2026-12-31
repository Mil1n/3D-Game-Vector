import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';

import {
  DEFAULT_MAP_ID,
  MAP_CONFIGS,
  MAP_ORDER,
  resolveMapConfig,
  resolveMapId,
} from '../src/configs/mapConfigs.js';
import { Arena } from '../src/world/Arena.js';
import { PlayerController } from '../src/player/PlayerController.js';

const previousBounds = {
  'null-grid': 46,
  'sky-foundry': 44,
  'sunken-relay': 54,
};

function configuredEnemySpawnCount(map) {
  return (map.spawns.enemyPoints?.length ?? 0)
    + map.spawns.enemyBands.reduce((sum, band) => sum + band.count, 0);
}

function insideFootprint(map, point, margin = 0) {
  const [x, , z] = point;
  if (map.foundation.shape === 'box') {
    return Math.abs(x) <= map.foundation.size[0] * 0.5 - margin
      && Math.abs(z) <= map.foundation.size[2] * 0.5 - margin;
  }
  const innerBoundary = map.foundation.boundary.radius - map.foundation.boundary.size[2] * 0.5;
  return Math.hypot(x, z) <= innerBoundary - margin;
}

test('map catalog exposes eight immutable canonical variants and legacy aliases', () => {
  assert.equal(DEFAULT_MAP_ID, 'null-grid');
  assert.deepEqual(MAP_ORDER, ['null-grid', 'sky-foundry', 'sunken-relay','night-district','iron-foundry','frost-station','orbital-rift','night-city']);
  assert.deepEqual(Object.keys(MAP_CONFIGS), MAP_ORDER);
  assert.equal(resolveMapId('null-lattice'), 'null-grid');
  assert.equal(resolveMapId('zenith-forge'), 'sky-foundry');
  assert.equal(resolveMapId('fracture-yard'), 'sunken-relay');
  assert.equal(resolveMapConfig('missing').id, DEFAULT_MAP_ID);
  assert.ok(Object.isFrozen(MAP_CONFIGS));
  assert.ok(Object.isFrozen(MAP_CONFIGS['sky-foundry'].navigation));

  for (const id of MAP_ORDER) {
    const map = MAP_CONFIGS[id];
    assert.equal(map.id, id);
    assert.ok(map.name && map.description);
    assert.ok(map.central.objectives.length >= 5);
    assert.ok(map.spawns.player.length >= 3);
    assert.ok(configuredEnemySpawnCount(map) >= 18);
    assert.ok(map.shifts.bridges.entries.length >= 2);
    assert.ok(map.shifts.doors.count >= 4);
    assert.ok(map.shifts.cover.count >= 10);

    const launchPads = map.traversal?.launchPads ?? [];
    const speedBoosters = map.traversal?.speedBoosters ?? [];
    assert.ok(launchPads.length >= 1, `${id} needs a launch pad`);
    assert.ok(speedBoosters.length >= 1, `${id} needs a speed booster`);
    const devices = [...launchPads, ...speedBoosters];
    assert.equal(new Set(devices.map((device) => device.id)).size, devices.length, `${id} traversal ids must be unique`);
    for (const device of devices) {
      assert.ok(device.id);
      assert.ok(device.position.length === 3 && device.position.every(Number.isFinite));
      assert.ok(device.direction.length === 3 && device.direction.every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(...device.direction) - 1) < 1e-8, `${device.id} direction must be normalized`);
      assert.equal(device.direction[1], 0, `${device.id} direction must be horizontal`);
      assert.ok(Number.isFinite(device.triggerHeight) && device.triggerHeight > 0);
      assert.ok(Number.isFinite(device.cooldown) && device.cooldown > 0);
      assert.ok(Number.isFinite(device.sustain) && device.sustain >= 0);
      const margin = device.radius ?? Math.max(...device.size) * 0.5;
      assert.ok(insideFootprint(map, device.position, margin), `${device.id} must stay inside the map footprint`);
    }
    for (const device of launchPads) {
      assert.ok(Number.isFinite(device.radius) && device.radius > 0);
      assert.ok(Number.isFinite(device.verticalSpeed) && device.verticalSpeed > 0);
      assert.ok(Number.isFinite(device.forwardSpeed) && device.forwardSpeed > 0);
      assert.ok(
        device.landingTarget?.position?.length === 3
          && device.landingTarget.position.every(Number.isFinite),
        `${device.id} needs a finite landing target`,
      );
      assert.ok(
        Number.isFinite(device.landingTarget?.radius) && device.landingTarget.radius > 0,
        `${device.id} needs a positive landing radius`,
      );
      assert.ok(
        insideFootprint(map, device.landingTarget.position, device.landingTarget.radius),
        `${device.id} landing target must stay inside the map footprint`,
      );
      assert.ok(
        device.landingTarget.position[1] >= map.bounds.minY
          && device.landingTarget.position[1] <= map.bounds.maxY,
        `${device.id} landing target height must stay inside map bounds`,
      );
    }
    for (const device of speedBoosters) {
      assert.ok(device.size.length === 2 && device.size.every((value) => Number.isFinite(value) && value > 0));
      assert.ok(Number.isFinite(device.speed) && device.speed > 0);
    }

    const hazardZones = map.hazards?.zones ?? [];
    assert.ok(hazardZones.length >= 1, `${id} needs an environmental hazard zone`);
    assert.equal(new Set(hazardZones.map((zone) => zone.id)).size, hazardZones.length, `${id} hazard ids must be unique`);
    for (const zone of hazardZones) {
      assert.ok(zone.id && zone.name && zone.cause);
      assert.ok(zone.position.length === 3 && zone.position.every(Number.isFinite));
      assert.ok(Number.isFinite(zone.radius) && zone.radius >= 2);
      assert.ok(insideFootprint(map, zone.position, zone.radius), `${zone.id} must stay inside the map footprint`);
      assert.ok(Number.isFinite(zone.initialDelay) && zone.initialDelay >= 3);
      assert.ok(Number.isFinite(zone.telegraphDuration) && zone.telegraphDuration >= 1);
      assert.ok(Number.isFinite(zone.activeDuration) && zone.activeDuration >= 1);
      assert.ok(Number.isFinite(zone.cooldown) && zone.cooldown >= 3);
      assert.ok(Number.isFinite(zone.tickInterval) && zone.tickInterval >= 0.5);
      assert.ok(Number.isFinite(zone.damage) && zone.damage > 0);
      for (const spawn of map.spawns.player) {
        assert.ok(
          Math.hypot(zone.position[0] - spawn[0], zone.position[2] - spawn[2]) > zone.radius + 8,
          `${zone.id} must not cycle beside a player spawn`,
        );
      }
      for (const pad of launchPads) {
        assert.ok(
          Math.hypot(
            zone.position[0] - pad.landingTarget.position[0],
            zone.position[2] - pad.landingTarget.position[2],
          ) > zone.radius + pad.landingTarget.radius + 4,
          `${zone.id} must not cover a launch landing target`,
        );
      }
    }
  }
});

test('expanded layouts keep spawns, objectives and material roles inside logical geometry', () => {
  for (const id of MAP_ORDER) {
    const map = MAP_CONFIGS[id];
    if(!map.rift){const growth = map.bounds.radius / previousBounds[id];
    assert.ok(growth >= 1.25 && growth <= 1.35, `${id} footprint should grow by 25-35%`);}else assert.ok(map.rift.area>=124*100*1.85);

    for (const point of map.spawns.player) {
      assert.ok(insideFootprint(map, point, 1), `${id} player spawn must stay inside its boundary`);
    }
    for (const point of map.spawns.enemyPoints ?? []) {
      assert.ok(insideFootprint(map, point, 1), `${id} explicit enemy spawn must stay inside its boundary`);
    }
    for (const band of map.spawns.enemyBands) {
      const point = [band.radius, band.y, 0];
      assert.ok(insideFootprint(map, point, 1), `${id} enemy band must stay inside its boundary`);
    }
    for (const objective of map.central.objectives) {
      const point = objective.position ?? [
        Math.cos(objective.angle) * objective.radius,
        objective.y,
        Math.sin(objective.angle) * objective.radius,
      ];
      assert.ok(insideFootprint(map, point, 1), `${id} objective must stay inside its boundary`);
    }

    for (const box of map.geometryBoxes) {
      if (['boundary', 'structure', 'support'].includes(box.role)) assert.equal(box.material, 'structure');
      if (box.role === 'cover') assert.equal(box.material, 'cover');
      if (box.role === 'surface') assert.ok(['elevated', 'bridge'].includes(box.material));
      if (['boundary', 'structure', 'cover', 'support'].includes(box.role)) {
        assert.ok(Math.abs(box.position[1] - box.size[1] * 0.5) < 1e-6, `${box.name} must sit on the floor`);
      }
    }

    const floorTop = map.foundation.y + map.foundation.depth * 0.5;
    assert.ok(
      map.shifts.doors.openY + map.shifts.doors.size[1] * 0.5 <= floorTop + 0.01,
      `${id} open gates should retract below the floor instead of floating`,
    );
  }
});

test('every arena variant builds, shifts and exposes map-specific debug data', () => {
  for (const id of MAP_ORDER) {
    const scene = new THREE.Scene();
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -22, 0) });
    const arena = new Arena({ scene, mapId: id });
    arena.build(world);
    const debug = arena.getDebugData();

    assert.equal(arena.getMapInfo().id, id);
    assert.equal(debug.map.id, id);
    assert.deepEqual(debug.bounds, MAP_CONFIGS[id].bounds);
    assert.equal(debug.rings.length, MAP_CONFIGS[id].rings.length);
    assert.ok(debug.colliderCount > 20, `${id} needs meaningful collision geometry`);
    assert.ok(debug.enemySpawns.length >= 18);
    assert.ok(debug.objectives.length >= 5);
    assert.ok(debug.waypoints.length >= 16);
    assert.ok(arena.applyShift('bridge'));
    assert.ok(arena.applyShift('doors'));
    assert.ok(arena.applyShift('cover'));
    arena.dispose();
    assert.equal(world.bodies.length, 0);
  }
});

test('setMap rebuilds in place without leaking old colliders or ring debug data', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World();
  const arena = new Arena({ scene, mapId: 'null-grid' }).build(world);
  arena.setMap('sunken-relay', { rebuild: true });

  assert.equal(arena.mapId, 'sunken-relay');
  assert.equal(arena.getDebugData().rings.length, 0);
  assert.equal(world.bodies.length, arena.staticBodies.length);
  assert.ok(world.bodies.length > 20);
  arena.dispose();
});

test('movement bounds and surface queries follow each map physical footprint', () => {
  const scene = new THREE.Scene();
  const world = new CANNON.World();
  const arena = new Arena({ scene, mapId: 'sunken-relay' }).build(world);

  assert.deepEqual(arena.getMovementBounds(), {
    shape: 'box',
    minX: -60.75,
    maxX: 60.75,
    minZ: -48.75,
    maxZ: 48.75,
  });
  for (const point of arena.enemySpawnPoints) {
    const bounds = arena.getMovementBounds();
    assert.ok(point.x >= bounds.minX && point.x <= bounds.maxX);
    assert.ok(point.z >= bounds.minZ && point.z <= bounds.maxZ);
  }

  assert.ok(Math.abs(arena.getSurfaceHeight(new THREE.Vector3(0, 1.05, 20), {
    above: 1.6,
    below: 2.2,
    currentY: 1.05,
  })) < 1e-5);
  assert.ok(Math.abs(arena.getSurfaceHeight(new THREE.Vector3(0, 5.2, -34), {
    above: 1,
    below: 2,
    currentY: 5.2,
  }) - 5) < 1e-4);
  // A ground actor below the gantry must not snap through it to the upper deck.
  assert.ok(Math.abs(arena.getSurfaceHeight(new THREE.Vector3(0, 1.05, -34), {
    above: 1.6,
    below: 2.2,
    currentY: 1.05,
  })) < 1e-5);

  arena.setMap('null-grid', { rebuild: true });
  assert.equal(arena.getMovementBounds().shape, 'disc');
  assert.equal(arena.getSurfaceHeight(new THREE.Vector3(55, 1, 55)), null);
  assert.ok(Math.abs(arena.getSurfaceHeight(new THREE.Vector3(55, 1, 0), {
    above: 2,
    below: 3,
    currentY: 1,
  }) + 1.1) < 1e-4, 'disc foundation collider should be upright and match the visible floor');
  arena.dispose();
});

test('RIFTWORLDS: distinct large layouts have connected navigation, supported waypoints and safe props through both phases', () => {
  for (const id of MAP_ORDER.slice(3,7)) {
    const m=MAP_CONFIGS[id];
    const arena=new Arena({scene:new THREE.Scene(),mapId:id}).build(new CANNON.World());
    assert.ok(m.rift.area>=23000);
    assert.ok(m.rift.districts.length>=6);
    assert.equal(m.rift.roofCount,2);
    assert.ok(arena.waypoints.filter(n=>n.position.y>3).length>=16, id+' upper levels are actually represented');
    const adjacency=new Map(arena.waypoints.map(n=>[n.id,[]]));
    for(const {a,b} of arena.navigationEdges){assert.ok(adjacency.has(a)&&adjacency.has(b));adjacency.get(a).push(b);adjacency.get(b).push(a);}
    const queue=[arena.waypoints[0].id],seen=new Set(queue);
    while(queue.length){for(const node of adjacency.get(queue.shift()))if(!seen.has(node)){seen.add(node);queue.push(node);}}
    assert.equal(seen.size,arena.waypoints.length,id+' connected graph');
    for(let phase=0;phase<2;phase++){
      for(const point of [...arena.spawnPoints,...arena.enemySpawnPoints,...arena.waypoints.map(n=>n.position)]){
        const y=arena.getSurfaceHeight(point,{currentY:point.y,above:1.55,below:2.5});
        assert.ok(y!==null&&Math.abs(point.y-y-1.05)<.35,id+' valid supported route/spawn '+point.toArray());
      }
      for(const b of m.rift.breakables){
        const v=new THREE.Vector3().fromArray(b.position).add(new THREE.Vector3(0,1,0));
        assert.ok(Math.abs(arena.getSurfaceHeight(v,{currentY:1,above:1,below:2}))<.03,id+' breakable support');
        for(let i=0;i<16;i++){
          const dir=new THREE.Vector3(Math.sin(i*Math.PI/8),0,Math.cos(i*Math.PI/8));
          assert.equal(arena.raycastWorld(v,dir,1.3).hit,false,id+' breakable clearance');
        }
      }
      const secret=m.rift.secrets[0],center=new THREE.Vector3().fromArray(secret.position);
      const outside=center.clone().add(new THREE.Vector3(0,1,8));
      const entering=arena.raycastWorld(outside,new THREE.Vector3(0,0,-1),7);
      assert.equal(entering.hit,phase===0,id+' vault gate must physically block when closed and permit entry when open');
      arena.applyShift('all');
    }
    arena.dispose();
  }
});

test('all sixteen RIFTWORLDS roof ramps physically support sustained forward walking',()=>{
  const input={isDown:a=>a==='forward',wasPressed:()=>false,getAxis:(n,p)=>Number(p==='forward')-Number(n==='forward'),consumeLook:()=>({x:0,y:0})};
  for(const id of MAP_ORDER.slice(3,7)){
    const map=MAP_CONFIGS[id],world=new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)}),arena=new Arena({scene:new THREE.Scene(),mapId:id}).build(world);
    for(const roof of map.geometryBoxes.filter(b=>b.role==='surface'&&!b.rotation)) for(const side of [-1,1]){
      const foot=arena.waypoints.find(n=>n.id===roof.name+'_'+side+'_0');
      assert.ok(foot,id+' roof ramp reachable');
      const p=new PlayerController({world,spawn:foot.position.clone().add(new THREE.Vector3(0,0,side*1.5))});
      p.setLook(side>0?0:Math.PI,0);
      for(let i=0;i<420;i++){
        p.fixedUpdate(input,1/60);world.step(1/60);
        if(side*(p.position.z-roof.position[2])<0)break;
      }
      assert.ok(Math.abs(p.position.z-roof.position[2])<.25,id+'/'+roof.name+' ramp approach reached');
      assert.ok(Math.abs(p.position.y-(roof.position[1]+.5+.9))<.2,id+'/'+roof.name+' walkable deck');
      p.dispose();
    }
    arena.dispose();
  }
});
