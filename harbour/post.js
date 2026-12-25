/** The lens: bloom, shafts of light, the lighthouse beam in the air, grade and grain. */

import { ENV_GLSL } from './sky.js';
import { BEAM_GLSL } from './ocean.js';

/** 13-tap downsample; the first level weighs by brightness so sparks do not flicker. */
export const DOWN_FS = `
uniform sampler2D uSrc; uniform vec2 uPx; uniform float uFirst;
in vec2 vUV; out vec4 o;
vec3 s(float x, float y) { return min(texture(uSrc, vUV + vec2(x, y) * uPx).rgb, 200.0); }
float w(vec3 c) { return mix(1.0, 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))), uFirst); }
void main() {
  vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.);
  vec3 j = s(-1., 1.), k = s(1., 1.), l = s(-1., -1.), m = s(1., -1.);
  vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  float w0 = w(q0) * 0.5, w1 = w(q1) * 0.125, w2 = w(q2) * 0.125, w3 = w(q3) * 0.125, w4 = w(q4) * 0.125;
  o = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1);
}`;

export const UP_FS = `
uniform sampler2D uSrc; uniform vec2 uPx; uniform float uGain;
in vec2 vUV; out vec4 o;
void main() {
  vec3 c = texture(uSrc, vUV).rgb * 4.0;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2((i & 1) * 2 - 1, (i & 2) - 1);
    c += texture(uSrc, vUV + d * uPx).rgb + texture(uSrc, vUV + vec2(i < 2 ? d.x : 0.0, i < 2 ? 0.0 : d.x) * uPx).rgb * 2.0;
  }
  o = vec4(c / 16.0 * uGain, 1);
}`;

/** Light through gaps: smear the bright sky away from the sun, twice. */
export const SHAFT_FS = `
uniform sampler2D uSrc; uniform vec2 uSun; uniform float uLength, uMask, uAspect;
in vec2 vUV; out vec4 o;
void main() {
  vec2 d = (uSun - vUV) * uLength / 24.0, p = vUV;
  p += d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 c = vec3(0); float w = 0.0;
  for (int i = 0; i < 24; i++) {
    vec4 s = texture(uSrc, clamp(p, 0.0, 1.0));
    float k = 1.0 - float(i) / 30.0;
    if (uMask > 0.5) {
      vec2 q = (p - uSun) * vec2(uAspect, 1);
      s.rgb = min(s.rgb, 12.0) * step(9000.0, s.a) * exp(-dot(q, q) * 5.0);
    }
    c += s.rgb * k; w += k; p += d;
  }
  o = vec4(c / w, 1);
}`;

/** The beam as something you can see: dust and salt lit inside two cones. */
export const AIR_FS = `
${ENV_GLSL}
${BEAM_GLSL}
uniform sampler2D uScene; uniform sampler3D uNoise;
uniform mat4 uInvVP; uniform vec3 uCam; uniform float uTime, uAir, uThin; // uThin: how soon the beam spends itself on the air
in vec2 vUV; out vec4 o;
void main() {
  vec4 q = uInvVP * vec4(vUV * 2.0 - 1.0, 1, 1); vec3 d = normalize(q.xyz / q.w - uCam);
  float maxT = min(texture(uScene, vUV).a, 6000.0);
  vec3 sum = vec3(0);
  // Closest approach to the beam's axis tells where along the ray to look.
  vec3 w0 = uCam - uBeam.xyz; float b = dot(d, uBeamDir.xyz), e = dot(d, w0), f = dot(uBeamDir.xyz, w0), den = max(1.0 - b * b, 1e-4);
  float tc = (b * f - e) / den, sc = (f - b * e) / den;
  float spread = sqrt(2.0 / uBeamDir.w);
  float reach = (abs(sc) * spread * 3.0 + 4.0) / sqrt(den);
  float t0 = clamp(tc - reach, 0.0, maxT), t1 = clamp(tc + reach, 0.0, maxT);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float dt = (t1 - t0) / 20.0;
  for (int i = 0; i < 20; i++) {
    vec3 P = uCam + d * (t0 + (float(i) + jitter) * dt);
    if (P.y < 0.0) continue;
    vec3 L = P - uBeam.xyz; float r = length(L);
    float n = textureLod(uNoise, P * vec3(0.004, 0.009, 0.004) + vec3(uTime * 0.006, 0, 0), 0.0).r;
    float g = 0.35 + 0.65 * pow(max(dot(d, L / r), 0.0), 3.0) + 0.9 * pow(max(-dot(d, L / r), 0.0), 8.0);
    sum += beamAt(P) * g * (0.35 + n * 1.1) * (1.0 + r * r * 0.00004) / (1.0 + r * r * uThin) * exp(-r * 0.002) * dt;
  }
  o = vec4(sum * uAir, 1);
}`;

