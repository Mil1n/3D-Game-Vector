import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { Arena } from '../src/world/Arena.js';
import { ExplosivePropSystem } from '../src/world/ExplosivePropSystem.js';
import { MAP_CONFIGS } from '../src/configs/mapConfigs.js';
import { SceneManager } from '../src/core/SceneManager.js';
import { EventBus } from '../src/core/EventBus.js';

const worlds=['night-district','iron-foundry','frost-station','orbital-rift'];
test('destructible Rift props are physical, cosmetic-only, restore correctly and leave no spent collider',()=>{
  for(const id of worlds){
    const scene=new THREE.Scene(),world=new CANNON.World(),eventBus=new EventBus();
    const arena=new Arena({scene,mapId:id}).build(world);
    const props=new ExplosivePropSystem({scene,world,arena,eventBus,map:id,
      player:{damage(){assert.fail('cosmetic crate must never damage player');}},
      enemySystem:{damageInRadius(){assert.fail('cosmetic crate must never damage enemies');}}});
    const design=MAP_CONFIGS[id].rift.breakables;
    assert.equal(props.breakables.length,design.length);
    assert.ok(design.length>=5);
    let shattered=0,exploded=0,armed=0;
    eventBus.on('arena:prop-shattered',()=>shattered++);
    eventBus.on('arena:prop-exploded',()=>exploded++);
    eventBus.on('arena:prop-armed',()=>armed++);
    const bodyCount=world.bodies.length;
    for(const prop of props.breakables){
      assert.ok(world.bodies.includes(prop.body));
      assert.ok(prop.visual.visible);
      const above=prop.position.clone().add(new THREE.Vector3(0,1.4,0));
      const hit=arena.raycastWorld(above,new THREE.Vector3(0,-1,0),2);
      assert.equal(hit?.body,prop.body,`${id}/${prop.id} ray must hit its decorative collider`);
      assert.equal(props.damageBody(prop.body,100),true);
      assert.equal(prop.state,'spent');
      assert.equal(prop.visual.visible,false);
      assert.equal(world.bodies.includes(prop.body),false);
      assert.equal(props.damageBody(prop.body,100),false);
    }
    assert.equal(shattered,design.length);assert.equal(exploded,0);assert.equal(armed,0);
    props.reset();props.reset();assert.equal(world.bodies.length,bodyCount);
    for(const prop of props.breakables)assert.ok(prop.visual.visible&&world.bodies.includes(prop.body));
    const old=props.breakables.map(p=>p.body);
    props.setMap('null-grid');assert.equal(props.breakables.length,0);assert.ok(old.every(b=>!world.bodies.includes(b)));
    props.dispose();arena.dispose();assert.equal(world.bodies.length,0);
  }
});
test('new map presentation extends fog and view distance and restores classic lighting on map switch',()=>{
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x172536);scene.fog=new THREE.Fog(0x172536,54,142);
  const camera=new THREE.PerspectiveCamera(76,1,.06,180);
  const lights={hemisphere:new THREE.HemisphereLight(),key:new THREE.DirectionalLight(),fill:new THREE.DirectionalLight(),cyan:new THREE.PointLight(),magenta:new THREE.PointLight()};
  const m=Object.assign(Object.create(SceneManager.prototype),{scene,camera,lights,settings:{far:180,fogNear:54,fogFar:142,clearColor:0x172536}});
  const palettes=new Set();
  for(const id of worlds){
    m.setMapPresentation(MAP_CONFIGS[id]);palettes.add(scene.fog.color.getHex());
    assert.ok(camera.far>200);assert.ok(scene.fog.far>=Math.max(...MAP_CONFIGS[id].foundation.size));
    assert.ok(lights.key.shadow.camera.right>52);
  }
  assert.equal(palettes.size,4);
  m.setMapPresentation(MAP_CONFIGS['null-grid']);
  assert.equal(camera.far,180);assert.equal(scene.fog.far,142);assert.equal(scene.fog.color.getHex(),0x172536);
  assert.equal(lights.key.color.getHex(),0xf4f8ff);assert.equal(lights.key.shadow.camera.right,52);
});
