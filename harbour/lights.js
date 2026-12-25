/**
 * Points of light: the stars over Gdańsk, and everyone.
 *
 * Nothing here is simulated step by step. Each light knows where it is for any
 * moment of the film, so scrolling backwards runs the crowd backwards.
 */

import { Program, vertexArray } from './gl.js';
import { STARS } from './stars-data.js';
import { ENV_GLSL } from './sky.js';
import { scatter } from './models.js';
import { rng, TAU, DEG } from './math.js';

const POINT_FS = `
in vec4 vC; out vec4 o;
void main() {
  vec2 q = gl_PointCoord - 0.5; float d = dot(q, q) * 4.0;
  if (d > 1.0) discard;
  float s = 1.0 - d;
  o = vec4(vC.rgb * vC.a * s * s, 0);
}`;

/* ------------------------------------------------------------------ stars */

const STAR_VS = `
layout(location=0) in vec3 aDir; layout(location=1) in vec4 aCol;
uniform mat4 uVP; uniform vec3 uCam; uniform float uGain, uPx, uTime, uMirrored;
uniform sampler2D uDomeA, uDomeB, uDeriv0; uniform float uDomeMix;
out vec4 vC;
void main() {
  vec3 d = aDir; float up = d.y;
  gl_Position = uVP * vec4(uCam + d * 4000.0, 1);
  if (uMirrored > 0.5) gl_Position = uVP * vec4(uCam.x + d.x * 4000.0, -uCam.y - d.y * 4000.0, uCam.z + d.z * 4000.0, 1);
  gl_Position.z = gl_Position.w * 0.999999;
  vec2 uv = vec2(atan(d.z, d.x) / 6.28318530718, sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.57079632679));
  float clear = mix(textureLod(uDomeA, uv, 0.0).a, textureLod(uDomeB, uv, 0.0).a, uDomeMix);
  // Low stars burn through more air: dimmer, and they shiver.
  float air = exp(-0.16 / max(up + 0.02, 0.02)), sh = 1.0 + 0.35 * (1.0 - smoothstep(0.0, 0.5, up)) * sin(uTime * (5.0 + aCol.a * 9.0) + aDir.x * 900.0);
  float m = aCol.a * uGain * 3.4;
  vC = vec4(aCol.rgb, step(0.0, up) * m * clear * clear * air * sh);
  gl_PointSize = max(uPx, 0.8) * clamp(1.7 + sqrt(aCol.a) * 1.25, 1.7, 5.4);
}`;

/** Turns the sky of a place and moment into the film's axes: -z out to sea, y up. */
function horizontal(lst, lat, bearing) {
  // Rows are the film's x, y, z written in equatorial coordinates.
  const sl = Math.sin(lat), cl = Math.cos(lat), st = Math.sin(lst), ct = Math.cos(lst);
  const up = [cl * ct, cl * st, sl], north = [-sl * ct, -sl * st, cl], east = [-st, ct, 0];
  const cb = Math.cos(bearing), sb = Math.sin(bearing);
  const ahead = north.map((n, i) => n * cb + east[i] * sb), right = north.map((n, i) => -n * sb + east[i] * cb);
  return { x: right, y: up, z: ahead.map((v) => -v) };
}

