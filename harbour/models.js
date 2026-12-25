/**
 * Everything that stands or floats in Gdańsk, drawn in code.
 * Metres, y up. Ships are built with the bow toward -z and starboard at +x.
 */

import { Pencil, MAT, bridge } from './mesh.js';
import { GLYPHS } from './glyphs.js';
import { rng, lerp, clamp, smooth, v3, TAU } from './math.js';

const { PI, sin, cos, abs, max, min, pow, hypot } = Math;
export const MANGO = 0xffa22b;
const LIT = [0xffc074, 0xffb25e, 0xffd193, 0xffa94f, 0xffdcab];

/* ---------------------------------------------------------------- letters */

const pairs = (flat) => { const o = []; for (let i = 0; i < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; };
const winding = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

/** Move a contour inward along its own corners. Solid lies to the left. */
function inset(p, d) {
  return p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
    const n = (u, v) => { const l = hypot(v[0] - u[0], v[1] - u[1]) || 1; return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l]; };
    const n0 = n(a, b), n1 = n(b, c), m = [n0[0] + n1[0], n0[1] + n1[1]], k = max(0.5, (1 + n0[0] * n1[0] + n0[1] * n1[1]));
    return [b[0] + (m[0] / k) * d, b[1] + (m[1] / k) * d];
  });
}

/** Contours of one letter: solids wind anticlockwise, holes clockwise. */
export function outline(ch) {
  const all = GLYPHS[ch].c.map(pairs);
  const big = all.reduce((m, c) => (abs(winding(c)) > abs(winding(m)) ? c : m));
  const sign = Math.sign(winding(big));
  const solids = [], holes = [];
  for (const c of all) (Math.sign(winding(c)) === sign ? solids : holes).push(c);
  if (sign < 0) { solids.forEach((c) => c.reverse()); holes.forEach((c) => c.reverse()); }
  return { solids, holes };
}

/** A word cut from solid stuff, cap height in metres, centred on x, feet at y = 0. */
export function word(gl, text, cap, depth, colour = 0xf6efe0, glow = 0) {
  const P = new Pencil(8192), k = cap / 700, bevel = 0.012 * cap;
  let x = 0;
  const width = [...text].reduce((s, c) => s + GLYPHS[c].w, 0) * k;
  P.material(MAT.letter);
  const places = {};
  for (const ch of text) {
    const { solids, holes } = outline(ch), ox = x * k - width / 2;
    const put = (c) => c.map(([a, b]) => [a * k + ox, b * k]);
    places[ch] = [ox, ox + GLYPHS[ch].w * k];
    for (const s of solids) {
      const inside = holes.filter(() => solids.length === 1 || s.length > 10);
      const O = put(s), H = inside.map(put), Oi = inset(O, bevel), Hi = H.map((h) => inset(h, bevel));
      const face = H.length ? bridge(Oi, Hi) : Oi;
      P.colour(colour, glow);
      P.extrude(face, depth / 2, depth / 2, { back: false });
      P.extrude(face, -depth / 2, -depth / 2, { front: false });
      P.colour(colour, 0);
      for (const [a, b] of [[O, Oi], ...H.map((h, i) => [h, Hi[i]])]) {
        for (let i = 0; i < a.length; i++) {
          const j = (i + 1) % a.length, z = depth / 2, y = z - bevel;
          P.face([[...a[i], y], [...a[j], y], [...b[j], z], [...b[i], z]]);
          P.face([[...b[i], -z], [...b[j], -z], [...a[j], -y], [...a[i], -y]]);
          P.face([[...a[j], y], [...a[i], y], [...a[i], -y], [...a[j], -y]]);
        }
      }
    }
    x += GLYPHS[ch].w;
  }
  return { ...P.build(gl), width, places };
}

/** n points scattered evenly inside a word, as [x, y] in cap heights, centred. */
export function scatter(text, n, seed = 7) {
  const R = rng(seed), k = 1 / 700, out = new Float32Array(n * 2);
  const W = [...text].reduce((s, c) => s + GLYPHS[c].w, 0);
  // Rasterise once; picking from filled pixels is far cheaper than testing outlines.
  const S = 0.36, cw = Math.ceil(W * S), chh = Math.ceil(760 * S), cells = [];
  let x = 0;
  for (const ch of text) {
    const cs = GLYPHS[ch].c.map(pairs), x0 = Math.floor(x * S), x1 = Math.ceil((x + GLYPHS[ch].w) * S);
    for (let r = 0; r < chh; r++) {
      const y = (r + 0.5) / S - 30, hits = [];
      for (const c of cs) for (let i = 0; i < c.length; i++) {
        const a = c[i], b = c[(i + 1) % c.length];
        if (a[1] > y !== b[1] > y) hits.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      hits.sort((a, b) => a - b);
      for (let px = x0; px < min(x1, cw); px++) {
        const u = (px + 0.5) / S - x; let inside = false;
        for (const h of hits) if (h < u) inside = !inside;
        if (inside) cells.push(px, r);
      }
    }
    x += GLYPHS[ch].w;
  }
  const m = cells.length / 2;
  for (let i = 0; i < n; i++) {
    const j = Math.floor(R() * m) * 2;
    out[i * 2] = ((cells[j] + R()) / S - W / 2) * k;
    out[i * 2 + 1] = ((cells[j + 1] + R()) / S - 30) * k;
  }
  return out;
}

/* ------------------------------------------------------------------- town */

/** One merchant's house: front on the xy plane facing +z, w wide, d deep. */
function house(P, R, w, d, floors, paint) {
  const fh = R.range(2.9, 3.4), base = 3.6, H = base + fh * floors, kind = Math.floor(R() * 4), top = R.range(0.62, 0.95) * w;
  const a = w / 2, g = [];
  if (kind === 0) g.push([a, H], [0, H + top], [-a, H]); // plain
  else if (kind === 1) { // stepped
    const n = 5;
    for (let i = 0; i < n; i++) g.push([a - (a * i) / n * 0.92, H + (top * i) / n], [a - (a * i) / n * 0.92, H + (top * (i + 1)) / n]);
    for (let i = n - 1; i >= 0; i--) g.push([-a + (a * i) / n * 0.92, H + (top * (i + 1)) / n], [-a + (a * i) / n * 0.92, H + (top * i) / n]);
  } else if (kind === 2) { // bell
    for (let i = 0; i <= 10; i++) { const t = i / 10; g.push([a * (1 - smooth(0, 1, t) * 0.72) * (1 - 0.12 * sin(t * PI)), H + top * t]); }
    g.push([a * 0.2, H + top * 1.12], [0, H + top * 1.28], [-a * 0.2, H + top * 1.12]);
    for (let i = 10; i >= 0; i--) { const t = i / 10; g.push([-a * (1 - smooth(0, 1, t) * 0.72) * (1 - 0.12 * sin(t * PI)), H + top * t]); }
  } else { // shouldered, with a pediment
    g.push([a, H], [a * 0.98, H + top * 0.12], [a * 0.62, H + top * 0.2], [a * 0.56, H + top * 0.8], [a * 0.66, H + top * 0.82], [0, H + top * 1.18]);
    g.push([-a * 0.66, H + top * 0.82], [-a * 0.56, H + top * 0.8], [-a * 0.62, H + top * 0.2], [-a * 0.98, H + top * 0.12], [-a, H]);
  }
  P.colour(paint).material(R() < 0.3 ? MAT.brick : MAT.plaster);
  P.extrude([[-a, 0], [a, 0], ...g], -0.45, 0, { back: false });
  P.colour(paint).material(MAT.plaster);
  P.box([0, H / 2, -d / 2 - 0.2], [w, H, d - 0.4], 'tb');
  // Roof runs back from the gable.
  P.colour(R.pick([0x8a3d26, 0x7a3322, 0x93482c, 0x6b3426])).material(MAT.tile);
  const rh = top * 0.86;
  P.face([[-a - 0.2, H, -0.3], [0, H + rh, -0.3], [0, H + rh, -d], [-a - 0.2, H, -d]].reverse());
  P.face([[a + 0.2, H, -d], [0, H + rh, -d], [0, H + rh, -0.3], [a + 0.2, H, -0.3]].reverse());
  if (R() < 0.7) P.colour(0x5c3a2c).material(MAT.brick).box([R.range(-0.25, 0.25) * w, H + rh * 0.9 + 0.8, -d * R.range(0.3, 0.7)], [0.7, 2.2, 0.9]);
  // Windows, each its own evening.
  const cols = w > 7.4 ? 3 : 2, ww = R.range(0.95, 1.2), wh = fh * 0.55;
  const pane = (x, y, pw, ph, lit) => {
    P.material(MAT.plaster).colour(0xd9d2c2).box([x, y, 0.03], [pw + 0.26, ph + 0.26, 0.08], 'b');
    if (lit) P.material(MAT.plaster).colour(R.pick(LIT), R.range(0.10, 0.42)); else P.material(MAT.glass).colour(0x27303a);
    P.face([[x - pw / 2, y - ph / 2, 0.085], [x + pw / 2, y - ph / 2, 0.085], [x + pw / 2, y + ph / 2, 0.085], [x - pw / 2, y + ph / 2, 0.085]]);
    P.material(MAT.plaster).colour(0xcfc7b6).box([x, y, 0.1], [0.07, ph, 0.04], 'tb').box([x, y + ph * 0.16, 0.1], [pw, 0.07, 0.04]);
  };
  for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) pane(((c + 0.5) / cols - 0.5) * w * 0.86, base + fh * (f + 0.48), ww, wh, R() < 0.38);
  if (kind !== 1) pane(0, H + top * 0.36, ww * 0.8, wh * 0.7, R() < 0.3);
  // Street floor: shops and doors keep their lights on.
  const lit = R() < 0.72;
  P.material(MAT.wood, 0, 0).colour(0x3a2a20).box([0, base * 0.46, 0.05], [w * 0.88, base * 0.82, 0.12], 'b');
  for (let c = 0; c < cols; c++) {
    const x = ((c + 0.5) / cols - 0.5) * w * 0.84;
    if (lit) P.material(MAT.plaster).colour(R.pick(LIT), R.range(0.3, 0.6)); else P.material(MAT.glass).colour(0x222a33);
    P.face([[x - w * 0.11, 0.5, 0.13], [x + w * 0.11, 0.5, 0.13], [x + w * 0.11, 2.8, 0.13], [x - w * 0.11, 2.8, 0.13]]);
  }
  P.material(MAT.plaster).colour(0xc9bfa9).box([0, base, 0.1], [w * 0.98, 0.28, 0.3], 'b');
}

