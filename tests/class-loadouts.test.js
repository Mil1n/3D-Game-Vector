import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { PlayerController } from '../src/player/PlayerController.js';
import { CLASS_DEFINITIONS, CLASS_SKILLS, classSkillBudget, normalizeClassLoadout, canUseClassLoadout } from '../src/configs/classConfigs.js';

const near = (a,b,tolerance=.00001) => assert.ok(Math.abs(a-b) < tolerance,`${a} != ${b}`);
function setup() {
  const events=[];
  const world = new CANNON.World({gravity:new CANNON.Vec3(0,-22,0)});
  world.defaultContactMaterial.friction=0;
  const floor = new CANNON.Body({mass:0,position:new CANNON.Vec3(0,-.5,0),collisionFilterGroup:2});
  floor.addShape(new CANNON.Box(new CANNON.Vec3(500,.5,500)));world.addBody(floor);
  const player=new PlayerController({world,spawn:new THREE.Vector3(0,1.05,0),eventBus:{emit(type,payload){events.push({type,payload});}}});
  function step(input={},dt=1/60){player.fixedUpdate(input,dt);world.step(dt);}
  function advance(seconds,input={},hz=60){for(let i=0;i<seconds*hz;i++)step(input,1/hz);}
  advance(1);
  return {player,world,events,advance,step};
}
const choose=(player,classId,skillIds=[],level=1,enabled=true)=>player.configureClassLoadout({classId,skillIds},{enabled,level});

test('class tree points derived from level, validates class, prerequisite, duplicates and total budget',()=>{
  assert.equal(CLASS_SKILLS.length, 18);
  assert.equal(Object.keys(CLASS_DEFINITIONS).length, 3);
  assert.deepEqual([1,2,3,4,100,Infinity].map(classSkillBudget),[0,1,1,2,4,0]);
  const all=['runner-overflow','runner-overflow','runner-flow','medic-renewal','bad','runner-recharge'];
  assert.deepEqual(normalizeClassLoadout({classId:'runner',skillIds:all},1).skillIds,[]);
  assert.deepEqual(normalizeClassLoadout({classId:'runner',skillIds:all},2).skillIds,['runner-flow']);
  assert.deepEqual(normalizeClassLoadout({classId:'runner',skillIds:['runner-overflow','runner-flow']},4).skillIds,['runner-flow','runner-overflow']);
  assert.deepEqual(normalizeClassLoadout({classId:'runner',skillIds:['runner-overflow']},100).skillIds,[]);
  assert.deepEqual(normalizeClassLoadout({classId:'__proto__',skillIds:['sentinel-reserve']},100),{classId:'runner',skillIds:[]});
});

test('story and non-record RIFT/custom practice opt in; all existing records keep stock balance',()=>{
  for (const mode of ['run','tutorial','daily','trial','survival','boss-rush','endless']) {
    assert.equal(canUseClassLoadout({mode},{rift:{},custom:true}),false,mode);
  }
  assert.equal(canUseClassLoadout({mode:'practice'},{rift:{}}),true);
  assert.equal(canUseClassLoadout({mode:'practice'},{custom:true}),true);
  assert.equal(canUseClassLoadout({mode:'practice'},{}),false);
  assert.equal(canUseClassLoadout({mode:'story'},{}),true);
});

test('runner passive and finite class burst change real grounded speed; cooldown and reset preserve baseline',()=>{
  const {player,advance,events}=setup();
  const movement={sprint:true,moveForward:1};
  advance(1,movement);
  const normal=player.horizontalSpeed;
  choose(player,'runner',['runner-flow','runner-overflow'],4);
  advance(1,movement);
  assert.ok(player.horizontalSpeed>normal*1.12);
  const passive=player.horizontalSpeed;
  const result=player.activateClassAbility();
  assert.equal(result.effectDuration,5);
  assert.equal(player.activateClassAbility(),false);
  advance(1,movement);
  assert.ok(player.horizontalSpeed>passive*1.2);
  advance(4,movement);
  assert.equal(player.getClassState().active,false);
  assert.equal(player.getClassState().ready,false);
  advance(1,movement);
  near(player.horizontalSpeed,passive,.01);
  const remaining=player.getClassState().cooldownRemaining;
  choose(player,'sentinel',['sentinel-plating'],4);
  assert.equal(player.getClassState().classId,'runner');
  near(player.getClassState().cooldownRemaining,remaining);
  player.reset();advance(1);advance(1,movement);
  assert.equal(player.getClassState().enabled,false);
  near(player.horizontalSpeed,normal,.01);
  assert.equal(events.filter(e=>e.type==='player:class-ability-started').length,1);
  player.dispose();
});

