/**
 * The girl. A soft body has no straight edges to draw, so she is described as
 * a distance field (how far is this point from her coat, her hair, her boots)
 * and the surface is found from that once, at load.
 */

import { Pencil, MAT } from './mesh.js';
import { MANGO } from './models.js';
import { clamp, lerp } from './math.js';

const { hypot, max, min, abs, sin, cos, sqrt } = Math;

const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
function capsule(x, y, z, a, b, r0, r1) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return hypot(px - bx * t, py - by * t, pz - bz * t) - lerp(r0, r1, t);
}
const ellipsoid = (x, y, z, c, r) => {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2], k = hypot(px, py, pz);
  const q = hypot(px / r[0], py / r[1], pz / r[2]);
  return q ? (k * (k - 1)) / q : -min(...r);
};

// She faces -z, out to sea. Feet at the origin, about 1.28 m tall.
const COAT = 0x1f6f60, HAIR = 0x5a3a24, SKIN = 0xd9a583, TIGHTS = 0x2a2d3c, BOOT = 0x6a3f28, SCARF = 0xefe3c8;

function parts(x, y, z) {
  const ax = abs(x);
  let coat;
  {
    // A bell of a coat with folds that deepen toward the hem.
    const t = clamp((y - 0.38) / 0.62), a = Math.atan2(z, x);
    const r = lerp(0.255, 0.118, Math.pow(t, 0.8)) + (1 - t) * (1 - t) * 0.012 * sin(a * 9 + 1.3) + (y < 0.70 ? 0 : 0);
    const d = hypot(x, z * 1.28) - r, cap = max(0.38 - y, y - 1.0);
    coat = max(d * 0.86, cap);
    coat = smin(coat, ellipsoid(x, y, z, [0, 0.965, 0.005], [0.168, 0.075, 0.105]), 0.09);
    // Left arm hangs; right arm holds something up out of the wind.
    coat = smin(coat, capsule(x, y, z, [-0.135, 0.955, 0], [-0.215, 0.745, 0.02], 0.054, 0.048), 0.035);
    coat = smin(coat, capsule(x, y, z, [-0.215, 0.745, 0.02], [-0.205, 0.575, -0.035], 0.048, 0.046), 0.025);
    coat = smin(coat, capsule(x, y, z, [0.135, 0.955, 0], [0.245, 0.775, -0.03], 0.054, 0.048), 0.035);
    coat = smin(coat, capsule(x, y, z, [0.245, 0.775, -0.03], [0.178, 0.905, -0.165], 0.048, 0.043), 0.025);
  }
  const hands = min(capsule(x, y, z, [-0.205, 0.56, -0.04], [-0.198, 0.505, -0.055], 0.031, 0.026), capsule(x, y, z, [0.172, 0.915, -0.175], [0.157, 0.95, -0.2], 0.031, 0.028));
  const head = smin(ellipsoid(x, y, z, [0, 1.152, -0.012], [0.083, 0.102, 0.094]), capsule(x, y, z, [0, 1.0, 0.005], [0, 1.08, 0.004], 0.042, 0.042), 0.03);
  let hair = ellipsoid(x, y, z, [0, 1.172, 0.018], [0.108, 0.112, 0.112]);
  hair = smin(hair, ellipsoid(x, y, z, [0.012, 1.075, 0.052], [0.098, 0.125, 0.078]), 0.05);
  // Loose lengths, taken by the wind toward +x.
  hair = smin(hair, capsule(x, y, z, [0.05, 1.10, 0.06], [0.185, 1.045, 0.075], 0.05, 0.022), 0.05);
  hair = smin(hair, capsule(x, y, z, [0.04, 1.045, 0.07], [0.165, 0.955, 0.09], 0.05, 0.018), 0.045);
  hair = smin(hair, capsule(x, y, z, [0.04, 1.17, 0.07], [0.175, 1.135, 0.085], 0.045, 0.014), 0.04);
  hair = max(hair, -(ellipsoid(x, y, z, [0, 1.135, -0.10], [0.074, 0.088, 0.075])));
  hair += 0.0035 * sin(x * 60 + y * 34 + sin(y * 22) * 2);
  const legs = capsule(ax, y, z, [0.066, 0.12, 0], [0.074, 0.46, 0], 0.036, 0.05);
  const boots = smin(capsule(ax, y, z, [0.066, 0.045, 0.012], [0.067, 0.045, -0.085], 0.045, 0.04), capsule(ax, y, z, [0.066, 0.06, 0.008], [0.066, 0.215, 0.006], 0.048, 0.054), 0.03);
  const qx = hypot(x, (z - 0.004) * 1.05) - 0.075, scarf = hypot(qx, (y - 1.03) * 0.85) - 0.036 + 0.004 * sin(Math.atan2(z, x) * 14 + y * 60);
  return [coat, hands, head, hair, legs, max(boots, 0.002 - y), scarf];
}
const COLOURS = [COAT, SKIN, SKIN, HAIR, TIGHTS, BOOT, SCARF];
const MATS = [MAT.cloth, MAT.skin, MAT.skin, MAT.cloth, MAT.cloth, MAT.matte, MAT.cloth];
const field = (x, y, z) => { let m = 9; for (const d of parts(x, y, z)) if (d < m) m = d; return m; };

