/**
 * The sky.
 *
 * Light: Rayleigh, Mie and ozone scattering through lookup tables, after
 * Hillaire 2020. The blue hour is not painted, it is what ozone does.
 *
 * Clouds: raymarched into a dome a few tiles per frame, so their cost is fixed
 * on every machine. The dome holds how much light arrives, not its colour, so
 * the colour can change the instant the sun does.
 */

import { Program, SCREEN_VS, texture, framebuffer, bind, drawScreen, mipmap } from './gl.js';
import { clamp, lerp, TAU } from './math.js';

const RG = 6360, RT = 6460; // km
const BETA_R = [5.802e-3, 13.558e-3, 33.1e-3];
const BETA_MS = 3.996e-3, BETA_MA = 4.4e-3;
const BETA_O = [1.45e-3, 1.881e-3, 0.085e-3]; // red raised a little: a screen's red is wider than the eye's

const ATMOSPHERE = `
#define PI 3.14159265359
#define TAU 6.28318530718
const float Rg = ${RG}.0, Rt = ${RT}.0;
const vec3 betaR = vec3(${BETA_R.join(',')});
const float betaMs = ${BETA_MS}, betaMa = ${BETA_MA};
const vec3 betaO = vec3(${BETA_O.join(',')});

void medium(float h, float haze, out vec3 sR, out float sM, out vec3 ext) {
  float dR = exp(-h / 8.0), dM = exp(-h / 1.2) * haze;
  float dO = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  sR = betaR * dR;
  sM = betaMs * dM;
  ext = sR + (betaMs + betaMa) * dM + betaO * dO;
}
float hitSphere(vec3 o, vec3 d, float R) {
  float b = dot(o, d), c = dot(o, o) - R * R, q = b * b - c;
  if (q < 0.0) return -1.0;
  q = sqrt(q);
  return -b - q > 0.0 ? -b - q : (-b + q > 0.0 ? -b + q : -1.0);
}
void transFromUV(vec2 uv, out float r, out float mu) {
  float H = sqrt(Rt * Rt - Rg * Rg), rho = H * uv.y;
  r = sqrt(rho * rho + Rg * Rg);
  float dMin = Rt - r, dMax = rho + H, d = dMin + uv.x * (dMax - dMin);
  mu = d == 0.0 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
}
vec2 transToUV(float r, float mu) {
  float H = sqrt(Rt * Rt - Rg * Rg), rho = sqrt(max(0.0, r * r - Rg * Rg));
  float d = max(0.0, -r * mu + sqrt(max(0.0, r * r * (mu * mu - 1.0) + Rt * Rt)));
  float dMin = Rt - r, dMax = rho + H;
  return vec2((d - dMin) / (dMax - dMin), rho / H);
}
float hg(float c, float g) {
  float k = 1.0 + g * g - 2.0 * g * c;
  return (1.0 - g * g) / (4.0 * PI * k * sqrt(k));
}
`;

const SUN_TRANSMITTANCE = `
uniform sampler2D uTrans;
/** Sunlight that survives to radius r, soft across the edge of the earth's shadow. */
vec3 sunlight(float r, float mu) {
  float horizon = -sqrt(max(0.0, 1.0 - (Rg / r) * (Rg / r)));
  float lit = smoothstep(horizon - 0.006, horizon + 0.006, mu);
  return texture(uTrans, transToUV(r, max(mu, horizon + 0.0005))).rgb * lit;
}
`;

const TRANS_FS = `${ATMOSPHERE}
in vec2 vUV; out vec4 o;
void main() {
  float r, mu; transFromUV(vUV, r, mu);
  vec3 p = vec3(0, r, 0), d = vec3(sqrt(1.0 - mu * mu), mu, 0);
  float tMax = hitSphere(p, d, Rt), dt = tMax / 48.0;
  vec3 od = vec3(0);
  for (int i = 0; i < 48; i++) {
    vec3 sR, e; float sM;
    medium(length(p + d * (float(i) + 0.5) * dt) - Rg, 1.0, sR, sM, e);
    od += e * dt;
  }
  o = vec4(exp(-od), 1);
}`;