/** The medieval port crane: two brick towers and a timber house leaning over the river. */
function zuraw(P) {
  const brick = 0x7d3b2a, timber = 0x33221a;
  P.colour(brick).material(MAT.brick);
  for (const s of [-1, 1]) {
    P.push([s * 6.6, 0, -2.5]);
    P.lathe([[4.6, 0], [4.5, 6], [4.4, 14.5], [4.8, 15.2], [4.8, 15.8]], 20);
    P.colour(0x6b3426).material(MAT.tile).lathe([[5.2, 15.8], [0.05, 23.5]], 20, { cap: false });
    P.colour(brick).material(MAT.brick);
    for (let k = 0; k < 5; k++) {
      const a = PI / 2 + s * (k - 2) * 0.42 - s * 0.2;
      P.push([cos(a) * 4.47, 5 + (k % 2) * 4.2, sin(a) * 4.47], PI / 2 - a);
      P.colour(LIT[k % 5], k % 3 ? 0 : 0.3).material(k % 3 ? MAT.glass : MAT.plaster).box([0, 0, 0], [0.7, 1.3, 0.12]);
      P.colour(brick).material(MAT.brick).pop();
    }
    P.pop();
  }
  P.box([0, 7, -5], [9, 14, 7], 'b');
  P.colour(timber).material(MAT.wood);
  P.box([0, 13.2, -1.2], [8.2, 10.4, 10.4]);          // lower timber house
  P.box([0, 21.2, 0.9], [8.6, 7.4, 13.4]);            // upper house, further out
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) P.bar([s * 3.7, 8.2 + k, 3.2], [s * 3.7, 17.2 - k * 0.6, 7.3], 0.4);
    P.bar([s * 2.2, 8.2, 3.6], [s * 2.2, 17.4, 7.2], 0.35);
  }
  P.colour(0x5f2f22).material(MAT.tile);
  const y = 24.9, r = 32.2, z0 = -6.4, z1 = 8.2;
  P.face([[-5, y, z1], [0, r, z1 - 1.8], [0, r, z0], [-5, y, z0]].reverse());
  P.face([[5, y, z0], [0, r, z0], [0, r, z1 - 1.8], [5, y, z1]].reverse());
  P.colour(timber).material(MAT.wood).face([[-5, y, z1], [5, y, z1], [0, r, z1 - 1.8]]);
  P.face([[5, y, z0], [-5, y, z0], [0, r, z0]]);
  for (let k = -1; k <= 1; k++) P.colour(LIT[1], k ? 0.12 : 0.34).material(MAT.plaster).box([k * 2.4, 21.6, 7.62], [0.9, 1.3, 0.06]);
  P.colour(0x1b1613).material(MAT.metal);
  P.bar([0, 17.6, 6.6], [0, 5.4, 6.6], 0.09);
  P.colour(0x4a3426).material(MAT.wood).lathe([[0, 0]], 3);
  P.push([0, 4.1, 6.6]).lathe([[0.55, 0], [0.72, 0.65], [0.55, 1.3]], 12).pop();
}

/** St Mary's: a brick mountain with a flat-topped tower. */
function stMary(P) {
  P.colour(0x74402f).material(MAT.brick);
  P.box([0, 16, 0], [42, 32, 92], 'b');
  for (const s of [-1, 0, 1]) {
    const x = s * 14;
    P.colour(0x74402f).material(MAT.brick);
    P.face([[x - 7, 32, 46], [x + 7, 32, 46], [x, 45, 46]]);
    P.face([[x + 7, 32, -46], [x - 7, 32, -46], [x, 45, -46]]);
    P.colour(0x6e3527).material(MAT.tile);
    P.face([[x - 7, 32, 46], [x, 45, 46], [x, 45, -46], [x - 7, 32, -46]]);
    P.face([[x + 7, 32, -46], [x, 45, -46], [x, 45, 46], [x + 7, 32, 46]]);
  }
  P.colour(0x74402f).material(MAT.brick);
  for (const [x, z] of [[-21, 46], [21, 46], [-21, -46], [21, -46], [-7, 46], [7, 46]]) P.push([x, 0, z]).lathe([[1.7, 0], [1.6, 41]], 8, { smooth: false }).colour(0x4f6b5d).material(MAT.copper).lathe([[1.9, 41], [0.05, 52]], 8, { smooth: false }).colour(0x74402f).material(MAT.brick).pop();
  P.box([0, 38, 54], [22, 76, 20], 'b');
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { P.colour(0x1e1512).material(MAT.matte).box([s * 5, 12 + k * 11, 64.05], [2.6, 7.2, 0.2]); P.box([11.05, 12 + k * 11, 54 + s * 4.6], [0.2, 7.2, 2.6]); }
  P.colour(0x6e3527).material(MAT.tile);
  for (const s of [-1, 1]) { const x = s * 5.5; P.face([[x - 5.5, 76, 64], [x + 5.5, 76, 64], [x, 83, 64]]); P.face([[x - 5.5, 76, 64], [x, 83, 64], [x, 83, 44], [x - 5.5, 76, 44]]); P.face([[x + 5.5, 76, 44], [x, 83, 44], [x, 83, 64], [x + 5.5, 76, 64]]); }
}

/** The Main Town Hall: a needle of green copper with a gilded king on top. */
function townHall(P) {
  P.colour(0x7b4433).material(MAT.brick).box([0, 11, -8], [15, 22, 24], 'b');
  P.box([0, 24, 6], [8.4, 48, 8.4], 'b');
  P.colour(0xe9c46a, 0.35).material(MAT.plaster).box([0, 43, 10.25], [3.2, 3.2, 0.1]).box([4.25, 43, 6], [0.1, 3.2, 3.2]);
  P.push([0, 48, 6]).colour(0x5b8272).material(MAT.copper);
  P.lathe([[6, 0], [6, 0.6], [4.4, 1.6], [4.3, 5.4], [4.9, 6], [3.6, 8], [2.5, 9.4], [2.4, 13.4], [2.9, 14], [2.0, 15.8], [1.3, 17], [1.25, 20], [1.6, 20.5], [0.75, 22.6], [0.32, 31.5]], 8, { smooth: false });
  P.colour(0xe0a93a, 0.05).material(MAT.metal, 0.9).lathe([[0.12, 31.5], [0.5, 32.2], [0.35, 33.6], [0.24, 34], [0.02, 34.4]], 8);
  P.pop();
}

