import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { EnemySystem } from '../src/combat/EnemySystem.js';
import { updateEnemyVisual } from '../src/combat/enemyVisuals.js';
import { BREACH_BOSS_SIGNATURES, ENEMY_CONFIGS } from '../src/configs/enemyConfigs.js';
import { Arena } from '../src/world/Arena.js';

const quiet = { spawnImpact(){}, spawnEnemyDeath(){}, spawnShiftPulse(){}, spawnExplosion(){} };

function setup(arena=null) {
  const events=[], damage=[];
  const player={position:new THREE.Vector3(0,1.05,4),forward:new THREE.Vector3(0,0,-1),health:100,maxHealth:100,
    velocity:new THREE.Vector3(),damage(amount,context){damage.push({amount,context});}};
  const flat=arena??{getSurfaceHeight:()=>0,hasLineOfSight:()=>true};
  const system=new EnemySystem({scene:new THREE.Scene(),arena:flat,player,effects:quiet,
    eventBus:{emit:(type,payload)=>events.push({type,payload}),on:()=>()=>{}},
    audioManager:{playEffect(){},playUI(){}},random:()=>.5});
  system.setBreachAI(true);
  return {system,player,events,damage,arena:flat};
}

const tick=(system,seconds)=>{for(let t=0;t<seconds;t+=.05) system.updateHazards(.05);};

test('five boss rituals have distinct authored warning geometry and phase sequences',()=>{
  const geometry=new Set(), patterns=new Set();
  for(const [type,signature] of Object.entries(BREACH_BOSS_SIGNATURES)){
    const {system,player,events}=setup();
    const boss=system.spawn(type,new THREE.Vector3(0,1.05,0));
    // Phase schedules include the unique signature in all three stages.
    assert.equal(signature.stages.length,3);
    for(const stage of signature.stages)assert.ok(stage.includes('signature'));
    patterns.add(signature.pattern+signature.shape);
    assert.ok(system.beginBreachSignature(boss),type);
    const zones=boss.pendingAttack.zones, initial=zones.map(z=>z.mesh.position.toArray());
    geometry.add(zones.map(z=>z.mesh.geometry.type).join(',')+signature.pattern);
    assert.equal(zones.length,signature.pattern==='split'?2:signature.pattern==='triad'?3:1);
    assert.ok(zones.every(z=>z.active&&z.mesh.visible&&!z.armed&&z.radius===signature.radius));
    assert.equal(zones[0].mesh.geometry.type,signature.shape==='annulus'?'RingGeometry':'CircleGeometry');
    assert.equal(zones[0].innerRadius,signature.shape==='annulus'?signature.radius*.4:0);
    player.position.x=30;tick(system,signature.windup+.4);
    assert.deepEqual(zones.map(z=>z.mesh.position.toArray()),initial);
    assert.ok(zones.every(z=>!z.armed&&z.active));
    assert.ok(events.some(e=>e.type==='enemy:signature'&&e.payload.name===signature.name&&e.payload.hint.length>2));
    updateEnemyVisual(boss,.05);assert.equal(boss.root.userData.visualParts.evolutionIndicator.visible,true);
    system.updateAttack(boss,signature.windup+.01);
    assert.ok(zones.every(z=>z.armed));assert.equal(boss.exposedFor,signature.recovery);
    assert.ok(events.some(e=>e.type==='enemy:exposed'));
    system.dispose();
  }
  assert.equal(geometry.size,5);assert.equal(patterns.size,5);
});

test('each guardian selects its special in the actual active phase, and phase changes cancel locked warnings',()=>{
  for(const type of Object.keys(BREACH_BOSS_SIGNATURES)){
    const {system}=setup();const boss=system.spawn(type,new THREE.Vector3(0,1.05,0));
    const special=BREACH_BOSS_SIGNATURES[type];
    for(let phase=1;phase<=3;phase++){
      boss.health=boss.maxHealth*[.95,.5,.2][phase-1];boss.elitePhase=phase;
      boss.exposedFor=0;boss.attackSequence=special.stages[phase-1].indexOf('signature');boss.attackCooldown=0;
      system.thinkWarden(boss,4,true);
      assert.equal(boss.pendingAttack?.kind,'signature',type);
      const zones=boss.pendingAttack.zones;
      if(phase<3){
        boss.health=boss.maxHealth*[0,.5,.2][phase];system.thinkWarden(boss,4,true);
        assert.equal(boss.elitePhase,phase+1);
        assert.ok(zones.every(z=>!z.active&&!z.mesh.visible));assert.equal(boss.pendingAttack,null);
      }else system.kill(boss);
    }
    system.dispose();
  }
});

