/**
 * The sea.
 *
 * A JONSWAP wave spectrum in three size bands, carried forward in time and
 * turned into a surface by an inverse FFT on the GPU every frame. The same
 * spectrum is summed on the CPU for the few hundred waves that matter, so a
 * ship, a camera and the water all agree on where the water is.
 */

import { Program, SCREEN_VS, texture, framebuffer, bind, drawScreen, mipmap, vertexArray } from './gl.js';
import { ENV_GLSL } from './sky.js';
import { TAU, clamp, rng } from './math.js';

export const BANDS = [500, 71, 11.3]; // metres covered by one tile of each band
const G = 9.81;

const EVOLVE_FS = `
uniform sampler2DArray uH0;
uniform vec3 uL, uAmpA, uAmpB;
uniform float uTime;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec2 mul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 im(vec2 a) { return vec2(-a.y, a.x); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); int c = px.x / SIZE; ivec2 n = ivec2(px.x - c * SIZE, px.y), m = (ivec2(SIZE) - n) % SIZE;
  vec4 p = texelFetch(uH0, ivec3(n, c), 0), q = texelFetch(uH0, ivec3(m, c), 0);
  vec2 h0 = p.xy * uAmpA[c] + p.zw * uAmpB[c], h1 = q.xy * uAmpA[c] + q.zw * uAmpB[c];
  h1.y = -h1.y;
  vec2 k = (vec2(n) - float(SIZE) * step(float(SIZE) * 0.5, vec2(n))) * 6.28318530718 / uL[c];
  float kl = length(k), ik = kl > 0.0 ? 1.0 / kl : 0.0, ph = sqrt(${G} * kl) * uTime;
  vec2 e = vec2(cos(ph), sin(ph));
  vec2 h = mul(h0, e) + mul(h1, vec2(e.x, -e.y)), ih = im(h);
  o0 = vec4(ih * k.x * ik + im(ih * k.y * ik), h + im(-h * k.x * k.y * ik));
  o1 = vec4(ih * k.x + im(ih * k.y), -h * k.x * k.x * ik + im(-h * k.y * k.y * ik));
}`;

const FFT_FS = `
uniform sampler2D uA, uB;
uniform int uNs, uVertical;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec4 mul(vec4 a, vec2 w) { return vec4(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x, a.z * w.x - a.w * w.y, a.z * w.y + a.w * w.x); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int block = uVertical == 1 ? 0 : (px.x / SIZE) * SIZE;
  int i = uVertical == 1 ? px.y : px.x - block;
  int r = i % (2 * uNs), j = (i / (2 * uNs)) * uNs + r % uNs;
  float a = 3.14159265359 * float(r) / float(uNs);
  vec2 w = vec2(cos(a), sin(a));
  ivec2 p0 = uVertical == 1 ? ivec2(px.x, j) : ivec2(block + j, px.y);
  ivec2 p1 = uVertical == 1 ? ivec2(px.x, j + SIZE / 2) : ivec2(block + j + SIZE / 2, px.y);
  o0 = texelFetch(uA, p0, 0) + mul(texelFetch(uA, p1, 0), w);
  o1 = texelFetch(uB, p0, 0) + mul(texelFetch(uB, p1, 0), w);
}`;

const MERGE_FS = `
uniform sampler2D uA, uB;
uniform sampler2DArray uPrev;
uniform int uBand;
uniform float uChop, uDt;
layout(location=0) out vec4 oDisp; layout(location=1) out vec4 oDeriv;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), q = px + ivec2(uBand * SIZE, 0);
  vec4 a = texelFetch(uA, q, 0), b = texelFetch(uB, q, 0);
  float jx = 1.0 + uChop * b.z, jz = 1.0 + uChop * b.w, jxz = uChop * a.w;
  // Where the surface folds over itself, it breaks. Foam then fades slowly.
  float J = jx * jz - jxz * jxz;
  float fresh = clamp((0.62 - J) * 1.7, 0.0, 1.0);
  float old = texelFetch(uPrev, ivec3(px, uBand), 0).a;
  oDisp = vec4(uChop * a.x, a.z, uChop * a.y, max(fresh, old * exp(-uDt / 2.8) - uDt * 0.02));
  oDeriv = vec4(b.xy, uChop * b.zw);
}`;