const MULTI_FS = `${ATMOSPHERE}${SUN_TRANSMITTANCE}
in vec2 vUV; out vec4 o;
void main() {
  float muS = vUV.x * 2.0 - 1.0, r = mix(Rg + 0.01, Rt - 0.01, vUV.y);
  vec3 sun = vec3(sqrt(1.0 - muS * muS), muS, 0), p0 = vec3(0, r, 0);
  vec3 L2 = vec3(0), fms = vec3(0);
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
    float th = TAU * (float(i) + 0.5) / 8.0, ct = 1.0 - 2.0 * (float(j) + 0.5) / 8.0, st = sqrt(1.0 - ct * ct);
    vec3 d = vec3(cos(th) * st, ct, sin(th) * st);
    float tg = hitSphere(p0, d, Rg), tMax = tg > 0.0 ? tg : hitSphere(p0, d, Rt), dt = tMax / 20.0;
    vec3 T = vec3(1), L = vec3(0), f = vec3(0);
    for (int k = 0; k < 20; k++) {
      vec3 p = p0 + d * (float(k) + 0.5) * dt; float rr = length(p);
      vec3 sR, e; float sM; medium(rr - Rg, 1.0, sR, sM, e);
      vec3 s = sR + sM, Ts = exp(-e * dt);
      vec3 S = sunlight(rr, dot(p, sun) / rr) * s / (4.0 * PI);
      L += T * (S - S * Ts) / e;
      f += T * (s - s * Ts) / e;
      T *= Ts;
    }
    if (tg > 0.0) {
      vec3 n = normalize(p0 + d * tg);
      L += T * sunlight(Rg + 0.01, dot(n, sun)) * max(0.0, dot(n, sun)) * 0.06 / PI;
    }
    L2 += L / 64.0; fms += f / 64.0;
  }
  o = vec4(L2 / (1.0 - fms), 1);
}`;

const VIEW_FS = `${ATMOSPHERE}${SUN_TRANSMITTANCE}
uniform sampler2D uMulti;
uniform vec3 uSunDir, uSunE, uMoonDir, uMoonE, uNight;
uniform float uHazeMie;
in vec2 vUV; out vec4 o;
void main() {
  float az = vUV.x * TAU, s = vUV.y * 2.0 - 1.0, e = sign(s) * s * s * PI * 0.5;
  vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  vec3 p0 = vec3(0, Rg + 0.12, 0);
  float tg = hitSphere(p0, d, Rg), tMax = tg > 0.0 ? tg : hitSphere(p0, d, Rt);
  vec3 T = vec3(1), L = vec3(0);
  float cS = dot(d, uSunDir), cM = dot(d, uMoonDir);
  float rS = 0.0596831 * (1.0 + cS * cS), rM = 0.0596831 * (1.0 + cM * cM);
  // Two lobes: a tight one for the glare, a wide one for the glow around it.
  float mS = mix(hg(cS, 0.8), hg(cS, 0.45), 0.35), mM = mix(hg(cM, 0.8), hg(cM, 0.45), 0.35);
  float prev = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = (float(i) + 1.0) / 32.0, t1 = tMax * f * f, dt = t1 - prev, t = prev + dt * 0.45;
    prev = t1;
    vec3 p = p0 + d * t; float r = length(p);
    vec3 up = p / r, sR, ext; float sM;
    medium(r - Rg, uHazeMie, sR, sM, ext);
    float muS = dot(up, uSunDir), muM = dot(up, uMoonDir), hh = (r - Rg) / (Rt - Rg);
    vec3 S = uSunE * (sunlight(r, muS) * (sR * rS + sM * mS) + texture(uMulti, vec2(muS * 0.5 + 0.5, hh)).rgb * (sR + sM))
           + uMoonE * (sunlight(r, muM) * (sR * rM + sM * mM) + texture(uMulti, vec2(muM * 0.5 + 0.5, hh)).rgb * (sR + sM));
    vec3 Ts = exp(-ext * dt);
    L += T * (S - S * Ts) / ext;
    T *= Ts;
  }
  // Airglow: the sky is never fully black, and it is brighter low down.
  L += uNight * mix(1.0, 2.6, pow(1.0 - clamp(d.y, 0.0, 1.0), 5.0));
  o = vec4(L, 1);
}`;

