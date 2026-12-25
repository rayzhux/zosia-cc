/** Rain, lightning and gulls. */

import { Program, vertexArray } from './gl.js';
import { ENV_GLSL } from './sky.js';
import { BEAM_GLSL } from './ocean.js';
import { rng, TAU, v3, clamp } from './math.js';

const RAIN_VS = `${ENV_GLSL}${BEAM_GLSL}
layout(location=0) in vec4 aSeed;
uniform mat4 uVP; uniform vec3 uCam, uSlant; uniform float uTime, uAmount, uFlash;
out vec3 vC;
void main() {
  vec3 box = vec3(34, 22, 34), p = aSeed.xyz * box;
  vec3 vel = uSlant * (0.85 + aSeed.w * 0.3);
  p += vel * uTime;
  p = uCam + mod(p - uCam, box) - box * 0.5;
  vec3 tail = p - vel * 0.034 * float(gl_VertexID & 1);
  gl_Position = uVP * vec4(tail, 1);
  float d = length(p - uCam);
  vec3 lit = env(normalize(vec3(p.x - uCam.x, 6.0, p.z - uCam.z)), 5.0) * 0.55 + beamAt(p) * 0.35 + uFlash * 0.25;
  vC = lit * uAmount * smoothstep(17.0, 6.0, d) * smoothstep(0.6, 2.5, d) * (float(gl_VertexID & 1) > 0.5 ? 0.15 : 0.55) * step(0.0, p.y);
}`;
const LINE_FS = 'in vec3 vC; out vec4 o; void main() { o = vec4(vC, 0); }';

export class Rain {
  constructor(gl, n = 9000) {
    this.gl = gl;
    this.n = n;
    const R = rng(5), d = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) { const s = [R(), R(), R(), R()]; d.set(s, i * 8); d.set(s, i * 8 + 4); }
    this.vao = vertexArray(gl, [{ loc: 0, size: 4, data: d }]);
    this.programs = { rain: new Program(gl, 'rain', RAIN_VS, LINE_FS) };
  }
  draw(stage, cam, v, t) {
    if (!v.rain || (v.under && v.eye[1] < -0.5)) return;
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.programs.rain.use({ ...stage.common, uVP: cam.vp, uSlant: v.slant || [5, -19, 3], uAmount: v.rain, uFlash: v.flash || 0 });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.LINES, 0, Math.floor(this.n * Math.min(1, v.rain)) * 2);
  }
}

const BOLT_VS = `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aQ;
uniform mat4 uVP; uniform float uAspect, uWidth;
out float vS; out float vW;
void main() {
  vec4 a = uVP * vec4(aP.xyz, 1), b = uVP * vec4(aQ.xyz, 1);
  vec2 d = normalize((b.xy / b.w - a.xy / a.w) * vec2(uAspect, 1) + 1e-6), n = vec2(-d.y, d.x) / vec2(uAspect, 1);
  float s = float(gl_VertexID & 1) * 2.0 - 1.0; bool end = (gl_VertexID & 2) == 2;
  vec4 p = end ? b : a; p.xy += n * s * uWidth * aP.w * p.w; gl_Position = p; vS = s; vW = aP.w;
}`;
const BOLT_FS = 'in float vS; in float vW; uniform float uPower; out vec4 o; void main() { float k = 1.0 - abs(vS); o = vec4(vec3(0.72, 0.84, 1.0) * uPower * (pow(k, 3.0) * 26.0 + k * 1.2) * vW, 0); }';

/**
 * Lightning keeps a calendar: strike k happens at a fixed time in a fixed
 * place, never more than one double flash every few seconds.
 */
export function lightning(t, { every = 6.5, seed = 0, at = [0, 0, -900], spread = 700 } = {}) {
  const k = Math.floor(t / every), R = rng(k * 7919 + seed), t0 = k * every + R() * (every - 1.6), a = t - t0;
  const pulse = (x, d) => (x < 0 ? 0 : Math.min(1, x / 0.03) * Math.exp(-x / d));
  return { id: k, power: pulse(a, 0.16) + 0.55 * pulse(a - 0.34, 0.24), pos: [at[0] + (R() - 0.5) * 2 * spread, 0, at[2] - R() * spread * 0.8] };
}