/** How the surface looks from anywhere: shared by the sea and by things that float in it. */
export const SURFACE_GLSL = `
uniform sampler2DArray uDisp;
uniform vec3 uL;
vec3 displacement(vec2 X, vec3 lod) {
  return textureLod(uDisp, vec3(X / uL.x, 0), lod.x).xyz + textureLod(uDisp, vec3(X / uL.y, 1), lod.y).xyz + textureLod(uDisp, vec3(X / uL.z, 2), lod.z).xyz;
}
/** Height of the surface above a fixed point: undo the sideways drift, twice. */
float surfaceAt(vec2 P) {
  vec2 X = P;
  for (int i = 0; i < 3; i++) X = P - displacement(X, vec3(0)).xz;
  return displacement(X, vec3(0)).y;
}
`;

const SEA_VS = `
${SURFACE_GLSL}
layout(location=0) in vec2 aUV;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec4 uFan;  // heading, half width, growth, inner radius
uniform vec2 uGrid; // angular step, radial step
out vec2 vX; out vec3 vP; out float vH;
void main() {
  float a = uFan.x + (aUV.x * 2.0 - 1.0) * uFan.y;
  float g = exp(aUV.y * uFan.z), r = uFan.w * (g - 1.0);
  vec2 X = uCam.xz + vec2(cos(a), sin(a)) * r;
  float step_ = max(r * uGrid.x, uFan.w * g * uGrid.y);
  vec3 lod = max(vec3(0), log2(step_ * float(SIZE) / uL) + 0.4);
  vec3 D = displacement(X, lod);
  vX = X; vP = vec3(X.x, 0, X.y) + D; vH = D.y;
  gl_Position = uVP * vec4(vP, 1);
}`;

/** The lighthouse beam, wherever it falls: on water, on hulls, on rain. */
export const BEAM_GLSL = `
uniform vec4 uBeam;    // lamp position, strength
uniform vec4 uBeamDir; // direction, 1 / width²
vec3 beamAt(vec3 P) {
  if (uBeam.w <= 0.0) return vec3(0);
  vec3 d = P - uBeam.xyz; float r = length(d); d /= r;
  float c = dot(d, uBeamDir.xyz);
  float core = exp(-(1.0 - c) * uBeamDir.w) + exp(-(1.0 - max(-c, 0.0)) * uBeamDir.w) * step(c, 0.0);
  return vec3(1.0, 0.86, 0.62) * uBeam.w * core / (1.0 + r * r * 0.00004);
}
`;