/** The waterfront: quay, houses, crane, church and town hall. Front faces +x. */
export function oldTown(gl) {
  const P = new Pencil(60000), R = rng(997);
  P.colour(0x6d655a).material(MAT.stone);
  P.box([-60, -1.2, -80], [52, 5.6, 420], 'b');
  P.colour(0x8b8172).box([-34.4, 1.7, -80], [1.6, 0.42, 420], 'b');
  // Fenders and ladders on the quay wall.
  for (let z = 118; z > -280; z -= 9) P.colour(0x191512).material(MAT.wood).box([-33.8, 0.5, z], [0.5, 3.2, 0.5]);
  const paints = [0xc9a26a, 0xb5654a, 0x9fae93, 0xd8c7a0, 0x8d9aa5, 0xa9503c, 0xcdb68a, 0xbb8a5a, 0xe0d5bb, 0x7f8f86, 0xc27a55, 0xa8a08e];
  let z = 122, last = -1;
  while (z > -270) {
    if (z < -38 && z > -62) { // the crane's plot
      P.push([-42.5, 1.6, -52], PI / 2); zuraw(P); P.pop();
      z = -66;
      continue;
    }
    const w = R.range(5.8, 9.2);
    let c = Math.floor(R() * paints.length); if (c === last) c = (c + 5) % paints.length; last = c;
    P.push([-44 + R.range(-0.5, 0.4), 1.6, z - w / 2], PI / 2);
    house(P, R, w, R.range(11, 15), R() < 0.55 ? 3 : R() < 0.5 ? 4 : 2, paints[c]);
    P.pop();
    z -= w + (R() < 0.12 ? 3.4 : 0.02);
  }
  // A second, darker row behind, only ever seen as roofs.
  z = 130;
  while (z > -280) {
    const w = R.range(8, 13), h = R.range(12, 20);
    P.push([-68 + R.range(-3, 3), 1.6, z - w / 2], PI / 2);
    P.colour(R.pick(paints)).material(MAT.plaster).box([0, h / 2, -6], [w, h, 12], 'tb');
    P.colour(0x74382a).material(MAT.tile);
    P.face([[-w / 2, h, 0], [0, h + w * 0.7, 0], [0, h + w * 0.7, -12], [-w / 2, h, -12]].reverse());
    P.face([[w / 2, h, -12], [0, h + w * 0.7, -12], [0, h + w * 0.7, 0], [w / 2, h, 0]].reverse());
    P.colour(R.pick(paints)).material(MAT.plaster).face([[-w / 2, h, 0], [w / 2, h, 0], [0, h + w * 0.7, 0]]);
    P.pop();
    z -= w;
  }
  P.push([-150, 1.6, -150], -PI / 2 + 0.12); stMary(P); P.pop();
  P.push([-104, 1.6, -24], PI / 2); townHall(P); P.pop();
  // Lamps along the water.
  for (let k = 0; k < 24; k++) {
    const lz = 112 - k * 16.5;
    P.colour(0x15181a).material(MAT.metal).push([-36.2, 1.6, lz]);
    P.lathe([[0.16, 0], [0.09, 0.5], [0.06, 3.9]], 6, { cap: false });
    P.colour(0xffb45c, 1).material(MAT.lamp).lathe([[0.05, 3.9], [0.24, 4.1], [0.27, 4.5], [0.05, 4.75]], 8);
    P.pop();
  }
  return P.build(gl);
}

/* --------------------------------------------------------------- shipyard */

/** A level-luffing dock crane: portal, tower, boom, and a jib like a heron's head. */
function dockCrane(P, R, paint, { luff = 0.5, slew = 0, scale = 1 } = {}) {
  P.push([0, 0, 0], 0, 0, 0, scale);
  P.colour(paint).material(MAT.metal);
  const g = 5.4, top = 13;
  for (const x of [-g, g]) for (const z of [-g, g]) P.bar([x, 0, z], [x * 0.62, top, z * 0.62], 0.95);
  for (const s of [-1, 1]) {
    P.bar([-g, 0.9, s * g], [g, 0.9, s * g], 0.8); P.bar([s * g * 0.8, top * 0.55, -g * 0.8], [s * g * 0.8, top * 0.55, g * 0.8], 0.5);
    P.bar([-g * 0.8, top * 0.55, s * g * 0.8], [g * 0.8, top * 0.55, s * g * 0.8], 0.5);
  }
  P.lathe([[4.6, top], [4.6, top + 1.1]], 20);
  P.push([0, top + 1.1, 0], slew);
  P.truss([0, 0, 0], [0, 15, 0], 4.6, 4.6, 4, 0.3, [0, 0, 1]);
  P.box([0, 3, 5.6], [5.6, 4.6, 8.4]);                       // machinery and ballast behind
  P.colour(0x2b2f31).box([0, 4.4, 10.4], [5, 3.2, 2]);
  P.colour(paint).box([2.9, 8.2, -2.6], [2.2, 2.6, 2.8]);      // cab
  P.colour(0xffc98a, 0.4).material(MAT.plaster).box([2.9, 8.5, -4.05], [1.8, 1.2, 0.06]);
  P.colour(paint).material(MAT.metal);
  const pivot = [0, 6, -2.6], ang = lerp(0.62, 1.18, luff), L = 34;
  const head = [0, pivot[1] + sin(ang) * L, pivot[2] - cos(ang) * L];
  P.truss(pivot, head, [3.8, 1.8], [2.4, 1.4], 9, 0.22);
  const mast = [0, 24.5, 1.4];
  for (const x of [-1.8, 1.8]) { P.bar([x, 15, -1.6], [x * 0.4, mast[1], mast[2]], 0.4); P.bar([x, 15, 2.2], [x * 0.4, mast[1], mast[2]], 0.4); }
  const tail = [0, head[1] + 6.4, head[2] + 9.5], nose = [0, head[1] + 1.2, head[2] - 15];
  for (const x of [-0.8, 0.8]) {
    P.bar([x, head[1], head[2]], [x, tail[1], tail[2]], 0.36); P.bar([x, tail[1], tail[2]], [x * 0.4, nose[1], nose[2]], 0.3);
    P.bar([x, head[1], head[2]], [x * 0.4, nose[1], nose[2]], 0.36);
    P.bar([x, tail[1], tail[2]], [x, mast[1], mast[2]], 0.26);
    for (let k = 1; k < 6; k++) { const a = v3.lerp(head, nose, k / 6), b = v3.lerp(tail, nose, (k - 0.5) / 6); P.bar([x, a[1], a[2]], [x, b[1], b[2]], 0.18); }
  }
  P.bar([0, 9, 4], v3.lerp(pivot, head, 0.42), 0.5);
  const drop = nose[1] - R.range(14, 24);
  P.colour(0x0d0f10).bar([0.15, nose[1], nose[2]], [0.15, drop, nose[2]], 0.09).bar([-0.15, nose[1], nose[2]], [-0.15, drop, nose[2]], 0.09);
  P.colour(0x3a3326).box([0, drop - 0.7, nose[2]], [0.9, 1.4, 0.6]);
  P.colour(0xff2a18, 1).material(MAT.lamp, 0.3 + R() * 0.6);
  P.push([0, tail[1] + 0.5, tail[2]]).lathe([[0.05, 0], [0.32, 0.25], [0.05, 0.6]], 8).pop();
  P.push([0, nose[1] + 0.3, nose[2]]).lathe([[0.05, 0], [0.26, 0.2], [0.05, 0.5]], 8).pop();
  P.pop().pop();
}

