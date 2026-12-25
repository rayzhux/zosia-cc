/** The International Code of Signals, flown from a line and pulled about by the wind. */

import { Program, texture, vertexArray } from './gl.js';
import { ENV_GLSL } from './sky.js';
import { v3 } from './math.js';

const W = '#f6f2e8', B = '#1c4fa0', R = '#d3302b', Y = '#ffc92e', K = '#14181d';
const rect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const poly = (g, c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
const rows = (...c) => (g) => c.forEach((k, i) => rect(g, k, 0, i / c.length, 1, 1 / c.length + 0.01));
const cols = (...c) => (g) => c.forEach((k, i) => rect(g, k, i / c.length, 0, 1 / c.length + 0.01, 1));
const cross = (bg, c, saltire) => (g) => {
  rect(g, bg, 0, 0, 1, 1);
  if (!saltire) { rect(g, c, 0.4, 0, 0.2, 1); rect(g, c, 0, 0.38, 1, 0.24); return; }
  g.strokeStyle = c; g.lineWidth = 0.2; g.beginPath(); g.moveTo(-0.1, -0.1); g.lineTo(1.1, 1.1); g.moveTo(1.1, -0.1); g.lineTo(-0.1, 1.1); g.stroke();
};
const boxed = (...c) => (g) => c.forEach((k, i) => { const d = (i * 0.5) / c.length; rect(g, k, d, d, 1 - 2 * d, 1 - 2 * d); });
const quarters = (a, b) => (g) => { rect(g, a, 0, 0, 1, 1); rect(g, b, 0.5, 0, 0.5, 0.5); rect(g, b, 0, 0.5, 0.5, 0.5); };

/** Each flag on the unit square, hoist at the left. */
export const CODE = {
  a: cols(W, B), b: cols(R), c: rows(B, W, R, W, B), d: rows(Y, B, B, Y), e: rows(B, R),
  f: (g) => { rect(g, W, 0, 0, 1, 1); poly(g, R, [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]); },
  g: cols(Y, B, Y, B, Y, B), h: cols(W, R),
  i: (g) => { rect(g, Y, 0, 0, 1, 1); g.fillStyle = K; g.beginPath(); g.ellipse(0.5, 0.5, 0.21, 0.28, 0, 0, 7); g.fill(); },
  j: rows(B, W, B), k: cols(Y, B), l: quarters(Y, K), m: cross(B, W, true),
  n: (g) => { rect(g, W, 0, 0, 1, 1); for (let i = 0; i < 16; i++) if ((i + (i >> 2)) % 2 === 0) rect(g, B, (i % 4) / 4, (i >> 2) / 4, 0.25, 0.25); },
  o: (g) => { rect(g, R, 0, 0, 1, 1); poly(g, Y, [0, 0], [1, 1], [0, 1]); },
  p: boxed(B, B, W, W), q: cols(Y), r: cross(R, Y), s: boxed(W, W, B, B), t: cols(R, W, B), u: quarters(R, W), v: cross(W, R, true), w: boxed(B, W, R), x: cross(W, B),
  y: (g) => { rect(g, Y, 0, 0, 1, 1); g.strokeStyle = R; g.lineWidth = 0.13; for (let i = -4; i < 6; i++) { g.beginPath(); g.moveTo(i * 0.36 - 0.1, 1.1); g.lineTo(i * 0.36 + 1.1, -0.1); g.stroke(); } },
  z: (g) => { poly(g, K, [0, 0], [0.5, 0.5], [0, 1]); poly(g, Y, [0, 0], [1, 0], [0.5, 0.5]); poly(g, B, [1, 0], [1, 1], [0.5, 0.5]); poly(g, R, [0, 1], [1, 1], [0.5, 0.5]); },
};

const VS = `
layout(location=0) in vec2 aUV; layout(location=1) in vec4 aTop; layout(location=2) in vec4 aFoot;
uniform mat4 uVP; uniform vec3 uWindDir; uniform float uTime, uMirrored, uHoist;
out vec2 vUV; out vec3 vP, vN; flat out float vLetter;
vec3 at(float u, float v, float ph) {
  vec3 p = mix(aTop.xyz, aFoot.xyz, v), side = normalize(cross(uWindDir, vec3(0, 1, 0)));
  float w = u * 5.2 - uTime * 8.5 + ph;
  p += uWindDir * u * 3.5 * (0.94 + 0.03 * sin(w)) + side * (sin(w) * 0.34 + sin(w * 0.53 + v * 2.0) * 0.26) * smoothstep(0.0, 0.7, u);
  p.y += (-0.36 * u * u + 0.12 * sin(w * 0.8 + 1.0) * u) ;
  return p;
}
void main() {
  float ph = aFoot.w * 6.28;
  vec3 p = at(aUV.x, aUV.y, ph), du = at(aUV.x + 0.02, aUV.y, ph) - p, dv = at(aUV.x, aUV.y + 0.02, ph) - p;
  vN = normalize(cross(du, dv)); vP = p; vUV = aUV; vLetter = aTop.w;
  if (aFoot.w > uHoist) p.y -= 9000.0;
  if (uMirrored > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1);
}`;
const FS = `${ENV_GLSL}
in vec2 vUV; in vec3 vP, vN; flat in float vLetter;
uniform sampler2D uFlags, uGrain; uniform vec3 uCam, uSunDir, uSunLight, uMoonLight; uniform float uMirrored;
out vec4 o;
void main() {
  if (vLetter < 1.5 && vUV.x > 0.70 && abs(vUV.y - 0.5) < (vUV.x - 0.70) * 1.1) discard;
  vec2 cell = vec2(mod(vLetter, 8.0), floor(vLetter / 8.0)), uv = (cell + clamp(vUV, 0.02, 0.98)) / vec2(8, 4);
  vec3 a = texture(uFlags, uv).rgb; a = a * a; vec3 V = normalize(uCam - vP), N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  float nl = dot(N, uSunDir), weave = 0.9 + 0.2 * texture(uGrain, vUV * 6.0).g;
  vec3 col = a * weave * (env(normalize(vec3(N.x, abs(N.y) + 0.2, N.z)), 5.0) * 0.9 + uSunLight * (max(nl, 0.0) * 0.55 + max(-nl, 0.0) * 0.34) + uMoonLight * 0.2);
  float d = length(uCam - vP); col = mix(col, fogColour(-V), fogAmount(uCam, vP - uCam, d));
  o = vec4(col, uMirrored > 0.5 ? 1.0 : d);
}`;

export class Flags {
  /** lines: [{word, from: [x,y,z], to: [x,y,z], start}] with start as a share of the line. */
  constructor(gl, lines, hoist = 2.5) {
    this.gl = gl;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 1024; c.height = 384;
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach((l, i) => {
      g.save(); g.beginPath(); g.rect((i % 8) * 128, (i >> 3) * 96, 128, 96); g.clip();
      g.translate((i % 8) * 128, (i >> 3) * 96); g.scale(128, 96); CODE[l](g); g.restore();
    });
    this.tex = texture(gl, { w: 1024, h: 384, image: c, mips: true, aniso: 4 });
    const top = [], foot = [], nx = 14, ny = 5, uv = [], idx = [];
    let n = 0;
    const total = lines.reduce((s, l) => s + l.word.replace(/ /g, '').length, 0);
    for (const l of lines) {
      const d = v3.sub(l.to, l.from), len = v3.len(d), dir = v3.mul(d, 1 / len);
      let s = l.start * len;
      for (const ch of l.word) {
        if (ch === ' ') { s += hoist * 0.6; continue; }
        const a = v3.add(l.from, v3.mul(dir, s)), b = v3.add(l.from, v3.mul(dir, s + hoist));
        top.push(...a, ch.charCodeAt(0) - 97); foot.push(...b, (n + 0.5) / total);
        s += hoist * 1.1; n++;
      }
    }
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) uv.push(x / nx, y / ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * (nx + 1) + x, j = i + nx + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
    this.vao = vertexArray(gl, [
      { loc: 0, size: 2, data: new Float32Array(uv) },
      { loc: 1, size: 4, data: new Float32Array(top), divisor: 1 },
      { loc: 2, size: 4, data: new Float32Array(foot), divisor: 1 },
    ], new Uint16Array(idx));
    this.count = idx.length;
    this.n = n;
    this.programs = { flags: new Program(gl, 'flags', VS, FS) };
  }
  #go(stage, cam, v, t, m) {
    if (!v.flags) return;
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    this.programs.flags.use({ ...stage.common, uVP: cam.vp, uFlags: this.tex, uWindDir: v.wind || [0.92, 0, -0.39], uMirrored: m, uHoist: v.flags });
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, this.n);
  }
  draw(stage, cam, v, t) { this.#go(stage, cam, v, t, 0); this.gl.depthMask(false); this.gl.enable(this.gl.BLEND); }
  mirror(stage, cam, v, t) { this.#go(stage, cam, v, t, 1); }
}