/** One slice of a tiling 3D texture: Perlin–Worley in r, Worley octaves in gba. */
const NOISE_FS = `
uniform float uZ;
in vec2 vUV; out vec4 o;
vec3 h3(vec3 p) {
  uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673U, 3812015801U, 2798796415U);
  uint n = (q.x ^ q.y ^ q.z);
  uvec3 m = n * uvec3(1597334673U, 3812015801U, 2798796415U);
  m ^= m >> 15U; m *= 2246822519U; m ^= m >> 13U;
  return vec3(m) / 4294967295.0;
}
float worley(vec3 p, float f) {
  p *= f; vec3 c = floor(p), u = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z), r = g + h3(mod(c + g, f) + f * 7.0) - u;
    d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
float grad(vec3 p, float f) {
  p *= f; vec3 c = floor(p), u = fract(p), w = u * u * u * (u * (u * 6.0 - 15.0) + 10.0); float v = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 g = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    vec3 r = h3(mod(c + g, f) + f * 3.0) * 2.0 - 1.0;
    vec3 k = mix(1.0 - w, w, g);
    v += k.x * k.y * k.z * dot(r, u - g);
  }
  return v;
}
void main() {
  vec3 p = vec3(vUV, uZ);
  float pf = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { pf += a * grad(p, 4.0 * float(1 << i)); a *= 0.55; }
  float w1 = worley(p, 4.0), w2 = worley(p, 8.0), w3 = worley(p, 16.0), w4 = worley(p, 28.0);
  float wf = w1 * 0.625 + w2 * 0.25 + w3 * 0.125;
  float pn = clamp(pf * 1.1 + 0.55, 0.0, 1.0);
  o = vec4(clamp((pn - (wf - 1.0)) / (1.0 - (wf - 1.0)) * 1.0, 0.0, 1.0), wf, w2 * 0.625 + w3 * 0.25 + w4 * 0.125, pn);
}`;

const DOME_FS = `${ATMOSPHERE}
uniform sampler3D uNoise;
uniform vec3 uKey;        // direction to whichever of sun or moon is doing the lighting
uniform vec4 uCloud;      // coverage, density, base (m), thickness (m)
uniform vec4 uCloud2;     // scale (m), stretch, erosion, coverage variation
uniform vec3 uWind;
in vec2 vUV; out vec4 o;
const float R = ${RG}000.0;

float remap(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }

float density(vec3 p, float hn, bool fine) {
  vec3 q = vec3(p.x, p.y * 1.4, p.z * uCloud2.y) / uCloud2.x + uWind;
  float cov = clamp(uCloud.x + uCloud2.w * (textureLod(uNoise, q * vec3(0.13, 0.0, 0.13) + vec3(0.2, 0.4, 0.7), 0.0).a - 0.5) * 2.0, 0.0, 1.0);
  vec4 n = textureLod(uNoise, q, 0.0);
  float base = remap(n.r, 0.25 * (1.0 - n.g), 1.0);
  float profile = smoothstep(0.0, 0.15, hn) * smoothstep(1.0, 0.35, hn);
  float d = remap(base * profile, 1.0 - cov, 1.0) * smoothstep(0.0, 0.2, cov);
  if (fine && d > 0.0) {
    float e = textureLod(uNoise, q * 5.3 + vec3(0.0, uWind.x * 2.0, 0.0), 0.0).b;
    e = mix(e, 1.0 - e, clamp(hn * 3.0, 0.0, 1.0));
    d = remap(d, e * uCloud2.z, 1.0);
  }
  return d * uCloud.y;
}

void main() {
  float az = vUV.x * TAU, e = vUV.y * vUV.y * PI * 0.5;
  vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  vec3 c = vec3(0, R, 0);
  float t0 = hitSphere(c, d, R + uCloud.z), t1 = hitSphere(c, d, R + uCloud.z + uCloud.w);
  // Near the horizon the layer is seen edge-on; stop where haze would hide it anyway.
  float len = min(t1 - t0, uCloud.w * 9.0), dt = len / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float T = 1.0, S = 0.0, M = 0.0, A = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = d * (t0 + (float(i) + jitter) * dt);
    float hn = (length(p + c) - R - uCloud.z) / uCloud.w;
    float s = density(p, hn, true);
    if (s > 0.002) {
      float od = 0.0, st = uCloud.w * 0.09, tt = st * 0.5;
      for (int j = 0; j < 5; j++) {
        vec3 lp = p + uKey * tt;
        float lh = (length(lp + c) - R - uCloud.z) / uCloud.w;
        if (lh > 0.0 && lh < 1.0) od += density(lp, lh, j < 2) * st;
        tt += st * 1.5; st *= 1.9;
      }
      float ext = s * 0.045, a = exp(-ext * dt);
      float beer = exp(-od * 0.045), soft = exp(-od * 0.045 * 0.18);
      float k = T * (1.0 - a);
      S += k * beer * (1.0 - exp(-s * 6.0) * 0.5);
      M += k * soft;
      A += k * mix(0.35, 1.0, hn);
      T *= a;
      if (T < 0.01) break;
    }
  }
  o = vec4(S, M, A, T);
}`;

