/**
 * The sound of the voyage. Nothing is downloaded: the sea is filtered noise,
 * the horn is a pair of oscillators, and the crowd is twenty-two voices that
 * sing "we" and end as one voice singing "I".
 */

import { clamp, smooth, lerp, rng } from './math.js';

/** Vowels as the mouth makes them: three resonances each. */
const OO = [310, 870, 2240], EE = [290, 2250, 3000], AH = [740, 1120, 2460];
const mouth = (a, b, k) => a.map((f, i) => f * Math.pow(b[i] / f, clamp(k)));
/** An open chord, spread over two and a half octaves, that everyone starts from. */
const CHORD = [98, 110, 130.8, 146.8, 164.8, 196, 220, 246.9, 293.7, 329.6, 392, 440, 493.9, 587.3];
const ONE = 196;
const PENTATONIC = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568];

export class Sound {
  constructor(ctx = new (window.AudioContext || window.webkitAudioContext)()) {
    this.ctx = ctx;
    this.R = rng(4);
    this.on = false;
    this.was = { p: null, flash: 0, gull: 0, lamps: 0 };
    const out = (this.master = ctx.createGain()), press = ctx.createDynamicsCompressor();
    out.gain.value = 0;
    press.threshold.value = -16;
    press.ratio.value = 5;
    press.attack.value = 0.01;
    press.release.value = 0.35;
    out.connect(press).connect(ctx.destination);
    // Everything above the water goes through one filter, so diving is one move.
    this.clear = Math.min(19000, ctx.sampleRate * 0.45);
    this.air = this.#filter('lowpass', this.clear, 0.4);
    this.air.connect(out);
    this.room = this.#hall(3.2);
    this.room.connect(out);

    const brown = this.#noise(9, 2), pink = this.#noise(11, 1), white = this.#noise(5, 0);
    this.swell = this.#bed(brown, 'lowpass', 190, 0.5);
    this.wash = this.#bed(pink, 'bandpass', 620, 0.35, [[0.13, 0.42], [0.071, 0.3]]);
    this.lap = this.#bed(pink, 'bandpass', 1500, 0.9, [[0.63, 0.5], [0.97, 0.42]], 1.31);
    this.wind = this.#bed(pink, 'bandpass', 520, 2.2, [[0.09, 0.4], [0.21, 0.28]], 0.77);
    this.rain = this.#bed(white, 'highpass', 3400, 0.3);
    this.#choir();
  }

  #filter(type, frequency, Q) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }

