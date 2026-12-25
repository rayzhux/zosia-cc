/**
 * breath.js — blow on the microphone, and it counts as blowing.
 *
 * Breath on a microphone is a low rumble with no pitch. Speech has peaks; breath is
 * flat and heavy at the bottom. Only a loudness number ever leaves this file, and
 * nothing is recorded or sent anywhere.
 */

export class Breath {
  constructor() { this.level = 0; this.on = false; }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await C.resume();
    this.an = C.createAnalyser(); this.an.fftSize = 1024; this.an.smoothingTimeConstant = 0.35;
    C.createMediaStreamSource(this.stream).connect(this.an);
    this.bins = new Float32Array(this.an.frequencyBinCount);
    this.floor = -62; this.on = true; this.t0 = performance.now();
  }

  /** Returns 0..1: how hard someone is blowing right now. */
  read() {
    if (!this.on) return (this.level = 0);
    this.an.getFloatFrequencyData(this.bins);
    const hz = this.ctx.sampleRate / 1024;
    let low = 0, n = 0, peak = -200, sum = 0;
    for (let i = Math.ceil(50 / hz); i < 420 / hz; i++) { const v = Math.max(-120, this.bins[i]); low += v; n++; peak = Math.max(peak, v); sum++; }
    low /= n || 1;
    const flat = peak - low;                                  // a voice stands out by 20 dB or more, a breath does not
    this.floor += (low - this.floor) * (low < this.floor ? 0.12 : 0.0012);
    const over = low - this.floor - 14, raw = Math.max(0, Math.min(1, over / 26)) * (flat > 26 ? 0.25 : 1);
    this.level += (raw - this.level) * (raw > this.level ? 0.35 : 0.14);
    return performance.now() - this.t0 < 350 ? 0 : this.level;
  }

  stop() { this.on = false; this.level = 0; this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close(); }
}
