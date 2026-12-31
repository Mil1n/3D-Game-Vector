import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import {Arena} from '../src/world/Arena.js';
import {resolveMapConfig} from '../src/configs/mapConfigs.js';

test('city detail consists of exact physical fixtures, batched by material without hidden collision',()=>{
  const config=resolveMapConfig('night-city');
  const props=config.city.props;
  assert.ok(props.length>=85);
  assert.ok(new Set(props.map(p=>p.id)).size>=45);
  assert.ok(new Set(props.map(p=>p.kind)).size>=10);
  const boxes=new Map(config.geometryBoxes.filter(b=>b.role==='city-prop').map(b=>[b.name,b]));
  assert.equal(boxes.size,props.length);
  const world=new CANNON.World(),arena=new Arena({mapId:'night-city'}).build(world);
  const bodies=new Map(arena.staticBodies.map(b=>[b.name,b]));
  for(const p of props){
    const b=boxes.get(p.name);assert.ok(b);assert.deepEqual(b.position,p.position);assert.deepEqual(b.size,p.size);assert.equal(b.wall,true);
    const body=bodies.get(p.name.toLowerCase());assert.ok(body,p.name);
    assert.deepEqual(body.position.toArray(),p.position);
    assert.deepEqual(body.shapes[0].halfExtents.toArray(),p.size.map(v=>v/2));
  }
  const banks=arena.root.children.filter(o=>o.name.startsWith('CITY_PROPS_'));
  assert.ok(banks.length<=2);assert.equal(banks.reduce((a,b)=>a+b.count,0),props.length);
  const s=arena.scenery,detail=s.cityArt.detail;
  assert.ok(detail.props.length>=props.length+8);
  assert.equal(detail.mesh.userData.visualOnly,true);
  assert.equal(detail.mesh.castShadow,false);
  const hits=[];detail.mesh.raycast(new THREE.Raycaster(),hits);assert.deepEqual(hits,[]);
  assert.equal(s.cityArt.facades.covered.some(f=>f.name.startsWith('URBAN_')),false);
  assert.ok(detail.totalCount>detail.baseCount);
  let drawCalls=0;s.root.traverse(o=>{if(o.isMesh)drawCalls++;});assert.ok(drawCalls<=24);
  s.applySettings({quality:'low'});assert.equal(detail.mesh.geometry.drawRange.count,detail.baseCount);
  s.applySettings({quality:'high'});assert.equal(detail.mesh.geometry.drawRange.count,detail.totalCount);
  const emissive=detail.mesh.material.emissiveIntensity;s.update(120);assert.ok(detail.mesh.material.emissiveIntensity<emissive);
  s.applySettings({reducedMotion:true});s.update(120);assert.equal(detail.mesh.material.emissiveIntensity,emissive);
  let disposed=0;detail.maps.map.addEventListener('dispose',()=>disposed++);
  arena.dispose();assert.equal(disposed,1);assert.equal(world.bodies.length,0);
});

test('city density supplies seven different physical district fixtures in 52 complete groups',()=>{
  const {city}=resolveMapConfig('night-city');
  const density=city.props.filter(p=>p.id.startsWith('density_'));
  const groups=new Map();
  for(const p of density){
    assert.ok(p.size.every(v=>Number.isFinite(v)&&v>0));
    if(!groups.has(p.id))groups.set(p.id,p.kind);
    assert.equal(groups.get(p.id),p.kind);
  }
  assert.deepEqual(city.density,{groups:52,components:278});
  assert.equal(density.length,city.density.components);
  assert.equal(groups.size,city.density.groups);
  assert.equal(new Set(groups.values()).size,7);
});

test('49 new city neighborhoods contain large physical architecture, not additional small crates',()=>{
  const {city}=resolveMapConfig('night-city');
  const props=city.props.filter(p=>p.id.startsWith('district_')),groups=new Map();
  for(const p of props){if(!groups.has(p.id))groups.set(p.id,[]);groups.get(p.id).push(p);}
  assert.deepEqual(city.districts,{groups:49,components:451});
  assert.equal(groups.size,49);assert.equal(props.length,451);
  assert.equal(new Set(props.map(p=>p.kind)).size,5);
  for(const pieces of groups.values())assert.ok(pieces.some(p=>p.position[1]+p.size[1]/2>=4.5));
});
