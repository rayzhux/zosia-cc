/**
 * The stage: takes a description of a moment (where the camera is, where the
 * sun is, what the weather is doing) and puts it on screen. It knows nothing
 * about scrolling, stories or pages.
 */

import {
  createContext, Program, SCREEN_VS, texture, framebuffer, renderbuffer, bind, drawScreen, mipmap,
} from './gl.js';
import { Sky, SKY_GLSL, ENV_GLSL, sunTransmittance, direction, exposureFor } from './sky.js';
import { Ocean } from './ocean.js';
import { SOLID_VS, SOLID_FS, SHADOW_VS, SHADOW_FS } from './solid.js';
import { DOWN_FS, UP_FS, SHAFT_FS, AIR_FS, FINAL_FS } from './post.js';
import { m4, v3, DEG, TAU, clamp, lerp } from './math.js';

const TIERS = {
  high: { fft: 256, seaGrid: [420, 340], env: 1024, dome: 4096, domeTiles: 48, cloudSteps: 44, shadow: 2048, msaa: 4, pixels: 2.3e6, mirror: 0.6, aniso: 8, crowd: 420000 },
  medium: { fft: 256, seaGrid: [300, 260], env: 1024, dome: 2048, domeTiles: 32, cloudSteps: 36, shadow: 1536, msaa: 4, pixels: 1.5e6, mirror: 0.5, aniso: 4, crowd: 220000 },
  low: { fft: 128, seaGrid: [200, 200], env: 512, dome: 2048, domeTiles: 64, cloudSteps: 28, shadow: 1024, msaa: 0, pixels: 0.85e6, mirror: 0.4, aniso: 2, crowd: 90000 },
};

export function guessTier() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse && small) return 'low';
  if (coarse || cores <= 4) return 'medium';
  return 'high';
}

const BACKDROP_FS = `${SKY_GLSL}
uniform mat4 uInvVP; uniform vec3 uCam, uMoonLight, uSunDisc;
uniform sampler3D uNoise; uniform float uMilky, uMirrored, uMoonSize, uTime;
uniform mat3 uGalaxy;
in vec2 vUV; out vec4 o;
void main() {
  vec4 q = uInvVP * vec4(vUV * 2.0 - 1.0, 1, 1); vec3 d = normalize(q.xyz / q.w - uCam);
  if (uMirrored > 0.5) d.y = -d.y;
  vec3 s = vec3(d.x, max(d.y, 0.0005), d.z); s = normalize(s);
  vec3 air = skyAir(s); vec4 c = cloudLightSmooth(domeUV(s));
  // A little grain along cloud edges, finer than the dome can hold.
  float t = 2.2 / (s.y + 0.06);
  float fine = textureLod(uNoise, vec3(s.xz * t * 1.4, 0.35), 0.0).b * 0.6 + textureLod(uNoise, vec3(s.xz * t * 3.7, 0.7), 0.0).g * 0.4;
  float edge = 4.0 * c.a * (1.0 - c.a);
  c.a = clamp(c.a + (0.5 - fine) * edge * 0.55, 0.0, 1.0);
  c.rgb *= 1.0 + (fine - 0.5) * edge * 0.7;
  if (uMilky > 0.0) {
    vec3 g = uGalaxy * s; float lat = asin(clamp(g.y, -1.0, 1.0)), core = 0.55 + 0.45 * g.x;
    float big = textureLod(uNoise, g * 0.9, 0.0).a, mid = textureLod(uNoise, g * 2.6 + 0.2, 0.0).a, small = textureLod(uNoise, g * 7.3, 0.0).b, dustlike = textureLod(uNoise, g * 21.0 + 0.4, 0.0).b;
    float band = exp(-pow((lat + (big - 0.5) * 0.10) / (0.115 + 0.075 * core), 2.0)) + 0.22 * exp(-pow(lat / 0.42, 2.0));
    // The Great Rift: dust lanes that split the river of stars in two.
    float rift = textureLod(uNoise, g * vec3(1.7, 3.6, 1.7) + 0.5, 0.0).a * 0.55 + textureLod(uNoise, g * 5.4, 0.0).g * 0.28 + small * 0.17;
    float dust = smoothstep(0.44, 0.64, rift) * exp(-pow((lat + 0.012) / 0.085, 2.0));
    vec3 mw = mix(vec3(0.44, 0.54, 0.80), vec3(1.0, 0.84, 0.66), clamp(core * exp(-pow(lat / 0.11, 2.0)) * 1.15, 0.0, 1.0));
    float knots = pow(big * 0.45 + mid * 0.40 + small * 0.25, 2.1) * (0.55 + 0.9 * dustlike);
    air += mw * band * knots * (1.0 - dust * 0.88) * uMilky * (0.35 + 0.9 * core) * smoothstep(0.0, 0.20, s.y);
  }
  vec3 col = air * c.a + lightClouds(s, c, air);
  // The disc, flattened and reddened where the air is thick.
  float cs = dot(s, uSunDir); vec3 disc = uSunDisc;
  col += disc * smoothstep(0.99996, 0.999985, cs) * c.a * c.a;
  col += disc * 0.0012 * exp(-(1.0 - cs) * 900.0) * c.a;
  if (uMoonLight.g > 0.0) {
    float cm = dot(s, uMoonDir), rad = uMoonSize;
    vec3 mx = normalize(cross(vec3(0, 1, 0), uMoonDir)), my = cross(uMoonDir, mx);
    vec2 m = vec2(dot(s, mx), dot(s, my)) / rad; float r2 = dot(m, m);
    if (cm > 0.0 && r2 < 1.0) {
      vec3 n = vec3(m, sqrt(1.0 - r2));
      float maria = textureLod(uNoise, n * 0.31 + 0.1, 0.0).a * 0.6 + textureLod(uNoise, n * 0.9, 0.0).a * 0.4;
      float face = mix(0.42, 1.0, smoothstep(0.42, 0.62, maria));
      col = mix(col, vec3(1.0, 0.96, 0.88) * face * 2.6, smoothstep(1.0, 0.93, r2) * c.a);
    }
    col += uMoonLight * (0.045 * exp(-(1.0 - cm) * 1400.0) + 0.012 * exp(-(1.0 - cm) * 90.0)) * c.a;
  }
  o = vec4(min(col, 3000.0), uMirrored > 0.5 ? 1.0 : 60000.0);
}`;

