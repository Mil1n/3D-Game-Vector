import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { MAP_ORDER } from '../src/configs/mapConfigs.js';
import { EventBus } from '../src/core/EventBus.js';
import { Arena } from '../src/world/Arena.js';

const vec = (v) => [v.x,v.y,v.z];
const quaternion = (q) => [q.x,q.y,q.z,q.w];
function structure(arena) {
  return {
    bodies: arena.staticBodies.map((body) => ({
      name: body.userData?.name, type: body.type, position:vec(body.position), quaternion:quaternion(body.quaternion),
      shapes: body.shapes.map((s)=>({type:s.type,halfExtents:s.halfExtents&&vec(s.halfExtents),radiusTop:s.radiusTop,radiusBottom:s.radiusBottom,height:s.height})),
      group:body.collisionFilterGroup,mask:body.collisionFilterMask,userData:body.userData,
    })),
    waypoints: arena.waypoints, nav: arena.navigationEdges,
    spawns: arena.spawnPoints, enemySpawns: arena.enemySpawnPoints,
    objectives: arena.objectivePoints, bounds: arena.getMovementBounds(),
  };
}
function build(mapId, options={}) {
  const scene=new THREE.Scene(), world=new CANNON.World();
  const arena=new Arena({scene,mapId,...options}).build(world);
  return {scene,world,arena};
}

test('scenery preserves every arena physics body, surface, nav route and spawn', ()=>{
  for(const id of MAP_ORDER) {
    const {arena:plain,world:plainWorld}=build(id,{scenery:false});
    const {arena,world}=build(id);
    assert.deepEqual(structure(arena),structure(plain),id);
    assert.equal(world.bodies.length,plainWorld.bodies.length,id);
    for (const point of arena.spawnPoints) assert.equal(arena.getSurfaceHeight(point),plain.getSurfaceHeight(point));
    for(const kind of ['bridge','doors','cover']) {
      arena.applyShift(kind); plain.applyShift(kind);
      assert.deepEqual(structure(arena),structure(plain),`${id} ${kind}`);
    }
    arena.dispose();plain.dispose(); assert.equal(world.bodies.length,0); assert.equal(plainWorld.bodies.length,0);
  }
});

test('three map-specific render layers are batched, deterministic, and never participate in raycasts', ()=>{
  const palettes=[];
  for(const id of MAP_ORDER) {
    const {arena}=build(id,{quality:'high'});
    const {scenery}=arena;
    assert.equal(scenery.root.parent,arena.root);
    assert.equal(scenery.root.userData.visualOnly,true);
    assert.equal(scenery.root.children.length,3);
    for(const layer of Object.values(scenery.layers)) assert.ok(layer.children.length > 0);
    assert.equal(scenery.signAtlas.mesh.name,'SECTOR_SIGNAGE');
    assert.equal(scenery.signAtlas.mesh.geometry.index.count,(arena.mapConfig.sectors.names.length+(arena.mapConfig.rift?.interiors?.length??0)*2)*6);
    assert.equal(scenery.surfaceTexture.image.width,128);
    assert.equal(scenery.surfaceTexture.image.height,128);
    palettes.push(scenery.materials.trim.color.getHex());
    let drawCalls=0,instances=0;
    scenery.root.traverse((child)=>{
      if(!child.isMesh)return;
      drawCalls++;instances+=(child.isInstancedMesh?child.count:1);
      assert.equal(child.userData.visualOnly,true);
      assert.equal(child.castShadow,false);
      const hits=[];child.raycast(new THREE.Raycaster(new THREE.Vector3(0,0,50),new THREE.Vector3(0,0,-1)),hits); assert.deepEqual(hits,[]);
      if(child.isInstancedMesh) {assert.ok(child.boundingSphere && Number.isFinite(child.boundingSphere.radius));}
    });
    assert.ok(drawCalls<=24+(scenery.districtArchitecture?1:0),`${id}: ${drawCalls} decorative draw calls`);
    assert.ok(instances<=3000,`${id}: ${instances} decorative instances`);
    arena.dispose();
  }
  assert.equal(new Set(palettes).size,MAP_ORDER.length);
});

test('quality and reduced-motion events toggle only scenery and release resources on map rebuild and dispose', ()=>{
  const bus=new EventBus();
  const {arena,world}=build('sky-foundry',{eventBus:bus,quality:'low'});
  assert.equal(bus.listenerCount('graphics:changed'),1);
  assert.equal(bus.listenerCount('settings:changed'),1);
  const count=world.bodies.length;
  let scenery=arena.scenery;
  assert.equal(scenery.layers.detail.visible,false); assert.equal(scenery.layers.high.visible,false);
  bus.emit('graphics:changed',{quality:'high'});
  assert.equal(scenery.layers.detail.visible,true); assert.equal(scenery.layers.high.visible,true);
  arena.update(.2); assert.notEqual(scenery.materials.pulse.emissiveIntensity,0.38);
  bus.emit('settings:changed',{settings:{graphics:{quality:'medium'},accessibility:{reducedMotion:true}}});
  assert.equal(scenery.layers.detail.visible,true); assert.equal(scenery.layers.high.visible,false);
  arena.update(.2); assert.equal(scenery.materials.pulse.emissiveIntensity,0.38);
  assert.equal(world.bodies.length,count);
  let texturesDisposed=0, geometriesDisposed=0;
  scenery.surfaceTexture.addEventListener('dispose',()=>texturesDisposed++);
  scenery.signAtlas.texture.addEventListener('dispose',()=>texturesDisposed++);
  scenery.geometries.box.addEventListener('dispose',()=>geometriesDisposed++);
  const old=scenery.root;
  arena.setMap('sunken-relay',{rebuild:true});
  scenery=arena.scenery;
  assert.notEqual(scenery.root,old);
  assert.equal(old.parent,null);
  assert.equal(texturesDisposed,2);
  assert.equal(geometriesDisposed,1);
  assert.equal(scenery.reducedMotion,true);
  assert.equal(arena.materials.foundation.map,scenery.surfaceTexture);
  arena.dispose();
  assert.equal(bus.listenerCount('graphics:changed'),0);
  assert.equal(bus.listenerCount('settings:changed'),0);
  assert.equal(arena.materials.foundation.map,null);
  assert.equal(world.bodies.length,0);
});