const SEA_FS = `
${ENV_GLSL}
${BEAM_GLSL}
uniform sampler2DArray uDisp, uDeriv;
uniform sampler2D uMirror, uGrain;
uniform vec3 uL, uCam, uSunDir, uSunLight, uMoonDir, uMoonLight, uDeep, uScatter;
uniform vec3 uTail[9];
uniform mat4 uVP;
uniform vec4 uWakeA[2], uWakeB[2]; // x, z, heading, length / beam, strength, stern offset, -
uniform float uTime, uExposure, uFoam, uRain, uGust, uUnder, uGlow;
in vec2 vX; in vec3 vP; in float vH;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

vec4 band(int c, vec2 uv, out float tail) {
  vec2 dx = dFdx(uv) * float(SIZE), dy = dFdy(uv) * float(SIZE);
  float lod = clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-8), 0.0, 7.99);
  // Waves smaller than a pixel stop being waves and become roughness.
  int l = int(lod); tail = mix(uTail[l][c], uTail[l + 1][c], fract(lod));
  return texture(uDeriv, vec3(uv, c));
}

vec2 rainRings(vec2 p, float t) {
  vec2 s = vec2(0);
  for (int k = 0; k < 2; k++) {
    vec2 c = floor(p), f = fract(p) - 0.5, h = hash2(c + float(k) * 17.0);
    float ph = fract(t * (0.9 + h.x * 0.5) + h.y), r = ph * 0.42;
    vec2 q = f - (h - 0.5) * 0.3; float d = length(q);
    s += normalize(q + 1e-4) * sin((d - r) * 60.0) * exp(-abs(d - r) * 26.0) * (1.0 - ph) * step(0.35, hash(c * 1.7 + floor(t * (0.9 + h.x * 0.5) + h.y)));
    p = p * 1.31 + 7.7;
  }
  return s;
}

/** Bow wave, the vee behind it, and the churned water astern. */
void wakes(vec2 P, inout vec2 slope, inout float foam) {
  for (int i = 0; i < 2; i++) {
    vec4 a = uWakeA[i], b = uWakeB[i];
    if (b.y <= 0.0) continue;
    vec2 q = P - a.xy; float c = cos(a.z), s = sin(a.z);
    vec2 l = vec2(q.x * c + q.y * s, q.x * s - q.y * c); // starboard, ahead
    float aft = a.w * 0.5 - l.y, w = abs(l.x), side = sign(l.x);
    if (aft < -6.0 || w > 40.0 + aft * 0.5) continue;
    float n = texture(uGrain, P * 0.045 + vec2(0, uTime * 0.01)).r, n2 = texture(uGrain, P * 0.19).g;
    float decay = exp(-max(aft, 0.0) / (a.w * 1.8));
    float arm = w - (b.x * 0.42 * smoothstep(-4.0, a.w * 0.25, aft) + max(aft, 0.0) * 0.30);
    float crest = exp(-pow(arm / (1.6 + max(aft, 0.0) * 0.03), 2.0)) * smoothstep(-5.0, 6.0, aft);
    float waves = sin((aft * 0.42 - w * 0.9)) * smoothstep(3.0, -14.0, arm) * smoothstep(-10.0, 30.0, aft);
    slope += vec2(c * side, s * side) * (crest * 0.5 + waves * 0.1) * decay * b.y;
    foam += crest * decay * b.y * smoothstep(0.25, 0.75, n + n2 * 0.4) * 1.5 * exp(-max(aft, 0.0) / (a.w * 0.6));
    float hull = smoothstep(0.0, 6.0, aft) * smoothstep(a.w + 4.0, a.w - 8.0, aft) * exp(-max(w - b.x * 0.5, 0.0) / 1.6);
    foam += hull * b.y * smoothstep(0.35, 0.8, n * 0.6 + n2 * 0.6);
    float astern = aft - a.w * 0.97;
    if (astern > 0.0) {
      float ww = b.x * 0.42 + astern * 0.05;
      float churn = smoothstep(ww, ww * 0.35, w) * exp(-astern / (a.w * 2.4));
      foam += churn * b.y * (smoothstep(0.3, 0.8, n * 0.7 + n2 * 0.5 + 0.35 * exp(-astern / 40.0)));
      slope *= mix(1.0, 0.45, churn * smoothstep(20.0, 80.0, astern));
    }
  }
}

float fresnel(float c, float rough) {
  return 0.02 + 0.98 * pow(1.0 - c, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
}
vec3 glitter(vec3 L, vec3 E, vec3 V, vec3 N, float s2) {
  vec3 H = normalize(L + V); float nh = max(dot(N, H), 1e-3), c2 = nh * nh, t2 = (1.0 - c2) / c2;
  float D = exp(-t2 / s2) / (3.14159 * s2 * c2 * c2);
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  return E * min(D * F / (4.0 * max(dot(N, V), 0.12)), 400.0) * smoothstep(-0.01, 0.03, L.y);
}

void main() {
  vec3 toCam = uCam - vP; float dist = length(toCam); vec3 V = toCam / dist;
  float t0, t1, t2;
  vec4 a = band(0, vX / uL.x, t0), b = band(1, vX / uL.y, t1), c = band(2, vX / uL.z, t2);
  // Gusts: a real sea is never evenly rough.
  float gust = texture(uGrain, vX * 0.00062 + uTime * 0.0011).b * 0.7 + texture(uGrain, vX * 0.0031 - uTime * 0.002).b * 0.5;
  gust = mix(1.0, smoothstep(0.25, 0.95, gust) * 1.5 + 0.25, uGust);
  float far2 = exp(-dist / 900.0);
  c *= gust; b.xy *= mix(1.0, gust, 0.5);
  vec2 slope = (a.xy + b.xy + c.xy) / (1.0 + vec2(a.z + b.z + c.z, a.w + b.w + c.w) * 0.8);
  float s2 = t0 + t1 * mix(1.0, gust, 0.5) + t2 * gust * gust;
  float near = exp(-dist / 14.0);
  if (near > 0.02) {
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * vX;
    slope += (texture(uDeriv, vec3(q / uL.z * 4.7, 2)).xy + texture(uDeriv, vec3(q.yx / uL.z * 9.1 + 0.3, 2)).xy * 0.6) * near * 0.35 * gust;
  }
  if (uRain > 0.0 && dist < 70.0) slope += rainRings(vP.xz * 2.2, uTime) * uRain * exp(-dist / 24.0) * 0.55;

  float foam = 0.0;
  float fa = texture(uDisp, vec3(vX / uL.x, 0)).a, fb = texture(uDisp, vec3(vX / uL.y, 1)).a;
  foam = (fa * 1.0 + fb * 0.7) * uFoam;
  float wakeFoam = 0.0;
  wakes(vP.xz, slope, wakeFoam);

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  if (uUnder > 0.5 && !gl_FrontFacing) {
    // The surface from below: a bright round window, and beyond it a mirror.
    vec3 I = -V, T = refract(I, -N, 1.333);
    vec3 body = uDeep * 0.8 + uScatter * 0.35;
    vec3 col = body;
    if (dot(T, T) > 0.0) {
      float f = 0.02 + 0.98 * pow(1.0 - clamp(dot(T, N), 0.0, 1.0), 5.0);
      vec3 s = env(T, 1.5) + uSunLight * pow(max(dot(T, uSunDir), 0.0), 220.0) * 6.0 + uMoonLight * pow(max(dot(T, uMoonDir), 0.0), 220.0) * 6.0;
      col = mix(s, body, f);
    }
    o = vec4(col, dist);
    return;
  }

  float nv = dot(N, V);
  if (nv < 0.03) { N = normalize(N + V * (0.03 - nv)); nv = 0.03; }
  float rough = sqrt(s2);
  float F = fresnel(nv, rough);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  R = normalize(R + vec3(0, rough * 0.55 * (1.0 - R.y), 0));

  vec3 refl = env(R, clamp(log2(1.0 + rough * 70.0), 0.0, 6.0));

  // Things standing in or over the water, from a second camera below it. A few
  // samples along the wobble turn points of light into the long streaks that
  // harbour lights really make.
  vec4 mirror = vec4(0);
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 flatR = reflect(-V, normalize(vec3(-slope.x, 1.0, -slope.y) + vec3(0, 0.6, 0)));
  flatR.y = abs(flatR.y);
  for (int i = 0; i < 4; i++) {
    float j = (float(i) + ign) / 4.0 - 0.5;
    vec3 r = normalize(vec3(flatR.x, max(flatR.y + j * (rough * 1.5 + 0.004), 0.004), flatR.z));
    vec3 Q = vP + r * 90.0;
    vec4 cp = uVP * vec4(Q.x, -Q.y + 2.0 * vP.y, Q.z, 1);
    vec2 uv = cp.xy / cp.w * 0.5 + 0.5;
    vec2 edge = smoothstep(vec2(0), vec2(0.04), uv) * smoothstep(vec2(1), vec2(0.96), uv);
    mirror += textureLod(uMirror, uv, clamp(log2(1.0 + rough * 26.0), 0.0, 4.0)) * edge.x * edge.y;
  }
  mirror *= 0.25;
  refl = refl * (1.0 - min(mirror.a, 1.0)) + mirror.rgb;

  vec3 amb = env(vec3(0, 1, 0), 6.0);
  float open = 1.0 - min(mirror.a, 1.0) * 0.85;

  // Light that went in, wandered, and came back out through a thin crest.
  float crest = max(vH, 0.0);
  float through = pow(max(dot(uSunDir, -V), 0.0), 4.0) * pow(0.5 - 0.5 * dot(uSunDir, N), 3.0);
  vec3 body = uDeep * (amb * 1.0 + uSunLight * max(uSunDir.y, 0.0) * 0.5)
    + uScatter * (uSunLight * (0.55 * crest * through + 0.02 * pow(nv, 2.0)) + amb * (0.05 + 0.035 * clamp(vH, 0.0, 6.0)) * nv);
  body += uGlow * vec3(0.10, 0.55, 0.62) * smoothstep(0.35, 0.9, texture(uGrain, vX * 0.02 + uTime * 0.01).r) * 0.25;

  vec3 col = mix(body, refl, F);
  col += glitter(uSunDir, uSunLight, V, N, s2 * 1.3 + 0.0016) * open;
  col += glitter(uMoonDir, uMoonLight, V, N, s2 * 1.3 + 0.0016) * open;

  // Foam: torn, not painted on.
  float n1 = texture(uGrain, vX * 0.11).r, n2 = texture(uGrain, vX * 0.41 + 0.3).g;
  float tear = n1 * 0.62 + n2 * 0.38;
  float cover = smoothstep(1.0 - foam, 1.25 - foam, tear) * step(0.01, foam) + clamp(wakeFoam, 0.0, 1.0) * (0.55 + 0.45 * tear);
  cover = clamp(cover, 0.0, 1.0);
  vec3 beam = beamAt(vP);
  vec3 foamLit = 0.82 * (amb * 0.9 + uSunLight * (0.18 + 0.4 * max(dot(N, uSunDir), 0.0)) * smoothstep(-0.02, 0.1, uSunDir.y) + uMoonLight * 0.4 + beam * 0.9);
  col = mix(col, foamLit, cover * 0.92);

  // The beam itself on the water: a sheen, and sparks where a facet catches it.
  if (uBeam.w > 0.0) {
    vec3 L = normalize(uBeam.xyz - vP);
    col += beam * (uScatter * 0.10 + 0.012) + glitter(L, beam * 2.2, V, N, s2 * 1.3 + 0.004) * smoothstep(-0.01, 0.0, L.y);
  }

  float f = fogAmount(uCam, -toCam, dist);
  col = mix(col, fogColour(-V), f);
  o = vec4(max(col, 0.0), dist);
}`;

