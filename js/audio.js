export class SoundEngine {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false;
    this.engineGain = null; this.engineOsc = null; this.engineOsc2 = null; this.engineFilter = null;
    this.sirenGain = null; this.sirenOsc = null; this.sirenLfo = null;
    this.noiseBuffer = null; this.lastCrash = 0; this.lastCoin = 0; this.sirenOn = false;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 620; this.engineFilter.Q.value = 2;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square'; this.engineOsc2.frequency.value = 27;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(g2); g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    this.sirenGain = ctx.createGain(); this.sirenGain.gain.value = 0;
    const sirenFilter = ctx.createBiquadFilter(); sirenFilter.type = 'bandpass'; sirenFilter.frequency.value = 900; sirenFilter.Q.value = 1.4;
    this.sirenOsc = ctx.createOscillator(); this.sirenOsc.type = 'square'; this.sirenOsc.frequency.value = 820;
    this.sirenLfo = ctx.createOscillator(); this.sirenLfo.type = 'sine'; this.sirenLfo.frequency.value = 1.9;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 220;
    this.sirenLfo.connect(lfoGain); lfoGain.connect(this.sirenOsc.frequency);
    this.sirenOsc.connect(sirenFilter); sirenFilter.connect(this.sirenGain); this.sirenGain.connect(this.master);
    this.sirenOsc.start(); this.sirenLfo.start();
    this.ready = true;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05); }
  setEngine(ratio, throttle, active) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(active ? 0.075 + throttle * 0.05 : 0, t, 0.12);
    this.engineOsc.frequency.setTargetAtTime(48 + ratio * 85, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(24 + ratio * 42, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(340 + ratio * 1100 + throttle * 350, t, 0.1);
  }
  setSiren(active, distance = 999) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const prox = active ? Math.max(0, 1 - distance / 110) : 0;
    this.sirenGain.gain.setTargetAtTime(active ? 0.012 + prox * 0.075 : 0, t, 0.15);
    this.sirenLfo.frequency.setTargetAtTime(active ? 1.4 + prox * 1.4 : 1.4, t, 0.2);
  }
  noise(dur = 0.3, gain = 0.5, freq = 900, type = 'lowpass', q = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }
  tone(freq, dur = 0.15, type = 'sine', gain = 0.18, slideTo = null, delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  ui() { this.tone(420, 0.07, 'square', 0.07); }
  uiBig() { this.tone(330, 0.1, 'square', 0.09); this.tone(560, 0.14, 'square', 0.08, null, 0.08); }
  coin() { const now = performance.now(); if (now - this.lastCoin < 55) return; this.lastCoin = now; this.tone(880, 0.09, 'triangle', 0.13); this.tone(1320, 0.14, 'triangle', 0.1, null, 0.06); }
  crash(intensity = 0.5) {
    if (!this.ready) return;
    const now = performance.now(); if (now - this.lastCrash < 70) return; this.lastCrash = now;
    this.noise(0.22 + intensity * 0.2, 0.16 + intensity * 0.28, 420 + intensity * 900, 'lowpass', 0.7);
    this.tone(120, 0.12, 'square', 0.06 * intensity, 50);
  }
  explosion(size = 1) {
    if (!this.ready) return;
    this.noise(0.7 + size * 0.4, Math.min(0.85, 0.35 * size), 260, 'lowpass', 0.8);
    this.tone(85, 0.55, 'sine', 0.3 * Math.min(1.3, size), 28);
    this.tone(52, 0.7, 'triangle', 0.22 * Math.min(1.3, size), 24);
    this.noise(0.22, 0.2, 2400, 'highpass', 0.6);
  }
  cannon() { this.noise(0.35, 0.42, 300, 'lowpass', 0.9); this.tone(72, 0.3, 'square', 0.2, 34); }
  shoot() { this.noise(0.09, 0.22, 2400, 'bandpass', 1.2); this.tone(240, 0.06, 'square', 0.09, 90); }
  whoosh() { this.noise(0.5, 0.16, 700, 'bandpass', 0.6); }
  splash() { this.noise(0.35, 0.2, 1600, 'lowpass', 0.8); }
  land() { this.tone(90, 0.2, 'sine', 0.2, 45); this.noise(0.18, 0.18, 500); }
  whistle() { this.tone(1200, 0.5, 'sine', 0.04, 500); }
  heli() { this.noise(0.6, 0.14, 200, 'lowpass', 0.6); this.tone(120, 0.4, 'sawtooth', 0.04, 100); }
  plane() { this.noise(1.0, 0.18, 500, 'bandpass', 0.5); this.tone(160, 0.8, 'sawtooth', 0.05, 130); }
  ufo() { this.tone(1100, 0.8, 'sine', 0.08, 300); this.tone(560, 0.6, 'triangle', 0.06, 900); }
  alien() { [220, 330, 440, 660].forEach((f, i) => this.tone(f, 0.35, 'sawtooth', 0.06, f * 1.5, i * 0.12)); this.noise(0.8, 0.1, 300, 'bandpass', 2); }
  sirenBlip() { this.tone(900, 0.2, 'square', 0.06); this.tone(700, 0.25, 'square', 0.05, null, 0.2); }
  levelUp() { [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.24, 'square', 0.075, null, i * 0.075)); }
  mission() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.11, null, i * 0.08)); }
  item() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'square', 0.07, null, i * 0.055)); }
  wasted() { this.tone(220, 0.5, 'sawtooth', 0.12, 110); this.tone(165, 0.7, 'sawtooth', 0.1, 80, 0.15); this.noise(0.8, 0.12, 500, 'lowpass'); }
  busted() { this.tone(700, 0.25, 'square', 0.09); this.tone(520, 0.25, 'square', 0.09, null, 0.25); this.tone(380, 0.45, 'square', 0.09, null, 0.5); }
  purchase() { this.tone(660, 0.12, 'triangle', 0.1); this.tone(990, 0.2, 'triangle', 0.09, null, 0.1); this.tone(1320, 0.24, 'triangle', 0.08, null, 0.2); }
  denied() { this.tone(180, 0.18, 'square', 0.09); this.tone(140, 0.22, 'square', 0.08, null, 0.12); }
}