/** Everything else samples the sky through this. */
export const SKY_GLSL = `${ATMOSPHERE}${SUN_TRANSMITTANCE}
uniform sampler2D uSkyView, uDomeA, uDomeB;
uniform float uDomeMix, uCloudMid, uCirrus, uFlash;
uniform vec3 uSunDir, uSunE, uMoonDir, uMoonE, uFlashDir;

vec3 skyAir(vec3 d) {
  float e = asin(clamp(d.y, -1.0, 1.0));
  return textureLod(uSkyView, vec2(atan(d.z, d.x) / TAU, 0.5 + 0.5 * sign(e) * sqrt(abs(e) / (PI * 0.5))), 0.0).rgb;
}
vec2 domeUV(vec3 d) {
  return vec2(atan(d.z, d.x) / TAU, sqrt(asin(clamp(d.y, 0.0, 1.0)) / (PI * 0.5)));
}
vec4 cloudLight(vec2 uv) { return mix(textureLod(uDomeA, uv, 0.0), textureLod(uDomeB, uv, 0.0), uDomeMix); }

/** Cubic B-spline: clouds have no edges of their own to hide a texel grid behind. */
vec4 cloudLightSmooth(vec2 uv) {
  vec2 sz = vec2(textureSize(uDomeA, 0)), p = uv * sz - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 + 3.0 * f * f * (f - 2.0)) / 6.0, w2 = (4.0 + 3.0 * g * g * (g - 2.0)) / 6.0, w3 = f * f * f / 6.0;
  vec2 s0 = w0 + w1, s1 = w2 + w3, a = (i - 0.5 + w1 / s0) / sz, b = (i + 1.5 + w3 / s1) / sz;
  return (cloudLight(a) * s0.x + cloudLight(vec2(b.x, a.y)) * s1.x) * s0.y + (cloudLight(vec2(a.x, b.y)) * s0.x + cloudLight(b) * s1.x) * s1.y;
}
vec3 lightClouds(vec3 d, vec4 c, vec3 air) {
  float r0 = Rg + 0.001, t = hitSphere(vec3(0, r0, 0), d, Rg + uCloudMid);
  vec3 p = vec3(0, r0, 0) + d * t; float r = length(p); p /= r;
  vec3 sun = uSunE * sunlight(r, dot(p, uSunDir)), moon = uMoonE * sunlight(r, dot(p, uMoonDir));
  float cs = dot(d, uSunDir), cm = dot(d, uMoonDir);
  float ps = mix(hg(cs, 0.75), hg(cs, -0.15), 0.45) * 0.9, pm = mix(hg(cm, 0.75), hg(cm, -0.15), 0.45) * 0.9;
  vec3 amb = textureLod(uSkyView, vec2(0.5, 0.8), 5.0).rgb * 0.75 + textureLod(uSkyView, vec2(0.5, 0.56), 5.0).rgb * 0.35;
  vec3 L = sun * (c.r * ps + c.g * 0.055) + moon * (c.r * pm + c.g * 0.055) + amb * c.b;
  L += uFlash * vec3(0.75, 0.85, 1.0) * c.g * (0.06 + 3.0 * exp(-(1.0 - dot(d, uFlashDir)) * 26.0));
  float haze = exp(-t / (75.0 + 18.0 * uCloudMid));
  return mix(air * (1.0 - c.a), L, haze);
}
vec3 sky(vec3 d) {
  vec3 air = skyAir(d);
  vec4 c = cloudLight(domeUV(d));
  return air * c.a + lightClouds(d, c, air);
}
`;