/** Naive surface nets over a grid: one vertex per crossed cell, set at the crossings' mean. */
export function girl(gl, detail = 1) {
  const P = new Pencil(16000), h = 0.0165 / detail;
  const lo = [-0.34, -0.03, -0.30], n = [Math.ceil(0.68 / h), Math.ceil(1.36 / h), Math.ceil(0.6 / h)];
  const [nx, ny, nz] = n, F = new Float32Array((nx + 1) * (ny + 1) * (nz + 1)), id = (i, j, k) => (k * (ny + 1) + j) * (nx + 1) + i;
  // Coarse pass first: skip bricks that are nowhere near her.
  const B = 6;
  F.fill(1);
  for (let k = 0; k <= nz; k += B) for (let j = 0; j <= ny; j += B) for (let i = 0; i <= nx; i += B) {
    const c = field(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h);
    if (abs(c) > B * h * 1.35 + 0.03) { if (c < 0) for (let c2 = k; c2 < k + B && c2 <= nz; c2++) for (let b = j; b < j + B && b <= ny; b++) for (let a = i; a < i + B && a <= nx; a++) F[id(a, b, c2)] = -1; continue; }
    for (let c2 = k; c2 < k + B && c2 <= nz; c2++) for (let b = j; b < j + B && b <= ny; b++) for (let a = i; a < i + B && a <= nx; a++) F[id(a, b, c2)] = field(lo[0] + a * h, lo[1] + b * h, lo[2] + c2 * h);
  }
  const cell = new Int32Array(F.length).fill(-1);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let mask = 0, sx = 0, sy = 0, sz = 0, c = 0;
    const v = [];
    for (let q = 0; q < 8; q++) { const f = F[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; v.push(f); if (f < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) {
      if (q & b) continue;
      const r = q | b;
      if ((v[q] < 0) === (v[r] < 0)) continue;
      const t = v[q] / (v[q] - v[r]);
      sx += (q & 1) + (b === 1 ? t : 0); sy += ((q >> 1) & 1) + (b === 2 ? t : 0); sz += (q >> 2) + (b === 4 ? t : 0);
      c++;
    }
    const p = [lo[0] + (i + sx / c) * h, lo[1] + (j + sy / c) * h, lo[2] + (k + sz / c) * h], e = 0.004;
    const nrm = [field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]), field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]), field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e)];
    const d = parts(...p); let w = 0;
    for (let q = 1; q < d.length; q++) if (d[q] < d[w]) w = q;
    P.colour(COLOURS[w]).material(MATS[w]);
    P.sway = w === 3 ? clamp((p[0] - 0.05) * 5.2) : w === 0 && p[1] < 0.62 ? clamp((0.62 - p[1]) * 1.6) * 0.55 : 0;
    cell[id(i, j, k)] = P.vertex(p, nrm);
  }
  P.sway = 0;
  for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
    const f = F[id(i, j, k)] < 0;
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) P.i.push(a, c, b, a, d, c); else P.i.push(a, b, c, a, c, d); };
    if (f !== F[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], !f);
    if (f !== F[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], !f);
    if (f !== F[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], !f);
  }

  // The scarf's free end: a ribbon that only the wind is holding up.
  P.colour(SCARF).material(MAT.cloth);
  const rows = [];
  for (let r = 0; r <= 22; r++) {
    const t = r / 22, a = [];
    for (let c = 0; c <= 3; c++) a.push([0.045 + t * 0.52, 1.02 - t * 0.10 + (c / 3 - 0.5) * 0.085 + 0.022 * sin(t * 9), 0.075 + t * 0.10 + 0.03 * sin(t * 7 + c * 0.4)]);
    rows.push(a);
  }
  const base = P.n;
  P.sheet(rows).sheet(rows, { flip: true });
  for (let q = base; q < P.n; q++) P.u[q * 24 + 15] = 255 * clamp((P.f[q * 6] - 0.05) * 1.9);

  // Mango ice cream.
  P.push([0.150, 0.958, -0.205], 0.4, -0.16, -0.08);
  P.colour(0xc98a4a).material(MAT.matte).lathe([[0.004, -0.075], [0.026, 0.03], [0.029, 0.034], [0.02, 0.036]], 14);
  P.colour(MANGO).material(MAT.skin).lathe([[0.03, 0.03], [0.036, 0.045], [0.037, 0.06], [0.031, 0.078], [0.018, 0.09], [0.002, 0.094]], 16);
  P.pop();
  return P.build(gl);
}
