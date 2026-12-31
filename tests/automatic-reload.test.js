import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WeaponSystem } from '../src/combat/WeaponSystem.js';

function setup() {
  const events=[];
  const sounds=[];
  const weapons=new WeaponSystem({
    camera:new THREE.PerspectiveCamera(),scene:new THREE.Scene(),
    eventBus:{emit:(type,payload)=>events.push({type,payload})},
    audioManager:{playUI(){},playWeapon:id=>sounds.push(id),playEffect(){}},
    effects:{spawnTracer(){},spawnMuzzle(){},spawnImpact(){},spawnExplosion(){}},
    arena:null,player:null,random:()=>.5,
  });
  const input=(held=false,pressed=null,released=null,wheel=0)=>({
    isDown:action=>action==='fire' && held,
    wasPressed:action=>action===pressed,wasReleased:action=>action===released,
    consumeWheel:()=>wheel,
  });
  const idle=input();
  const step=(state=idle,dt=1/60)=>weapons.update(dt,state);
  const eventCount=(type)=>events.filter(e=>e.type===type).length;
  weapons.setEnabled(true);
  return {weapons,events,sounds,input,idle,step,eventCount};
}

test('last shot starts exactly one automatic reload, keeps ammo transfer delayed and never shoots while reloading',()=>{
  const {weapons,events,step,input,eventCount,sounds}=setup();
  weapons.currentAmmo.magazine=1;
  weapons.currentAmmo.reserve=13;
  step(input(true,'fire'));
  assert.equal(weapons.shotsFired,1);
  assert.equal(weapons.currentAmmo.magazine,0);
  assert.equal(weapons.currentAmmo.reserve,13);
  assert.equal(weapons.getState().reload,true);
  assert.equal(weapons.getState().reloadProgress,0);
  assert.equal(eventCount('weapon:reload-start'),1);
  assert.equal(events.find(e=>e.type==='weapon:reload-start').payload.automatic,true);
  assert.equal(eventCount('weapon:empty'),0);
  assert.equal(sounds.filter(s=>s==='reload').length,1);
  // A direct call cannot bypass active reload, even after fire cooldown.
  step(input(),weapons.reloadDuration/2);
  assert.equal(weapons.tryFire(false),false);
  assert.equal(weapons.currentAmmo.magazine,0);
  assert.equal(weapons.shotsFired,1);
  step(input(),weapons.reloadRemaining + .001);
  assert.equal(weapons.currentAmmo.magazine,13);
  assert.equal(weapons.currentAmmo.reserve,0);
  assert.equal(weapons.getState().reload,false);
  assert.equal(eventCount('weapon:reload-complete'),1);
  assert.equal(eventCount('weapon:reload-start'),1);
  weapons.dispose();
});

test('semi-auto still requires trigger release after empty magazine reload; automatic held fire resumes once complete',()=>{
  for(const [index,automatic] of [[1,false],[0,true]]) {
    const {weapons,step,input}=setup();
    if(index) weapons.switchTo(index);
    step(input(),1);
    weapons.currentAmmo.magazine=1;
    weapons.currentAmmo.reserve=weapons.currentConfig.magazine;
    step(input(true,'fire'));
    assert.equal(weapons.shotsFired,1);
    assert.ok(weapons.reloadRemaining>0);
    step(input(true), weapons.reloadDuration/2);
    assert.equal(weapons.shotsFired,1);
    step(input(true),weapons.reloadRemaining+.001);
    assert.equal(weapons.shotsFired,automatic?2:1);
    if(!automatic){
      step(input(true),1);
      assert.equal(weapons.shotsFired,1);
      step(input(false,null,'fire'));
      step(input(true,'fire'));
      assert.equal(weapons.shotsFired,2);
    }
    weapons.dispose();
  }
});

test('switching empty slots starts reload, switching away cancels without transferring ammo, returning restarts only current slot',()=>{
  const {weapons,step,input,eventCount}=setup();
  const scatter=weapons.ammo.get('scatter');
  scatter.magazine=0;scatter.reserve=5;
  step(input(false,'weapon2'));
  assert.equal(weapons.currentId,'scatter');
  assert.ok(weapons.reloadRemaining>0);
  assert.equal(eventCount('weapon:reload-start'),1);
  step(input(false,'weapon1'));
  assert.equal(weapons.currentId,'carbine');
  assert.equal(weapons.reloadRemaining,0);
  assert.equal(scatter.magazine,0);
  assert.equal(scatter.reserve,5);
  step(input(false,null,null,1));
  assert.equal(weapons.currentId,'scatter');
  assert.ok(weapons.reloadRemaining>weapons.reloadDuration-.02);
  assert.equal(eventCount('weapon:reload-start'),2);
  step(input(),weapons.reloadRemaining+.001);
  assert.equal(scatter.magazine,5);
  assert.equal(scatter.reserve,0);
  assert.equal(eventCount('weapon:reload-complete'),1);
  assert.equal(weapons.ammo.get('carbine').magazine,30);
  weapons.dispose();
});

