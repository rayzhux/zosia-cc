/**
 * sound.js — every sound on the page, made on the spot. Off until asked for.
 *
 * The choir is the story in one line of audio: two dozen voices, each on its own
 * note, that slide until they are a single one.
 */

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export class Voice {
  constructor() { this.on = false; }

  build() {
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    document.addEventListener('visibilitychange', () => { if (this.on) this.play(!document.hidden); });
    const gain = v =>{ const g = C.createGain(); g.gain.value = v; return g; };
    this.out = gain(0); this.out.connect(C.destination);
    this.dry = gain(0.9); this.dry.connect(this.out);
    // a big soft room, made from noise
    const n = C.sampleRate * 2.6, ir = C.createBuffer(2, n, C.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.45 * (i / n)); d[i] = lp * Math.exp((-i / n) * 5.2); } }
    const room = C.createConvolver(); room.buffer = ir;
    this.wet = gain(0.55); this.wet.connect(room); room.connect(this.out);

    const nb = C.createBuffer(1, C.sampleRate * 3, C.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const loop = (type, f, q) => {
      const s = C.createBufferSource(); s.buffer = nb; s.loop = true;
      const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
      const g = gain(0); s.connect(b); b.connect(g); g.connect(this.dry); g.connect(this.wet); s.start(0, Math.random() * 2);
      return { g: g.gain, f: b.frequency };
    };
    this.sea = loop('lowpass', 380, 0.3);
    this.air = loop('bandpass', 900, 0.8);

    this.choirOut = gain(0);
    const soft = C.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1500;
    this.choirOut.connect(soft); soft.connect(this.dry); soft.connect(this.wet);
    this.singers = Array.from({ length: 24 }, (_, i) => {
      const o = C.createOscillator(), g = gain(0.045), p = C.createStereoPanner ? C.createStereoPanner() : null;
      o.type = i % 3 ? 'sine' : 'triangle';
      const own = 98 * 2 ** ((Math.random() * 30) / 12), home = 146.83 * [1, 1, 1, 2, 1, 0.5, 2, 3][i % 8];
      o.frequency.value = own; o.connect(g);
      if (p) { p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p); p.connect(this.choirOut); } else g.connect(this.choirOut);
      o.start();
      return { o, own, home, pan: p, side: p ? p.pan.value : 0 };
    });
  }

  async set(on) {
    if (on && !this.ctx) this.build();
    this.on = on;
    if (this.ctx) await this.play(on && !document.hidden);
  }

  /** Fade in, or fade out and then send the choir to bed: two dozen voices at no volume are as much work as at full. */
  async play(loud) {
    clearTimeout(this.nap); this.loud = loud;
    if (loud) await this.ctx.resume(); else this.nap = setTimeout(() => this.ctx.suspend(), 700);
    if (this.loud === loud) this.out.gain.setTargetAtTime(loud ? 0.8 : 0, this.ctx.currentTime, loud ? 0.4 : 0.08);
  }

  to(param, v, k = 0.12) { param.setTargetAtTime(v, this.ctx.currentTime, k); }

  /** Called every frame with what the scene wants to sound like. Twenty times a second will do, except for the final one. */
  mix({ sea = 0, breath = 0, choir = 0, one = 0 }, final = false) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    if (t - (this.last || 0) < 0.05 && !final) return;
    this.last = t;
    this.to(this.sea.g, sea * (0.05 + 0.03 * Math.sin(t * 0.55) + 0.015 * Math.sin(t * 1.3)), 0.4);
    this.to(this.air.g, breath * 0.10, 0.05); this.to(this.air.f, 700 + 900 * breath, 0.1);
    this.to(this.choirOut.gain, choir * 0.55, 0.5);
    if (choir > 0.005 || this.sang) for (const s of this.singers) {
      this.to(s.o.frequency, s.own * (s.home / s.own) ** one * (1 + 0.004 * (1 - one) * Math.sin(t * 3 + s.own)), 0.35);
      if (s.pan) this.to(s.pan.pan, s.side * (1 - one), 0.35);
    }
    this.sang = choir > 0.005;
  }

  tone(f, { at = 0, dur = 0.5, vol = 0.06, to = f, type = 'sine', pan = 0, wet = 1 } = {}) {
    if (!this.on) return;
    const C = this.ctx, t = C.currentTime + at, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.7);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let end = g;
    if (C.createStereoPanner) { end = C.createStereoPanner(); end.pan.value = Math.max(-0.9, Math.min(0.9, pan)); g.connect(end); }
    o.connect(g); end.connect(this.dry); if (wet) end.connect(this.wet);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** Small bubble joins a big one: glass, always in tune. */
  plink(k = Math.random(), pan = 0) {
    const f = 392 * 2 ** (SCALE[Math.floor(k * SCALE.length) % SCALE.length] / 12);
    this.tone(f, { dur: 0.7, vol: 0.035, pan }); this.tone(f * 2.76, { dur: 0.18, vol: 0.010, pan });
  }

  pop(cm = 6, pan = 0) {
    if (!this.on) return;
    const C = this.ctx, t = C.currentTime, k = (6 / cm) ** 0.5;
    const s = C.createBufferSource(), b = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = 2600 * k + 300; b.Q.value = 0.7;
    g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05 + 0.05 / k);
    s.connect(b); b.connect(g); g.connect(this.dry); g.connect(this.wet); s.start(t, Math.random() * 2, 0.4);
    this.tone(760 * k, { to: 190 * k, dur: 0.09, vol: 0.22, pan });
    for (let i = 0; i < 9; i++) this.tone(900 + Math.random() * 2600, { at: 0.06 + Math.random() * 0.7, dur: 0.05, vol: 0.012 * Math.random(), pan: Math.random() * 1.6 - 0.8 });
  }

  /** A ship, a long way off. */
  horn() {
    if (!this.on) return;
    const C = this.ctx, t = C.currentTime, g = C.createGain(), f = C.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 360;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.10, t + 0.35); g.gain.setValueAtTime(0.10, t + 1.9); g.gain.exponentialRampToValueAtTime(0.0002, t + 3.6);
    for (const q of [73.4, 73.9, 110.2]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.connect(f); o.start(t); o.stop(t + 3.8); }
    f.connect(g); g.connect(this.wet);
  }
}
