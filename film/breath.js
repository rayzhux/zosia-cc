/**
 * breath.js — blow on the microphone, and it counts as blowing.
 *
 * Breath on a microphone is a low rumble with no pitch. Speech has peaks; breath is
 * flat and heavy at the bottom. Only a loudness number ever leaves this file, and
 * nothing is recorded or sent anywhere.
 */

/**
 * Borrow the camera or the microphone for someone who may have gone elsewhere by the time it opens.
 * Their stop() takes the wish back, and nothing opens in a tab that nobody is looking at.
 */
export async function borrow(it, what) {
  it.wanted = true;
  it.stream = await navigator.mediaDevices.getUserMedia(what);
  if (!it.wanted || document.hidden) it.stop();
  return it.wanted;
}

export class Breath {
  constructor() { this.level = 0; this.on = this.wanted = false; }

  async start() {
    if (!await borrow(this, { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })) return;
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    await C.resume().catch(() => {});
    if (!this.wanted) return;
    this.an = C.createAnalyser(); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0.3;
    C.createMediaStreamSource(this.stream).connect(this.an);
    this.bins = new Float32Array(this.an.frequencyBinCount);
    this.floor = -62; this.on = true; this.t0 = performance.now();
  }

  /** Returns 0..1: how hard someone is blowing right now. */
  read() {
    if (!this.on) return (this.level = 0);
    this.an.getFloatFrequencyData(this.bins);
    const hz = this.ctx.sampleRate / 4096, band = Array.from(this.bins.subarray(Math.ceil(50 / hz), Math.floor(420 / hz)), v => Math.max(-120, v)).sort((a, b) => a - b);
    const low = band.reduce((a, b) => a + b, 0) / band.length;
    const flat = band[Math.floor(band.length * 0.96)] - band[band.length >> 1];        // a voice stands out from its own gaps, a breath has none
    this.floor += (low - this.floor) * (low < this.floor ? 0.12 : 0.0012);
    const over = low - this.floor - 14, raw = Math.max(0, Math.min(1, over / 26)) * Math.min(1, Math.max(0, (22 - flat) / 8));
    this.level += (raw - this.level) * (raw > this.level ? 0.35 : 0.14);
    return performance.now() - this.t0 < 350 ? 0 : this.level;
  }

  stop() { this.on = this.wanted = false; this.level = 0; this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close(); this.stream = this.ctx = null; }
}