/* ------------------------------------------------------------------ */

function spectrum({ wind, fetch, swell }, omega) {
  const alpha = 0.076 * Math.pow((G * fetch) / (wind * wind), -0.22);
  const peak = 22 * Math.pow((G * G) / (wind * fetch), 1 / 3);
  const sigma = omega <= peak ? 0.07 : 0.09;
  const r = Math.exp(-((omega - peak) ** 2) / (2 * sigma * sigma * peak * peak));
  return ((alpha * G * G) / omega ** 5) * Math.exp(-1.25 * (peak / omega) ** 4) * Math.pow(3.3, r) * swell;
}

function spread(theta, omega, peak) {
  // Energy fans out around the wind, more so for the short waves.
  const s = omega < peak ? 9.8 * Math.pow(omega / peak, 5) : 9.8 * Math.pow(omega / peak, -2.5);
  const p = clamp(s, 0.6, 16);
  const c = Math.cos(theta / 2);
  const q = Math.pow(Math.abs(c), 2 * p);
  const norm = SPREAD_NORM(p);
  return q / norm;
}
const normCache = new Map();
function SPREAD_NORM(p) {
  const key = Math.round(p * 8);
  if (!normCache.has(key)) {
    let s = 0;
    for (let i = 0; i < 128; i++) s += Math.pow(Math.abs(Math.cos(((i + 0.5) / 128 - 0.5) * Math.PI)), (key / 8) * 2);
    normCache.set(key, (s / 128) * TAU);
  }
  return normCache.get(key);
}