export function shipyard(gl) {
  const P = new Pencil(90000), R = rng(1980);
  P.colour(0x5f5a52).material(MAT.stone).box([118, -1.2, -260], [116, 6, 760], 'b');
  P.colour(0x8b8172).box([60.6, 1.9, -260], [1.4, 0.4, 760], 'b');
  const paints = [0x3f6b50, 0xb98a2a, 0x3f6b50, 0x4a6a78, 0x3f6b50, 0xb98a2a, 0x54707a];
  [[74, -34, 0.35, 0.9, 1.05], [80, -104, 0.8, 0.35, 1.15], [72, -172, 0.2, 1.5, 1.1], [92, -238, 0.65, 0.1, 1.3], [74, -318, 0.45, 1.1, 1.1], [82, -400, 0.9, 0.6, 1.2], [76, -500, 0.3, 1.2, 1.15]]
    .forEach(([x, z, luff, slew, scale], i) => { P.push([x, 1.8, z]); dockCrane(P, R, paints[i], { luff, slew, scale }); P.pop(); });
  // Halls with saw-tooth roofs and a few late shifts.
  let z = 90;
  while (z > -560) {
    const w = R.range(34, 58), h = R.range(12, 21), x = R.range(128, 142);
    P.colour(R.pick([0x6f4638, 0x7a7467, 0x5d6468, 0x83503d])).material(MAT.brick).box([x, 1.8 + h / 2, z - w / 2], [44, h, w - 2], 'tb');
    P.colour(0x3b4245).material(MAT.metal);
    const teeth = 5;
    for (let k = 0; k < teeth; k++) {
      const z0 = z - 1 - (k * (w - 2)) / teeth, z1 = z - 1 - ((k + 1) * (w - 2)) / teeth;
      P.face([[x - 22, 1.8 + h, z0], [x + 22, 1.8 + h, z0], [x + 22, 5 + h, z1], [x - 22, 5 + h, z1]]);
      P.colour(0xffcf98, R() < 0.4 ? 0.16 : 0).face([[x + 22, 1.8 + h, z1], [x - 22, 1.8 + h, z1], [x - 22, 5 + h, z1], [x + 22, 5 + h, z1]]);
      P.colour(0x3b4245);
      P.face([[x - 22, 1.8 + h, z1], [x - 22, 1.8 + h, z0], [x - 22, 5 + h, z1]]);
    }
    for (let k = 0; k < 7; k++) if (R() < 0.6) P.colour(R.pick(LIT), 0.25).material(MAT.plaster).box([x - 22.06, R.range(4, h), z - 4 - k * (w - 8) / 7], [0.06, 1.8, 3.2]);
    z -= w + R.range(2, 16);
  }
  // Crates and containers on the quay.
  const boxes = [0x9c4a2f, 0x2f5a6b, 0x7a7a72, 0xb98a2a, 0x4a6a52, 0x833a30];
  for (let k = 0; k < 46; k++) {
    const x = R.range(64, 104), cz = 80 - k * 13.5 + R.range(-3, 3), n = 1 + Math.floor(R() * 3);
    if (R() < 0.35) continue;
    for (let s = 0; s < n; s++) P.colour(R.pick(boxes)).material(MAT.container).box([x, 1.8 + 1.3 + s * 2.6, cz], [2.44, 2.55, 6.06]);
  }
  for (let k = 0; k < 20; k++) {
    P.push([63, 1.8, 84 - k * 32]).colour(0x23282b).material(MAT.metal).lathe([[0.16, 0], [0.09, 9]], 6, { cap: false });
    P.bar([0, 9, 0], [-1.7, 9.5, 0], 0.12);
    P.colour(k % 4 ? 0xffb25a : 0xfff1d6, 1).material(MAT.lamp).box([-1.8, 9.4, 0], [0.7, 0.16, 0.34]);
    P.pop();
  }
  return P.build(gl);
}

/** The pier where she stands. Its end is the origin; it runs back toward -x. */
export function pier(gl) {
  const P = new Pencil(9000), R = rng(12), L = 30, W = 3.6, y = 1.72;
  P.material(MAT.wood, 0, 0, 1);
  for (let k = 0; k < L / 0.32; k++) {
    P.colour(R.pick([0x7a6a58, 0x6d5d4d, 0x847461, 0x625447]));
    P.box([0.9 - k * 0.32, y + R.range(-0.012, 0.012), R.range(-0.05, 0.05)], [0.285, 0.09, W]);
  }
  P.colour(0x3d3228).material(MAT.wood);
  for (const z of [-W / 2 + 0.3, W / 2 - 0.3]) {
    P.bar([1, y - 0.2, z], [-L, y - 0.2, z], 0.24, 0.3);
    for (let k = 0; k < 8; k++) P.push([0.6 - k * 4, -4, z * 1.02]).lathe([[0.17, 0], [0.16, 5.7]], 9).pop();
  }
  P.bar([1.08, y - 0.12, -W / 2], [1.08, y - 0.12, W / 2], 0.14, 0.34);
  // Mooring post, coil of rope, and the lamp that keeps her company.
  P.colour(0x22262a).material(MAT.metal);
  P.push([-4.4, y, 1.3]).lathe([[0.17, 0], [0.13, 0.08], [0.12, 0.42], [0.2, 0.5], [0.2, 0.6], [0.05, 0.66]], 14).pop();
  P.colour(0x9a8562).material(MAT.cloth);
  for (let k = 0; k < 4; k++) P.push([-5.3, y + 0.06 + k * 0.055, 1.2], k).lathe([[0.26, 0], [0.31, 0.03], [0.26, 0.06], [0.21, 0.03], [0.26, 0]], 18, { cap: false }).pop();
  P.colour(0x1b2023).material(MAT.metal).push([-2.7, y, -1.4]);
  P.lathe([[0.13, 0], [0.07, 0.4], [0.05, 3.0]], 8, { cap: false });
  P.bar([0, 2.95, 0], [0.42, 3.12, 0], 0.045).bar([0, 2.6, 0], [0.32, 3.05, 0], 0.03);
  P.push([0.44, 2.72, 0]).lathe([[0.17, 0.3], [0.03, 0.42]], 10);
  P.colour(0xffb765, 1).material(MAT.lamp).lathe([[0.03, 0.02], [0.105, 0.1], [0.12, 0.28]], 10);
  P.pop().pop();
  return { ...P.build(gl), lamp: [-2.26, y + 2.88, -1.4], deck: y + 0.045 };
}

/* ------------------------------------------------------------------ ships */

/** Lofts a hull and returns helpers for placing things on it. */
function hull(P, { L, B, D, fore = 2.4, aft = 1.2, draft = 2.6, colour = 0x16202b, rust = 0.5, bulwark = 1, blunt = 0, deck = 0x6b4a3a }) {
  const zAt = (s) => (0.5 - s) * L;
  const deckY = (s) => D + fore * pow(smooth(0.7, 1, s), 1.4) + aft * smooth(0.24, 0.02, s);
  const half = (s, v) => {
    const st = lerp(0.60, 0.78, v) + blunt * 0.08, t = clamp((s - st) / (1 - st)), f = 1 - pow(t, lerp(1.65, 2.7, v) + blunt * 1.6);
    const u = clamp((0.2 - s) / 0.2), g = 1 - pow(u, 2.1) * lerp(0.82, 0.16, v);
    return (B / 2) * min(f, g) * (v < 0.2 ? lerp(0.72, 1, v / 0.2) : 1);
  };
  const at = (s, v, side = 1, out = 0) => {
    const reach = lerp(0.955, 1, pow(v, 0.8)), q = s * reach;
    return [side * (half(s, v) + out), lerp(-draft, deckY(q), v), zAt(q)];
  };
  const S = 56, V = 14, sts = Array.from({ length: S + 1 }, (_, i) => { const t = i / S; return t < 0.2 ? t : t; });
  P.colour(colour).material(MAT.hull, rust);
  for (const side of [1, -1]) {
    const rows = [];
    for (let r = 0; r <= V; r++) rows.push(sts.map((s) => at(s, r / V, side)));
    P.sheet(rows, { flip: side < 0 });
  }
  const tr = [];
  for (let r = 0; r <= V; r++) tr.push(at(0, r / V, 1));
  for (let r = V; r >= 0; r--) tr.push(at(0, r / V, -1));
  P.face(tr, [0, 0, 1]);
  // Deck, sunk behind the bulwark.
  P.colour(deck).material(MAT.metal);
  for (let i = 0; i < S; i++) {
    const a = at(sts[i], 1, 1), b = at(sts[i + 1], 1, 1), h = bulwark;
    P.face([[-a[0], a[1] - h, a[2]], [a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], [-b[0], b[1] - h, b[2]]], [0, 1, 0]);
    P.colour(colour);
    for (const s of [1, -1]) {
      const q = [[s * (a[0] - 0.12), a[1] - h, a[2]], [s * (b[0] - 0.12), b[1] - h, b[2]], [s * (b[0] - 0.12), b[1], b[2]], [s * (a[0] - 0.12), a[1], a[2]]];
      P.face(s > 0 ? q.reverse() : q);
      const c = [[s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], [s * (b[0] - 0.12), b[1], b[2]], [s * (a[0] - 0.12), a[1], a[2]]];
      P.face(s > 0 ? c : c.reverse());
    }
    P.colour(deck);
  }
  return { at, deckY: (s) => deckY(s) - bulwark, rail: deckY, zAt, half: (s) => half(s, 1) };
}

/** A row of the name atlas laid onto the plating between two stations. */
function lettering(P, H, row, s0, s1, v0, v1, side, colour = 0xf4efe2) {
  const n = 14, rows = [];
  for (let r = 0; r <= 2; r++) {
    const a = [];
    for (let i = 0; i <= n; i++) a.push(H.at(lerp(s0, s1, i / n), lerp(v0, v1, r / 2), side, 0.05));
    rows.push(a);
  }
  const base = P.n;
  P.colour(colour).sheet(rows, { flip: side < 0 });
  for (let r = 0; r <= 2; r++) for (let i = 0; i <= n; i++) {
    const q = (base + r * (n + 1) + i) * 24, u = side > 0 ? i / n : 1 - i / n;
    P.u[q + 20] = MAT.name; P.u[q + 21] = u * 255; P.u[q + 22] = (r / 2) * 255; P.u[q + 23] = row;
  }
}