  /** Looped noise. slope 0 is white, 1 is pink, 2 is brown. */
  #noise(seconds, slope) {
    const { ctx, R } = this, n = Math.floor(seconds * ctx.sampleRate), lap = Math.floor(0.4 * ctx.sampleRate);
    const buffer = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = new Float32Array(n + lap), y = buffer.getChannelData(c);
      let a = 0, b = 0, d = 0, e = 0;
      for (let i = 0; i < x.length; i++) {
        const w = R() * 2 - 1;
        if (slope === 0) x[i] = w * 0.5;
        else if (slope === 1) { a = 0.99765 * a + w * 0.0990460; b = 0.963 * b + w * 0.2965164; d = 0.57 * d + w * 1.0526913; x[i] = (a + b + d + w * 0.1848) * 0.11; }
        else { e = (e + 0.02 * w) / 1.02; x[i] = e * 3.2; }
      }
      // Fold the tail over the head so the loop has no seam.
      for (let i = 0; i < n; i++) { const k = Math.min(1, i / lap); y[i] = x[i] * Math.sqrt(k) + (i < lap ? x[n + i] * Math.sqrt(1 - k) : 0); }
    }
    return buffer;
  }

  /** One layer of sea or air: noise, a filter, and a few slow hands on the volume. */
  #bed(buffer, type, frequency, Q, hands = [], rate = 1) {
    const { ctx } = this, src = ctx.createBufferSource(), filter = this.#filter(type, frequency, Q), breath = ctx.createGain(), level = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate;
    breath.gain.value = 1;
    level.gain.value = 0;
    for (const [hz, depth] of hands) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz;
      g.gain.value = depth;
      o.connect(g).connect(breath.gain);
      o.start();
    }
    src.connect(filter).connect(breath).connect(level).connect(this.air);
    src.start(0, this.R() * 3);
    return { level: level.gain, filter: filter.frequency };
  }

  /** A stone-and-water sort of echo. */
  #hall(seconds) {
    const { ctx, R } = this, n = Math.floor(seconds * ctx.sampleRate), ir = ctx.createBuffer(2, n, ctx.sampleRate), node = ctx.createConvolver();
    for (let c = 0; c < 2; c++) {
      const y = ir.getChannelData(c);
      let s = 0;
      for (let i = 0; i < n; i++) { const t = i / n, k = lerp(0.65, 0.06, Math.sqrt(t)); s += ((R() * 2 - 1) - s) * k; y[i] = s * Math.pow(1 - t, 3.2); }
    }
    node.buffer = ir;
    const send = ctx.createGain();
    send.connect(node);
    send.connect = (...a) => node.connect(...a);
    return Object.assign(send, { tail: node });
  }

  #choir() {
    const { ctx, R } = this;
    this.sing = ctx.createGain();
    this.sing.gain.value = 0;
    this.throat = this.#filter('lowpass', 900, 0.3);
    this.sing.connect(this.throat);
    this.throat.connect(this.master);
    this.throat.connect(this.room);
    this.mouths = [-0.65, 0, 0.65].map((pan) => {
      const into = ctx.createGain(), side = ctx.createStereoPanner();
      side.pan.value = pan;
      const bands = OO.map((f, i) => {
        const b = this.#filter('bandpass', f, [7, 10, 12][i]), g = ctx.createGain();
        g.gain.value = [1, 0.5, 0.22][i];
        into.connect(b).connect(g).connect(side);
        return b.frequency;
      });
      side.connect(this.sing);
      return { into, bands };
    });
    const waver = [4.7, 5.3, 5.9].map((hz) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz; g.gain.value = 9; o.connect(g); o.start(); return g; });
    this.voices = Array.from({ length: 22 }, (_, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), from = CHORD[i % CHORD.length];
      o.type = 'sawtooth';
      o.frequency.value = from;
      o.detune.value = (R() - 0.5) * 34;
      waver[i % 3].connect(o.detune);
      g.gain.value = 0;
      o.connect(g).connect(this.mouths[i % 3].into);
      o.start();
      return { f: o.frequency, d: o.detune, g: g.gain, from, wide: o.detune.value, late: R() * 0.35, solo: i === 1 };
    });
  }

  /* ----------------------------------------------------------- one-shots */

  #note(type, f, { at = 0, attack = 0.01, hold = 0, decay = 1, level = 0.1, glide, to = this.air, wet = 0.4, detune = 0 }) {
    const { ctx } = this, t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    if (glide) glide.forEach(([dt, hz]) => o.frequency.exponentialRampToValueAtTime(hz, t + dt));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.setValueAtTime(level, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
    o.connect(g).connect(to);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.room); }
    o.start(t);
    o.stop(t + attack + hold + decay + 0.05);
  }

  /** A ship's horn, some way off. */
  horn(notes, hold = 1.5, level = 0.055) {
    const f = this.#filter('lowpass', 620, 0.8);
    f.connect(this.air);
    for (const hz of notes) for (const d of [-7, 6]) {
      this.#note('sawtooth', hz, { attack: 0.22, hold, decay: 0.7, level, detune: d, to: f, wet: 0.5, glide: [[0.25, hz * 1.006], [hold, hz * 1.006], [hold + 0.8, hz * 0.985]] });
    }
  }

  gull() {
    const { R } = this, n = 2 + Math.floor(R() * 4), base = 1050 + R() * 500, level = 0.010 + R() * 0.014;
    for (let i = 0; i < n; i++) {
      const at = i * (0.27 + R() * 0.06), f = base * (1 - i * 0.03);
      this.#note('triangle', f * 0.8, { at, attack: 0.035, hold: 0.05, decay: 0.16, level, wet: 0.7, glide: [[0.05, f * 1.35], [0.22, f * 0.82]] });
      this.#note('sawtooth', f * 0.8, { at, attack: 0.035, hold: 0.04, decay: 0.12, level: level * 0.22, wet: 0.5, glide: [[0.05, f * 1.35], [0.22, f * 0.82]] });
    }
  }

  thunder(power) {
    const { ctx, R } = this, t = ctx.currentTime + 0.5 + R() * 1.1;
    const src = ctx.createBufferSource(), f = this.#filter('lowpass', 900, 0.4), g = ctx.createGain();
    src.buffer = this.rumble ||= this.#noise(6, 2);
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(70, t + 3.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.85 * power, t + 0.05);
    for (let i = 1; i < 7; i++) g.gain.linearRampToValueAtTime((0.15 + R() * 0.55) * power * (1 - i / 8), t + i * 0.34);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
    src.connect(f).connect(g).connect(this.air);
    g.connect(this.room);
    src.start(t, R());
    src.stop(t + 4.8);
  }

  /** A light coming on. */
  bell(i) {
    const hz = PENTATONIC[i % PENTATONIC.length];
    this.#note('sine', hz, { attack: 0.006, decay: 1.9, level: 0.020, wet: 0.9 });
    this.#note('sine', hz * 2.76, { attack: 0.004, decay: 0.5, level: 0.005, wet: 0.6 });
  }

  /* ------------------------------------------------------------- playing */

  play(on) {
    const { ctx } = this;
    this.on = on;
    if (on) ctx.resume?.();
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, on ? 0.7 : 0.18);
    clearTimeout(this.rest);
    if (!on) this.rest = setTimeout(() => ctx.suspend?.(), 1400);
  }

  /** Follow the film: p is film time, v is the view that was just drawn. */
  update(p, v, time) {
    if (!this.on) return;
    const { ctx, was, R } = this, t = ctx.currentTime, to = (param, x, s = 0.3) => param.setTargetAtTime(x, t, s);
    const forward = was.p !== null && p > was.p && p - was.p < 1.5;
    const crossed = (x) => forward && was.p < x && p >= x;

    const home = p > 21.7, night = p > 18.5 && !home, storm = v.storm ?? 0;
    const open = home ? 0 : smooth(3.6, 4.8, p) * (1 - smooth(18.3, 18.6, p));
    const calm = (home || p < 4 ? 1 : 0) + (night ? 0.5 : 0) + (p > 8.6 && p < 18.5 ? 0.45 : 0);
    to(this.swell.level, 0.10 + 0.22 * open + 0.55 * storm - (night ? 0.07 : 0));
    to(this.swell.filter, 170 + 260 * storm);
    to(this.wash.level, 0.055 + 0.15 * open + 0.32 * storm - (night ? 0.04 : 0));
    to(this.wash.filter, 560 + 500 * storm);
    to(this.lap.level, 0.1 * calm);
    to(this.wind.level, 0.03 + 0.05 * open * ((v.windy ?? 1) - 0.3) + 0.24 * storm - (night ? 0.026 : 0));
    to(this.wind.filter, 480 + 260 * storm + 60 * Math.sin(time * 0.37));
    to(this.rain.level, 0.05 * (v.rain ?? 0));
    to(this.air.frequency, v.under ? 260 : this.clear, v.under ? 0.05 : 0.12);

    // The crowd. "We" is oo closing to ee; "I" is ah closing to ee.
    const c = p > 7.35 && p < 12.4 ? { rise: smooth(7.4, 9.0, p), gather: smooth(8.75, 9.75, p), become: smooth(10.2, 11.0, p) } : null;
    to(this.sing.gain, c ? 1.0 * c.rise * (1 - smooth(11.5, 12.4, p)) : 0, 0.4);
    if (c) {
      to(this.throat.frequency, v.under ? 520 : lerp(1500, 4200, c.gather), 0.25);
      const we = mouth(OO, EE, smooth(9.55, 9.95, p)), shape = p < 10.25 ? we : p < 11.15 ? mouth(EE, AH, smooth(10.25, 10.6, p)) : mouth(AH, EE, smooth(11.2, 11.5, p));
      this.mouths.forEach((m) => m.bands.forEach((b, i) => to(b, shape[i], 0.09)));
      for (const s of this.voices) {
        const k = clamp((c.become - s.late) / (1 - s.late)), near = ONE * Math.pow(2, Math.round(Math.log2(s.from / ONE)));
        to(s.f, s.from * Math.pow(near / s.from, smooth(0, 0.75, k)), 0.12);
        to(s.d, s.wide * (1 + 1.4 * (1 - c.gather)) * (1 - 0.85 * k), 0.2);
        to(s.g, s.solo ? lerp(0.05, 0.34, c.become) : 0.05 * (1 - smooth(0.72, 1, c.become)), 0.15);
        if (s.solo) to(s.f, lerp(s.from, ONE, smooth(0, 0.7, c.become)), 0.1);
      }
    }

    // Things that happen once.
    if (v.flash > 0.25 && was.flash <= 0.25 && time - (was.bolt ?? -9) > 2) { this.thunder(clamp(v.flash)); was.bolt = time; }
    if (v.gulls && time > was.gull) { if (was.gull) this.gull(); was.gull = time + 2.5 + R() * 6; }
    if (crossed(3.45)) this.horn([110, 138.6], 1.7);
    if (crossed(22.0)) this.horn([110, 138.6, 164.8], 2.2, 0.045);
    if (v.lanterns && p < 21.7) {
      const lit = Math.floor(smooth(20.4, 21.3, p) * 40);
      if (forward && lit > was.lamps && time - (was.rang ?? -1) > 0.09) { this.bell(Math.floor(R() * 9)); was.rang = time; }
      was.lamps = lit;
    }
    was.p = p;
    was.flash = v.flash ?? 0;
  }
}
