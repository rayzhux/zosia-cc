/**
 * ear.js — finds the note somebody is humming.
 *
 * Slide a sound along itself and it matches again after exactly one wave. How far that was
 * is the note. The sound is looked at where it arrives, forty milliseconds at a time, and
 * forgotten: nothing is recorded or sent anywhere.
 */

import { borrow } from './breath.js';

const LOW = 75, HIGH = 1050, STEP = 4;             // hertz, and how many samples are taken together
const NAMES = ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'];

export class Ear {
  constructor() { this.on = this.wanted = false; this.hz = 0; this.level = 0; }

  async start() {
    if (!await borrow(this, { audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })) return;
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await C.resume().catch(() => {});
    if (!this.wanted) return;
    this.an = C.createAnalyser(); this.an.fftSize = 2048;
    C.createMediaStreamSource(this.stream).connect(this.an);
    this.raw = new Float32Array(this.an.fftSize); this.x = new Float32Array(this.an.fftSize / STEP);
    this.on = true;
  }

  /** The note right now in hertz, or 0 when nobody is singing one. */
  read() {
    this.an.getFloatTimeDomainData(this.raw);
    return this.find(this.raw, this.ctx.sampleRate);
  }

  find(raw, sampleRate) {
    const { x } = this, rate = sampleRate / STEP, n = x.length;
    let sum = 0, mean = 0;
    for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < STEP; k++) v += raw[i * STEP + k]; mean += x[i] = v / STEP; }
    mean /= n;
    for (let i = 0; i < n; i++) { x[i] -= mean; sum += x[i] * x[i]; }
    this.level = Math.min(1, Math.sqrt(sum / n) * 7);
    this.hz = 0;
    if (this.level < 0.03) return 0;

    // how alike it is to itself at every distance (McLeod's normalised difference)
    const from = Math.floor(rate / HIGH), to = Math.min(n - 40, Math.ceil(rate / LOW)), like = (this.like ??= new Float32Array(n));
    let top = 0, dipped = false;
    for (let d = from - 1; d <= to + 1; d++) {
      let a = 0, b = 0;
      for (let i = 0; i < n - d; i++) { a += x[i] * x[i + d]; b += x[i] * x[i] + x[i + d] * x[i + d]; }
      like[d] = b ? (2 * a) / b : 0;
      if (like[d] < 0.4) dipped = true;                                    // still the same wave until it has gone down once
      else if (dipped && like[d] > top) top = like[d];
    }
    if (top < 0.82) return 0;
    // the first distance that is nearly as good as the best one: further on it only repeats
    dipped = false;
    for (let d = from; d <= to; d++) {
      if (like[d] < 0.4) dipped = true;
      if (!dipped || like[d] < top * 0.92 || like[d] < like[d - 1] || like[d] < like[d + 1]) continue;
      const l = like[d - 1], c = like[d], r = like[d + 1];
      return (this.hz = rate / (d + (l - r) / (2 * (l - 2 * c + r) || 1)));
    }
    return 0;
  }

  stop() { this.on = this.wanted = false; this.hz = this.level = 0; this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close(); this.stream = this.ctx = null; }
}

export const nameOf = hz => NAMES[((Math.round(12 * Math.log2(hz / 440)) + 9) % 12 + 12) % 12];
