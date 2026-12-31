// Original VECTOR score. Every note is generated locally by the Web Audio synth;
// profiles share a pulse vocabulary, with independent harmony and timbre per arena.
const midi = note => 440 * 2 ** ((note - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, Number(x) || 0));
const profile = (root, bpm, chords, motif, color, hum, wind) => Object.freeze({ root, bpm, chords, motif, color, hum, wind });
export const SCORE_PROFILES = Object.freeze({
  'null-grid': profile(38, 118, [0, -3, 5, -5], [0, 7, 12, 3, 7, 10, 5, 3], 680, 48, 260),
  'sky-foundry': profile(36, 124, [0, 3, -2, 5], [0, 3, 7, 12, 10, 7, 5, 3], 850, 44, 400),
  'sunken-relay': profile(41, 106, [0, -5, -2, 3], [0, 10, 7, 5, 3, 7, 12, 10], 480, 59, 180),
  'night-district': profile(37, 128, [0, -4, 3, -2], [0, 7, 3, 15, 10, 7, 12, 3], 1000, 51, 620),
  'iron-foundry': profile(34, 132, [0, 5, 3, -5], [0, 12, 7, 3, 10, 5, 7, 3], 760, 40, 350),
  'frost-station': profile(42, 112, [0, 3, -2, -5], [0, 12, 10, 7, 15, 5, 3, 7], 1280, 68, 840),
  'night-city': profile(35,103,[0,6,-3,2],[0,9,2,14,7,11,5,16],760,43,780),
  'orbital-rift': profile(40, 120, [0, -2, 5, 3], [0, 7, 14, 10, 3, 12, 5, 10], 900, 55, 460),
});

// Deterministic eighth-note grid, eight-step bars. Intensity introduces layers
// instead of abruptly restarting the score or changing its tempo mid-bar.
export function scoreStep(mapId, step, intensity = 0, overdrive = false) {
  const p = SCORE_PROFILES[mapId] ?? SCORE_PROFILES['null-grid'];
  const i = Math.max(0, Math.floor(step));
  const beat = i % 8;
  const bar = Math.floor(i / 8);
  const tone = p.root + p.chords[bar % p.chords.length];
  const pulse = 30 / p.bpm;
  const energy = clamp(intensity, 0, 1);
  const notes = [];
  const add = (voice, note, duration, level) => notes.push({ voice, frequency: midi(note), duration: duration * pulse, level });
  if (beat === 0) {
    add('pad', tone + 12, 7.8, 0.020);
    add('pad', tone + (bar % 4 === 3 ? 15 : 19), 7.8, 0.014);
    add('pad', tone + (bar % 2 ? 22 : 27), 7.8, 0.009);
  }
  if ([0, 4].includes(beat) || (energy > .42 && [3, 6].includes(beat))) {
    add('bass', tone + (beat === 6 ? 7 : 0), 0.85, .052 + energy * .038);
  }
  if ((beat % 2 === 0 && energy >= .18) || energy > .67) {
    const note = p.motif[(beat + (bar % 2) * 2) % 8] + tone + 24;
    add('arp', note, .66, .016 + energy * .021);
  }
  if (energy > .28 && (beat === 0 || beat === 4 || (energy > .75 && beat === 6))) notes.push({ voice:'kick',frequency:85,duration:.14,level:.07 + energy*.04 });
  if (energy > .50 && [2,6].includes(beat)) notes.push({voice:'hat',frequency:3000,duration:.067,level:.023 + energy*.012});
  if (overdrive && [1,3,5,7].includes(beat)) add('lead', tone + 24 + p.motif[(beat + bar) % 8], .78, .032);
  return { seconds: pulse, notes, color: p.color };
}

const safelyStop = (source, at) => { try { source.stop(at); } catch { /* already stopped */ } };
const disconnect = node => { try { node.disconnect(); } catch { /* disposed */ } };

