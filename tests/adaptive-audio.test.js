import test from 'node:test';
import assert from 'node:assert/strict';
import { SCORE_PROFILES, scoreStep } from '../src/core/AdaptiveScore.js';
import { AudioManager } from '../src/core/AudioManager.js';
import { EventBus } from '../src/core/EventBus.js';

const param = () => ({ value:1, setValueAtTime(v){this.value=v;}, exponentialRampToValueAtTime(v){this.value=v;}, setTargetAtTime(v){this.value=v;}, cancelScheduledValues(){} });
function context() {
  const node=()=>({connect(){},disconnect(){}});
  return {state:'running',currentTime:0,sampleRate:100,destination:node(),listener:{},
    createGain:()=>({...node(),gain:param()}),createOscillator:()=>({...node(),frequency:param(),start(){},stop(){}}),
    createBufferSource:()=>({...node(),start(){},stop(){}}),createBiquadFilter:()=>({...node(),frequency:param()}),
    createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length)}),
    async suspend(){this.state='suspended';},async resume(){this.state='running';},async close(){this.state='closed';}
  };
}

test('seven original map scores vary and add bounded musical layers at high intensity', () => {
  assert.equal(Object.keys(SCORE_PROFILES).length,7);
  const signatures = new Set();
  for(const id of Object.keys(SCORE_PROFILES)) {
    const make = energy => Array.from({length:32},(_,i)=>scoreStep(id,i,energy,energy===1));
    const calm=make(0), peak=make(1);
    assert.deepEqual(peak,make(1));
    signatures.add(JSON.stringify(peak));
    assert.ok(peak.flatMap(s=>s.notes).length>calm.flatMap(s=>s.notes).length);
    assert.ok(peak.every(s=>s.notes.length<=8 && s.seconds>0 && s.notes.every(n=>n.duration>0 && n.level<=.12)));
    assert.ok(peak.some(s=>s.notes.some(n=>n.voice==='lead')));
  }
  assert.equal(signatures.size,7);
});

test('score respects state, map, visibility, unlock, pause, independent channel volume and disposal',async()=>{
  const bus = new EventBus();
  const document = new EventTarget(); document.hidden=false;
  const manager=new AudioManager({eventBus:bus,autoUnlock:false,visibilityTarget:document,contextFactory:context});
  assert.equal(manager.setSoundscape('orbital-rift'),'orbital-rift');
  assert.equal(await manager.unlock(),true);
  bus.emit('state:changed',{to:'Playing'});
  const score=manager.startMusic(); manager.startAmbience();
  assert.equal(score.mapId,'orbital-rift');
  assert.ok(score.timer!==null && score.bed.length===3);
  assert.equal(manager.startMusic(),score);
  const timer = score.timer;
  bus.emit('momentum:changed',{state:{momentum:75}});
  assert.equal(score.timer,timer);
  bus.emit('director:phase',{phase:'hunt'});
  assert.ok(score.intensity>.8);
  manager.setOverdriveActive(true,{cue:false}); assert.equal(score.overdrive,true);
  manager.setOverdriveActive(false,{cue:false}); assert.equal(score.overdrive,false);
  manager.setVolume('music',0); assert.equal(manager.groups.music.gain.value,0);
  assert.ok(manager.groups.environment.gain.value>0);
  bus.emit('state:changed',{to:'Paused'});
  assert.equal(score.timer,null); assert.equal(score.voices.size,0); assert.equal(score.bed.length,0);
  bus.emit('state:changed',{to:'Playing'});
  assert.ok(score.timer!==null);
  document.hidden=true; document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(score.timer,null); assert.equal(score.bed.length,0);
  document.hidden=false; document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(score.timer!==null);
  manager.setSoundscape('frost-station'); assert.equal(score.mapId,'frost-station');
  await manager.suspend(); assert.equal(score.timer,null);
  await manager.resume(); assert.ok(score.timer!==null);
  await manager.dispose(); assert.equal(score.timer,null); assert.equal(score.bed.length,0);
  assert.equal(bus.listenerCount('state:changed'),0);
});