test('no reserve produces ordinary dry click; pickup into empty slot triggers auto reload on next gameplay step',()=>{
  const {weapons,step,input,eventCount}=setup();
  weapons.currentAmmo.magazine=1;weapons.currentAmmo.reserve=0;
  step(input(true,'fire'));
  assert.equal(weapons.reloadRemaining,0);
  assert.equal(eventCount('weapon:reload-start'),0);
  step(input(true),1);
  assert.equal(eventCount('weapon:empty'),1);
  weapons.addAmmo(3);
  step();
  assert.ok(weapons.reloadRemaining>0);
  assert.equal(eventCount('weapon:reload-start'),1);
  step(input(),weapons.reloadRemaining+.001);
  assert.equal(weapons.currentAmmo.magazine,3);
  assert.equal(weapons.currentAmmo.reserve,0);
  weapons.dispose();
});

test('disabled auto reload leaves manual reload independent; toggle preserves across reset and does not cancel in-progress reload',()=>{
  const {weapons,step,input,eventCount,events}=setup();
  weapons.setAutoReloadEnabled(false);
  weapons.currentAmmo.magazine=1;
  step(input(true,'fire'));
  assert.equal(weapons.reloadRemaining,0);
  step(input(false,'reload'),1);
  assert.ok(weapons.reloadRemaining>0);
  assert.equal(eventCount('weapon:reload-start'),1);
  assert.equal(events.find(e=>e.type==='weapon:reload-start').payload.automatic,false);
  weapons.setAutoReloadEnabled(true);
  weapons.setAutoReloadEnabled(false);
  step(input(),weapons.reloadRemaining+.001);
  assert.equal(weapons.currentAmmo.magazine,weapons.currentConfig.magazine);
  weapons.reset();
  assert.equal(weapons.getState().autoReloadEnabled,false);
  weapons.currentAmmo.magazine=0;
  step();
  assert.equal(weapons.reloadRemaining,0);
  weapons.setAutoReloadEnabled(true);
  step();
  assert.ok(weapons.reloadRemaining>0);
  weapons.reset();
  assert.equal(weapons.reloadRemaining,0);
  assert.equal(weapons.currentAmmo.magazine,weapons.currentConfig.magazine);
  assert.equal(weapons.getState().autoReloadEnabled,true);
  weapons.dispose();
});

test('disabled or paused simulation cannot start or advance reload; current empty slot is handled on re-enable and idle resume',()=>{
  const {weapons,step,input,eventCount}=setup();
  weapons.setEnabled(false);
  weapons.currentAmmo.magazine=0;weapons.currentAmmo.reserve=4;
  step(input(true),10);
  assert.equal(weapons.reloadRemaining,0);
  assert.equal(weapons.shotsFired,0);
  weapons.setEnabled(true);
  assert.ok(weapons.reloadRemaining>0);
  const original=weapons.reloadRemaining;
  weapons.setEnabled(false);
  step(input(),12);
  assert.equal(weapons.reloadRemaining,original);
  assert.equal(weapons.currentAmmo.magazine,0);
  weapons.setEnabled(true);
  assert.equal(weapons.reloadRemaining,original);
  assert.equal(eventCount('weapon:reload-start'),1);
  step(input(),weapons.reloadRemaining+.001);
  assert.equal(weapons.currentAmmo.magazine,4);
  assert.equal(weapons.currentAmmo.reserve,0);
  assert.equal(weapons.shotsFired,0);
  weapons.dispose();
});

test('state immediately identifies automatic or manual reload, empty reserve and manual opt-out',()=>{
  const {weapons,step,input,events}=setup();
  weapons.currentAmmo.magazine=1;weapons.currentAmmo.reserve=2;
  step(input(true,'fire'));
  let current=events.filter(e=>e.type==='weapon:state').at(-1).payload;
  assert.equal(current.ammoStatus,'auto-reload');
  assert.equal(current.reloadAutomatic,true);
  assert.equal(current.reloadProgress,0);
  assert.equal(current.ammo,0);
  step(input(),weapons.reloadDuration);
  assert.equal(weapons.getState().ammoStatus,'ready');
  assert.equal(weapons.getState().reloadAutomatic,false);
  weapons.currentAmmo.magazine=0;
  step();
  assert.equal(weapons.getState().ammoStatus,'empty-reserve');
  weapons.addAmmo(3);
  weapons.setAutoReloadEnabled(false);
  step();
  assert.equal(weapons.getState().ammoStatus,'empty-magazine');
  assert.equal(weapons.getState().autoReloadEnabled,false);
  step(input(false,'reload'));
  current=events.filter(e=>e.type==='weapon:state').at(-1).payload;
  assert.equal(current.ammoStatus,'reload');
  assert.equal(current.reloadAutomatic,false);
  weapons.dispose();
});