export class Bolt {
  constructor(gl) {
    this.gl = gl;
    this.buf = gl.createBuffer();
    this.max = 420;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.max * 32, gl.DYNAMIC_DRAW);
    this.vao = vertexArray(gl, [{ buffer: this.buf, stride: 32, divisor: 1, views: [{ loc: 0, size: 4 }, { loc: 1, size: 4, offset: 16 }] }]);
    this.programs = { bolt: new Program(gl, 'bolt', BOLT_VS, BOLT_FS) };
  }
  #grow(L) {
    const R = rng(L.id * 31 + 5), seg = [];
    const run = (p, q, w, depth) => {
      let pts = [p, q];
      for (let s = 0; s < 6 - depth; s++) {
        const o = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], l = v3.len(v3.sub(b, a)) * 0.17;
          o.push([(a[0] + b[0]) / 2 + (R() - 0.5) * l * 2, (a[1] + b[1]) / 2 + (R() - 0.5) * l * 0.8, (a[2] + b[2]) / 2], b);
        }
        pts = o;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        seg.push([...pts[i], w, ...pts[i + 1], w]);
        if (depth < 2 && R() < 0.13) { const l = v3.sub(q, p); run(pts[i], v3.add(pts[i], [l[0] * 0.3 + (R() - 0.5) * 260, l[1] * R() * 0.45, 0]), w * 0.42, depth + 1); }
      }
    };
    run([L.pos[0] + (R() - 0.5) * 300, 760, L.pos[2]], L.pos, 1, 0);
    this.count = Math.min(seg.length, this.max);
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(seg.slice(0, this.count).flat()));
    this.id = L.id;
  }
  draw(stage, cam, v) {
    const L = v.bolt;
    if (!L || L.power < 0.02 || v.under) return;
    if (this.id !== L.id) this.#grow(L);
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    this.programs.bolt.use({ uVP: cam.vp, uAspect: stage.aspect, uWidth: 0.0042, uPower: L.power });
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }
}

const GULL_VS = `${ENV_GLSL}
layout(location=0) in vec3 aV; layout(location=1) in vec4 aSeed;
uniform mat4 uVP; uniform vec3 uCam, uAt, uRange, uSunDir, uSunLight; uniform float uTime, uMirrored;
out vec3 vC;
void main() {
  float sp = 0.05 + aSeed.x * 0.05, a = uTime * sp + aSeed.y * 6.283, b = uTime * sp * 1.7 + aSeed.z * 6.283;
  vec3 c = uAt + (aSeed.xyz - 0.5) * uRange + vec3(cos(a) * 16.0, sin(b) * 2.5, sin(a) * 11.0);
  vec3 f = normalize(vec3(-sin(a) * 16.0, cos(b) * 1.2, cos(a) * 11.0)), r = normalize(cross(f, vec3(0, 1, 0)));
  r = normalize(r + vec3(0, 0.35 * sin(a * 2.0), 0)); vec3 u = cross(r, f);
  // Flap, then glide.
  float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.5 + aSeed.w * 20.0)), w = sin(uTime * (8.0 + aSeed.w * 3.0) + aSeed.z * 30.0) * (1.0 - glide) * 0.75 + 0.16;
  float s = abs(aV.x), lift = s < 0.45 ? s * w : 0.45 * w + (s - 0.45) * (w * 0.4 - 0.22);
  vec3 p = c + (r * aV.x + f * aV.z + u * (aV.y + lift * 1.1)) * 1.25;
  vec3 n = normalize(u - r * sign(aV.x) * w * 0.8);
  float d = length(p - uCam), nl = max(abs(dot(n, uSunDir)) * 0.7 + 0.3, 0.0);
  vec3 col = mix(vec3(0.86, 0.86, 0.84), vec3(0.10, 0.10, 0.11), smoothstep(0.88, 0.96, s));
  vC = col * (env(vec3(0, 1, 0), 6.0) * 0.8 + uSunLight * nl * 0.45);
  vC = mix(vC, fogColour(normalize(p - uCam)), fogAmount(uCam, p - uCam, d));
  if (uMirrored > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1);
}`;
const GULL_FS = 'in vec3 vC; out vec4 o; void main() { o = vec4(vC, 300.0); }';

export class Gulls {
  constructor(gl, n = 34) {
    this.gl = gl;
    this.n = n;
    const T = [];
    for (const s of [-1, 1]) {
      const a = [0, 0, 0.16], b = [0, 0, -0.10], c = [s * 0.45, 0, 0.17], d = [s * 0.45, 0, -0.05], e = [s * 1.02, 0, -0.10];
      T.push(...a, ...c, ...b, ...b, ...c, ...d, ...c, ...e, ...d);
    }
    T.push(-0.05, 0, 0.1, 0.05, 0, 0.1, 0, 0.03, 0.36, -0.05, 0, 0.1, 0.05, 0, 0.1, 0, 0, -0.26, -0.09, 0, -0.34, 0.09, 0, -0.34, 0, 0, -0.14);
    const R = rng(17), s = new Float32Array(n * 4).map(() => R());
    this.count = T.length / 3;
    this.vao = vertexArray(gl, [{ loc: 0, size: 3, data: new Float32Array(T) }, { loc: 1, size: 4, data: s, divisor: 1 }]);
    this.programs = { gulls: new Program(gl, 'gulls', GULL_VS, GULL_FS) };
  }
  #go(stage, cam, v, t, m) {
    if (!v.gulls) return;
    const { gl } = this;
    gl.disable(gl.BLEND);
    this.programs.gulls.use({ ...stage.common, uVP: cam.vp, uAt: v.gulls.at, uRange: v.gulls.range, uMirrored: m });
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, Math.floor(this.n * (v.gulls.share ?? 1)));
  }
  draw(stage, cam, v, t) { this.gl.depthMask(true); this.#go(stage, cam, v, t, 0); this.gl.depthMask(false); this.gl.enable(this.gl.BLEND); }
  mirror(stage, cam, v, t) { this.#go(stage, cam, v, t, 1); }
}