function sternName(P, H, row, y0, y1, w, z) {
  const base = P.n;
  P.colour(0xf4efe2).face([[-w / 2, y0, z], [w / 2, y0, z], [w / 2, y1, z], [-w / 2, y1, z]], [0, 0, 1]);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => { const q = (base + k) * 24; P.u[q + 20] = MAT.name; P.u[q + 21] = u * 255; P.u[q + 22] = v * 255; P.u[q + 23] = row; });
}

/** A deckhouse: stacked boxes with rows of windows on every side. */
function house_(P, R, { x = 0, y, z, w, d, floors, fh = 2.6, colour = 0xe9e6dc, lit = 0.5, taper = 0.6 }) {
  for (let f = 0; f < floors; f++) {
    const W = w - f * taper, D = d - f * taper * 1.2, Y = y + f * fh;
    P.colour(colour).material(MAT.plaster).box([x, Y + fh / 2, z], [W, fh, D], 'b');
    P.colour(0xcfccc0).box([x, Y + fh - 0.05, z], [W + 0.7, 0.12, D + 0.7]);
    const pane = (px, pz, ax, n) => {
      if (R() < lit) P.colour(R.pick(LIT), R.range(0.25, 0.7)).material(MAT.plaster); else P.colour(0x1f2a33).material(MAT.glass);
      if (ax) P.box([px, Y + fh * 0.56, pz], [0.05, 0.85, 0.72]); else P.box([px, Y + fh * 0.56, pz], [0.72, 0.85, 0.05]);
    };
    const nx = Math.floor(W / 1.9), nz = Math.floor(D / 1.9);
    for (let k = 0; k < nx; k++) for (const s of [-1, 1]) pane(x + ((k + 0.5) / nx - 0.5) * W * 0.94, z + (s * D) / 2, false);
    for (let k = 0; k < nz; k++) for (const s of [-1, 1]) pane(x + (s * W) / 2, z + ((k + 0.5) / nz - 0.5) * D * 0.94, true);
  }
}

function railing(P, pts, h = 1, gap = 2.2) {
  P.colour(0xd9d6cc).material(MAT.metal);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], n = max(1, Math.round(v3.len(v3.sub(b, a)) / gap));
    for (let k = 0; k < n; k++) { const p = v3.lerp(a, b, k / n); P.bar(p, [p[0], p[1] + h, p[2]], 0.05); }
    for (const q of [1, 0.55]) P.bar([a[0], a[1] + h * q, a[2]], [b[0], b[1] + h * q, b[2]], 0.04);
  }
}

const lampAt = (P, p, c, r = 0.22) => { P.colour(c, 1).material(MAT.lamp).push(p).lathe([[0.02, -r], [r, 0], [0.02, r]], 8).pop(); };

function mast(P, x, y, z, h, r = 0.22) { P.colour(0xd8c49a).material(MAT.metal).push([x, y, z]).lathe([[r, 0], [r * 0.55, h]], 8).pop(); }

/** Side lights and masthead: red to port, green to starboard, white forward and aft. */
function running(P, H, B, bridgeY, bridgeZ, mastTop, L) {
  lampAt(P, [-B / 2 - 0.1, bridgeY, bridgeZ], 0xff1e14, 0.2);
  lampAt(P, [B / 2 + 0.1, bridgeY, bridgeZ], 0x18ff8a, 0.2);
  for (const m of mastTop) lampAt(P, m, 0xfff2d8, 0.2);
  lampAt(P, [0, H.rail(0) + 1.2, L / 2 - 0.4], 0xfff2d8, 0.16);
}

/** The ship she watches: a general cargo vessel of the old kind. */
export function freighter(gl, { nameRow = 0, portRow = 1, funnel = MANGO, colour = 0x141d29 } = {}) {
  const P = new Pencil(60000), R = rng(77), L = 124, B = 18;
  const H = hull(P, { L, B, D: 7.6, fore: 3.4, aft: 1.8, colour, rust: 0.55, bulwark: 1.1 });
  const top = (s) => H.deckY(s);
  lettering(P, H, nameRow, 0.845, 0.955, 0.80, 0.925, 1); lettering(P, H, nameRow, 0.845, 0.955, 0.80, 0.925, -1);
  sternName(P, H, nameRow, 5.7, 7.35, 9.6, L / 2 + 0.06); sternName(P, H, portRow, 4.1, 5.25, 5.4, L / 2 + 0.06);
  // Forecastle, windlass, anchors.
  P.colour(0x5a4236).material(MAT.metal);
  for (const s of [-1, 1]) {
    const a = H.at(0.915, 0.62, s, 0.02);
    P.colour(0x0c0d0e).push(a, s * 0.55).box([0, 0, 0], [0.7, 1.5, 0.9]).box([s * 0.25, -0.9, 0], [0.3, 0.5, 2.0]).pop();
  }
  P.colour(0x2f3a3d).box([0, top(0.93) + 0.7, H.zAt(0.93)], [4.6, 1.3, 2.2]);
  mast(P, 0, top(0.955), H.zAt(0.955), 9, 0.2);
  // Four holds with derricks between them.
  const posts = [0.40, 0.555, 0.71];
  [0.325, 0.478, 0.632, 0.785].forEach((s, k) => {
    const y = top(s), z = H.zAt(s), d = k === 3 ? 11 : 14, w = k === 3 ? 8.4 : 10.4;
    P.colour(0x59666a).material(MAT.metal).box([0, y + 0.8, z], [w, 1.6, d], 'b');
    P.colour(0x73807f).material(MAT.container).box([0, y + 1.72, z], [w + 0.3, 0.3, d + 0.3]);
    if (k === 1 || k === 2) for (let c = 0; c < 3; c++) if (R() < 0.8) P.colour(R.pick([0x9c4a2f, 0x2f5a6b, 0x8a8a80, 0x4a6a52, 0xb98a2a])).material(MAT.container).box([(c - 1) * 3.1, y + 3.2, z + R.range(-1, 1)], [2.44, 2.6, 12.1]);
  });
  posts.forEach((s, k) => {
    const y = top(s), z = H.zAt(s), h = 17.5;
    for (const x of [-3.6, 3.6]) mast(P, x, y, z, h, 0.42);
    P.colour(0xd8c49a).material(MAT.metal).bar([-3.9, y + h * 0.86, z], [3.9, y + h * 0.86, z], 0.7).bar([-3.6, y + h * 0.45, z], [3.6, y + h * 0.45, z], 0.4);
    P.box([0, y + 1.6, z], [9.4, 3.1, 2.6]);
    for (const x of [-3.6, 3.6]) for (const f of [-1, 1]) {
      if (k === 0 && f > 0) continue;
      const tip = [x * 0.85, y + 12.8, z + f * -14.5];
      P.colour(0xd8c49a).bar([x, y + 3.3, z + f * -0.6], tip, 0.34);
      P.colour(0x14171a).bar(tip, [x, y + h - 0.4, z], 0.06).bar(tip, [x * 0.4, y + 3, z + f * -9], 0.05);
    }
  });
  for (let k = 0; k < posts.length - 1; k++) for (const x of [-3.6, 3.6]) P.colour(0x14171a).material(MAT.metal).bar([x, top(posts[k]) + 17.4, H.zAt(posts[k])], [x, top(posts[k + 1]) + 17.4, H.zAt(posts[k + 1])], 0.05);
  P.bar([0, top(0.71) + 15, H.zAt(0.71)], [0, top(0.955) + 9, H.zAt(0.955)], 0.05);
  // Accommodation, bridge, funnel.
  const hz = H.zAt(0.185), hy = top(0.185);
  house_(P, R, { y: hy, z: hz, w: 15.6, d: 17, floors: 4, lit: 0.55 });
  P.colour(0xe9e6dc).material(MAT.plaster).box([0, hy + 11.8, hz - 4.6], [18.4, 2.7, 5.4]);
  P.colour(0xffdba6, 0.34).box([0, hy + 12.2, hz - 7.33], [17.4, 1.05, 0.06]); P.box([9.23, hy + 12.2, hz - 4.6], [0.06, 1.05, 4.4]).box([-9.23, hy + 12.2, hz - 4.6], [0.06, 1.05, 4.4]);
  P.colour(0xcfccc0).box([0, hy + 13.25, hz - 4.6], [19, 0.18, 6]);
  mast(P, 0, hy + 13.3, hz - 4, 8.5, 0.24); P.colour(0xd8d5ca).material(MAT.metal).bar([-2.4, hy + 18.6, hz - 4], [2.4, hy + 18.6, hz - 4], 0.12).box([0, hy + 17, hz - 4.5], [3.2, 0.28, 0.4]);
  P.push([0, hy + 10.2, hz + 3.6]);
  P.colour(funnel).material(MAT.metal).push([0, 0, 0], 0, 0.06, 0, [1, 1, 1.5]).lathe([[1.95, 0], [1.8, 5.8]], 24, { cap: false });
  P.colour(0x11161b).lathe([[1.82, 5.8], [1.76, 8.0]], 24);
  P.colour(0xf4efe2).lathe([[1.93, 3.2], [1.9, 4.2]], 24, { cap: false }).pop().pop();
  for (const s of [-1, 1]) {
    P.colour(0xd8621c).material(MAT.plaster).push([s * 8.1, hy + 8.4, hz + 2.6], 0, 0, 0, [1, 1, 1]).lathe([[0.1, -0.9], [1.05, -0.3], [1.15, 0.35], [0.2, 0.95]], 10);
    P.box([0, -0.05, 0], [1.9, 1.25, 5.6]).pop();
    P.colour(0xd8d5ca).material(MAT.metal).bar([s * 7.4, hy + 7.8, hz + 5.2], [s * 8.4, hy + 11, hz + 5.2], 0.2).bar([s * 7.4, hy + 7.8, hz], [s * 8.4, hy + 11, hz], 0.2);
  }
  const rl = []; for (let s = 0.30; s <= 0.84; s += 0.06) rl.push(s);
  for (const side of [-1, 1]) railing(P, [0.03, 0.06, 0.09].map((s) => { const p = H.at(s, 1, side); return [p[0] * 0.97, p[1] - 0.2, p[2]]; }), 1.2);
  // Portholes along the 'tween deck.
  for (let k = 0; k < 26; k++) for (const side of [-1, 1]) {
    const s = 0.07 + k * 0.0088, p = H.at(s, 0.80, side, 0.03);
    P.colour(R.pick(LIT), R() < 0.7 ? 0.7 : 0).material(R() < 0.7 ? MAT.plaster : MAT.glass).box(p, [0.06, 0.42, 0.42]);
  }
  running(P, H, 18.8, hy + 13, hz - 4.6, [[0, top(0.955) + 9.2, H.zAt(0.955)], [0, hy + 22, hz - 4]], L);
  // Smoke comes from here.
  return { ...P.build(gl), L, B, funnel: [0, hy + 18.4, hz + 3.8], deck: hy };
}