// Two seas, mixed by weight: a breeze, and a storm.
const SEAS = [
  { wind: 6.5, fetch: 45000, swell: 1.0, dir: 0.55 },
  { wind: 19, fetch: 130000, swell: 1.5, dir: 0.35 },
];

export class Ocean {
  constructor(gl, q) {
    this.gl = gl;
    this.q = q;
    const N = (this.N = q.fft);
    const D = { SIZE: N };
    this.programs = {
      evolve: new Program(gl, 'waves', SCREEN_VS, EVOLVE_FS, D),
      fft: new Program(gl, 'fft', SCREEN_VS, FFT_FS, D),
      merge: new Program(gl, 'surface', SCREEN_VS, MERGE_FS, D),
      sea: new Program(gl, 'sea', SEA_VS, SEA_FS, D),
    };
    this.#seed();

    const fmt = gl.ext.float ? 'rgba32f' : 'rgba16f';
    this.pp = [0, 1].map(() => {
      const t = [0, 1].map(() => texture(gl, { w: N * 3, h: N, format: fmt, filter: 'nearest' }));
      return { t, fb: framebuffer(gl, t) };
    });
    const layer = (aniso) => texture(gl, { w: N, h: N, layers: 3, format: 'rgba16f', wrap: 'repeat', mips: true, aniso });
    this.disp = [layer(1), layer(1)];
    this.deriv = layer(q.aniso);
    this.out = this.disp.map((d) => [0, 1, 2].map((c) => framebuffer(gl, [[d, c], [this.deriv, c]])));
    this.flip = 0;
    this.#mesh();
  }