test('signature warnings cause no damage before arming and only on their declared shape',()=>{
  const {system,player,damage}=setup();
  const boss=system.spawn('foundry-titan',new THREE.Vector3(0,1.05,0));
  const signature=BREACH_BOSS_SIGNATURES[boss.type];
  assert.ok(system.beginBreachSignature(boss));const zone=boss.pendingAttack.zones[0];
  player.position.copy(zone.mesh.position).add(new THREE.Vector3(3.2,1,0));tick(system,signature.windup+.2);
  assert.equal(damage.length,0);
  system.updateAttack(boss,signature.windup+.1);
  // Center of ring and outside are safe.
  player.position.copy(zone.mesh.position).add(new THREE.Vector3(0,1,0));tick(system,.25);assert.equal(damage.length,0);
  player.position.copy(zone.mesh.position).add(new THREE.Vector3(8,1,0));tick(system,.15);assert.equal(damage.length,0);
  player.position.copy(zone.mesh.position).add(new THREE.Vector3(3.6,1,0));tick(system,.15);
  assert.equal(damage.length,1);assert.equal(damage[0].amount,signature.damage);
  // A floor above is unaffected even directly over the marked ring.
  player.position.y+=4;tick(system,1);assert.equal(damage.length,1);
  system.dispose();
});

test('overlapping circles share a single hit cadence and fields do not hit through world occlusion',()=>{
  const {system,player,arena,damage}=setup();
  const boss=system.spawn('night-overseer',new THREE.Vector3(0,1.05,0));
  assert.ok(system.beginBreachSignature(boss));const [first,second]=boss.pendingAttack.zones;
  // Artificial overlap exercises the shared per-cast budget, irrespective of placement.
  second.mesh.position.copy(first.mesh.position);player.position.copy(first.mesh.position).add(new THREE.Vector3(0,1,0));
  system.updateAttack(boss,2.1);arena.hasLineOfSight=()=>false;
  tick(system,.2);assert.equal(damage.length,0);
  arena.hasLineOfSight=()=>true;tick(system,.2);assert.equal(damage.length,1);
  tick(system,.4);assert.equal(damage.length,1);
  system.dispose();
});

test('interrupting a signature or killing its caster removes the warning and active geometry',()=>{
  const {system,events}=setup();const boss=system.spawn('frost-archon',new THREE.Vector3(0,1,0));boss.shield=0;
  const signature=BREACH_BOSS_SIGNATURES[boss.type];
  assert.ok(system.beginBreachSignature(boss));const zones=boss.pendingAttack.zones;
  system.damage(boss,signature.interrupt/2);assert.ok(boss.pendingAttack);
  system.damage(boss,signature.interrupt/2);assert.equal(boss.pendingAttack,null);
  assert.ok(zones.every(z=>!z.active&&!z.mesh.visible));assert.ok(boss.exposedFor>0);
  assert.ok(events.some(e=>e.type==='enemy:interrupted'&&e.payload.attack==='signature'));
  assert.ok(system.beginBreachSignature(boss));system.updateAttack(boss,signature.windup+.1);
  const armed=system.hazards.items.filter(z=>z.signature?.ownerId===boss.id);assert.ok(armed.length>0);
  system.kill(boss);assert.ok(armed.every(z=>!z.active&&!z.mesh.visible));system.dispose();
});

