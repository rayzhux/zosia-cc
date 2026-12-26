/**
 * bubble.js — the big one. Where it is, how it shakes, how it is blown, how it goes.
 *
 * Shape is a sum of Legendre modes about four axes. The modes ring at the ratios a real
 * free bubble does (Rayleigh and Lamb: w² ~ l(l-1)(l+1)(l+2)/(2l+1)), so a poke
 * wobbles like soap and not like jelly.
 */

const RATIO = [2.19, 4.14, 6.32], DAMP = [0.95, 1.7, 2.8];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const REST = 6;                        // cm across, before anyone blows

export class Bubble {
  constructor() {
    this.x = 0; this.y = 0; this.r = 0.001; this.vx = 0; this.vy = 0;
    this.amp = new Float32Array(12); this.vel = new Float32Array(12);
    this.axes = new Float32Array([0, 1, 0, 1, 0, 0, 0, 0, 1, 0.577, 0.577, 0.577]);
    this.bumps = Array.from({ length: 5 }, () => ({ x: 0, y: 0, z: 1, a: 0, w: 20, t: 9 }));
    this.phase = 'rest'; this.t = 0;          // rest, blowing, loose, burst, gone, forming
    this.cm = REST; this.air = 0; this.level = 0; this.size = 1;
    this.hole = [0, 0, 1, 0]; this.seed = 0; this.brittle = false;
    this.dx = 0; this.dy = 0;                 // how far it has drifted off since it was let go
    this.still = false;                       // reduced motion
    this.onburst = this.onloose = this.onform = () => {};
  }

  get there() { return this.phase !== 'gone'; }
  get busy() { return this.phase !== 'rest'; }
  /** Film thickness in nm for its size. New liquid keeps arriving, so it thins slower than the area grows. */
  get nm() { return 900 * (REST / this.cm) ** 1.2; }

  blow(level) {
    if (this.phase !== 'rest' && this.phase !== 'blowing') return false;
    if (this.phase === 'rest') { this.phase = 'blowing'; this.air = 0; this.t = 0; }
    this.level = level;
    return true;
  }

  /** Stop blowing. It comes off the ring and floats away. */
  letGo() {
    if (this.phase !== 'blowing') return;
    this.phase = 'loose'; this.t = 0; this.level = 0;
    this.shake(0, -1, 0.3, 0.9);
    this.onloose(this.cm);
  }