export const FINAL_FS = `
uniform sampler2D uScene, uBloom, uShafts, uAir, uGrainTex;
uniform sampler2DArray uDisp;
uniform vec3 uL, uCam, uLift, uGain, uShaftColour, uDeep, uAbsorb, uMurk;
uniform vec2 uRes, uSrcPx;
uniform mat4 uInvVP;
uniform float uTime, uBloomK, uSat, uContrast, uVignette, uGrain, uDrops, uUnder, uFadeOut, uSharp, uAberr, uShaftK, uRays, uWhite;
in vec2 vUV; out vec4 o;

vec3 hash3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }

/** AgX: bright colours go pale the way film does, instead of clipping to neon. */
vec3 agx(vec3 v) {
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  v = m * max(v, 1e-10);
  v = clamp((log2(v) + 12.47393) / (4.026069 + 12.47393), 0.0, 1.0);
  vec3 x2 = v * v, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
}
vec3 agxOut(vec3 v) {
  const mat3 m = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return m * v;
}

float surface(vec2 P) {
  vec2 X = P;
  for (int i = 0; i < 2; i++) X = P - (textureLod(uDisp, vec3(X / uL.x, 0), 0.0).xz + textureLod(uDisp, vec3(X / uL.y, 1), 0.0).xz);
  return textureLod(uDisp, vec3(X / uL.x, 0), 0.0).y + textureLod(uDisp, vec3(X / uL.y, 1), 0.0).y + textureLod(uDisp, vec3(X / uL.z, 2), 0.0).y;
}

/** Rain on the lens: beads that sit, and beads that run and leave a trail. */
vec2 drops(vec2 uv, float t, float amount) {
  vec2 off = vec2(0); float asp = uRes.x / uRes.y;
  uv.x *= asp;
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 5.0 : 8.5; vec2 g = uv * vec2(sc, sc * 0.42); g.y += t * (0.10 + 0.05 * float(k)) ;
    float col = floor(g.x); g.y += hash3(vec2(col, float(k) * 7.0)).x * 9.0;
    vec2 id = floor(g), f = fract(g) - 0.5; vec3 h = hash3(id + float(k) * 31.0);
    if (h.z > amount * 0.85) continue;
    float tt = fract(t * 0.22 * (0.6 + h.y) + h.z * 9.0);
    float y = -0.42 + 0.84 * (1.0 - pow(tt, 2.5)); float wob = sin(id.y * 7.0 + f.y * 9.0) * 0.05;
    vec2 q = (f - vec2((h.x - 0.5) * 0.6 + wob, y)) * vec2(1.0, 1.0 / 0.42);
    float r = 0.10 + 0.07 * h.y, d = length(q);
    off += -q * smoothstep(r, r * 0.55, d) * 1.1;
    float trail = smoothstep(0.045, 0.0, abs(q.x)) * smoothstep(0.0, 0.1, q.y) * smoothstep(1.6, 0.0, q.y);
    vec2 b = vec2(q.x, fract(q.y * 7.0) - 0.5); off += -vec2(b.x, b.y * 0.12) * trail * smoothstep(0.06, 0.02, length(b * vec2(1, 0.14))) * 2.0;
  }
  vec2 g = uv * 21.0, id = floor(g), f = fract(g) - 0.5; vec3 h = hash3(id);
  float life = fract(h.z * 7.0 + t * 0.07), r = 0.22 * h.x * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.6, life) * step(h.y, amount * 0.55);
  if (r > 0.004) { vec2 q = f - (h.xy - 0.5) * 0.5; off += -q * smoothstep(r, r * 0.4, length(q)) * 1.2; }
  return off / vec2(asp, 1) * 0.10;
}

void main() {
  vec2 uv = vUV, dn = vec2(0);
  if (uDrops > 0.0) { dn = drops(uv, uTime, uDrops); uv += dn; }
  if (uUnder > 0.5) uv += vec2(sin(uv.y * 14.0 + uTime * 1.3), cos(uv.x * 11.0 + uTime)) * 0.0016;

  vec4 src = texture(uScene, uv); vec3 c = src.rgb;
  if (uSharp > 0.0) {
    // The frame is often rendered smaller than the screen; give the edges back.
    vec3 n = texture(uScene, uv + vec2(0, uSrcPx.y)).rgb, s = texture(uScene, uv - vec2(0, uSrcPx.y)).rgb, e = texture(uScene, uv + vec2(uSrcPx.x, 0)).rgb, w = texture(uScene, uv - vec2(uSrcPx.x, 0)).rgb;
    vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
    c = clamp(c + (c - (n + s + e + w) * 0.25) * uSharp, lo, hi);
  }
  vec2 cc = uv - 0.5; float r2 = dot(cc, cc);
  if (uAberr > 0.0) { c.r = mix(c.r, texture(uScene, uv - cc * r2 * uAberr).r, 0.8); c.b = mix(c.b, texture(uScene, uv + cc * r2 * uAberr).b, 0.8); }

  float dry = 1.0;
  if (uUnder > 0.5) {
    // Each pixel asks whether its own ray starts below the waterline.
    vec4 q = uInvVP * vec4(vUV * 2.0 - 1.0, 1, 1); vec3 d = normalize(q.xyz / q.w - uCam), P = uCam + d * 0.32;
    float h = surface(P.xz) - P.y, edge = smoothstep(-0.004, 0.004, h);
    float len = min(src.a, 400.0);
    vec3 T = exp(-uAbsorb * len);
    float glow = pow(max(d.y, 0.0), 1.5);
    vec3 murk = uMurk * (0.35 + 1.5 * glow + 0.25 * max(d.y + 0.3, 0.0));
    if (uRays > 0.0) {
      // Light the waves have gathered into columns, leaning the way the sun does.
      float ray = 0.0, jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      for (int i = 0; i < 9; i++) {
        float t = (float(i) + jit) * min(len, 34.0) / 9.0; vec3 X = uCam + d * t; float down = max(-X.y, 0.0);
        vec2 s = X.xz + down * vec2(0.22, 0.34);
        float a = texture(uGrainTex, s * 0.021 + uTime * 0.0065).r * texture(uGrainTex, s * 0.034 - uTime * 0.0052).g;
        ray += smoothstep(0.24, 0.52, a) * exp(-down * 0.055 - t * 0.055) * step(X.y, 0.4);
      }
      murk += uMurk * ray * uRays * (0.9 + 1.6 * max(d.y, 0.0));
    }
    vec3 below = c * T + murk * (1.0 - T);
    c = mix(c, below, edge); dry = 1.0 - edge;
    c *= 1.0 - 0.75 * exp(-pow((h - 0.004) / 0.006, 2.0));
    c += exp(-pow((h + 0.010) / 0.005, 2.0)) * (uMurk * 1.5 + 0.02);
  }

  c += texture(uShafts, uv).rgb * uShaftColour * uShaftK * (0.22 + 0.78 * smoothstep(3.0, 160.0, src.a));
  c += texture(uAir, uv).rgb;
  c = mix(c, texture(uBloom, uv).rgb, uBloomK * dry);
  c *= 1.0 + dot(dn, dn) * 60.0;

  c = c * uGain + uLift * 0.02;
  c *= mix(1.0, smoothstep(0.95, 0.12, length(cc * vec2(1.05, 0.95))), uVignette);
  c = agx(c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(vec3(0), l + (c - l) * uSat);
  c = pow(c, vec3(uContrast));
  c = agxOut(c);
  float g = hash3(gl_FragCoord.xy + fract(uTime * 7.13) * 311.0).x - 0.5;
  c += g * uGrain * (1.0 - 0.6 * l);
  c = mix(c, vec3(1.0, 0.965, 0.90), uWhite);
  c *= uFadeOut;
  o = vec4(clamp(c, 0.0, 1.0), 1);
}`;