/** Boxes on boxes. The ship that ships. */
export function containerShip(gl) {
  const P = new Pencil(30000), R = rng(4), L = 150, B = 23;
  const H = hull(P, { L, B, D: 8.4, fore: 3.2, aft: 0.6, colour: 0x1c4a52, rust: 0.4, bulwark: 0.6 });
  const C = [0xa84a2c, 0x2d5f78, 0xc9b48a, 0x3e6b52, 0xd28a2e, 0x7f2f2a, 0x54606a, 0xe2ddcf, 0x2b3f63];
  for (let b = 0; b < 9; b++) {
    const z = H.zAt(0.29 + b * 0.071), y = H.deckY(0.4) + 0.4, w = b > 7 ? 6 : 8, n = 3 + Math.floor(R() * 3) - (b > 7 ? 1 : 0);
    for (let c = 0; c < w; c++) for (let t = 0; t < n + (R() < 0.35 ? 1 : 0); t++) P.colour(R.pick(C)).material(MAT.container).box([(c - (w - 1) / 2) * 2.62, y + 1.3 + t * 2.62, z], [2.44, 2.59, 9.9], t ? 'b' : '');
  }
  const hz = H.zAt(0.17), hy = H.deckY(0.17);
  house_(P, R, { y: hy, z: hz, w: 20, d: 10, floors: 7, taper: 0.2, lit: 0.5 });
  P.colour(0xe9e6dc).material(MAT.plaster).box([0, hy + 19.6, hz - 1], [25, 2.7, 6]); P.colour(0xffdba6, 0.3).box([0, hy + 20, hz - 4.03], [23.6, 1.05, 0.06]);
  mast(P, 0, hy + 21, hz, 7); P.colour(0x1c4a52).material(MAT.metal).box([0, hy + 15, hz + 9], [6, 12, 5]);
  mast(P, 0, H.deckY(0.955), H.zAt(0.955), 11);
  running(P, H, 25.6, hy + 20, hz - 1, [[0, H.deckY(0.955) + 11.2, H.zAt(0.955)], [0, hy + 28.2, hz]], L);
  return { ...P.build(gl), L, B };
}

/** A survey ship: gantry astern, dome and dishes, a boat that asks questions of the sea floor. */
export function researchShip(gl) {
  const P = new Pencil(26000), R = rng(21), L = 72, B = 14.5;
  const H = hull(P, { L, B, D: 5.2, fore: 3.6, aft: 0.2, colour: 0x1f4e86, rust: 0.2, bulwark: 1, deck: 0x3f6b5c });
  const hz = H.zAt(0.62), hy = H.deckY(0.6);
  house_(P, R, { y: hy, z: hz, w: 12.6, d: 24, floors: 3, lit: 0.65, taper: 0.9 });
  P.colour(0xf1eee4).material(MAT.plaster).box([0, hy + 9.1, hz - 6], [13.2, 2.7, 6.6]); P.colour(0xffdba6, 0.34).box([0, hy + 9.5, hz - 9.33], [12.4, 1.1, 0.06]).box([6.63, hy + 9.5, hz - 6], [0.06, 1.1, 5.4]).box([-6.63, hy + 9.5, hz - 6], [0.06, 1.1, 5.4]);
  mast(P, 0, hy + 10.4, hz - 5, 9.5, 0.3); P.colour(0xf1eee4).material(MAT.plaster).push([2.6, hy + 11.6, hz - 2]).lathe([[1.1, 0], [1.5, 1], [1.2, 2.1], [0.1, 2.8]], 16).pop();
  P.push([-2.7, hy + 11, hz - 1.4]).lathe([[0.8, 0], [1.1, 0.8], [0.8, 1.6], [0.1, 2]], 14).pop();
  P.colour(0xf28c28).material(MAT.metal); const gz = H.zAt(0.03), gy = H.deckY(0.05);
  for (const s of [-1, 1]) P.bar([s * 5, gy, gz - 2], [s * 3.4, gy + 9, gz + 3.4], 0.75);
  P.bar([-3.6, gy + 9, gz + 3.4], [3.6, gy + 9, gz + 3.4], 0.8); P.colour(0x14171a).bar([0, gy + 9, gz + 3.4], [0, 0.6, gz + 3.4], 0.07);
  P.colour(0xf28c28).truss([4.4, gy, H.zAt(0.27)], [4.4, gy + 8.6, H.zAt(0.17)], 0.9, 0.9, 6, 0.1);
  P.colour(0xffc233).material(MAT.plaster).push([-2, gy + 1.2, H.zAt(0.2)], 0.2).lathe([[0.2, -1], [1.1, -0.4], [1.1, 0.6], [0.2, 1.1]], 12).pop();
  running(P, H, 13.4, hy + 9.6, hz - 6, [[0, hy + 20, hz - 5]], L);
  return { ...P.build(gl), L, B };
}

/** A white passenger ship with every light on. */
export function ferry(gl) {
  const P = new Pencil(46000), R = rng(9), L = 118, B = 19;
  const H = hull(P, { L, B, D: 8.2, fore: 2.8, aft: 0.6, colour: 0xe8e4d8, rust: 0.12, bulwark: 0.8 });
  house_(P, R, { y: H.deckY(0.45), z: H.zAt(0.47), w: 17.6, d: 78, floors: 4, lit: 0.86, taper: 0.7 });
  const y = H.deckY(0.45) + 10.4;
  P.colour(0xf1eee4).material(MAT.plaster).box([0, y + 1.4, H.zAt(0.70)], [19.4, 2.8, 7]); P.colour(0xffdba6, 0.36).box([0, y + 1.8, H.zAt(0.70) - 3.53], [18.4, 1.2, 0.06]);
  P.push([0, y, H.zAt(0.34)]).colour(0x1e6b5a).material(MAT.metal).push([0, 0, 0], 0, 0.12, 0, [1, 1, 1.9]).lathe([[2.4, 0], [2.0, 8]], 22, { cap: false }).colour(0x10181c).lathe([[2.0, 8], [1.9, 9.4]], 22).pop().pop();
  mast(P, 0, y + 2.8, H.zAt(0.69), 10);
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) P.colour(0xe2702a).material(MAT.plaster).box([s * 9, y - 3.6, H.zAt(0.28 + k * 0.055)], [1.9, 1.7, 5]);
  for (let k = 0; k < 44; k++) for (const s of [-1, 1]) { const p = H.at(0.1 + k * 0.0165, 0.78, s, 0.03); P.colour(R.pick(LIT), 0.8).material(MAT.plaster).box(p, [0.06, 0.5, 0.5]); }
  running(P, H, 20, y + 1.6, H.zAt(0.70), [[0, y + 13, H.zAt(0.69)]], L);
  return { ...P.build(gl), L, B };
}

