// Lantern Run - generated sound: engine hum, ring chimes, wind, warnings.
// No audio files; every tone is synthesised with WebAudio after a user
// gesture, and M mutes the whole bus.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startWind();
  }

  startEngine() {
    const ctx = this.ctx;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 31;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;
    this.engineFilter = filter;
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.master);
    src.start();
  }

  // Called every frame while flying: pitch follows throttle, wind follows
  // airspeed, both stay quiet on menus.
  update(throttle, speedKnots, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 52 + throttle * 58 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.08);
    this.engineSub.frequency.setTargetAtTime(Math.max(15, rpm / 2), t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 620, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.035 + throttle * 0.05 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speedKnots / 1600) : 0, t, 0.15);
  }

  tone(freq, dur, type, vol, delay, slideTo) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.12, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  ringChime(centred) {
    this.tone(880, 0.35, 'sine', 0.14);
    this.tone(1318, 0.45, 'sine', 0.12, 0.07);
    if (centred) this.tone(1760, 0.6, 'triangle', 0.14, 0.14);
  }

  lanternPickup() {
    this.tone(659, 0.25, 'triangle', 0.12);
    this.tone(988, 0.4, 'triangle', 0.12, 0.08);
  }

  thud() {
    this.tone(90, 0.4, 'sine', 0.3, 0, 38);
    this.tone(210, 0.18, 'square', 0.06, 0, 70);
  }

  stallWarn() { this.tone(1175, 0.16, 'square', 0.05); }

  fanfare(win) {
    const notes = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
    notes.forEach((n, i) => this.tone(n, 0.55, 'triangle', 0.14, i * 0.16));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