test('partial support and saturated pool reject the whole cast, preserving pending warnings of other casters',()=>{
  const {system,player,arena}=setup();const frost=system.spawn('frost-archon',new THREE.Vector3(0,1,0));
  arena.getSurfaceHeight=(point)=>Math.abs(point.x)>2?null:0;
  assert.equal(system.beginBreachSignature(frost),false);assert.equal(system.hazards.items.filter(z=>z.active).length,0);
  arena.getSurfaceHeight=()=>0;
  const existing=system.hazards.items.slice(0,10);
  for(const z of existing){z.active=true;z.armed=false;z.mesh.visible=true;}
  assert.equal(system.beginBreachSignature(frost),false);
  assert.ok(existing.every(z=>z.active&&!z.armed&&z.mesh.visible));
  assert.equal(frost.pendingAttack,null);system.dispose();
});

test('shield recharge is bounded, visible and interruptible; support specialist works in breach mode',()=>{
  const {system,events}=setup();const sentinel=system.spawn('sentinel',new THREE.Vector3(0,1,2));
  sentinel.attackCooldown=0;sentinel.shield=5;
  assert.ok(system.thinkBreachRecharge(sentinel,true));assert.equal(sentinel.pendingAttack.kind,'recharge');
  const r=sentinel.config.breach;
  system.updateAttack(sentinel,r.windup+.01);
  assert.equal(sentinel.shield,5+r.recharge);assert.equal(sentinel.rechargeCharges,1);assert.ok(sentinel.exposedFor>0);
  sentinel.attackCooldown=0;sentinel.rechargeCooldown=0;sentinel.exposedFor=0;sentinel.shield=0;
  assert.ok(system.thinkBreachRecharge(sentinel,true));system.damage(sentinel,24);
  assert.equal(sentinel.shield,0);assert.equal(sentinel.pendingAttack,null);assert.equal(sentinel.rechargeCharges,0);
  assert.ok(events.some(e=>e.type==='enemy:interrupted'&&e.payload.attack==='recharge'));
  const relay=system.spawn('relay',new THREE.Vector3(1,1,2));relay.abilityCooldown=0;
  assert.ok(system.thinkExpeditionSupport(relay,4,true));system.updateAttack(relay,1.1);assert.ok(sentinel.shield>0);
  system.reset();assert.equal(system.breachAI,false);assert.equal(system.hazards.items.some(z=>z.active),false);
  system.dispose();
});

test('new mechanics remain opt-in for historic daily/tutorial contracts',()=>{
  const {system}=setup();system.setBreachAI(false);
  const boss=system.spawn('night-overseer',new THREE.Vector3(0,1,0));
  assert.equal(boss.root.userData.visualParts.evolutionIndicator,undefined);
  boss.attackCooldown=0;system.thinkWarden(boss,4,true);assert.equal(boss.pendingAttack.kind,ENEMY_CONFIGS[boss.type].rift.pattern[0]);
  const sentinel=system.spawn('sentinel',new THREE.Vector3(0,1,0));
  sentinel.shield=0;sentinel.attackCooldown=0;sentinel.hasAttackToken=true;system.think(sentinel);
  assert.notEqual(sentinel.pendingAttack?.kind,'recharge');
  system.dispose();
});

test('real Night City arena can anchor every signature on the actual physical street deck',()=>{
  const world=new CANNON.World(),arena=new Arena({mapId:'night-city',scenery:false}).build(world);
  const {system,player}=setup(arena);
  // Boulevard near original player spawn. Use real floor height and matching
  // level navigation; no fake plane or disabled collision is passed in.
  const spawn=arena.getSafePlayerSpawn();player.position.copy(spawn);player.position.z-=8;
  for(const type of Object.keys(BREACH_BOSS_SIGNATURES)){
    const boss=system.spawn(type,spawn.clone().add(new THREE.Vector3(0,0,-3)));
    assert.ok(system.beginBreachSignature(boss),type);
    for(const zone of boss.pendingAttack.zones){
      const base=arena.getSurfaceHeight(zone.mesh.position,{currentY:zone.mesh.position.y,above:.2,below:.2});
      assert.ok(Number.isFinite(base),type);assert.ok(Math.abs(zone.mesh.position.y-base-.06)<.01,type);
    }
    system.kill(boss);
  }
  system.dispose();arena.dispose();
});