test('each of five slots, including long reloads and insufficient reserve, settles exactly once across input frame rates',()=>{
  for(const hz of [15,30,60,120])for(let index=0;index<5;index++){
    const {weapons,step,input,eventCount}=setup();
    if(index)weapons.switchTo(index);
    step(input(),.5);
    weapons.currentAmmo.magazine=1;weapons.currentAmmo.reserve=1;
    step(input(true,'fire'),1/hz);
    const duration=weapons.reloadDuration;
    assert.ok(duration>0);
    const frames=Math.ceil(duration*hz);
    for(let i=0;i<frames;i++)step(input(),1/hz);
    assert.equal(weapons.currentAmmo.magazine,1);
    assert.equal(weapons.currentAmmo.reserve,0);
    assert.equal(weapons.getState().reload,false);
    assert.equal(eventCount('weapon:reload-start'),1);
    assert.equal(eventCount('weapon:reload-complete'),1);
    assert.equal(weapons.finishReload(),false);
    assert.equal(weapons.currentAmmo.magazine,1);
    assert.equal(weapons.shotsFired,1);
    weapons.dispose();
  }
});

test('automatic reload interrupts cosmetic inspection, succeeds while held ADS, and cannot be bypassed by switching or aim',()=>{
  const {weapons,step,input,eventCount}=setup();
  const aim={...input(),isDown:action=>action==='aim'};
  assert.ok(weapons.inspectWeapon());
  weapons.currentAmmo.magazine=0;
  step(aim);
  assert.equal(weapons.getInspectState().active,false);
  assert.equal(weapons.getState().ammoStatus,'auto-reload');
  const duration=weapons.reloadDuration;
  weapons.switchTo(1);
  assert.equal(weapons.finishReload(),false,'previous slot reload was canceled');
  weapons.switchTo(0);
  assert.ok(weapons.getState().reloadAutomatic);
  step(aim,duration);
  assert.equal(weapons.getState().reload,false);
  assert.equal(weapons.currentAmmo.magazine,weapons.currentConfig.magazine);
  assert.equal(eventCount('weapon:reload-complete'),1);
  assert.equal(weapons.shotsFired,0);
  weapons.dispose();
});

test('invalid pickups and duplicate completion cannot create rounds; default remains enabled unless explicitly disabled',()=>{
  const {weapons,step,input,eventCount}=setup();
  weapons.currentAmmo.magazine=0;weapons.currentAmmo.reserve=0;
  for(const amount of [-1,0,NaN,Infinity,'10'])assert.equal(weapons.addAmmo(amount),false);
  assert.equal(weapons.addAmmo(4,'unknown'),false);
  assert.equal(weapons.finishReload(),false);
  assert.equal(weapons.currentAmmo.reserve,0);
  assert.equal(weapons.setAutoReloadEnabled(false),false);
  assert.equal(weapons.setAutoReloadEnabled(undefined),true);
  assert.ok(weapons.addAmmo(4));
  step();
  const remaining=weapons.reloadRemaining;
  // A paused game does not call fixed update; invalid or negative delta
  // cannot decrease the timer either.
  step(input(),-1);step(input(),NaN);
  assert.equal(weapons.reloadRemaining,remaining);
  step(input(),remaining);
  assert.equal(weapons.currentAmmo.magazine,4);
  assert.equal(weapons.currentAmmo.reserve,0);
  assert.equal(weapons.finishReload(),false);
  assert.equal(eventCount('weapon:reload-complete'),1);
  weapons.dispose();
});

test('legacy saved settings default to automatic reload; explicit opt-out persists through validation',async()=>{
  const {validateSettings}=await import('../src/core/SettingsManager.js');
  assert.equal(validateSettings({}).controls.autoReload,true);
  assert.equal(validateSettings({controls:{mouseSensitivity:.8}}).controls.autoReload,true);
  assert.equal(validateSettings({controls:{autoReload:false}}).controls.autoReload,false);
  assert.equal(validateSettings({controls:{autoReload:null}}).controls.autoReload,true);
  assert.equal(validateSettings({controls:{autoReload:'false'}}).controls.autoReload,true);
});
