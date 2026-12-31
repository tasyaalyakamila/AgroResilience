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
    this.isRaining = false;
    this.gateClosed = false;
    this.level = 'AMAN';
    this.master = null;
    this.riverGain = null;
    this.rainGain = null;
    this.breezeGain = null;
    this.dropTimer = null;
    this.birdTimer = null;
    this.buzzerTimer = null;
    this.buzzerOn = false;
    this.buzzerMuted = false;
    this.buzzerCount = 0;
    this.maxBuzzerBeeps = 6;
    this.buzzerState = 'off'; // 'off' | 'ringing' | 'silenced'
    this.onBuzzerChange = null;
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
    // Random raindrop clicks whenever independent rain toggle is on
    this.dropTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || !this.isRaining) return;
      this.playDrop();
      if (Math.random() < 0.08) this.playSoftThunder();
    }, 170);

    // Subtle field bird chirp occasionally during clear normal scenario
    this.birdTimer = setInterval(() => {
      if (!this.enabled || !this.ctx || this.scenario !== 'normal' || this.isRaining) return;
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
      this.updateBuzzerLoop();
    } else {
      this.stopBuzzerLoop();
    }
    this.applyMix();
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    this.applyMix();
  }

  setState(scenario, gateClosed, level = 'AMAN', isRaining = false) {
    const gateChanged = this.gateClosed !== gateClosed;
    const enteringDanger = level === 'BAHAYA' && (this.level !== 'BAHAYA' || this.scenario !== scenario);
    const returningSafe = level === 'AMAN' && this.level === 'BAHAYA';
    this.scenario = scenario;
    this.isRaining = isRaining;
    this.gateClosed = gateClosed;
    this.level = level;
    if (enteringDanger) {
      this.buzzerMuted = false;
      this.buzzerCount = 0;
    }
    if (level !== 'BAHAYA') {
      this.buzzerMuted = false;
      this.buzzerCount = 0;
      this.setBuzzerState('off');
    }
    if (this.enabled && this.ctx) {
      this.applyMix();
      if (gateChanged) this.playGateMove(gateClosed);
      if (returningSafe) this.playReopenChime();
      this.updateBuzzerLoop();
    } else {
      this.stopBuzzerLoop();
      if (level === 'BAHAYA') this.setBuzzerState('silenced');
    }
  }

  setBuzzerState(next) {
    if (this.buzzerState === next) return;
    this.buzzerState = next;
    if (typeof this.onBuzzerChange === 'function') this.onBuzzerChange(next);
  }

  muteBuzzer() {
    this.buzzerMuted = true;
    this.stopBuzzerLoop();
    this.setBuzzerState(this.level === 'BAHAYA' ? 'silenced' : 'off');
  }

  // Realistic active-piezo cadence: 6 sharp beeps (~2.5 s) while the gate closes,
  // then auto-silences so it does not drain battery or disturb villagers all night.
  updateBuzzerLoop() {
    if (this.enabled && this.level === 'BAHAYA' && !this.buzzerMuted) {
      if (this.buzzerTimer || this.buzzerCount >= this.maxBuzzerBeeps) {
        if (this.buzzerCount >= this.maxBuzzerBeeps) this.setBuzzerState('silenced');
        return;
      }
      this.setBuzzerState('ringing');
      const fireBeep = () => {
        if (!this.enabled || !this.ctx || this.level !== 'BAHAYA' || this.buzzerMuted) {
          this.stopBuzzerLoop();
          this.setBuzzerState(this.level === 'BAHAYA' ? 'silenced' : 'off');
          return;
        }
        this.playPiezoPulse(2380, 0.16, 0.09);
        this.buzzerCount += 1;
        if (this.buzzerCount >= this.maxBuzzerBeeps) {
          this.stopBuzzerLoop();
          this.setBuzzerState('silenced');
        }
      };
      fireBeep();
      if (this.buzzerCount < this.maxBuzzerBeeps) {
        this.buzzerTimer = setInterval(fireBeep, 420);
      }
    } else {
      this.stopBuzzerLoop();
      this.setBuzzerState(this.level === 'BAHAYA' ? 'silenced' : 'off');
    }
  }

  playReopenChime() {
    if (!this.enabled || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      g.gain.setValueAtTime(0.0001, now + i * 0.14);
      g.gain.linearRampToValueAtTime(0.045, now + i * 0.14 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.24);
    });
  }

  stopBuzzerLoop() {
    if (this.buzzerTimer) {
      clearInterval(this.buzzerTimer);
      this.buzzerTimer = null;
    }
  }

  playPiezoPulse(freq = 2380, dur = 0.16, peak = 0.09) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(freq * 1.008, now); // subtle piezo body buzz
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, now);
    bp.Q.value = 3.2;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.008);
    g.gain.setValueAtTime(peak, now + dur - 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(bp);
    osc2.connect(bp);
    bp.connect(g).connect(this.master);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.01);
    osc2.stop(now + dur + 0.01);
  }

  testBuzzer() {
    this.ensureContext();
    if (this.ctx?.state === 'suspended') this.ctx.resume();
    const wasOff = !this.enabled;
    if (wasOff && this.master) this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    [0, 260, 520].forEach((ms) => setTimeout(() => this.playPiezoPulse(2380, 0.15, 0.1), ms));
    if (wasOff && this.master) {
      setTimeout(() => { if (!this.enabled) this.master.gain.setValueAtTime(0, this.ctx.currentTime); }, 900);
    }
  }

  applyMix() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, now, 0.12);
    if (this.riverGain) {
      const base = this.gateClosed ? 0.11 : this.isRaining ? 0.36 : 0.24;
      this.riverGain.gain.setTargetAtTime(base, now, 0.2);
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.isRaining ? 0.48 : 0, now, 0.25);
    }
    if (this.breezeGain) {
      this.breezeGain.gain.setTargetAtTime(this.isRaining ? 0.14 : 0.06, now, 0.25);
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
    if (level === 'BAHAYA') {
      this.updateBuzzerLoop();
    } else if (level === 'WASPADA') {
      this.stopBuzzerLoop();
      this.playPiezoPulse(1280, 0.12, 0.055);
    } else {
      this.stopBuzzerLoop();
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
