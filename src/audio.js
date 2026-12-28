export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.music = null;
    this.sfx = null;
    this.engine = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.muted = false;
    this.running = false;
    this.step = 0;
    this.nextNote = 0;
    this.timer = null;
    this.theme = { tempo: 138, root: 261.63, mode: 'major' };
    this.noiseBuffer = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.64;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 14;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.16;
      this.master.connect(comp).connect(this.ctx.destination);

      this.music = this.ctx.createGain();
      this.music.gain.value = 0.34;
      this.music.connect(this.master);

      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = 0.7;
      this.sfx.connect(this.master);

      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 60;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      osc.connect(this.engineFilter).connect(this.engineGain).connect(this.sfx);
      osc.start();
      this.engine = osc;
    } catch {
      this.ctx = null;
    }
  }

  setTheme(bgm) {
    this.theme = bgm || this.theme;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.64, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    this.stopMusic();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setEngine(speedRatio, boosting, active) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const target = active ? (0.025 + Math.min(1, speedRatio) * 0.045 + (boosting ? 0.02 : 0)) : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.06);
    this.engine.frequency.setTargetAtTime(52 + Math.min(1, speedRatio) * 145 + (boosting ? 35 : 0), t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(360 + Math.min(1, speedRatio) * 1100, t, 0.06);
  }

  tone(freq, duration, { type = 'triangle', gain = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(this.sfx);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noise(duration, { gain = 0.18, filter = 1200, delay = 0 } = {}) {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = filter;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(bp).connect(env).connect(this.sfx);
    src.start(t);
    src.stop(t + duration);
  }

  beep(high = false) {
    this.tone(high ? 880 : 440, high ? 0.35 : 0.16, { type: 'square', gain: 0.16 });
  }

  go() {
    this.tone(523.25, 0.3, { type: 'square', gain: 0.15 });
    this.tone(659.25, 0.3, { type: 'square', gain: 0.14, delay: 0.05 });
    this.tone(1046.5, 0.45, { type: 'triangle', gain: 0.2, delay: 0.1 });
  }

  boost(strength = 1) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const s = Math.max(0.8, Math.min(1.4, strength));
    // Sub-bass ignition punch
    this.tone(110 * s, 0.42, { type: 'sine', gain: 0.32, slideTo: 42 });
    // Detuned twin turbo rotors climbing in pitch
    for (const detune of [1, 1.025]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(150 * detune, t);
      osc.frequency.exponentialRampToValueAtTime(1050 * s * detune, t + 0.44);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(380, t);
      filter.frequency.exponentialRampToValueAtTime(5200, t + 0.4);
      filter.Q.value = 3.5;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.13, t + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(filter).connect(env).connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.52);
    }
    // High turbine whistle
    this.tone(680, 0.34, { type: 'triangle', gain: 0.1, slideTo: 2200 * s, delay: 0.05 });
    // Layered whoosh: low rush + airy hiss
    this.noise(0.48, { gain: 0.22 * s, filter: 900, delay: 0.01 });
    this.noise(0.42, { gain: 0.16 * s, filter: 3600, delay: 0.06 });
    // Sparkling arcade flourish
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f * (s > 1.15 ? 1.25 : 1), 0.15, {
        type: 'triangle', gain: 0.09, delay: 0.08 + i * 0.055,
      });
    });
  }

  machineGunShot() {
    this.tone(210, 0.06, { type: 'square', gain: 0.14, slideTo: 75 });
    this.noise(0.055, { gain: 0.13, filter: 2400 });
  }

  shieldUp() {
    this.tone(330, 0.32, { type: 'sine', gain: 0.16, slideTo: 880 });
    this.tone(495, 0.36, { type: 'triangle', gain: 0.11, slideTo: 1320, delay: 0.04 });
  }

  shieldBlock() {
    this.tone(880, 0.18, { type: 'sine', gain: 0.18, slideTo: 420 });
    this.noise(0.12, { gain: 0.12, filter: 4200 });
  }

  fireRing() {
    this.tone(160, 0.5, { type: 'sawtooth', gain: 0.18, slideTo: 420 });
    this.noise(0.55, { gain: 0.22, filter: 1200 });
  }

  lockOn() {
    this.tone(1200, 0.07, { type: 'square', gain: 0.12 });
    this.tone(1600, 0.1, { type: 'square', gain: 0.12, delay: 0.09 });
  }

  rocketLaunch() {
    this.tone(280, 0.4, { type: 'sawtooth', gain: 0.18, slideTo: 90 });
    this.noise(0.45, { gain: 0.24, filter: 1500 });
  }

  explosion() {
    this.tone(120, 0.6, { type: 'sine', gain: 0.34, slideTo: 30 });
    this.tone(90, 0.5, { type: 'sawtooth', gain: 0.18, slideTo: 40 });
    this.noise(0.65, { gain: 0.34, filter: 420 });
    this.noise(0.3, { gain: 0.16, filter: 2600 });
  }

  pickup() {
    this.tone(587.33, 0.1, { type: 'triangle', gain: 0.2 });
    this.tone(880, 0.14, { type: 'triangle', gain: 0.2, delay: 0.08 });
    this.tone(1174.66, 0.2, { type: 'triangle', gain: 0.18, delay: 0.16 });
  }

  launch() {
    this.tone(420, 0.22, { type: 'square', gain: 0.15, slideTo: 180 });
    this.noise(0.14, { gain: 0.1, filter: 900 });
  }

  hit() {
    this.tone(180, 0.32, { type: 'sawtooth', gain: 0.22, slideTo: 55 });
    this.noise(0.35, { gain: 0.26, filter: 700 });
  }

  bump() {
    this.tone(130, 0.12, { type: 'triangle', gain: 0.14, slideTo: 70 });
    this.noise(0.09, { gain: 0.08, filter: 500 });
  }

  lap() {
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.16, { type: 'square', gain: 0.14, delay: i * 0.09 }));
  }

  finish() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone(f, 0.3, { type: 'triangle', gain: 0.2, delay: i * 0.1 });
    });
  }

  click() {
    this.tone(620, 0.06, { type: 'square', gain: 0.1 });
  }

  startMusic() {
    if (!this.ctx || this.running) return;
    this.running = true;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), 55);
  }

  stopMusic() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  schedule() {
    if (!this.ctx || !this.running) return;
    const spb = 60 / this.theme.tempo / 4;
    while (this.nextNote < this.ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextNote, spb);
      this.nextNote += spb;
      this.step = (this.step + 1) % 32;
    }
  }

  playStep(step, t, spb) {
    if (this.muted) return;
    const root = this.theme.root;
    const minor = this.theme.mode === 'minor';
    const scale = minor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
    const semi = (n) => root * Math.pow(2, scale[n % 8] / 12);

    const note = (freq, dur, type, vol) => {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(env).connect(this.music);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    // Bass on every 4th step
    if (step % 4 === 0) {
      const bass = [0, 0, 5, 3][(step / 4) % 4];
      note(root / 2 * Math.pow(2, scale[bass] / 12), spb * 3.4, 'triangle', 0.28);
    }
    // Upbeat arpeggio
    const arp = [0, 2, 4, 2, 5, 4, 2, 1][step % 8];
    if (step % 2 === 0) note(semi(arp) * (step % 16 < 8 ? 2 : 2), spb * 1.6, 'square', 0.075);
    // Kick
    if (step % 8 === 0 || step % 8 === 4) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      env.gain.setValueAtTime(0.36, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(env).connect(this.music);
      osc.start(t);
      osc.stop(t + 0.16);
    }
    // Hat
    if (step % 2 === 1 && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6500;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.055, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      src.connect(hp).connect(env).connect(this.music);
      src.start(t);
      src.stop(t + 0.05);
    }
  }
}