export class Stars {
  /**
   * Defaults: Christmas night at half past eight, local time. The Plough stands on its handle to the
   * north, where the lighthouse is, and the Northern Cross stands upright on the horizon to the west.
   */
  constructor(gl, { lst = 3 * 15 * DEG, lat = 54.35 * DEG, bearing = 20 * DEG } = {}) {
    this.gl = gl;
    const raw = Uint8Array.from(atob(STARS), (c) => c.charCodeAt(0)), v = new DataView(raw.buffer), n = raw.length / 6;
    const F = horizontal(lst, lat, bearing), R = rng(54), faint = 15000;
    const dir = new Float32Array((n + faint) * 3), col = new Float32Array((n + faint) * 4);
    const put = (i, e, mag, bv) => {
      dir.set([F.x[0] * e[0] + F.x[1] * e[1] + F.x[2] * e[2], F.y[0] * e[0] + F.y[1] * e[1] + F.y[2] * e[2], F.z[0] * e[0] + F.z[1] * e[1] + F.z[2] * e[2]], i * 3);
      const t = Math.min(1, Math.max(0, (bv + 0.3) / 1.9));
      col.set([0.62 + 0.55 * t, 0.78 + 0.08 * Math.sin(t * 3), 1.12 - 0.72 * t, Math.pow(10, -0.4 * (mag - 2.2) * 0.82)], i * 4);
    };
    for (let i = 0; i < n; i++) {
      const ra = (v.getUint16(i * 6, true) / 65535) * TAU, dec = (v.getUint16(i * 6 + 2, true) / 65535 - 0.5) * Math.PI;
      put(i, [Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec)], raw[i * 6 + 4] / 36 - 1.5, raw[i * 6 + 5] / 100 - 0.4);
    }
    const pole = eq(192.859, 27.128);
    for (let i = n; i < n + faint; i++) { // fainter than the catalogue goes, and thicker along the galaxy
      let e;
      do { const z = R() * 2 - 1, a = R() * TAU, r = Math.sqrt(1 - z * z); e = [Math.cos(a) * r, Math.sin(a) * r, z]; } while (R() > 0.16 + 0.84 * Math.exp(-((dot(e, pole) / 0.17) ** 2)));
      put(i, e, 5.2 + 1.7 * Math.sqrt(R()), R() * 1.4);
    }
    this.n = n + faint;
    this.vao = vertexArray(gl, [{ loc: 0, size: 3, data: dir }, { loc: 1, size: 4, data: col }]);
    this.programs = { stars: new Program(gl, 'stars', STAR_VS, POINT_FS) };
    // Galactic axes, so the Milky Way runs through the right constellations.
    const centre = eq(266.405, -28.936), side = cross(pole, centre);
    const row = (g) => [dot(F.x, g), dot(F.y, g), dot(F.z, g)];
    const [gx, gy, gz] = [row(centre), row(pole), row(side)];
    this.galaxy = new Float32Array([gx[0], gy[0], gz[0], gx[1], gy[1], gz[1], gx[2], gy[2], gz[2]]);
  }

  #go(stage, cam, v, t, mirrored) {
    if (!v.stars) return;
    const { gl } = this, u = stage.sky.uniforms();
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.programs.stars.use({ ...u, uVP: cam.vp, uCam: v.eye, uGain: v.stars * (mirrored ? 0.4 : 1), uPx: (mirrored ? stage.mirror.h : stage.h) / 900, uTime: t, uMirrored: mirrored ? 1 : 0 });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }
  draw(stage, cam, v, t) { this.#go(stage, cam, v, t, false); }
  mirror(stage, cam, v, t) {
    this.gl.depthMask(false);
    this.#go(stage, cam, v, t, true);
    this.gl.disable(this.gl.BLEND);
    this.gl.depthMask(true);
  }
}
const eq = (ra, dec) => [Math.cos(ra * DEG) * Math.cos(dec * DEG), Math.sin(ra * DEG) * Math.cos(dec * DEG), Math.sin(dec * DEG)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* --------------------------------------------------------------- everyone */

const CROWD_VS = `
layout(location=0) in vec4 aSeed; layout(location=1) in vec2 aWe2; layout(location=2) in vec2 aOne2;
uniform mat4 uVP; uniform vec3 uCam, uAt;
uniform vec4 uCrowd;  // rise, gather, become, fade
uniform vec4 uShape;  // we: cap height, base height; one: cap height, base height
uniform float uTime, uPx, uGain, uMirrored, uBelow, uSpread;
uniform vec3 uAbsorb;
out vec4 vC;
float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * x * (x * (x * 6.0 - 15.0) + 10.0); }
vec3 swirl(vec3 p, float t) {
  return vec3(sin(p.y * 0.071 + t * 0.31) + sin(p.z * 0.043 - t * 0.23), sin(p.z * 0.059 + t * 0.27) + sin(p.x * 0.037 + t * 0.19), sin(p.x * 0.067 - t * 0.29) + sin(p.y * 0.049 + t * 0.21));
}
void main() {
  vec2 aWe = aWe2 * 2.0, aOne = aOne2 * 2.0; // stored halved, to fit a signed short
  float a = aSeed.x * 6.28318530718, r = uSpread * sqrt(aSeed.y);
  vec3 home = uAt + vec3(cos(a) * r, 0, sin(a) * r * 0.82);

  // Rising: up from the dark, each in its own time, then resting on the water.
  float up = ease((uCrowd.x * 1.6 - aSeed.z * 0.6));
  float deep = mix(-26.0 - 44.0 * aSeed.w, 0.35, up);
  vec3 p = home + vec3(sin(uTime * 0.7 + aSeed.w * 40.0) * 0.6, deep + sin(uTime * 0.9 + home.x * 0.12) * 0.25, cos(uTime * 0.6 + aSeed.z * 40.0) * 0.6);

  // Gathering: a slow wheel that tightens into a word.
  float g = ease(uCrowd.y * 1.7 - (0.35 * aSeed.z + 0.35 * aSeed.y));
  vec3 we = uAt + vec3(aWe.x * uShape.x, uShape.y + aWe.y * uShape.x, (aSeed.w - 0.5) * uShape.x * 0.16);
  float turn = (1.0 - g) * g * 5.2 * (0.6 + aSeed.w);
  vec3 c = p - uAt; float cs = cos(turn), sn = sin(turn);
  c.xz = mat2(cs, sn, -sn, cs) * c.xz;
  vec3 mid = uAt + c * vec3(1.0 - 0.5 * g, 1, 1.0 - 0.5 * g) + vec3(0, 46.0 * sin(g * 3.14159) * (0.25 + aSeed.w), 0);
  p = mix(mid, we, g) + swirl(we * 1.3 + aSeed.xyz * 9.0, uTime) * (g * (1.0 - g) * 26.0 + g * 0.22);

  // Becoming: everyone falls into one upright line.
  float order = 0.45 * aSeed.z + 0.25 * abs(aWe.x) / 1.2;
  float k = ease(uCrowd.z * 1.75 - order);
  if (k > 0.0) {
    float flow = fract(aOne.y * 0.9 + uTime * 0.05 * (0.5 + aSeed.w));
    vec3 one = uAt + vec3(aOne.x * uShape.z, uShape.w + aOne.y * uShape.z, (aSeed.w - 0.5) * uShape.z * 0.12);
    vec3 d = p - uAt; float w = (1.0 - k) * k * 7.0 * (0.7 + 0.6 * aSeed.x), cw = cos(w), sw = sin(w);
    d.xz = mat2(cw, sw, -sw, cw) * d.xz;
    p = mix(uAt + d, one, k) + swirl(one + aSeed.xyz * 20.0, uTime * 1.6) * (k * (1.0 - k) * 9.0 + 0.05);
  }

  vec3 v = p - uCam; float dist = length(v);
  float sea = p.y < 0.0 ? 1.0 : 0.0;
  if (uMirrored > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1);

  float tw = 0.65 + 0.35 * sin(uTime * (1.5 + aSeed.w * 4.0) + aSeed.z * 60.0);
  // Warm and cool mixed, the way windows are; white once they agree.
  vec3 col = mix(mix(vec3(1.0, 0.60, 0.26), vec3(0.55, 0.80, 1.0), step(0.74, aSeed.w)), vec3(1.0, 0.86, 0.66), 0.35 * g);
  col = mix(col, vec3(1.0, 0.90, 0.74), k);
  float size = mix(mix(0.34, 0.24, g), 0.20, k) * (0.6 + aSeed.x * 0.8);
  float px = size * uPx / max(gl_Position.w, 0.1);
  float lum = min(px * px, 1.0) * tw * uGain * mix(1.0, 0.62, g) * mix(1.0, 0.8, k) * uCrowd.w;
  if (uBelow > 0.5) {
    if (sea < 0.5) lum = 0.0;
    col = mix(col, vec3(0.45, 0.95, 0.95), 0.55) * exp(-uAbsorb * dist * 0.55); px = px * 2.6 + 1.2; lum *= 1.5;
  } else if (sea > 0.5) lum *= exp(p.y * 0.35) * 0.35;
  lum *= smoothstep(0.6, 3.0, dist);
  vC = vec4(col * 3.4, lum);
  gl_PointSize = clamp(px, 1.0, 26.0);
  if (lum < 0.002) gl_Position = vec4(2, 2, 2, 1);
}`;

export class Crowd {
  constructor(gl, n) {
    this.gl = gl;
    this.n = n;
    const R = rng(8), seed = new Uint16Array(n * 4);
    for (let i = 0; i < n * 4; i++) seed[i] = R() * 65535;
    const pack = (a) => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.max(-1, Math.min(1, a[i] / 2)) * 32767; return o; };
    this.vao = vertexArray(gl, [
      { loc: 0, size: 4, type: gl.UNSIGNED_SHORT, norm: true, data: seed },
      { loc: 1, size: 2, type: gl.SHORT, norm: true, data: pack(scatter('we', n, 3)) },
      { loc: 2, size: 2, type: gl.SHORT, norm: true, data: pack(scatter('I', n, 5)) },
    ]);
    this.programs = { crowd: new Program(gl, 'crowd', CROWD_VS, POINT_FS) };
  }

  #go(stage, cam, v, t, { mirrored = 0, below = 0, share = 1, h = stage.h }) {
    const c = v.crowd;
    if (!c || c.fade <= 0.001) return;
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    // Fewer lights on a slower machine should not mean a dimmer crowd.
    const gain = (c.gain ?? 1) * Math.pow(420000 / this.n, 0.55) * Math.pow(1 / share, 0.7);
    this.programs.crowd.use({
      uVP: cam.vp, uCam: v.eye, uAt: c.at, uCrowd: [c.rise, c.gather, c.become, c.fade], uShape: c.shape, uSpread: c.spread ?? 420,
      uTime: t, uPx: h / (2 * cam.half), uGain: gain, uMirrored: mirrored, uBelow: below, uAbsorb: v.absorb || [0.22, 0.07, 0.055],
    });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, Math.floor(this.n * share));
  }
  draw(stage, cam, v, t) { if (!v.under || v.eye[1] > -0.5) this.#go(stage, cam, v, t, {}); }
  mirror(stage, cam, v, t) {
    this.gl.depthMask(false);
    this.#go(stage, cam, v, t, { mirrored: 1, share: 0.4, h: stage.mirror.h });
    this.gl.disable(this.gl.BLEND);
    this.gl.depthMask(true);
  }
  /** Seen through water: drawn after the water has taken its share of the light. */
  air(stage, cam, v, t) { if (v.under) this.#go(stage, cam, v, t, { below: 1, share: 0.5, h: stage.airT.h }); }
}

/* --------------------------------------------------------------- lanterns */

const LANTERN_VS = `
${ENV_GLSL}
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aCol; layout(location=2) in vec4 aBeat; layout(location=3) in float aLevel;
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime, uPx, uMin, uMirrored, uGain, uNow, uHot;
out vec4 vC;
void main() {
  vec3 p = aPos.xyz; float d = length(p - uCam);
  // aBeat: when it is lit, period, share of the period spent dark, phase.
  float on = smoothstep(aBeat.x, aBeat.x + 0.10, uNow), wink = 1.0 + 1.6 * exp(-pow((uNow - aBeat.x - 0.10) / 0.10, 2.0));
  float ph = fract(uTime / aBeat.y + aBeat.w), dark = aBeat.z > 0.0 ? smoothstep(0.0, 0.05, ph) * smoothstep(aBeat.z + 0.05, aBeat.z, ph) : 0.0;
  float hot = abs(float(gl_VertexID) - uHot) < 0.5 ? 1.0 : 0.0;
  if (uMirrored > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1);
  float px = aPos.w * uPx / max(gl_Position.w, 0.1), size = max(px, uMin) * (1.0 + hot * 1.2);
  float lum = min(1.0, pow(px / size, 0.8)) * on * wink * aLevel * (1.0 - 0.9 * dark) * uGain * (1.0 + hot * 1.5);
  vC = vec4(mix(aCol.rgb, vec3(1.0, 0.95, 0.85), hot * 0.4) * (1.0 - fogAmount(uCam, p - uCam, d)), lum);
  gl_PointSize = clamp(size, 1.0, 64.0);
  if (lum < 0.003) gl_Position = vec4(2, 2, 2, 1);
}`;
const LANTERN_FS = `
in vec4 vC; out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q);
  if (d > 1.0) discard;
  float k = 1.0 - d, core = smoothstep(0.16, 0.02, d);
  o = vec4((vC.rgb * (k * k * k * 1.1) + mix(vC.rgb, vec3(1), 0.55) * core * 7.0) * vC.a, 0);
}`;

/** One light per thing worth finding. items: [{pos, colour: [r,g,b], size, on, period, dark, phase}]; `levels` can turn each one down. */
export class Lanterns {
  constructor(gl, items) {
    this.gl = gl;
    this.n = items.length;
    const F = (k) => new Float32Array(items.flatMap(k));
    this.vao = vertexArray(gl, [
      { loc: 0, size: 4, data: F((i) => [...i.pos, i.size ?? 2]) },
      { loc: 1, size: 4, data: F((i) => [...i.colour, 1]) },
      { loc: 2, size: 4, data: F((i) => [i.on ?? -1, i.period ?? 6, i.dark ?? 0, i.phase ?? 0]) },
    ]);
    this.levels = new Float32Array(this.n).fill(1);
    this.levelBuffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.levelBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.levels, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.programs = { lantern: new Program(gl, 'lanterns', LANTERN_VS, LANTERN_FS) };
  }
  /** Call after changing `levels`. */
  refresh() {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.levelBuffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.levels);
  }
  #go(stage, cam, v, t, mirrored) {
    if (!v.lanterns) return;
    const { gl } = this, h = mirrored ? stage.mirror.h : stage.h;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.programs.lantern.use({
      ...stage.common, uVP: cam.vp, uTime: t, uPx: h / (2 * cam.half), uMin: Math.max(2.2, h / 300), uMirrored: mirrored ? 1 : 0,
      uGain: (v.lanterns.gain ?? 1) * (mirrored ? v.lanterns.wet ?? 1.6 : 1), uNow: v.lanterns.now ?? 0, uHot: v.lanterns.hot ?? -1,
    });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }
  draw(stage, cam, v, t) { this.#go(stage, cam, v, t, false); }
  mirror(stage, cam, v, t) { this.gl.depthMask(false); this.#go(stage, cam, v, t, true); this.gl.disable(this.gl.BLEND); this.gl.depthMask(true); }
}

/* ---------------------------------------------------------------- bubbles */

const BUBBLE_VS = `
layout(location=0) in vec4 aSeed;
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime, uPx, uGain;
out vec4 vC;
void main() {
  vec3 box = vec3(13, 11, 13);
  vec3 p = aSeed.xyz * box; float s = aSeed.w;
  p.y += uTime * (0.5 + s * 1.3); p.x += sin(uTime * (2.0 + s * 3.0) + s * 50.0) * 0.10;
  p = uCam + mod(p - uCam, box) - box * 0.5;
  gl_Position = uVP * vec4(p, 1);
  float d = length(p - uCam);
  gl_PointSize = clamp((0.008 + 0.05 * pow(s, 5.0)) * uPx / max(gl_Position.w, 0.1), 1.0, 90.0);
  vC = vec4(vec3(0.55, 0.95, 0.95) * exp(-vec3(0.35, 0.12, 0.10) * d), uGain * smoothstep(0.25, 0.9, d) * smoothstep(6.5, 3.5, d) * step(p.y, -0.15));
}`;
const BUBBLE_FS = `
in vec4 vC; out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q);
  if (d > 1.0) discard;
  float rim = smoothstep(0.45, 0.95, d) * smoothstep(1.0, 0.9, d);
  float hi = smoothstep(0.30, 0.0, length(q - vec2(-0.35, -0.42))) + 0.5 * smoothstep(0.22, 0.0, length(q - vec2(0.35, 0.45)));
  o = vec4(vC.rgb * vC.a * (rim * 0.55 + hi * 1.4 + 0.035), 0);
}`;

export class Bubbles {
  constructor(gl, n = 1400) {
    this.gl = gl;
    this.n = n;
    const R = rng(33), d = new Float32Array(n * 4).map(() => R());
    this.vao = vertexArray(gl, [{ loc: 0, size: 4, data: d }]);
    this.programs = { bubbles: new Program(gl, 'bubbles', BUBBLE_VS, BUBBLE_FS) };
  }
  air(stage, cam, v, t) {
    if (!v.under || !v.bubbles) return;
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.programs.bubbles.use({ uVP: cam.vp, uCam: v.eye, uTime: t, uPx: stage.airT.h / (2 * cam.half), uGain: v.bubbles });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.POINTS, 0, this.n);
  }
}