  burst(nx = -0.35, ny = 0.4) {
    if (this.phase === 'burst' || this.phase === 'gone') return;
    const z = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)), m = Math.hypot(nx, ny, z);
    this.hole = [nx / m, ny / m, z / m, 0.0001];
    this.seed = Math.random() * 20;
    this.phase = 'burst'; this.t = 0; this.level = 0;
    this.drops = { x: this.x, y: this.y, r: this.r, dir: this.hole.slice(0, 3), t: 0, speed: this.speed(), seed: Math.random() * 90, hx: this.x, hy: this.y, gather: 0 };
    this.onburst(this.cm);
  }

  /** Slowed right down: the real thing takes two milliseconds. A crack in ice is faster still. */
  speed() { return (this.brittle ? 11 : 6.4) / Math.sqrt(Math.max(0.6, this.size)); }

  form() { this.brittle = false; this.phase = 'forming'; this.t = 0; this.cm = REST; this.dx = this.dy = 0; this.hole[3] = 0; this.amp.fill(0); this.vel.fill(0); this.onform(); }

  /** Hit it from a direction; it rings. */
  shake(x, y, z, k) {
    if (this.still) return;
    const m = Math.hypot(x, y, z) || 1;
    const e = a => [0, 1, 2].reduce((s, l) => s + Math.abs(this.amp[a * 3 + l]) + Math.abs(this.vel[a * 3 + l]) * 0.1, 0);
    const a = e(2) < e(3) ? 2 : 3;
    if (e(a) > 0.02) { this.vel[a * 3] -= k; return; }
    this.axes.set([x / m, y / m, z / m], a * 3);
    this.vel[a * 3] -= k; this.vel[a * 3 + 1] -= k * 0.7; this.vel[a * 3 + 2] -= k * 0.5;
  }

  /** Something small joined it at this direction. */
  join(x, y, z, a, w) {
    if (this.still) return;
    const slot = this.bumps.reduce((m, b) => (b.a * Math.exp(-b.t * 5) < m.a * Math.exp(-m.t * 5) ? b : m));
    const m = Math.hypot(x, y, z) || 1;
    Object.assign(slot, { x: x / m, y: y / m, z: z / m, a, w, t: 0 });
  }

  step(dt, tx, ty, tr, stiff = 9) {
    this.t += dt;
    const was = this.phase;
    if (was === 'blowing') {
      this.air += dt * this.level;
      this.cm = REST + 13 * (1 - Math.exp(-this.air / 1.2)) + 3.4 * this.air;
      const thin = Math.max(0, (120 - this.nm) / 120);
      if (Math.random() < thin * thin * 1.1 * dt) this.burst(Math.random() * 1.2 - 0.6, 0.25 + Math.random() * 0.5);
    } else if (was === 'loose') {
      this.dy += dt * Math.min(0.72, 0.05 + this.t * 0.26);
      this.dx += dt * Math.sin(this.t * 1.7) * 0.05;
      if (this.y - this.r > 0.56 || this.t > 7) { this.phase = 'gone'; this.t = 0; }
    } else if (was === 'burst') {
      this.hole[3] = 0.02 + this.speed() * this.t;
      if (this.hole[3] > Math.PI + 0.15) { this.phase = 'gone'; this.t = 0; }
    } else if (was === 'gone') {
      if (this.t > 0.7) this.form();
    } else if (was === 'forming' && this.t > 1.7) { this.phase = 'rest'; this.t = 0; }
    if (this.drops) {                                                  // what is left drifts, then goes into the next one
      this.drops.t += dt;
      if (this.phase === 'forming') { this.drops.gather = clamp(this.t / 0.75); this.drops.hx = tx; this.drops.hy = ty; }
      if (this.drops.t > 3.6 || this.drops.gather >= 1) this.drops = null;
    }

    // size: blown, or springing up off the ring
    const goal = (this.cm / REST) ** 0.62;
    const f = Math.max(0, this.t);                                      // it may be told to wait: t starts below zero
    if (this.phase === 'forming') this.size = this.still ? 1 : Math.max(0.02, 1 - Math.exp(-3.4 * f) * Math.cos(6.6 * f));
    else this.size += (goal - this.size) * (1 - Math.exp(-dt * 7));

    if (this.still) { this.x = tx + this.dx; this.y = ty + this.dy; this.r = tr * this.size; this.vx = this.vy = 0; return; }
    const X = tx + this.dx, Y = ty + this.dy;
    const px = this.x, py = this.y, k = 1 - Math.exp(-dt * stiff);
    this.x += (X - this.x) * k; this.y += (Y - this.y) * k;
    this.r = Math.exp(Math.log(Math.max(this.r, 1e-4)) + (Math.log(Math.max(tr * this.size, 1e-4)) - Math.log(Math.max(this.r, 1e-4))) * (1 - Math.exp(-dt * (this.phase === 'forming' ? 60 : stiff * 1.4))));
    const vx = dt ? (this.x - px) / dt : 0, vy = dt ? (this.y - py) / dt : 0;
    this.vx += (vx - this.vx) * 0.3; this.vy += (vy - this.vy) * 0.3;

    // ringing
    const base = 3.1 * clamp((0.34 / Math.max(this.r, 0.05)) ** 0.75, 0.55, 2);
    const push = [this.vy, this.vx, 0, 0];
    for (let a = 0; a < 4; a++) for (let l = 0; l < 3; l++) {
      const i = a * 3 + l, w = base * RATIO[l], v = push[a];
      const lean = l === 0 ? -Math.min(0.10, v * v * 0.30) : l === 1 ? -Math.sign(v) * Math.min(0.03, v * v * 0.08) : 0;
      this.vel[i] += (-(w * w) * (this.amp[i] - lean) - 2 * DAMP[l] * this.vel[i]) * dt + (Math.random() - 0.5) * Math.sqrt(dt) * [0.030, 0.034, 0.030][l];
      this.amp[i] = clamp(this.amp[i] + this.vel[i] * dt, -0.22, 0.22);
    }
    for (const b of this.bumps) b.t += dt;
  }

  /** Copy the shape into the renderer's state. */
  write(s) {
    s.axes = this.axes; s.modes = this.amp;
    s.dents = 0;                                                        // most of the time there are none
    for (const b of this.bumps) {
      const a = b.a * Math.exp(-b.t * 5.5) * Math.max(0, Math.cos(b.t * 9)), i = s.dents;
      if (Math.abs(a) < 1e-3) continue;
      s.bumps[i * 4] = b.x; s.bumps[i * 4 + 1] = b.y; s.bumps[i * 4 + 2] = b.z; s.bumps[i * 4 + 3] = a; s.bumpW[i] = b.w; s.dents++;
    }
    s.hole = this.hole; s.brittle = +this.brittle; s.holeSeed = this.seed; s.holeRim = clamp(this.hole[3] / 2.4);
    s.drops = this.drops;
    const r = Math.max(this.r, 0.002);
    const D = Math.sqrt((s.focal / r) ** 2 + 1);
    s.camP = [0, 0, D]; s.shift = [-this.x, -this.y];
  }

  /** The point of the film under a point of the screen, as a normal, or null. */
  under(px, py, focal = 1.9) {
    const r = Math.max(this.r, 0.002), D = Math.sqrt((focal / r) ** 2 + 1);
    const ox = px - this.x, oy = py - this.y, m = Math.hypot(ox, oy, focal);
    const dx = ox / m, dy = oy / m, dz = -focal / m, b = D * dz, h = b * b - (D * D - 1);
    if (h <= 0) return null;
    const t = -b - Math.sqrt(h);
    return [dx * t, dy * t, D + dz * t];
  }
}

/** Disc coordinates (0..1) of a normal, matching FILM_UV in sim.js. */
export const discOf = n => { const k = 0.455 / Math.sqrt(1 + Math.max(0, n[2])); return [0.5 + n[0] * k, 0.5 + n[1] * k]; };