const ENV_FS = `${SKY_GLSL}
in vec2 vUV; out vec4 o;
void main() {
  float az = vUV.x * TAU, e = vUV.y * vUV.y * PI * 0.5;
  vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  o = vec4(min(sky(d), 60.0), 1);
}`;

/** The composited sky as a small map with mips, for reflections, fog and ambient light. */
export const ENV_GLSL = `
uniform sampler2D uEnv;
vec3 env(vec3 d, float lod) {
  return textureLod(uEnv, vec2(atan(d.z, d.x) / 6.28318530718, sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.57079632679)), lod).rgb;
}
uniform vec4 uFog;       // density at sea level (1/m), height falloff (1/m), haze (1/m), glow
uniform vec3 uFogTint;
/** Distance turns everything into the sky behind it; mist lies low on the water. */
float fogAmount(vec3 cam, vec3 v, float d) {
  float k = uFog.y, a = uFog.x * exp(-k * max(cam.y, 0.0)), q = k * v.y;
  float od = abs(q) < 1e-3 ? a * d : a * d * (1.0 - exp(-q)) / q;
  return 1.0 - exp(-max(od, 0.0) - d * uFog.z);
}
vec3 fogColour(vec3 d) { return env(normalize(vec3(d.x, max(d.y, 0.0) + 0.03, d.z)), 4.0) * uFogTint; }
`;

export class Sky {
  constructor(gl, q) {
    this.gl = gl;
    this.q = q;
    const P = (name, fs, def) => new Program(gl, name, SCREEN_VS, fs, def);
    this.programs = {
      trans: P('transmittance', TRANS_FS),
      multi: P('multiscatter', MULTI_FS),
      view: P('sky view', VIEW_FS),
      noise: P('cloud noise', NOISE_FS),
      dome: P('cloud dome', DOME_FS, { STEPS: q.cloudSteps }),
      env: P('environment', ENV_FS),
    };

    const T = (o) => texture(gl, { format: 'rgba16f', ...o });
    this.trans = T({ w: 256, h: 64 });
    this.multi = T({ w: 32, h: 32 });
    this.view = T({ w: 256, h: 128, wrap: 'repeat', wrapT: 'clamp', mips: true });
    this.env = T({ w: q.env, h: q.env / 4, wrap: 'repeat', wrapT: 'clamp', mips: true });
    this.noise = texture(gl, { w: 64, h: 64, depth: 64, format: 'rgba8', wrap: 'repeat' });
    this.domes = [0, 1, 2].map(() => T({ w: q.dome, h: q.dome / 4, wrap: 'repeat', wrapT: 'clamp' }));

    this.fb = {
      trans: framebuffer(gl, [this.trans]),
      multi: framebuffer(gl, [this.multi]),
      view: framebuffer(gl, [this.view]),
      env: framebuffer(gl, [this.env]),
      domes: this.domes.map((d) => framebuffer(gl, [d])),
    };
    // Two domes are shown and cross-faded while the third is being painted.
    this.show = [0, 1];
    this.paint = 2;
    this.tile = 0;
    this.mix = 1;
    this.first = true;
  }

