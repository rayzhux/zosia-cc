/**
 * A pencil for solid things. Everything standing in the harbour is drawn with
 * these few strokes at load time; there are no model files to download.
 *
 * Vertex: position (3 × f32), normal (3 × i8) + sway, colour (3 × u8) + glow,
 * material (u8) + three parameters. 24 bytes.
 */

import { vertexArray } from './gl.js';
import { v3, m4, TAU } from './math.js';

export const MAT = {
  matte: 0, brick: 1, tile: 2, hull: 3, container: 4, wood: 5, stone: 6, lamp: 7, cloth: 8, metal: 9, glass: 10, letter: 11, skin: 12, plaster: 13, copper: 14, name: 15,
};

const hex = (c) => (Array.isArray(c) ? c : [(c >> 16) & 255, (c >> 8) & 255, c & 255]);

export class Pencil {
  constructor(capacity = 4096) {
    this.n = 0;
    this.i = [];
    this.#grow(capacity);
    this.m = m4.identity();
    this.stack = [];
    this.colour(0x888888).material(MAT.matte);
    this.glow = 0;
    this.sway = 0;
    this.p = [0, 0, 0];
  }

  #grow(cap) {
    const buf = new ArrayBuffer(cap * 24);
    const f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    if (this.buf) u.set(this.u.subarray(0, this.n * 24));
    Object.assign(this, { cap, buf, f, b, u });
  }

  colour(c, glow = 0) { this.c = hex(c); this.glow = glow; return this; }
  material(id, a = 0, b = 0, c = 0) { this.mat = id; this.p = [a, b, c]; return this; }

  push(pos, yaw = 0, pitch = 0, roll = 0, scale = 1) {
    this.stack.push(this.m);
    this.m = m4.mul(this.m, m4.trs(pos, yaw, pitch, roll, scale));
    return this;
  }
  pop() { this.m = this.stack.pop(); return this; }

  vertex(p, n) {
    if (this.n >= this.cap) this.#grow(this.cap * 2);
    const { m, n: k } = this, o = k * 6, q = k * 24;
    this.f[o] = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    this.f[o + 1] = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    this.f[o + 2] = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
    let x = m[0] * n[0] + m[4] * n[1] + m[8] * n[2], y = m[1] * n[0] + m[5] * n[1] + m[9] * n[2], z = m[2] * n[0] + m[6] * n[1] + m[10] * n[2];
    const l = 127 / (Math.hypot(x, y, z) || 1);
    this.b[q + 12] = Math.round(x * l);
    this.b[q + 13] = Math.round(y * l);
    this.b[q + 14] = Math.round(z * l);
    this.u[q + 15] = Math.min(255, this.sway * 255);
    this.u[q + 16] = this.c[0]; this.u[q + 17] = this.c[1]; this.u[q + 18] = this.c[2];
    this.u[q + 19] = Math.min(255, this.glow * 255);
    this.u[q + 20] = this.mat;
    this.u[q + 21] = this.p[0] * 255; this.u[q + 22] = this.p[1] * 255; this.u[q + 23] = this.p[2] * 255;
    return this.n++;
  }

  tri(a, b, c) { this.i.push(a, b, c); return this; }

  /** Flat polygon through points in order, facing the way they wind. */
  face(pts, normal) {
    const n = normal || v3.norm(v3.cross(v3.sub(pts[1], pts[0]), v3.sub(pts[2], pts[0])));
    const s = this.n;
    for (const p of pts) this.vertex(p, n);
    for (let k = 1; k < pts.length - 1; k++) this.i.push(s, s + k, s + k + 1);
    return this;
  }

  /** Box from its centre, with a size. `skip` leaves out faces: 'b' bottom, 't' top. */
  box([x, y, z], [w, h, d], skip = '') {
    const a = x - w / 2, b = x + w / 2, c = y - h / 2, e = y + h / 2, f = z - d / 2, g = z + d / 2;
    this.face([[a, c, g], [b, c, g], [b, e, g], [a, e, g]], [0, 0, 1]);
    this.face([[b, c, f], [a, c, f], [a, e, f], [b, e, f]], [0, 0, -1]);
    this.face([[b, c, g], [b, c, f], [b, e, f], [b, e, g]], [1, 0, 0]);
    this.face([[a, c, f], [a, c, g], [a, e, g], [a, e, f]], [-1, 0, 0]);
    if (!skip.includes('t')) this.face([[a, e, g], [b, e, g], [b, e, f], [a, e, f]], [0, 1, 0]);
    if (!skip.includes('b')) this.face([[a, c, f], [b, c, f], [b, c, g], [a, c, g]], [0, -1, 0]);
    return this;
  }

  /** A square bar between two points. */
  bar(p, q, t = 0.2, t2 = t) {
    const d = v3.sub(q, p), l = v3.len(d);
    if (l < 1e-4) return this;
    const z = v3.mul(d, 1 / l), up = Math.abs(z[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0];
    const x = v3.norm(v3.cross(up, z)), y = v3.cross(z, x);
    const at = (o, u, v) => v3.add(o, v3.add(v3.mul(x, u * t / 2), v3.mul(y, v * t2 / 2)));
    const A = [at(p, -1, -1), at(p, 1, -1), at(p, 1, 1), at(p, -1, 1)], B = [at(q, -1, -1), at(q, 1, -1), at(q, 1, 1), at(q, -1, 1)];
    for (let k = 0; k < 4; k++) this.face([A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]].reverse());
    this.face(B); this.face(A.slice().reverse());
    return this;
  }

  /** Lattice box girder between two points: four chords, bracing on each side. */
  truss(p, q, w, h, bays, t = 0.18, up = [0, 1, 0]) {
    const d = v3.sub(q, p), z = v3.norm(d);
    if (Math.abs(v3.dot(z, up)) > 0.98) up = [1, 0, 0];
    const x = v3.norm(v3.cross(up, z)), y = v3.cross(z, x);
    const [w0, w1] = Array.isArray(w) ? w : [w, w], [h0, h1] = Array.isArray(h) ? h : [h, h];
    const at = (s, u, v) => {
      const o = v3.add(p, v3.mul(d, s));
      return v3.add(o, v3.add(v3.mul(x, u * (w0 + (w1 - w0) * s) / 2), v3.mul(y, v * (h0 + (h1 - h0) * s) / 2)));
    };
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [u, v] of C) this.bar(at(0, u, v), at(1, u, v), t * 1.4);
    for (let b = 0; b < bays; b++) {
      const s0 = b / bays, s1 = (b + 1) / bays;
      for (let k = 0; k < 4; k++) {
        const a = C[k], c = C[(k + 1) % 4];
        if (b % 2) this.bar(at(s0, ...a), at(s1, ...c), t * 0.8);
        else this.bar(at(s0, ...c), at(s1, ...a), t * 0.8);
        this.bar(at(s1, ...a), at(s1, ...c), t * 0.8);
      }
    }
    return this;
  }

  /** Surface of revolution about y: profile is [[radius, height], ...]. */
  lathe(profile, sides = 16, { smooth = true, cap = true, arc = TAU, start = 0 } = {}) {
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const sl = Math.hypot(y1 - y0, r1 - r0) || 1, ny = (r0 - r1) / sl, nr = (y1 - y0) / sl;
      if (smooth) {
        const s = this.n;
        for (let j = 0; j <= sides; j++) {
          const a = start + (j / sides) * arc, c = Math.cos(a), q = Math.sin(a);
          this.vertex([c * r0, y0, q * r0], [c * nr, ny, q * nr]);
          this.vertex([c * r1, y1, q * r1], [c * nr, ny, q * nr]);
        }
        for (let j = 0; j < sides; j++) {
          const a = s + j * 2;
          this.i.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        }
      } else {
        for (let j = 0; j < sides; j++) {
          const a = start + (j / sides) * arc, b = start + ((j + 1) / sides) * arc;
          const P = (r, y, t) => [Math.cos(t) * r, y, Math.sin(t) * r];
          const m = (a + b) / 2;
          this.face([P(r0, y0, a), P(r1, y1, a), P(r1, y1, b), P(r0, y0, b)], [Math.cos(m) * nr, ny, Math.sin(m) * nr]);
        }
      }
    }
    const [rt, yt] = profile[profile.length - 1];
    if (cap && rt > 0.001) {
      const pts = [];
      for (let j = sides - 1; j >= 0; j--) pts.push([Math.cos(start + (j / sides) * arc) * rt, yt, Math.sin(start + (j / sides) * arc) * rt]);
      this.face(pts, [0, 1, 0]);
    }
    return this;
  }

  /** Polygon in the xy plane pushed through z. Points run anticlockwise. */
  extrude(poly, z0, z1, { front = true, back = true } = {}) {
    const tris = triangulate(poly);
    for (const [z, n, on] of [[z1, 1, front], [z0, -1, back]]) {
      if (!on) continue;
      const s = this.n;
      for (const [x, y] of poly) this.vertex([x, y, z], [0, 0, n]);
      for (let k = 0; k < tris.length; k += 3) {
        if (n > 0) this.i.push(s + tris[k], s + tris[k + 1], s + tris[k + 2]);
        else this.i.push(s + tris[k], s + tris[k + 2], s + tris[k + 1]);
      }
    }
    for (let k = 0; k < poly.length; k++) {
      const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length];
      this.face([[x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1]], v3.norm([y1 - y0, x0 - x1, 0]));
    }
    return this;
  }

  /** Grid of points [rows][cols] as a smooth sheet. */
  sheet(rows, { flip = false, closed = false } = {}) {
    const R = rows.length, C = rows[0].length, s = this.n;
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const l = rows[r][closed ? (c + C - 2) % (C - 1) : Math.max(0, c - 1)], q = rows[r][closed ? (c + 1) % (C - 1) : Math.min(C - 1, c + 1)];
        const u = rows[Math.max(0, r - 1)][c], d = rows[Math.min(R - 1, r + 1)][c];
        let n = v3.cross(v3.sub(q, l), v3.sub(d, u));
        if (flip) n = v3.mul(n, -1);
        this.vertex(rows[r][c], v3.len(n) < 1e-9 ? [0, 1, 0] : n);
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let c = 0; c < C - 1; c++) {
        const a = s + r * C + c, b = a + C;
        if (flip) this.i.push(a, b, a + 1, a + 1, b, b + 1);
        else this.i.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return this;
  }

  build(gl) {
    const data = new Uint8Array(this.buf, 0, this.n * 24);
    const index = this.n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i);
    const vao = vertexArray(gl, [{
      data, stride: 24,
      views: [
        { loc: 0, size: 3 },
        { loc: 1, size: 3, type: gl.BYTE, norm: true, offset: 12 },
        { loc: 2, size: 1, type: gl.UNSIGNED_BYTE, norm: true, offset: 15 },
        { loc: 3, size: 4, type: gl.UNSIGNED_BYTE, norm: true, offset: 16 },
        { loc: 4, size: 4, type: gl.UNSIGNED_BYTE, offset: 20 },
      ],
    }], index);
    const f = this.f;
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let k = 0; k < this.n; k++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], f[k * 6 + c]); hi[c] = Math.max(hi[c], f[k * 6 + c]); }
    return { vao, count: index.length, type: this.n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, lo, hi, vertices: this.n };
  }
}