const COPY_FS = 'uniform sampler2D uSrc; in vec2 vUV; out vec4 o; void main() { o = texture(uSrc, vUV); }';

export class Stage {
  constructor(canvas, { tier = guessTier(), force = false } = {}) {
    this.canvas = canvas;
    const gl = (this.gl = createContext(canvas, { allowSoftware: force }));
    if (!gl) return;
    this.tier = tier;
    this.q = { ...TIERS[tier] };
    this.scale = 1;
    this.passes = [];

    this.sky = new Sky(gl, this.q);
    this.ocean = new Ocean(gl, this.q);
    const S = (name, fs, def) => new Program(gl, name, SCREEN_VS, fs, def);
    this.programs = {
      solid: new Program(gl, 'solid', SOLID_VS, SOLID_FS),
      shadow: new Program(gl, 'shadow', SHADOW_VS, SHADOW_FS),
      backdrop: S('backdrop', BACKDROP_FS),
      down: S('bloom down', DOWN_FS),
      up: S('bloom up', UP_FS),
      shaft: S('shafts', SHAFT_FS),
      air: S('beam', AIR_FS),
      final: S('final', FINAL_FS),
      copy: S('copy', COPY_FS),
    };
    this.black = texture(gl, { w: 1, h: 1, data: new Uint8Array([0, 0, 0, 255]) });
    this.shadowMap = texture(gl, { w: this.q.shadow, h: this.q.shadow, format: 'depth24', compare: true });
    this.shadowFB = framebuffer(gl, [], this.shadowMap);
    this.grain = this.#grain();
    this.solids = [];
  }

  get supported() { return !!this.gl; }

  /** Everything the driver still has to compile, so a caller can wait politely. */
  *pending() {
    for (const set of [this.programs, this.sky.programs, this.ocean.programs, ...this.passes.map((p) => p.programs || {})]) {
      for (const p of Object.values(set)) if (!p.compiled) yield p;
    }
  }

  async ready() {
    while (!this.pending().next().done) await new Promise((r) => setTimeout(r, 16));
    for (const set of [this.programs, this.sky.programs, this.ocean.programs, ...this.passes.map((p) => p.programs || {})]) {
      for (const p of Object.values(set)) p.finish();
    }
  }