  /** Tables that never change. */
  bake() {
    const { gl, programs, fb } = this;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    bind(gl, fb.trans);
    programs.trans.use();
    drawScreen(gl);
    bind(gl, fb.multi);
    programs.multi.use({ uTrans: this.trans });
    drawScreen(gl);
    const slice = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, slice);
    gl.viewport(0, 0, 64, 64);
    programs.noise.use();
    for (let z = 0; z < 64; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.noise.handle, 0, z);
      programs.noise.set({ uZ: (z + 0.5) / 64 });
      drawScreen(gl);
    }
    gl.deleteFramebuffer(slice);
    this.baked = true;
  }

  #paintDome(index, state, y0, y1) {
    const { gl } = this;
    const f = this.fb.domes[index];
    bind(gl, f);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, y0, f.w, y1 - y0);
    this.programs.dome.use({
      uNoise: this.noise, uKey: state.key, uCloud: state.cloud, uCloud2: state.cloud2, uWind: state.wind,
    });
    drawScreen(gl);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** `now` forces the whole dome to be current, for stills and for the first frame. */
  update(s, now = false) {
    const { gl, programs, fb } = this;
    if (!this.baked) this.bake();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.state = s;

    bind(gl, fb.view);
    programs.view.use({
      uTrans: this.trans, uMulti: this.multi, uSunDir: s.sun, uSunE: s.sunE,
      uMoonDir: s.moon, uMoonE: s.moonE, uNight: s.night, uHazeMie: s.mie,
    });
    drawScreen(gl);
    mipmap(gl, this.view);

    const h = this.domes[0].h;
    if (this.first || now) {
      this.#paintDome(this.show[1], s, 0, h);
      this.mix = 1;
      this.tile = 0;
      this.first = false;
    } else {
      const tiles = this.q.domeTiles;
      if (this.tile === 0) this.painting = s;
      const a = Math.floor((h * this.tile) / tiles), b = Math.floor((h * (this.tile + 1)) / tiles);
      this.#paintDome(this.paint, this.painting, a, b);
      this.tile++;
      this.mix = Math.min(1, this.mix + 1 / tiles);
      if (this.tile >= tiles) {
        [this.show, this.paint] = [[this.show[1], this.paint], this.show[0]];
        this.tile = 0;
        this.mix = 0;
      }
    }

    bind(gl, fb.env);
    programs.env.use(this.uniforms());
    drawScreen(gl);
    mipmap(gl, this.env);
  }

  uniforms() {
    const s = this.state;
    return {
      uTrans: this.trans, uSkyView: this.view, uEnv: this.env,
      uDomeA: this.domes[this.show[0]], uDomeB: this.domes[this.show[1]], uDomeMix: this.mix,
      uCloudMid: (s.cloud[2] + s.cloud[3] * 0.4) / 1000,
      uSunDir: s.sun, uSunE: s.sunE, uMoonDir: s.moon, uMoonE: s.moonE,
      uFlash: s.flash || 0, uFlashDir: s.flashDir || [0, 0.2, -1],
      uFog: s.fog, uFogTint: s.fogTint || [1, 1, 1],
    };
  }
}

/** Sunlight reaching a given height, on the CPU, for lighting solid things. */
export function sunTransmittance(elevation, heightKm = 0.01, haze = 1) {
  const r0 = RG + heightKm, mu = Math.sin(elevation);
  const horizon = -Math.sqrt(Math.max(0, 1 - (RG / r0) ** 2));
  const lit = clamp((mu - horizon + 0.006) / 0.012);
  if (lit <= 0) return [0, 0, 0];
  const m = Math.max(mu, horizon + 0.0005);
  const tMax = -r0 * m + Math.sqrt(r0 * r0 * (m * m - 1) + RT * RT);
  const od = [0, 0, 0], N = 40;
  let prev = 0;
  for (let i = 0; i < N; i++) {
    const t1 = tMax * ((i + 1) / N) ** 2, dt = t1 - prev, t = prev + dt / 2;
    prev = t1;
    const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * m), h = r - RG;
    const dR = Math.exp(-h / 8), dM = Math.exp(-h / 1.2) * haze, dO = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let c = 0; c < 3; c++) od[c] += (BETA_R[c] * dR + (BETA_MS + BETA_MA) * dM + BETA_O[c] * dO) * dt;
  }
  const s = lit * lit * (3 - 2 * lit);
  return od.map((x) => Math.exp(-x) * s);
}

/** Direction from compass-like azimuth (0 = out to sea, positive = right) and elevation, in degrees. */
export function direction(azimuth, elevation) {
  const a = (azimuth * TAU) / 360, e = (elevation * TAU) / 360;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/**
 * How far to open the lens for a given sun height. Between noon and the end of
 * twilight the sky dims by a factor of thousands; the eye hardly notices.
 */
export function exposureFor(elevation) {
  const table = [[-18, 5.2], [-12, 4.6], [-9, 3.9], [-6, 3.05], [-4, 2.45], [-2, 1.95], [0, 1.6], [2, 1.42], [5, 1.27], [10, 1.12], [25, 0.98], [60, 0.9]];
  if (elevation <= table[0][0]) return 10 ** table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (elevation <= table[i][0]) {
      const [x0, y0] = table[i - 1], [x1, y1] = table[i];
      return 10 ** lerp(y0, y1, (elevation - x0) / (x1 - x0));
    }
  }
  return 10 ** table[table.length - 1][1];
}
