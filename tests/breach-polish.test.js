import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { Arena } from '../src/world/Arena.js';
import { AudioManager } from '../src/core/AudioManager.js';
import { EffectsSystem } from '../src/combat/EffectsSystem.js';
import { Game } from '../src/core/Game.js';

const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);

test('BREACH dense-map navigation reuses a bounded graph and returns independent cached route arrays',()=>{
  const world=new CANNON.World(), arena=new Arena({mapId:'night-city',scenery:false}).build(world);
  const graph=arena._getNavigationGraph();
  assert.ok(graph.enabledNodes.length>=500);
  const ids=graph.enabledNodes.map(n=>n.id), target=ids.at(-1), origin=ids[0];
  const first=arena._findPath(origin,target), expected=first.slice();
  assert.ok(first.length>1);
  first[0]='mutated';
  assert.deepEqual(arena._findPath(origin,target),expected);
  for(let i=1;i<220;i++)arena._findPath(ids[i],target);
  assert.equal(arena._getNavigationGraph(),graph);
  assert.ok(graph.paths.size<=192);
  for(const path of graph.paths.values())for(let j=1;j<path.length;j++){
    assert.ok(graph.adjacency.get(path[j-1]).some(e=>e.id===path[j]));
  }
  arena.setMap('null-grid');
  const classic=arena._getNavigationGraph();
  assert.notEqual(classic,graph);
  const enabledBefore=arena.navigationEdges.filter(e=>e.enabled&&e.kind.startsWith('bridge')).length;
  assert.ok(enabledBefore>0);
  arena.applyShift('all');
  assert.notEqual(arena._getNavigationGraph(),classic);
  arena.dispose();
  assert.equal(arena._navigationCache,null);
  assert.equal(world.bodies.length,0);
});

test('BREACH particles preserve factory lifetimes, reuse pools and obey reversible visual budgets',()=>{
  const effects=new EffectsSystem({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),quality:'high'});
  effects.spawnTracer(v(),v(2,0));
  const tracer=effects.tracers.items.find(x=>x.visible);
  assert.equal(tracer.userData.duration,.075);
  effects.update(.09);
  assert.equal(tracer.visible,false);
  effects.spawnImpact(v(),v(0,1),0x99ccff,12);
  assert.equal(effects.activeCount,13);
  assert.equal(effects.impactHalos.items.filter(x=>x.visible).length,1);
  effects.quality='low';
  assert.equal(effects.particles.limit,46);
  effects.reset();
  for(let i=0;i<80;i++)effects.spawnImpact(v(),v(0,1),0x99ccff,12);
  assert.ok(effects.activeCount<=46);
  effects.quality='high';
  assert.equal(effects.particles.limit,110);
  effects.applySettings({accessibility:{reducedMotion:true,screenFlash:0}});
  effects.reset();
  effects.spawnMuzzle(v(),v(0,0,1));
  effects.spawnEnemyDeath(v(),0xff99ff,1);
  assert.equal(effects.flashes.items.some(x=>x.visible),false);
  assert.equal(effects.impactHalos.items.some(x=>x.visible),false);
  assert.ok(effects.activeCount<=7);
  effects.spawnShiftPulse(v(),12);
  effects.update(.02);
  const ring=effects.rings.items.find(x=>x.visible), scale=ring.scale.x;
  effects.update(.02);
  assert.equal(ring.scale.x,scale);
  effects.dispose();
  assert.equal(effects.activeCount,0);
});

const fakeAudio=()=>{
  const events=[],nodes=[];
  const param=()=>({value:0,setValueAtTime(value){this.value=value;},exponentialRampToValueAtTime(value){this.value=value;},setTargetAtTime(value){this.value=value;},cancelScheduledValues(){}});
  const node=()=>{const n={connect(){},disconnect(){this.disconnected=true;}};nodes.push(n);return n;};
  const source=()=>({...node(),start(){},stop(){},addEventListener(key,fn){this.complete=fn;}});
  const panners=[];
  const context={state:'running',currentTime:0,sampleRate:24,destination:node(),listener:{},createGain:()=>({...node(),gain:param()}),createOscillator:()=>({...source(),frequency:param()}),createBufferSource:source,createBiquadFilter:()=>({...node(),frequency:param()}),createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length)}),createPanner:()=>{const p={...node(),setPosition(){}};panners.push(p);return p;},resume:async()=>{},close:async()=>{}};
  return {context,panners,nodes,events};
};

test('BREACH mechanical cues have distinct envelopes and spatial crowd limits reserve local feedback',async()=>{
  const {context,panners,events}=fakeAudio();
  const manager=new AudioManager({autoUnlock:false,eventBus:{emit:(name,payload)=>events.push({name,payload})},contextFactory:()=>context});
  await manager.unlock();
  const cues=['spawn','enemyTelegraph','enemyDeath'].map(id=>manager.playAt(id,v(1,1,1),{variation:false}));
  assert.deepEqual(cues.map(c=>c.id),['robotArrival','robotWarning','robotCollapse']);
  const admissible=[];
  for(let i=0;i<14;i++){const cue=manager.playAt('spawn',v(i,0,0));if(cue)admissible.push(cue);}
  assert.equal(admissible.length,6); // One arrival was already admitted.
  for(const id of ['impact','land','enemyDeath','step','jump'])for(let i=0;i<8;i++)manager.playAt(id,v(i,0,0));
  assert.ok(manager.playCombatConfirmation({killed:true}));
  assert.ok(panners.some(p=>p.panningModel==='equalpower'));
  assert.equal(events.some(e=>e.name==='audio:missing'),false);
  manager.stopAll();
  manager.setMuted(true);
  assert.equal(manager.playAt('spawn',v()),null);
  await manager.dispose();
});

test('BREACH sustained FPS recovery restores particle density after adaptive reduction',()=>{
  const game=Object.create(Game.prototype);
  const effect={quality:'low'};
  Object.assign(game,{state:{state:'Playing'},settings:{get:(k,d)=>k==='graphics.particles'?'high':d},effects:effect,adaptiveQualityReduced:true,adaptiveScale:1,highFpsTime:20,lowFpsTime:0});
  game.updateAdaptiveQuality(.2,100);
  assert.equal(effect.quality,'high');
  assert.equal(game.adaptiveQualityReduced,false);
});