  /** Words painted on hulls: one per row of a small atlas. */
  async names(words, font) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 1024;
    const g = c.getContext('2d');
    try { await document.fonts.load(font.replace('$', '100px')); } catch { /* fall back to what is there */ }
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    words.forEach((w, i) => {
      g.save();
      g.font = font.replace('$', '128px');
      const m = g.measureText(w), k = 1000 / m.width;
      g.translate(512, i * 128 + 123);
      g.scale(k, 118 / m.actualBoundingBoxAscent); // accents count: Gdańsk is not Gdansk
      g.fillText(w, 0, 0);
      g.restore();
    });
    this.nameAtlas = texture(this.gl, { w: 1024, h: 1024, image: c, mips: true, aniso: 8 });
  }

  /** Tiling fractal noise in three independent channels. */
  #grain() {
    const { gl } = this, n = 256, data = new Uint8Array(n * n * 4);
    const val = (seed) => {
      const L = [];
      for (let f = 4, a = 1; f <= 128; f *= 2, a *= 0.62) {
        const g = new Float32Array(f * f);
        for (let i = 0; i < f * f; i++) { let h = Math.imul(i + seed * 7919 + f * 131, 0x27d4eb2d); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; g[i] = (h >>> 0) / 4294967296; }
        L.push([f, a, g]);
      }
      const o = new Float32Array(n * n);
      for (const [f, a, g] of L) {
        for (let y = 0; y < n; y++) {
          const fy = (y * f) / n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % f;
          for (let x = 0; x < n; x++) {
            const fx = (x * f) / n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % f;
            const p = g[y0 * f + x0], q = g[y0 * f + x1], r = g[y1 * f + x0], s = g[y1 * f + x1];
            o[y * n + x] += a * (p + (q - p) * sx + (r - p) * sy + (p - q - r + s) * sx * sy);
          }
        }
      }
      let lo = 1e9, hi = -1e9;
      for (const v of o) { if (v < lo) lo = v; if (v > hi) hi = v; }
      return o.map((v) => (v - lo) / (hi - lo));
    };
    for (let c = 0; c < 3; c++) { const v = val(c + 1); for (let i = 0; i < n * n; i++) data[i * 4 + c] = v[i] * 255; }
    for (let i = 0; i < n * n; i++) data[i * 4 + 3] = 255;
    return texture(gl, { w: n, h: n, data, wrap: 'repeat', mips: true, aniso: 4 });
  }

  /** Match the canvas to its box, and the render size to the budget. */
  resize(cssW, cssH, dpr = 1) {
    const { gl, q } = this;
    this.asked = [cssW, cssH, dpr];
    const W = Math.max(2, Math.round(cssW * dpr)), H = Math.max(2, Math.round(cssH * dpr));
    const s = Math.min(1, Math.sqrt((q.pixels * this.scale) / (W * H)));
    const w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s));
    if (this.w === w && this.h === h && this.W === W && this.H === H) return;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    Object.assign(this, { W, H, w, h, aspect: W / H });
    this.#free();
    const T = (tw, th, o = {}) => this.#own(texture(gl, { w: Math.max(1, tw | 0), h: Math.max(1, th | 0), format: 'rgba16f', ...o }));
    const F = (a, d) => { const f = framebuffer(gl, a, d); this.owned.push(() => gl.deleteFramebuffer(f.fbo)); return f; };
    const R = (rw, rh, fmt, n) => { const r = renderbuffer(gl, rw, rh, fmt, n); this.owned.push(() => gl.deleteRenderbuffer(r.renderbuffer)); return r; };

    this.scene = T(w, h);
    this.sceneFB = F([this.scene]);
    const max = Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0]));
    const n = Math.min(q.msaa, max);
    if (n > 1) this.mainFB = F([R(w, h, gl.RGBA16F, n)], R(w, h, gl.DEPTH_COMPONENT24, n));
    else this.mainFB = F([this.scene], R(w, h, gl.DEPTH_COMPONENT24));
    this.multisampled = n > 1;

    const mw = Math.round(w * q.mirror), mh = Math.round(h * q.mirror);
    this.mirror = T(mw, mh, { mips: true });
    this.mirrorFB = F([this.mirror], R(mw, mh, gl.DEPTH_COMPONENT24));

    this.bloom = [];
    for (let i = 1; i <= 7; i++) {
      const bw = w >> i, bh = h >> i;
      if (Math.min(bw, bh) < 3) break;
      const t = T(bw, bh, { format: gl.ext.float ? 'r11g11b10f' : 'rgba16f' });
      this.bloom.push({ t, fb: F([t]) });
    }
    this.shafts = [0, 1].map(() => { const t = T(w >> 2, h >> 2); return { t, fb: F([t]) }; });
    this.airT = T(w >> 1, h >> 1);
    this.airFB = F([this.airT]);
  }

  #own(t) { this.owned.push(() => this.gl.deleteTexture(t.handle)); return t; }
  #free() { for (const f of this.owned || []) f(); this.owned = []; }

  /** Camera matrices. In a tall window the lens widens so the subject still fits. */
  #camera(v) {
    const wide = Math.tan((v.fov * DEG) / 2);
    // fov is the vertical angle at 16:9. Keep most of that width when narrower.
    const half = (this.aspect >= 1.2 ? wide : wide * Math.min(1.75, Math.pow(1.2 / this.aspect, 0.62))) * (v.zoom || 1);
    const fovy = 2 * Math.atan(half);
    const view = m4.view(v.eye, v.target, (v.roll || 0) * DEG);
    const proj = m4.perspective(fovy, this.aspect, v.near || 0.25, 60000);
    if (v.shift) { proj[8] += v.shift[0]; proj[9] += v.shift[1]; }
    const vp = m4.mul(proj, view);
    return { view, proj, vp, inv: m4.invert(vp), fovy, half };
  }

  /** Set the camera without drawing, for working out where things will be. */
  aim(v) { this.cam = this.#camera(v); }

  /** World point to CSS-ish 0..1 screen coordinates, or null behind the lens. */
  project(p) {
    const q = m4.point(this.cam.vp, p);
    return q[3] <= 0 ? null : [q[0] / q[3] / 2 + 0.5, 0.5 - q[1] / q[3] / 2, q[3]];
  }

  render(v, t, dt, { still = false } = {}) {
    const { gl, q, sky, ocean, programs: P } = this;
    const cam = (this.cam = this.#camera(v));
    const fwd = v3.norm(v3.sub(v.target, v.eye));

    /* light */
    const E = exposureFor(v.sunEl) * 2 ** (v.ev || 0);
    const sun = direction(v.sunAz, v.sunEl), moon = direction(v.moonAz, v.moonEl);
    const T = sunTransmittance(v.sunEl * DEG, 0.01, v.mie);
    const sunLight = T.map((x) => x * E * (v.sunPow ?? 1));
    const mt = sunTransmittance(v.moonEl * DEG, 0.01, 1);
    const moonLight = [0.72, 0.84, 1].map((c, i) => c * mt[i] * v.moonPow);
    const key = v.sunEl > -5 ? sun : moon;
    const night = [0.0030, 0.0052, 0.0105].map((x) => x * (v.night ?? 0));
    const state = {
      sun, moon, key, night, mie: v.mie, sunE: [E, E, E], moonE: [0.72, 0.84, 1].map((c) => c * v.moonPow * 1.2),
      cloud: v.cloud, cloud2: v.cloud2, wind: [v.drift[0] + t * 0.00035, 0, v.drift[1] - t * 0.00022],
      fog: v.fog, fogTint: v.fogTint, flash: v.flash || 0, flashDir: v.flashDir,
    };
    sky.update(state, still);
    ocean.update(t, dt, v.sea);
    const su = sky.uniforms(), ou = ocean.uniforms();

    /* the lighthouse */
    const b = v.beam;
    const beam = b && b.power > 0
      ? { uBeam: [...b.pos, b.power], uBeamDir: [Math.cos(b.az) * Math.cos(b.el || 0), Math.sin(b.el || 0), Math.sin(b.az) * Math.cos(b.el || 0), 2 / (b.width * b.width)] }
      : { uBeam: [0, 0, 0, 0], uBeamDir: [1, 0, 0, 1] };

    const common = {
      ...su, ...beam, uCam: v.eye, uTime: t, uGrain: this.grain, uExposure: E,
      uSunLight: sunLight, uMoonLight: moonLight, uDeep: v.deep, uScatter: v.scatter,
    };
    this.common = common;

    /* what the sun can see */
    const shadowOn = v.sunEl > -0.8 && v.shadow && this.solids.some((s) => s.shadow !== false);
    let shadowVP = m4.identity();
    if (shadowOn) {
      const r = v.shadow.radius, c = v.shadow.at, L = sun[1] < 0.03 ? v3.norm([sun[0], 0.03, sun[2]]) : sun;
      const texel = (2 * r) / q.shadow, snap = c.map((x) => Math.round(x / texel) * texel);
      shadowVP = m4.mul(m4.ortho(-r, r, -r, r, 1, r * 8), m4.view(v3.add(snap, v3.mul(L, r * 4)), snap, 0, Math.abs(L[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]));
      bind(gl, this.shadowFB);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      P.shadow.use({ uVP: shadowVP, uTime: t, uWindy: v.windy ?? 1 });
      for (const s of this.solids) if (s.shadow !== false && !s.hidden) this.#drawMesh(P.shadow, s);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    const solidU = {
      ...common, uShadow: this.shadowMap, uShadowVP: shadowVP, uShadowOn: shadowOn ? 1 : 0, uLamps: v.lamps ?? 0, uWet: v.wet ?? 0,
      uGlowGain: v.glow ?? 1, uLetters: v.letters ?? 0, uNames: this.nameAtlas || this.black, uWindy: v.windy ?? 1, uLamp: this.lamps || new Float32Array(16),
    };

    const back = {
      ...su, uInvVP: cam.inv, uCam: v.eye, uMoonLight: moonLight, uNoise: sky.noise, uMilky: v.milky ?? 0, uTime: t,
      uSunDisc: T.map((x) => x * E * 160 * (v.disc ?? 1)), uMoonSize: 0.0125 * (v.moonSize ?? 1), uGalaxy: this.galaxy || new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
      uMirrored: 0,
    };

    /* the world upside down, for the water to show */
    bind(gl, this.mirrorFB);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const under = v.eye[1] < 0.6 && v.under;
    if (!under) {
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.frontFace(gl.CW);
      P.solid.use({ ...solidU, uVP: cam.vp, uMirrored: 1, uClipLow: 0.0 });
      for (const s of this.solids) if (!s.hidden && s.mirror !== false) this.#drawMesh(P.solid, s);
      gl.frontFace(gl.CCW);
      gl.disable(gl.CULL_FACE);
      if (v.sea.glass) {
        gl.depthMask(false);
        P.backdrop.use({ ...back, uMirrored: 1 });
        drawScreen(gl);
        gl.depthMask(true);
      }
      for (const p of this.passes) if (p.mirror) p.mirror(this, cam, v, t);
    }
    mipmap(gl, this.mirror);

    /* the scene */
    bind(gl, this.mainFB);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE);
    P.solid.use({ ...solidU, uVP: cam.vp, uMirrored: 0, uClipLow: -30 });
    for (const s of this.solids) if (!s.hidden) this.#drawMesh(P.solid, s);
    gl.disable(gl.CULL_FACE);

    const fan = this.#fan(v, fwd, cam), foot = v.eye[1] < 40 ? ocean.rest(v.eye[0], v.eye[2]) : [v.eye[0], v.eye[2]], rear = fan[1] < 3 ? 3 + 5 * Math.min(1, v.sea.b[0]) : 0;
    ocean.draw({
      ...common, uVP: cam.vp, uMirror: this.mirror, uFan: fan, uOrigin: [foot[0] - Math.cos(fan[0]) * rear, foot[1] - Math.sin(fan[0]) * rear], uGrid: [(fan[1] * 2) / q.seaGrid[0], fan[2] / q.seaGrid[1]],
      uFoam: v.sea.foam ?? 1, uGust: v.sea.gust ?? 0.8, uRain: v.rain ?? 0, uUnder: v.under ? 1 : 0, uGlow: v.sea.glow ?? 0, uStreaks: v.storm ?? 0, uGlass: v.sea.glass ?? 0,
      uFlash: v.flash || 0, uWakeA: this.wakes?.a || new Float32Array(8), uWakeB: this.wakes?.b || new Float32Array(8),
    });

    P.backdrop.use(back);
    gl.depthMask(false);
    drawScreen(gl);

    gl.enable(gl.BLEND);
    for (const p of this.passes) if (p.draw) p.draw(this, cam, v, t);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);

    if (this.multisampled) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.mainFB.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneFB.fbo);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }

    /* the lens */
    let src = this.scene;
    P.down.use();
    this.bloom.forEach(({ t: tex, fb }, i) => {
      bind(gl, fb);
      P.down.set({ uSrc: src, uPx: [1 / src.w, 1 / src.h], uFirst: i === 0 ? 1 : 0 });
      drawScreen(gl);
      src = tex;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    P.up.use();
    for (let i = this.bloom.length - 1; i > 0; i--) {
      bind(gl, this.bloom[i - 1].fb);
      const s = this.bloom[i].t;
      P.up.set({ uSrc: s, uPx: [1 / s.w, 1 / s.h], uGain: 0.9 });
      drawScreen(gl);
    }
    gl.disable(gl.BLEND);

    const sp = m4.point(cam.vp, v3.add(v.eye, v3.mul(sun, 1000)));
    let shaft = this.black;
    const shaftK = sp[3] > 0 ? (v.shafts || 0) * clamp(1.6 - Math.hypot(sp[0] / sp[3], sp[1] / sp[3]) * 0.7) : 0;
    if (shaftK > 0.001 && !v.under) {
      const at = [sp[0] / sp[3] / 2 + 0.5, sp[1] / sp[3] / 2 + 0.5];
      P.shaft.use({ uSun: at, uAspect: this.aspect });
      bind(gl, this.shafts[0].fb);
      P.shaft.set({ uSrc: this.scene, uLength: 0.75, uMask: 1 });
      drawScreen(gl);
      bind(gl, this.shafts[1].fb);
      P.shaft.set({ uSrc: this.shafts[0].t, uLength: 0.12, uMask: 0 });
      drawScreen(gl);
      shaft = this.shafts[1].t;
    }

    let air = this.black;
    if (b && b.power > 0 && b.air > 0) {
      bind(gl, this.airFB);
      P.air.use({ ...common, uScene: this.scene, uNoise: sky.noise, uInvVP: cam.inv, uAir: b.air, uThin: b.thin ?? 0.0009 });
      drawScreen(gl);
      air = this.airT;
    }
    if (v.under) {
      bind(gl, this.airFB);
      if (air !== this.airT) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      for (const p of this.passes) if (p.air) p.air(this, cam, v, t);
      gl.disable(gl.BLEND);
      air = this.airT;
    }

    bind(gl, null, this.W, this.H);
    const up = this.W / this.w;
    P.final.use({
      ...ou, uScene: this.scene, uBloom: this.bloom[0].t, uShafts: shaft, uAir: air, uCam: v.eye, uInvVP: cam.inv,
      uBloomK: v.bloom ?? 0.06, uSat: v.sat ?? 1.15, uContrast: v.contrast ?? 1.12, uVignette: v.vignette ?? 0.55, uGrain: v.grain ?? 0.035,
      uLift: v.lift || [0, 0, 0], uGain: v.gain || [1, 1, 1], uDrops: v.drops || 0, uUnder: v.under ? 1 : 0, uFadeOut: v.fade ?? 1,
      uDeep: v.deep, uAbsorb: v.absorb || [0.22, 0.07, 0.055], uMurk: v.murk || [0.01, 0.05, 0.06], uRays: v.rays ?? 0, uGrainTex: this.grain, uTime: t, uWhite: v.white || 0,
      uRes: [this.W, this.H], uSrcPx: [1 / this.w, 1 / this.h], uSharp: clamp(0.18 + (up - 1) * 0.5, 0, 0.7), uAberr: v.aberration ?? 0.006,
      uShaftK: shaftK, uShaftColour: v.shaftColour || [1, 1, 1],
    });
    drawScreen(gl);
  }

  #drawMesh(prog, s) {
    const { gl } = this;
    prog.set({
      uModel: s.matrix || IDENTITY, uTint: s.tint || WHITE, uFade: s.fade ?? 1,
    });
    gl.bindVertexArray(s.mesh.vao);
    gl.drawElements(gl.TRIANGLES, s.mesh.count, s.mesh.type, 0);
  }

  /** Aim the sea's triangles at what the camera can see. */
  #fan(v, fwd, cam) {
    const heading = Math.atan2(fwd[2], fwd[0]);
    let half = Math.PI;
    if (Math.abs(fwd[1]) < 0.5 && Math.abs((v.roll || 0) % 180) < 12) {
      const h = Math.atan(cam.half * this.aspect), down = Math.asin(clamp(-fwd[1], -1, 1)) + cam.fovy / 2;
      half = Math.min(Math.PI, Math.atan(Math.tan(h) / Math.max(0.15, Math.cos(clamp(down, 0, 1.4)))) + 0.16);
    }
    const r0 = Math.max(1.2, Math.abs(v.eye[1]) * 0.55);
    return [heading, half, Math.log(45000 / r0 + 1), r0];
  }
}

const IDENTITY = m4.identity();
const WHITE = [1, 1, 1];