export class AdaptiveScore {
  constructor(context, groups, noiseBuffer, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    this.context = context;
    this.noiseBuffer = noiseBuffer;
    this.setTimer = (...args) => setTimer(...args);
    this.clearTimer = (...args) => clearTimer(...args);
    this.mapId = 'null-grid';
    this.intensity = 0.18;
    this.overdrive = false;
    this.paused = false;
    this.music = false;
    this.ambience = false;
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
    this.musicLevel = 0;
    this.environmentLevel = 0;
    this.voices = new Set();
    this.bed = [];
    this.musicOutput = context.createGain();
    this.musicOutput.gain.value = 0;
    this.musicOutput.connect(groups.music);
    this.environmentOutput = context.createGain();
    this.environmentOutput.gain.value = 0;
    this.environmentOutput.connect(groups.environment);
  }
  setMap(id) {
    const mapId = Object.hasOwn(SCORE_PROFILES, id) ? id : 'null-grid';
    if (mapId === this.mapId) return false;
    this.mapId = mapId;
    this.resetNotes();
    this.stopBed();
    this.step = 0;
    this.refresh();
    return true;
  }
  setEnergy(energy, overdrive = this.overdrive) {
    this.intensity = clamp(energy,0,1);
    this.overdrive = Boolean(overdrive);
  }
  setPaused(paused) {
    if (this.paused === Boolean(paused)) return;
    this.paused = Boolean(paused);
    if (this.paused) { this.resetNotes(); this.stopBed(); }
    this.refresh();
  }
  startMusic() { this.music = true; this.refresh(); }
  startAmbience() { this.ambience = true; this.refresh(); }
  stopMusic() { const running = this.music; this.music = false; this.resetNotes(); this.refresh(); return running; }
  stopAmbience() { const running = this.ambience; this.ambience = false; this.stopBed(); this.refresh(); return running; }
  refresh() {
    const now = this.context.currentTime;
    const active = !this.paused && this.context.state === 'running';
    const musicLevel = active && this.music ? .85 : 0;
    const environmentLevel = active && this.ambience ? .60 : 0;
    if (musicLevel !== this.musicLevel) this.musicOutput.gain.setTargetAtTime(this.musicLevel = musicLevel, now, .045);
    if (environmentLevel !== this.environmentLevel) this.environmentOutput.gain.setTargetAtTime(this.environmentLevel = environmentLevel, now, .10);
    if (active && this.ambience && !this.bed.length) this.startBed();
    if (active && this.music && this.timer === null) { this.nextTime = now + .045; this.tick(); }
  }
  resetNotes() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    for (const voice of this.voices) { safelyStop(voice.source, this.context.currentTime + .025); voice.cleanup(); }
  }
  tick() {
    this.timer = null;
    if (!this.music || this.paused || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    // Never replay a hidden-tab backlog or queue unbounded voices after a stall.
    if (this.nextTime < now) this.nextTime = now + .025;
    for (let count = 0; this.nextTime < now + .2 && count < 4; count++) {
      const beat = scoreStep(this.mapId, this.step++, this.intensity, this.overdrive);
      for (const note of beat.notes) this.playNote(note, this.nextTime, beat.color);
      this.nextTime += beat.seconds;
    }
    this.timer = this.setTimer(() => this.tick(), 75);
    this.timer?.unref?.();
  }
  playNote(note, time, color) {
    if (this.voices.size >= 24) return;
    const context = this.context;
    const source = note.voice === 'hat' ? context.createBufferSource() : context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    filter.type = note.voice === 'hat' ? 'highpass' : 'lowpass';
    filter.frequency.value = note.voice === 'hat' ? 3500 : note.voice === 'bass' ? 390 : note.voice === 'pad' ? color * .85 : color * 2;
    if (note.voice === 'hat') source.buffer = this.noiseBuffer;
    else {
      source.type = { pad:'triangle',bass:'triangle',kick:'sine',arp:'sine',lead:'triangle' }[note.voice] ?? 'sine';
      source.frequency.setValueAtTime(note.frequency,time);
      if (note.voice === 'kick') source.frequency.exponentialRampToValueAtTime(36,time + .1);
    }
    gain.gain.setValueAtTime(.0001,time);
    const attack = Math.min(note.voice === 'pad' ? .19 : .009,note.duration * .25);
    gain.gain.exponentialRampToValueAtTime(note.level,time + attack);
    if (note.voice === 'pad') gain.gain.exponentialRampToValueAtTime(note.level * .60,time + note.duration * .82);
    else if (['arp','lead','bass'].includes(note.voice)) gain.gain.exponentialRampToValueAtTime(note.level * .40,time + note.duration * .58);
    gain.gain.exponentialRampToValueAtTime(.0001,time + note.duration);
    source.connect(filter); filter.connect(gain); gain.connect(this.musicOutput);
    const voice = { source, cleanup: () => { this.voices.delete(voice); [source,filter,gain].forEach(disconnect); } };
    this.voices.add(voice);
    source.onended = voice.cleanup;
    source.start(time); source.stop(time + note.duration + .02);
  }
  startBed() {
    const p = SCORE_PROFILES[this.mapId];
    const ctx = this.context;
    const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuffer; noise.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = p.wind;
    const noiseGain = ctx.createGain(); noiseGain.gain.value = .065;
    noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(this.environmentOutput);
    noise.start(); this.bed.push({ source:noise,nodes:[noise,filter,noiseGain] });
    for (const [ratio,level,point] of [[1,.030,[-12,3,7]],[1.503,.018,[14,5,-12]]]) {
      const oscillator = ctx.createOscillator(); oscillator.type = 'sine'; oscillator.frequency.value = p.hum * ratio;
      const gain = ctx.createGain(); gain.gain.value = level;
      oscillator.connect(gain);
      const panner = ctx.createPanner?.();
      if (panner) {
        panner.panningModel = 'equalpower';
        panner.distanceModel = 'inverse'; panner.refDistance = 10; panner.maxDistance = 60; panner.rolloffFactor = 1.4;
        if (panner.positionX) [panner.positionX,panner.positionY,panner.positionZ].forEach((param,i) => param.value = point[i]);
        else panner.setPosition(...point);
        gain.connect(panner); panner.connect(this.environmentOutput);
      } else gain.connect(this.environmentOutput);
      oscillator.start();
      this.bed.push({source:oscillator,nodes:[oscillator,gain,...(panner ? [panner] : [])]});
    }
  }
  stopBed() {
    for (const {source,nodes} of this.bed) { safelyStop(source,this.context.currentTime + .03); nodes.forEach(disconnect); }
    this.bed.length = 0;
  }
  dispose() {
    this.stopMusic(); this.stopAmbience(); disconnect(this.musicOutput); disconnect(this.environmentOutput);
  }
}
