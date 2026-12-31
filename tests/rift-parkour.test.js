import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { PlayerController } from '../src/player/PlayerController.js';

function setup({wallSide=0, floor=true, spawn=[0,1.05,0], config={}}={}) {
  const world = new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)});
  world.defaultContactMaterial.friction=0;
  function box(center,extents) {
    const body = new CANNON.Body({mass:0,position:new CANNON.Vec3(...center),collisionFilterGroup:2});
    body.addShape(new CANNON.Box(new CANNON.Vec3(...extents)));world.addBody(body);return body;
  }
  if(floor)box([0,-.5,0],[150,.5,150]);
  const wall=wallSide?box([wallSide*1.1,3,-4],[.5,3,14]):null;
  const events=[];
  const player=new PlayerController({world,spawn:new THREE.Vector3(...spawn),config,eventBus:{emit(type,payload){events.push({type,payload});}}});
  function step(input={},dt=1/60) {player.fixedUpdate(input,dt);world.step(dt);}
  function settle(){for(let i=0;i<60;i++)step();assert.equal(player.grounded,true);}
  return {player,world,wall,events,box,step,settle};
}

test('air jump requires a fresh press, works exactly once, and landing restores it',()=>{
  const {player,step,settle,events}=setup();settle();
  step({jump:true});
  for(let i=0;i<9;i++)step({jump:true});
  assert.equal(events.filter(e=>e.type==='player:double-jumped').length,0);
  step({jump:false});step({jump:true});
  assert.ok(player.body.velocity.y>6);
  assert.equal(player.getParkourState().doubleJumpAvailable,false);
  step({jump:false});step({jump:true});
  assert.equal(events.filter(e=>e.type==='player:double-jumped').length,1);
  for(let i=0;i<120;i++)step();
  assert.ok(player.grounded);assert.ok(player.getParkourState().doubleJumpAvailable);
  player.dispose();
});

test('both walls start a bounded real contact run, and jump-off points away',()=>{
  for(const side of [-1,1]){
    const {player,step,events}=setup({wallSide:side,spawn:[0,2.4,0]});
    player.body.velocity.set(0,-.8,-7.2);
    step({sprint:true,moveForward:1});
    assert.equal(player.isWallRunning,true);
    assert.equal(player.getParkourState().wallRunSide,side);
    assert.ok(player.body.velocity.z< -7);
    step({sprint:true,moveForward:1,jump:true});
    assert.equal(player.isWallRunning,false);
    assert.ok(player.body.velocity.x*side< -4);
    assert.ok(player.body.velocity.y>6);
    assert.equal(player.getParkourState().doubleJumpAvailable,false);
    assert.equal(events.filter(e=>e.type==='player:wall-jumped').length,1);
    player.dispose();
  }
});

test('wall-running stops on loss of physical contact, sprint release, and timeout without airborne retrigger',()=>{
  for(const stop of ['contact','sprint','timeout']){
    const {player,world,wall,step,events}=setup({wallSide:1,spawn:[0,4.2,0]});
    player.body.velocity.set(0,-.9,-8);
    step({sprint:true,moveForward:1});
    assert.ok(player.isWallRunning);
    if(stop==='contact')world.removeBody(wall);
    if(stop==='timeout')for(let i=0;i<65;i++)step({sprint:true,moveForward:1});
    else step({sprint:stop==='contact',moveForward:1});
    assert.equal(player.isWallRunning,false,stop);
    for(let i=0;i<6;i++)step({sprint:true,moveForward:1});
    assert.equal(events.filter(e=>e.type==='player:wall-run-started').length,1);
    player.dispose();
  }
});

test('parkour cannot activate against ceilings, remote walls or without forward sprint',()=>{
  for(const mode of ['ceiling','remote','nosprint','noforward']){
    const {player,step,box}= setup({wallSide: ['nosprint','noforward'].includes(mode)?1:0, spawn:[0,2.4,0]});
    if(mode==='ceiling')box([0,3.8,0],[4,.3,4]);
    if(mode==='remote')box([3,3,0],[.5,2,4]);
    player.body.velocity.set(0,-.5,-8);
    step({sprint:mode!=='nosprint',moveForward:mode==='noforward'?0:1});
    assert.equal(player.isWallRunning,false,mode);
    player.dispose();
  }
});

test('pause clears active wall-run but not used air credit; teleport, reset clear both states',()=>{
  const {player,step}=setup({wallSide:1,spawn:[0,2.4,0]});
  player.body.velocity.set(0,-.8,-8);
  step({sprint:true,moveForward:1});
  assert.ok(player.isWallRunning);
  player.resetParkour();
  assert.equal(player.isWallRunning,false);
  assert.equal(player.getParkourState().wallRunUsed,true);
  step({jump:true});assert.equal(player.getParkourState().doubleJumpAvailable,false);
  player.resetParkour();assert.equal(player.getParkourState().doubleJumpAvailable,false);
  player.teleport(new THREE.Vector3(10,4,0));
  assert.equal(player.getParkourState().doubleJumpAvailable,true);
  assert.equal(player.getParkourState().wallRunUsed,false);
  player.reset();assert.equal(player.getParkourState().wallRunCooldown,0);
  player.dispose();
});

test('classic worlds can opt out of second jump and wall-run',()=>{
  const {player,step}=setup({wallSide:1,spawn:[0,2.4,0],config:{parkourEnabled:false}});
  player.body.velocity.set(0,-.8,-8);
  step({sprint:true,moveForward:1,jump:true});
  assert.equal(player.isWallRunning,false);
  assert.ok(player.body.velocity.y<0);assert.equal(player.getParkourState().doubleJumpAvailable,false);
  player.dispose();
});

test('wall-run time is fixed-step stable across 60/120 Hz',()=>{
  const results=[];
  for(const dt of [1/60,1/120]){
    const {player,step}=setup({wallSide:1,spawn:[0,4.2,0]});
    player.body.velocity.set(0,-.8,-7.2);
    let elapsed=0;
    do{
      step({sprint:true,moveForward:1},dt);elapsed+=dt;
      if(elapsed>1.5)break;
    }while(player.isWallRunning);
    assert.ok(elapsed>=.79&&elapsed<=.86);
    results.push(elapsed);player.dispose();
  }
  assert.ok(Math.abs(results[0]-results[1])<=1/60+.00001);
});

test('sprint slide jumps retain forward momentum and emit one slide-end event',()=>{
  const {player,step,settle,events}=setup();settle();
  for(let i=0;i<35;i++)step({sprint:true,moveForward:1});
  assert.ok(player.horizontalSpeed>=9);
  step({sprint:true,moveForward:1,crouch:true});
  assert.ok(player.isSliding);
  step({jump:true,sprint:true,moveForward:1,crouch:true});
  assert.equal(player.isSliding,false);
  assert.ok(player.horizontalSpeed>=10);
  assert.equal(events.filter(e=>e.type==='player:slideEnded').length,1);
  player.dispose();
});