  #seed() {
    const { N, gl } = this;
    const random = rng(1928); // the year the typeface on this site was cut
    const data = new Float32Array(N * N * 4 * 3);
    const modes = [];
    const tail = [0, 1].map(() => Array.from({ length: 9 }, () => [0, 0, 0]));
    const cut = [0, (TAU / BANDS[1]) * 5, (TAU / BANDS[2]) * 5, 1e9];
    for (let c = 0; c < 3; c++) {
      const L = BANDS[c], dk = TAU / L;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const kx = (x < N / 2 ? x : x - N) * dk, kz = (y < N / 2 ? y : y - N) * dk;
          const k = Math.hypot(kx, kz);
          const g = [random.gauss(), random.gauss(), random.gauss(), random.gauss()];
          if (k < 1e-6 || k < cut[c] || k >= cut[c + 1] || x === N / 2 || y === N / 2) continue;
          const omega = Math.sqrt(G * k), dw = G / (2 * omega);
          const i = (c * N * N + y * N + x) * 4;
          SEAS.forEach((sea, s) => {
            const peak = 22 * Math.pow((G * G) / (sea.wind * sea.fetch), 1 / 3);
            // Waves run toward -k; "dir" is where the wind blows from.
            const th = Math.atan2(kz, kx) - (Math.PI / 2 + sea.dir) + Math.PI;
            const wrapped = Math.atan2(Math.sin(th), Math.cos(th));
            const E = spectrum(sea, omega) * spread(wrapped, omega, peak) * Math.exp(-k * k * 0.0004);
            const a = Math.sqrt((2 * E * dw * dk * dk) / k) / 2;
            const re = g[s * 2] * a, im = g[s * 2 + 1] * a;
            data[i + s * 2] = re;
            data[i + s * 2 + 1] = im;
            const m2 = 2 * (re * re + im * im) * k * k;
            for (let l = 0; l < 9; l++) if (k > Math.PI / ((L / N) * 2 ** l)) tail[s][l][c] += m2 / 2;
          });
          if (c < 2) modes.push([kx, kz, omega, k, c, data[i], data[i + 1], data[i + 2], data[i + 3]]);
        }
      }
    }
    this.h0 = texture(gl, { w: N, h: N, layers: 3, format: 'rgba32f', data, filter: 'nearest' });
    this.tail = tail;
    const energy = (m) => Math.hypot(m[5], m[6]) * 1.6 + Math.hypot(m[7], m[8]);
    this.modes = modes.sort((a, b) => energy(b) - energy(a)).slice(0, 220);
  }

  #mesh() {
    const { gl, q } = this;
    const [nu, nv] = q.seaGrid;
    const uv = new Float32Array((nu + 1) * (nv + 1) * 2), idx = new Uint32Array(nu * nv * 6);
    let p = 0;
    for (let y = 0; y <= nv; y++) for (let x = 0; x <= nu; x++) { uv[p++] = x / nu; uv[p++] = y / nv; }
    p = 0;
    for (let y = 0; y < nv; y++) {
      for (let x = 0; x < nu; x++) {
        const i = y * (nu + 1) + x, j = i + nu + 1;
        idx.set([i, i + 1, j, i + 1, j + 1, j], p);
        p += 6;
      }
    }
    this.vao = vertexArray(gl, [{ loc: 0, size: 2, data: uv }], idx);
    this.count = idx.length;
  }

  /** Advance to time t with the given sea state: {a: [3], b: [3], chop}. */
  update(t, dt, sea) {
    const { gl, programs: P, N, pp } = this;
    this.sea = sea;
    this.time = t;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    bind(gl, pp[0].fb);
    P.evolve.use({ uH0: this.h0, uL: BANDS, uAmpA: sea.a, uAmpB: sea.b, uTime: t });
    drawScreen(gl);
    let src = 0;
    P.fft.use();
    for (let v = 0; v < 2; v++) {
      for (let ns = 1; ns < N; ns *= 2) {
        bind(gl, pp[1 - src].fb);
        P.fft.set({ uA: pp[src].t[0], uB: pp[src].t[1], uNs: ns, uVertical: v });
        drawScreen(gl);
        src = 1 - src;
      }
    }
    const next = 1 - this.flip;
    P.merge.use({ uA: pp[src].t[0], uB: pp[src].t[1], uPrev: this.disp[this.flip], uChop: sea.chop, uDt: dt });
    for (let c = 0; c < 3; c++) {
      bind(gl, this.out[next][c]);
      P.merge.set({ uBand: c });
      drawScreen(gl);
    }
    this.flip = next;
    mipmap(gl, this.disp[next]);
    mipmap(gl, this.deriv);
  }

  uniforms() {
    const { a, b } = this.sea;
    const flat = new Float32Array(27);
    for (let l = 0; l < 9; l++) for (let c = 0; c < 3; c++) flat[l * 3 + c] = this.tail[0][l][c] * a[c] ** 2 + this.tail[1][l][c] * b[c] ** 2;
    return { uDisp: this.disp[this.flip], uDeriv: this.deriv, uL: BANDS, uTail: flat };
  }

  /** Displacement of the surface point that started at (x, z). */
  #displace(x, z) {
    const { a, b, chop } = this.sea, t = this.time;
    let h = 0, dx = 0, dz = 0;
    for (const m of this.modes) {
      const re = m[5] * a[m[4]] + m[7] * b[m[4]], im = m[6] * a[m[4]] + m[8] * b[m[4]];
      const ph = m[0] * x + m[1] * z + m[2] * t, c = Math.cos(ph), s = Math.sin(ph);
      h += 2 * (re * c - im * s);
      const q = (-2 * (re * s + im * c) * chop) / m[3];
      dx += q * m[0];
      dz += q * m[1];
    }
    return [dx, h, dz];
  }

  /** Height of the water above a fixed point of the world. */
  heightAt(x, z) {
    let X = x, Z = z, d = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      d = this.#displace(X, Z);
      X = x - d[0];
      Z = z - d[2];
    }
    return d[1];
  }

  draw(u) {
    const { gl } = this;
    this.programs.sea.use(u);
    this.programs.sea.set(this.uniforms());
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }
}
