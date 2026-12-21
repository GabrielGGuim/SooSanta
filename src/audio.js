// Tiny WebAudio sound engine — no external assets.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientOn = false;
    this.ambientTimer = null;
    this._step = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  startMusic() {
    if (this.music) {
      if (this.music.paused) this.music.play().catch(() => {});
      return;
    }
    const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
    const a = new Audio(base + 'christmas-bgm.mp3');
    a.loop = true;
    a.volume = 0;
    a.preload = 'auto';
    this.music = a;
    this.musicTarget = 0.4;
    a.play().then(() => this._fadeMusic(this.musicTarget, 3.0)).catch(() => {});
  }

  _fadeMusic(target, secs = 1.2) {
    const a = this.music;
    if (!a) return;
    if (this._fadeTimer) clearInterval(this._fadeTimer);
    const from = a.volume;
    const t0 = performance.now();
    this._fadeTimer = setInterval(() => {
      if (!this.music || this.music !== a) { clearInterval(this._fadeTimer); return; }
      const k = Math.min(1, (performance.now() - t0) / (secs * 1000));
      const eff = this.muted ? 0 : 1;
      a.volume = Math.max(0, Math.min(1, (from + (target - from) * k) * eff));
      if (k >= 1) clearInterval(this._fadeTimer);
    }, 50);
  }

  duckMusic(on) {
    if (!this.music) return;
    this.musicDucked = on;
    this._fadeMusic(on ? 0.08 : (this.musicTarget ?? 0.4), 1.0);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
    if (this.music) this._fadeMusic(this.musicDucked ? 0.08 : (this.musicTarget ?? 0.4), 0.3);
  }

  _tone(freq, dur, { type = 'sine', vol = 0.12, when = 0, glide = null, pan = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glide) osc.frequency.exponentialRampToValueAtTime(glide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  _noise(dur, { vol = 0.08, when = 0, filter = 1200, q = 0.8, sweepTo = null } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(filter, t0); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  click() { this._tone(660, 0.08, { type: 'triangle', vol: 0.07 }); }
  chime() {
    [523.25, 659.25, 783.99].forEach((f, i) => this._tone(f, 0.6, { type: 'sine', vol: 0.07, when: i * 0.06 }));
  }
  door() {
    this._noise(0.55, { vol: 0.06, filter: 260, q: 1.5, sweepTo: 520 });
    this._tone(160, 0.4, { type: 'sawtooth', vol: 0.035, glide: 110 });
    this._tone(392, 0.5, { type: 'sine', vol: 0.05, when: 0.38 });
  }
  shake() {
    this._noise(0.18, { vol: 0.09, filter: 180, q: 1.8 });
    this._tone(120, 0.18, { type: 'square', vol: 0.035, glide: 85 });
  }
  unwrap() {
    this._noise(0.45, { vol: 0.075, filter: 2400, q: 0.7, sweepTo: 700 });
    this._tone(700, 0.25, { type: 'triangle', vol: 0.045, glide: 980, when: 0.1 });
  }
  sparkle() {
    [880, 1174.66, 1318.51, 1567.98, 1760].forEach((f, i) => {
      this._tone(f, 0.5, { type: 'sine', vol: 0.055, when: i * 0.055 });
      this._tone(f * 2, 0.3, { type: 'triangle', vol: 0.018, when: i * 0.055 + 0.02 });
    });
  }
  magic() {
    [261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, i) => {
      this._tone(f, 1.8, { type: 'sine', vol: 0.065, when: i * 0.07 });
      this._tone(f * 2, 1.3, { type: 'triangle', vol: 0.022, when: i * 0.07 + 0.03 });
    });
    this._noise(1.4, { vol: 0.035, filter: 4200, q: 0.4 });
  }
  step() { this._noise(0.07, { vol: 0.018, filter: 320, q: 1 }); }
}
