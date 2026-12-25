// Real-time procedural Web Audio engine for natural river, rain, breeze,
// mechanical gate movement, and muted alert cues. Zero external MP3 assets.

function makeNoiseBuffer(ctx, seconds = 2, type = 'pink') {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(1, len, rate);
  const data = buf.getChannelData(0);

  if (type === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (last + 0.02 * white) / 1.02;
      last = data[i];
      data[i] *= 3.0;
    }
  } else {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
    }
  }
  return buf;
}

export class AgroAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.volume = 0.65;
    this.scenario = 'normal';
    this.gateClosed = false;
    this.master = null;
    this.riverGain = null;
    this.rainGain = null;
    this.breezeGain = null;
    this.dropTimer = null;
    this.birdTimer = null;
  }

  ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    // 1. River brook flow (modulated brown noise)
    const brownBuf = makeNoiseBuffer(this.ctx, 3, 'brown');
    const riverSrc = this.ctx.createBufferSource();
    riverSrc.buffer = brownBuf;
    riverSrc.loop = true;

    const riverFilter = this.ctx.createBiquadFilter();
    riverFilter.type = 'bandpass';
    riverFilter.frequency.value = 340;
    riverFilter.Q.value = 0.7;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.22;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain).connect(riverFilter.frequency);
    lfo.start();

    this.riverGain = this.ctx.createGain();
    this.riverGain.gain.value = 0.28;
    riverSrc.connect(riverFilter).connect(this.riverGain).connect(this.master);
    riverSrc.start();

    // 2. Rain patter bed (bandpass pink noise)
    const pinkBuf = makeNoiseBuffer(this.ctx, 3, 'pink');
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = pinkBuf;
    rainSrc.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1650;
    rainFilter.Q.value = 0.5;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.master);
    rainSrc.start();

    // 3. Soft open-field breeze
    const breezeSrc = this.ctx.createBufferSource();
    breezeSrc.buffer = pinkBuf;
    breezeSrc.loop = true;
    const breezeFilter = this.ctx.createBiquadFilter();
    breezeFilter.type = 'lowpass';
    breezeFilter.frequency.value = 420;
    this.breezeGain = this.ctx.createGain();
    this.breezeGain.gain.value = 0.08;
    breezeSrc.connect(breezeFilter).connect(this.breezeGain).connect(this.master);
    breezeSrc.start();

    this.startAmbientLoops();
  }

  startAmbientLoops() {
    if (this.dropTimer) return;
    // Random raindrop clicks during rain scenario
    this.dropTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.scenario !== 'rain') return;
      this.playDrop();
      if (Math.random() < 0.08) this.playSoftThunder();
    }, 170);

    // Subtle field bird chirp occasionally during normal daylight scenario
    this.birdTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.scenario !== 'normal') return;
      if (Math.random() < 0.35) this.playBirdChirp();
    }, 4200);
  }

  playDrop() {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const f = 950 + Math.random() * 1450;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.55, now + 0.045);
    g.gain.setValueAtTime(0.035 + Math.random() * 0.03, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playSoftThunder() {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(this.ctx, 2.2, 'brown');
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 110;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.1);
    src.connect(lp).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + 2.15);
  }

  playBirdChirp() {
    const now = this.ctx.currentTime;
    const base = 2400 + Math.random() * 700;
    [0, 0.14].forEach((offset, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base + i * 180, now + offset);
      osc.frequency.exponentialRampToValueAtTime(base + 420, now + offset + 0.07);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(0.022, now + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.1);
      osc.connect(g).connect(this.master);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      if (this.ctx?.state === 'suspended') this.ctx.resume();
    }
    this.applyMix();
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    this.applyMix();
  }

  setState(scenario, gateClosed) {
    const gateChanged = this.gateClosed !== gateClosed;
    this.scenario = scenario;
    this.gateClosed = gateClosed;
    if (this.enabled && this.ctx) {
      this.applyMix();
      if (gateChanged) this.playGateMove(gateClosed);
    }
  }

  applyMix() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, now, 0.12);
    if (this.riverGain) {
      const base = this.gateClosed ? 0.11 : this.scenario === 'rain' ? 0.36 : 0.24;
      this.riverGain.gain.setTargetAtTime(base, now, 0.2);
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.scenario === 'rain' ? 0.48 : 0, now, 0.25);
    }
    if (this.breezeGain) {
      this.breezeGain.gain.setTargetAtTime(this.scenario === 'rain' ? 0.14 : 0.06, now, 0.25);
    }
  }

  playGateMove(closing) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Soft actuator hum
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(closing ? 135 : 108, now);
    osc.frequency.linearRampToValueAtTime(closing ? 98 : 138, now + 0.55);
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(lp).connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.65);

    // Subtle hydraulic seat thud
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(92, now + 0.52);
    thud.frequency.exponentialRampToValueAtTime(36, now + 0.68);
    tg.gain.setValueAtTime(0.14, now + 0.52);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    thud.connect(tg).connect(this.master);
    thud.start(now + 0.52);
    thud.stop(now + 0.72);
  }

  playAlert(level) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (level === 'BAHAYA') {
      [0, 0.18].forEach((offset) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        osc.frequency.setValueAtTime(offset === 0 ? 740 : 580, now + offset);
        g.gain.setValueAtTime(0.045, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
        osc.connect(lp).connect(g).connect(this.master);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    } else if (level === 'WASPADA') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      g.gain.setValueAtTime(0.04, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  playSplash() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = makeNoiseBuffer(this.ctx, 0.45, 'pink');
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(bp).connect(g).connect(this.master);
    src.start(now);
    src.stop(now + 0.45);
  }
}