/** Ear clipping. Fine for the few dozen points a gable or a letter needs. */
export function triangulate(poly) {
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let idx = poly.map((_, i) => i), sum = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; sum += a[0] * b[1] - b[0] * a[1]; }
  if (sum < 0) idx.reverse();
  const out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 20000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (area(a, b, c) <= 1e-12) continue;
      let ok = true;
      for (const k of idx) {
        if (k === ia || k === ib || k === ic) continue;
        const p = poly[k];
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === c[0] && p[1] === c[1]) || (p[0] === b[0] && p[1] === b[1])) continue;
        if (area(a, b, p) >= 0 && area(b, c, p) >= 0 && area(c, a, p) >= 0) { ok = false; break; }
      }
      if (!ok) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) idx.splice(0, 1);
  }
  if (idx.length === 3) out.push(...idx);
  return out;
}

/** Joins holes to their outer ring with a bridge, so one triangulator serves both. */
export function bridge(outer, holes) {
  let ring = outer.slice();
  const right = (h) => h.reduce((m, p, i) => (p[0] > h[m][0] ? i : m), 0);
  for (const h of holes.slice().sort((a, b) => b[right(b)][0] - a[right(a)][0])) {
    const hi = right(h), p = h[hi];
    let best = -1, bd = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const q = ring[i];
      if (q[0] < p[0]) continue;
      const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
      if (d < bd && !ring.some((a, j) => crosses(p, q, a, ring[(j + 1) % ring.length])) && !h.some((a, j) => crosses(p, q, a, h[(j + 1) % h.length]))) { bd = d; best = i; }
    }
    if (best < 0) best = 0;
    ring = [...ring.slice(0, best + 1), ...h.slice(hi), ...h.slice(0, hi + 1), ...ring.slice(best)];
  }
  return ring;
}
function crosses(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) return false;
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