test('sentinel armor active and passive apply real mitigation including cap and bypass, never grants invulnerability',()=>{
  const {player,advance}=setup();
  choose(player,'sentinel',['sentinel-plating','sentinel-reserve'],4);
  near(player.armor,50);
  let result=player.takeDamage(10);
  near(result.healthDamage,3);
  near(result.armorDamage,7);
  assert.ok(player.activateClassAbility());
  near(player.armor,88);
  result=player.takeDamage(10);
  near(result.healthDamage,1.4);
  near(result.armorDamage,8.6);
  assert.equal(player.invincible,false);
  result=player.takeDamage(5,null,{bypassArmor:true});
  near(result.healthDamage,5);
  near(result.armorDamage,0);
  advance(4);
  result=player.takeDamage(10);
  near(result.healthDamage,3);
  player.reset();
  near(player.armor,35);
  result=player.takeDamage(10);
  near(result.healthDamage,3.8);
  player.dispose();
});

test('medic healing pulses conserve amount across fixed step rates; no instant heal, full-health waste or free recharge',()=>{
  for (const hz of [60,120]) {
    const {player,advance,events}=setup();
    choose(player,'medic',['medic-supplies','medic-renewal'],4);
    assert.equal(player.activateClassAbility(),false);
    player.takeDamage(65,null,{bypassArmor:true});
    near(player.heal(8),10);
    near(player.health,45);
    assert.ok(player.activateClassAbility());
    near(player.health,45);
    advance(.5,{},hz);near(player.health,45);
    advance(.5,{},hz);near(player.health,54);
    advance(4,{},hz);near(player.health,90);
    assert.equal(player.getClassState().active,false);
    assert.equal(player.activateClassAbility(),false);
    advance(17,{},hz);
    assert.equal(player.getClassState().ready,true);
    assert.equal(events.filter(e=>e.type==='player:class-ability-ended').length,1);
    player.dispose();
  }
});

test('teleport and death cancel active class without recharge; disabled loadouts have no effects',()=>{
  const {player,advance}=setup();
  choose(player,'medic',['medic-recharge'],2);
  player.takeDamage(60,null,{bypassArmor:true});
  assert.ok(player.activateClassAbility());
  near(player.getClassState().cooldownTotal,17.6);
  advance(1);
  const before=player.health;
  player.teleport(new THREE.Vector3(0,1.05,0));
  advance(5);
  near(player.health,before);
  assert.equal(player.activateClassAbility(),false);
  advance(12);
  assert.ok(player.activateClassAbility());
  player.takeDamage(500,null,{bypassArmor:true});
  assert.equal(player.getClassState().active,false);
  assert.equal(player.activateClassAbility(),false);
  advance(5);near(player.health,0);
  player.reset();
  choose(player,'sentinel',['sentinel-plating','sentinel-reserve'],4,false);
  assert.equal(player.getClassState().enabled,false);
  assert.equal(player.activateClassAbility(),false);
  near(player.armor,35);
  near(player.takeDamage(10).healthDamage,3.8);
  player.dispose();
});

test('THE BREACH skill tiers are bounded, prerequisites and cross-class selections remain validated',()=>{
  assert.deepEqual([1,2,4,6,8,12,100].map(classSkillBudget),[0,1,2,3,3,4,4]);
  const all=CLASS_SKILLS.filter(x=>x.classId==='runner').map(x=>x.id);
  assert.equal(normalizeClassLoadout({classId:'runner',skillIds:all},12).skillIds.length,4);
  assert.equal(normalizeClassLoadout({classId:'runner',skillIds:['runner-surge','runner-overflow']},12).skillIds.length,0);
  assert.deepEqual(normalizeClassLoadout({classId:'runner',skillIds:['runner-flow','runner-overflow','runner-surge','medic-vitality']},12).skillIds,['runner-flow','runner-overflow','runner-surge']);
});

test('high-level perks are real bounded effects and reset preserves base attributes',()=>{
 const {player,advance}=setup();
 choose(player,'sentinel',['sentinel-plating','sentinel-reserve','sentinel-fortress','sentinel-lattice'],12);
 near(player.maxArmor,115);near(player.armor,65);
 near(player.takeDamage(10).healthDamage,2.5);
 player.reset();near(player.maxArmor,100);near(player.armor,35);
 choose(player,'medic',['medic-supplies','medic-renewal','medic-vitality','medic-resilience'],12);
 near(player.health,115);near(player.maxHealth,115);
 player.takeDamage(20,null,{bypassArmor:true});near(player.heal(10),14);
 player.reset();near(player.maxHealth,100);near(player.health,100);
 choose(player,'runner',['runner-flow','runner-overflow','runner-gyro','runner-surge'],12);
 assert.ok(player.activateClassAbility()); near(player._classMoveScale(true),1.14*1.30);
 player.reset();choose(player,'runner',['runner-recharge','runner-dash'],12);
 near(player.getDashState().duration,1.3*.85);
 player.reset();choose(player,'sentinel',['sentinel-recharge','sentinel-field'],12);
 assert.equal(player.activateClassAbility().effectDuration,6);
 player.reset();choose(player,'medic',['medic-recharge','medic-catalyst'],12);
 near(player.getClassState().cooldownTotal,22*.8*.9);
 player.dispose();
});
