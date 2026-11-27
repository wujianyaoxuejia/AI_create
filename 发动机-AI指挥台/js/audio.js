/**
 * Tiny procedural audio layer — no external samples.
 * Only started after the user explicitly enables sound.
 */
export class EngineAudio {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.master = null;
    this.humGain = null;
    this.noiseGain = null;
    this.rumble = null;
    this.startedAt = 0;
  }

  async enable() {
    if (this.enabled) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = this.ctx || new Ctx();
    await this.ctx.resume();
    this.enabled = true;
    this._build();
  }

  disable() {
    this.enabled = false;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.15);
  }

  _build() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.master = this.master || ctx.createGain();
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0.72, now, 0.3);
    this.master.connect(ctx.destination);

    // low reactor drone
    this.humGain = this.humGain || ctx.createGain();
    this.humGain.gain.value = 0.0;
    this.humGain.connect(this.master);
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = 41;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 61.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.9;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.5;
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.humGain);
    osc1.start();
    osc2.start();
    lfo.start();
    this._osc1 = osc1;
    this._osc2 = osc2;
    this._filter = filter;

    // filtered noise bed
    this.noiseGain = this.noiseGain || ctx.createGain();
    this.noiseGain.gain.value = 0.0;
    this.noiseGain.connect(this.master);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.985 * last + white * 0.015;
      data[i] = last * 5.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = 140;
    nFilter.Q.value = 0.6;
    noise.connect(nFilter);
    nFilter.connect(this.noiseGain);
    noise.start();
    this._noise = noise;
    this._nFilter = nFilter;

    this.setPower(0);
  }

  setPower(level, launch = false) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0, Math.min(1.3, level));
    this.humGain.gain.setTargetAtTime(0.012 + p * 0.26, t, 0.2);
    this.noiseGain.gain.setTargetAtTime(0.005 + p * 0.2, t, 0.2);
    this._filter.frequency.setTargetAtTime(210 + p * 1400, t, 0.3);
    this._osc1.frequency.setTargetAtTime(40 + p * 22, t, 0.5);
    this._osc2.frequency.setTargetAtTime(60 + p * 34, t, 0.5);
    this._nFilter.frequency.setTargetAtTime(120 + p * 520, t, 0.3);
  }

  alarm(kind = 'ignition') {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    gain.connect(this.master);
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(kind === 'launch' ? 520 : 660, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'launch' ? 780 : 920, now + 0.2);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.3);

    for (let i = 1; i <= 2; i++) {
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, now + i * 0.34);
      g2.gain.exponentialRampToValueAtTime(0.09, now + i * 0.34 + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.34 + 0.24);
      g2.connect(this.master);
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = kind === 'launch' ? 560 : 700;
      o.connect(g2);
      o.start(now + i * 0.34);
      o.stop(now + i * 0.34 + 0.26);
    }
  }

  boom(strength = 1) {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2.2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.99 * last + white * 0.01;
      data[i] = last * (1 - i / data.length) * 10 * strength;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, now);
    lp.frequency.exponentialRampToValueAtTime(55, now + 1.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.85 * strength, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + 2.2);
  }

  uiClick() {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1100, now);
    o.frequency.exponentialRampToValueAtTime(640, now + 0.06);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.09);
  }
}