/** Short, low, and stronger than anything else in the harbour. */
export function tug(gl) {
  const P = new Pencil(12000), R = rng(31), L = 30, B = 10;
  const H = hull(P, { L, B, D: 2.6, fore: 2.4, aft: 0.1, colour: 0x1a1d20, rust: 0.8, bulwark: 1, blunt: 1, draft: 2 });
  const z = H.zAt(0.62), y = H.deckY(0.6);
  house_(P, R, { y, z, w: 6.6, d: 11, floors: 2, lit: 0.6, colour: 0xb8402a, taper: 1 });
  P.colour(0xefece2).material(MAT.plaster).box([0, y + 6.4, z - 1.6], [5.2, 2.6, 4.6]); P.colour(0xffdba6, 0.4).box([0, y + 6.8, z - 3.93], [4.6, 1.2, 0.06]).box([2.63, y + 6.8, z - 1.6], [0.06, 1.2, 3.8]).box([-2.63, y + 6.8, z - 1.6], [0.06, 1.2, 3.8]);
  mast(P, 0, y + 7.6, z - 0.6, 7);
  for (const s of [-1, 1]) P.colour(MANGO).material(MAT.metal).push([s * 2, y + 5.2, z + 3.4]).lathe([[0.7, 0], [0.62, 4]], 14, { cap: false }).colour(0x101316).lathe([[0.63, 4], [0.6, 5]], 14).pop();
  P.colour(0x2a2f33).box([0, H.deckY(0.25) + 0.8, H.zAt(0.27)], [2.4, 1.6, 2]);
  P.colour(0x0d0e0f).material(MAT.wood); for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { const p = H.at(0.12 + k * 0.095, 0.82, s, 0.2); P.push(p, 0, 0, PI / 2).lathe([[0.5, -0.2], [0.62, 0], [0.5, 0.2]], 10).pop(); }
  running(P, H, 5.8, y + 7, z - 1.6, [[0, y + 14.8, z - 0.6], [0, y + 13.4, z - 0.6]], L);
  return { ...P.build(gl), L, B };
}

/** Fishing boat: high bow, wheelhouse aft, booms and a working light. */
export function trawler(gl) {
  const P = new Pencil(12000), R = rng(63), L = 26, B = 7.4;
  const H = hull(P, { L, B, D: 2.4, fore: 2.6, aft: 0.7, colour: 0x2f5c4c, rust: 0.7, bulwark: 0.9, blunt: 0.5, draft: 1.8, deck: 0x7a6248 });
  const z = H.zAt(0.25), y = H.deckY(0.25);
  house_(P, R, { y, z, w: 5, d: 6.4, floors: 2, lit: 0.6, taper: 0.7 });
  mast(P, 0, y + 5.2, z - 1, 5, 0.14); mast(P, 0, H.deckY(0.62), H.zAt(0.62), 10, 0.16);
  P.colour(0xd8c49a).material(MAT.metal);
  for (const s of [-1, 1]) P.bar([0, H.deckY(0.62) + 1.6, H.zAt(0.62)], [s * 6.6, 9.4, H.zAt(0.56)], 0.16).bar([s * 6.6, 9.4, H.zAt(0.56)], [0, H.deckY(0.62) + 9.8, H.zAt(0.62)], 0.05);
  P.colour(0x3c6b6a).material(MAT.cloth); P.sheet(Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => [lerp(-1.8, 1.8, c / 5), H.deckY(0.45) + 0.3 + 0.8 * sin((r / 5) * PI) * sin((c / 5) * PI), H.zAt(0.5) + r * 0.7])), { flip: true });
  lampAt(P, [0, H.deckY(0.62) + 8.2, H.zAt(0.62) + 0.4], 0xfff2d8, 0.24);
  running(P, H, 5.4, y + 4.6, z - 2, [[0, y + 10.4, z - 1]], L);
  return { ...P.build(gl), L, B };
}

/** Three masts, square sails. Gdynia still has one. */
export function tallShip(gl) {
  const P = new Pencil(40000), L = 82, B = 13;
  const H = hull(P, { L, B, D: 5.0, fore: 2.2, aft: 1.6, colour: 0xeae5d8, rust: 0.08, bulwark: 1, deck: 0x8a6a48 });
  P.colour(0x8a6a48).material(MAT.wood);
  P.box([0, H.deckY(0.4) + 1.2, H.zAt(0.4)], [6, 2.4, 10]).box([0, H.deckY(0.1) + 1.2, H.zAt(0.12)], [7, 2.4, 9]);
  P.bar([0, H.rail(1) - 0.2, H.zAt(0.985)], [0, H.rail(1) + 5, H.zAt(1.17)], 0.42);
  [[0.76, 37], [0.5, 39], [0.24, 35]].forEach(([s, h], m) => {
    const z = H.zAt(s), y = H.deckY(s);
    P.colour(0xc9a56a).material(MAT.wood).push([0, y, z]).lathe([[0.42, 0], [0.34, h * 0.5], [0.14, h]], 10).pop();
    for (let k = 0; k < 5; k++) {
      const w = lerp(11.6, 5.2, k / 4), yy = y + 6 + k * (h - 10) / 5, hh = (h - 10) / 5 * 0.94;
      P.colour(0xc9a56a).material(MAT.wood).bar([-w, yy + hh, z - 0.5], [w, yy + hh, z - 0.5], 0.26);
      const rows = [], w0 = w, w1 = k ? lerp(11.6, 5.2, (k - 1) / 4) : w * 1.04;
      for (let r = 0; r <= 5; r++) { const a = []; for (let c = 0; c <= 8; c++) { const u = c / 8 * 2 - 1, v = r / 5; a.push([u * lerp(w1, w0, v) * 0.96, yy + v * hh, z - 0.5 - 2.6 * sin(v * PI * 0.72 + 0.5) * (1 - u * u * 0.6)]); } rows.push(a); }
      P.colour(0xf1e9d6).material(MAT.cloth).sheet(rows); P.sheet(rows, { flip: true });
    }
    P.colour(0x2a241d).material(MAT.metal);
    for (const x of [-1, 1]) for (let k = 0; k < 3; k++) P.bar([x * B * 0.47, H.rail(s) - 0.3, z + 1 + k * 1.4], [0, y + h * (0.5 + 0.18 * k), z], 0.05);
    if (m === 0) for (let k = 0; k < 3; k++) {
      // Jibs: each hangs on its own stay from the foremast to the bowsprit, with sky between them.
      const top = [0, y + h * (0.97 - k * 0.19), z], foot = [0, H.rail(1) + 4.9 - k * 1.5, H.zAt(1.165 - k * 0.062)];
      const head = v3.lerp(top, foot, 0.12), tack = v3.lerp(top, foot, 0.94), clew = [0, tack[1] + 2.6, lerp(tack[2], z, 0.40)], rows = [];
      for (let r = 0; r <= 6; r++) { const v = r / 6, a = []; for (let c = 0; c <= 4; c++) { const u = c / 4, q = v3.lerp(v3.lerp(tack, head, v), v3.lerp(clew, head, v), u); a.push([1.5 * sin(u * PI) * (1 - v), q[1], q[2]]); } rows.push(a); }
      P.colour(0xf1e9d6).material(MAT.cloth).sheet(rows); P.sheet(rows, { flip: true });
      P.colour(0x2a241d).material(MAT.metal).bar(top, foot, 0.05);
    }
  });
  running(P, H, 12, 6.5, H.zAt(0.72), [[0, H.deckY(0.76) + 37.4, H.zAt(0.76)]], L);
  return { ...P.build(gl), L, B };
}

/** A small open boat with one sail, for the still night. */
export function dinghy(gl) {
  const L = 6.4, B = 2.1, Q = new Pencil(4000);
  const G = hull(Q, { L, B, D: 0.62, fore: 0.4, aft: 0.06, colour: 0x7d5a3c, rust: 0, bulwark: 0.34, draft: 0.35, deck: 0x9a7550 });
  for (let i = 0; i < Q.n; i++) if (Q.u[i * 24 + 20] === MAT.hull) { Q.u[i * 24 + 20] = MAT.wood; Q.u[i * 24 + 21] = 255; Q.u[i * 24 + 22] = 255; }
  Q.colour(0xb58a5a).material(MAT.wood); Q.push([0, 0.3, G.zAt(0.62)]).lathe([[0.07, 0], [0.04, 7.2]], 8).pop();
  Q.bar([0, 1.25, G.zAt(0.62)], [0.5, 1.2, G.zAt(0.02)], 0.07);
  const rows = []; for (let r = 0; r <= 8; r++) { const v = r / 8, a = []; for (let c = 0; c <= 6; c++) { const u = c / 6; a.push([0.5 * u * (1 - v) + 0.42 * sin(u * PI) * (1 - v * 0.6), 1.3 + v * 5.6, lerp(G.zAt(0.62), G.zAt(0.02), u * (1 - v * 0.96))]); } rows.push(a); }
  Q.colour(0xf4ecd8).material(MAT.cloth).sheet(rows).sheet(rows, { flip: true });
  lampAt(Q, [0, 7.6, G.zAt(0.62)], 0xffc57a, 0.075);
  return { ...Q.build(gl), L, B };
}

/* ------------------------------------------------------------- lighthouse */

/** After the lighthouse at Nowy Port, 1894: brick octagon, iron gallery, copper dome, time ball. */
export function lighthouse(gl) {
  const P = new Pencil(30000), R = rng(1894), eight = { smooth: false };
  P.push([0, 0, 0], TAU / 16);
  P.colour(0x9a9284).material(MAT.stone).lathe([[7.4, -4], [7.0, 1.6], [6.2, 1.7], [6.0, 2.6], [4.9, 2.7], [4.6, 6.4], [4.9, 6.6], [4.9, 7.0], [4.2, 7.2]], 8, eight);
  P.colour(0xa4563c).material(MAT.brick).lathe([[3.75, 7.2], [3.15, 21.4]], 8, { ...eight, cap: false });
  P.colour(0xc9bfa9).material(MAT.plaster).lathe([[3.2, 21.4], [3.5, 21.8], [4.6, 23.0], [4.9, 23.1], [4.9, 23.4], [2.8, 23.45]], 8, { ...eight, cap: false });
  P.colour(0xa4563c).material(MAT.brick).lathe([[2.7, 23.4], [2.62, 27.4]], 8, { ...eight, cap: false });
  P.colour(0xc9bfa9).material(MAT.plaster).lathe([[2.7, 27.4], [3.5, 27.9], [3.6, 28.2], [2.0, 28.25]], 8, { ...eight, cap: false });
  // Lantern: glazing bars, and the lens inside.
  P.colour(0xffe2a8, 1).material(MAT.lamp).lathe([[0.3, 28.5], [0.85, 28.9], [1.0, 29.7], [0.85, 30.5], [0.3, 30.9]], 16);
  P.colour(0xe9e4d6).material(MAT.metal).lathe([[2.0, 28.2], [2.0, 28.8]], 8, { ...eight, cap: false }).lathe([[2.05, 31], [2.2, 31.3], [2.2, 31.5]], 8, { ...eight, cap: false });
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; P.bar([cos(a) * 1.98, 28.7, sin(a) * 1.98], [cos(a) * 1.98, 31.1, sin(a) * 1.98], 0.12); }
  P.colour(0x5f8a78).material(MAT.copper).lathe([[2.35, 31.5], [2.1, 32.2], [1.4, 33.1], [0.55, 33.6], [0.5, 34.0], [0.14, 34.2]], 8, eight);
  P.colour(0x2a2f33).material(MAT.metal).push([0, 34.1, 0]).lathe([[0.09, 0], [0.05, 6.4]], 6).pop();
  P.colour(0x20262a).push([0, 37.6, 0]).lathe([[0.02, -0.75], [0.53, -0.53], [0.75, 0], [0.53, 0.53], [0.02, 0.75]], 16).pop();
  // Two iron balustrades.
  for (const [r, y] of [[4.75, 23.4], [3.45, 28.2]]) for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU, b = ((k + 1) / 8) * TAU, p = [cos(a) * r, y, sin(a) * r], q = [cos(b) * r, y, sin(b) * r];
    P.colour(0x20262a).material(MAT.metal).bar([p[0], y + 1.1, p[2]], [q[0], y + 1.1, q[2]], 0.08).bar([p[0], y + 0.15, p[2]], [q[0], y + 0.15, q[2]], 0.05);
    for (let j = 0; j < 7; j++) { const m = v3.lerp(p, q, j / 7); P.bar(m, [m[0], y + 1.1, m[2]], j ? 0.035 : 0.09); }
  }
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * TAU, m = cos(PI / 8);
    for (const [y, r, h, lit] of [[11, 3.6, 1.5, k === 2 ? 0.5 : 0], [16, 3.4, 1.5, k === 5 ? 0.5 : 0], [25.3, 2.68, 1.9, 0.4]]) {
      if (k % 2 && y < 20) continue;
      P.push([cos(a) * r * m, y, sin(a) * r * m], PI / 2 - a);
      P.colour(0xc9bfa9).material(MAT.plaster).box([0, 0, 0], [0.95, h + 0.4, 0.16]);
      P.colour(lit ? 0xffcf8c : 0x1b242c, lit).material(lit ? MAT.plaster : MAT.glass).box([0, 0, 0.06], [0.6, h, 0.12]).pop();
    }
  }
  P.colour(0x3c2a20).material(MAT.wood).push([cos(PI / 2 + PI / 8 * 0) * 0, 0, 0]).box([0, 4.1, 4.4], [1.4, 2.5, 0.3]).pop();
  P.pop();
  // The rock it stands on.
  for (let k = 0; k < 150; k++) {
    const a = R() * TAU, d = 6.5 + pow(R(), 0.8) * 13, s = R.range(1.1, 3.4) * (1.25 - d / 34);
    P.colour(R.pick([0x4b4a46, 0x57534c, 0x3f403e, 0x625c52])).material(MAT.stone).push([cos(a) * d, lerp(1.0, -1.1, (d - 6.5) / 13) + R.range(-0.4, 0.4), sin(a) * d * 0.86], R() * 6, R.range(-0.5, 0.5), R.range(-0.5, 0.5), [s, s * R.range(0.5, 0.8), s * R.range(0.7, 1.1)]);
    P.lathe([[0.55, -0.7], [0.95, -0.25], [0.88, 0.3], [0.45, 0.62]], 5 + Math.floor(R() * 3), eight).pop();
  }
  return { ...P.build(gl), lamp: 29.7 };
}

/** Breakwater arms with their two small lights, red and green. */
export function breakwaters(gl) {
  const P = new Pencil(24000), R = rng(404);
  for (const s of [-1, 1]) {
    const pts = s < 0 ? [[-150, -560], [-96, -640], [-58, -730]] : [[190, -560], [110, -650], [70, -760]];
    for (let i = 0; i < 2; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = hypot(x1 - x0, z1 - z0);
      P.colour(0x77705f).material(MAT.stone).push([(x0 + x1) / 2, 0.6, (z0 + z1) / 2], Math.atan2(x1 - x0, z1 - z0)).box([0, 0, 0], [5.4, 4.6, len + 3]).pop();
      for (let k = 0; k < 60; k++) {
        const t = R(), side = R() < 0.5 ? -1 : 1, q = R.range(1.4, 3.0);
        const nx = (z1 - z0) / len, nz = -(x1 - x0) / len, o = side * R.range(3, 7.4);
        P.colour(R.pick([0x4b4a46, 0x57534c, 0x625c52])).push([lerp(x0, x1, t) + nx * o, 1.5 - abs(o) * 0.3, lerp(z0, z1, t) + nz * o], R() * 6, R() * 0.8, R() * 0.8, q).lathe([[0.55, -0.7], [0.95, -0.25], [0.88, 0.3], [0.45, 0.62]], 6, { smooth: false }).pop();
      }
    }
    const [x, z] = pts[2];
    P.colour(s < 0 ? 0x1c7a4c : 0xb0281c).material(MAT.plaster).push([x, 2.8, z]).lathe([[2.3, 0], [1.9, 0.6], [1.15, 1], [0.95, 8.2], [1.6, 8.6], [1.6, 8.9]], 14);
    P.colour(s < 0 ? 0x2cff9a : 0xff3a22, 1).material(MAT.lamp).lathe([[0.5, 9], [0.62, 9.6], [0.5, 10.2]], 12);
    P.colour(0x20262a).material(MAT.metal).lathe([[0.75, 10.2], [0.05, 11.2]], 12).pop();
  }
  return P.build(gl);
}
