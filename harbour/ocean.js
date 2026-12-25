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
import { TAU, clamp, rng, m4 } from './math.js';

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

/** Sea foam, tiling: a lace of burst bubbles in r, froth in g. Coverage decides how much of the lace shows. */
const FOAM_FS = `
in vec2 vUV; out vec4 o;
vec2 h2(vec2 p, float f) { p = mod(p, f); return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))) + f) * 43758.5453); }
vec2 cells(vec2 p, float f) {
  p *= f; vec2 c = floor(p), u = fract(p); float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), r = g + 0.12 + 0.76 * h2(c + g, f) - u; float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(vec2(a, b));
}
float wall(vec2 p, float f) { vec2 c = cells(p, f); return 1.0 - smoothstep(0.0, 0.42, c.y - c.x); }
void main() {
  vec2 p = vUV, q = p * 6.28318530718;
  p += vec2(sin(q.y * 2.0 + 1.0) + 0.6 * sin(q.x * 3.0 + q.y * 5.0), cos(q.x * 2.0) + 0.6 * sin(q.y * 4.0 - q.x * 3.0 + 2.0)) * 0.016;
  vec2 k = p + vec2(sin(q.y * 11.0 + q.x * 3.0), sin(q.x * 9.0 - q.y * 5.0)) * 0.0035;
  float patchy = 0.5 + 0.25 * (sin(q.x + 1.7 * sin(q.y)) + sin(q.y * 2.0 + 1.3 * sin(q.x * 2.0 + 0.6)));
  float lace = wall(p, 7.0) * 0.42 + wall(k + 0.31, 17.0) * 0.30 + wall(k + 0.77, 41.0) * 0.18 + patchy * 0.16;
  float froth = 1.0 - cells(k, 61.0).x * 0.8;
  o = vec4(clamp(lace, 0.0, 1.0), froth * 0.6 + wall(k, 97.0) * 0.4, patchy, 1);
}`;

/** The hump a moving hull pushes up in front of itself, and the arms that trail away from it. */
const WAKE_GLSL = `
uniform vec4 uWakeA[2], uWakeB[2]; // x, z, heading, length / beam, strength
/** Position in the ship's own terms: distance off the keel, distance behind the bow. */
vec2 abeam(vec2 P, vec4 a) {
  vec2 q = P - a.xy; float c = cos(a.z), s = sin(a.z);
  return vec2(q.x * c + q.y * s, a.w * 0.5 - (q.x * s - q.y * c));
}
float armWidth(float aft) { return 1.7 + max(aft, 0.0) * 0.035; }
float armOffset(float w, float aft, vec4 a, vec4 b) { return w - (b.x * 0.44 * smoothstep(-5.0, a.w * 0.22, aft) + max(aft, 0.0) * 0.27 + 0.4); }
float armHeight(float aft, vec4 a) { return smoothstep(-6.0, 7.0, aft) * exp(-max(aft - 6.0, 0.0) / (a.w * 0.75)); }
`;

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
${WAKE_GLSL}
layout(location=0) in vec2 aUV;
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec4 uFan;  // heading, half width, growth, inner radius
uniform vec2 uGrid; // angular step, radial step
uniform vec2 uOrigin; // the still water that has drifted to the camera's feet
out vec2 vX; out vec3 vP; out float vH;
void main() {
  float a = uFan.x + (aUV.x * 2.0 - 1.0) * uFan.y;
  float g = exp(aUV.y * uFan.z), r = uFan.w * (g - 1.0);
  vec2 X = uOrigin + vec2(cos(a), sin(a)) * r;
  float step_ = max(r * uGrid.x, uFan.w * g * uGrid.y);
  vec3 lod = max(vec3(0), log2(step_ * float(SIZE) / uL) + 0.4);
  vec3 D = displacement(X, lod);
  vX = X; vP = vec3(X.x, 0, X.y) + D; vH = D.y;
  for (int i = 0; i < 2; i++) {
    if (uWakeB[i].y <= 0.0) continue;
    vec2 q = abeam(vP.xz, uWakeA[i]); float w = abs(q.x), arm = armOffset(w, q.y, uWakeA[i], uWakeB[i]) / armWidth(q.y);
    vP.y += (exp(-arm * arm) * 1.15 * armHeight(q.y, uWakeA[i]) - 0.35 * smoothstep(-2.0, 10.0, q.y) * smoothstep(uWakeA[i].w * 1.3, uWakeA[i].w * 0.7, q.y) * smoothstep(uWakeB[i].x, 0.0, w)) * uWakeB[i].y;
  }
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
/** What the beam does to a thing it lands on: a hot centre in a much wider pool. */
vec3 beamOn(vec3 P) {
  if (uBeam.w <= 0.0) return vec3(0);
  vec3 d = P - uBeam.xyz; float r = length(d); d.y *= 0.35; d = normalize(d);
  float c = dot(d, normalize(vec3(uBeamDir.x, 0.0, uBeamDir.z)));
  return beamAt(P) * 0.7 + vec3(1.0, 0.84, 0.60) * uBeam.w * 0.42 * exp(-(1.0 - c) * uBeamDir.w * 0.055) * smoothstep(8.0, 60.0, r) / (1.0 + r * r * 0.00004);
}
`;

const SEA_FS = `
${ENV_GLSL}
${BEAM_GLSL}
uniform sampler2DArray uDisp, uDeriv;
uniform sampler2D uMirror, uGrain, uFoamTex;
uniform vec3 uL, uCam, uSunDir, uSunLight, uMoonDir, uMoonLight, uDeep, uScatter;
uniform vec3 uTail[9];
uniform mat4 uVP;
${WAKE_GLSL}
uniform float uTime, uExposure, uFoam, uRain, uGust, uUnder, uGlow, uStreaks, uGlass;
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
void wakes(vec2 P, inout vec2 slope, inout float foam, inout float aerated, inout float shade) {
  for (int i = 0; i < 2; i++) {
    vec4 a = uWakeA[i], b = uWakeB[i];
    if (b.y <= 0.0) continue;
    vec2 q = abeam(P, a); float aft = q.y, w = abs(q.x), side = sign(q.x), c = cos(a.z), s = sin(a.z);
    if (aft < -8.0 || w > 46.0 + aft * 0.5) continue;
    vec2 star = vec2(c, s), along = vec2(-s, c), lp = vec2(dot(P, star), dot(P, along));
    float patchy = texture(uGrain, lp * vec2(0.021, 0.008)).r, streak = texture(uGrain, lp * vec2(0.13, 0.017)).g;
    float wide = armWidth(aft), arm = armOffset(w, aft, a, b) / wide, h = armHeight(aft, a), crest = exp(-arm * arm);
    slope += star * side * (-2.0 * arm / wide) * crest * 1.15 * h * b.y * 0.8;
    // The feathered waves inside the vee.
    float waves = sin(aft * 0.42 - w * 0.9 + patchy * 2.0) * smoothstep(0.0, -3.0, arm) * smoothstep(-8.0, 30.0, aft) * exp(-max(aft, 0.0) / (a.w * 2.6));
    slope += (star * side * 0.8 - along * 0.6) * waves * 0.10 * b.y;
    // White water: rolled off the bow, dragged along the plates, boiling out astern.
    foam += b.y * crest * h * (1.25 * exp(-max(aft, 0.0) / (a.w * 0.34)) + 0.35 * patchy);
    float along_ = smoothstep(-3.0, 5.0, aft) * smoothstep(a.w + 3.0, a.w - 6.0, aft);
    foam += b.y * along_ * exp(-max(w - b.x * 0.48, 0.0) / (1.2 + aft * 0.012)) * (0.45 + 0.55 * streak);
    // The plates lean over the water beside them and keep the sky off it.
    shade *= 1.0 - 0.75 * smoothstep(b.x * 0.5 + 2.6, b.x * 0.42, w) * smoothstep(-2.0, 3.0, aft) * smoothstep(a.w + 4.5, a.w - 1.0, aft);
    float astern = aft - a.w * 0.965;
    if (astern > 0.0) {
      float ww = b.x * 0.50 + astern * 0.055, core = smoothstep(ww * 1.1, ww * 0.35, w + (streak - 0.5) * 3.0), boil = exp(-astern / (a.w * 0.5));
      foam += b.y * core * (0.95 * boil + (0.18 + 0.50 * streak) * exp(-astern / (a.w * 2.2)));
      aerated += b.y * core * exp(-astern / (a.w * 1.6));
      slope *= mix(1.0, 0.45, core * smoothstep(30.0, 110.0, astern));
      slope += (texture(uGrain, P * 0.09 + uTime * 0.03).rg - 0.5) * core * boil * 0.9;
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
  float aerated = 0.0, shade = 1.0;
  wakes(vP.xz, slope, foam, aerated, shade);
  // A gale combs the foam into lines.
  if (uStreaks > 0.0) { vec2 g = mat2(0.94, 0.34, -0.34, 0.94) * vX; foam += uStreaks * smoothstep(0.50, 0.86, texture(uGrain, g * vec2(0.085, 0.0075)).r + 0.25 * (fa + fb)) * 0.62; }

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
  float F = mix(fresnel(nv, rough), 0.93, uGlass); // glass: for the one sea that must be a mirror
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
  body += (amb * 0.30 + uSunLight * 0.05) * vec3(0.10, 0.42, 0.40) * clamp(aerated, 0.0, 1.0);
  body += uGlow * vec3(0.10, 0.55, 0.62) * smoothstep(0.35, 0.9, texture(uGrain, vX * 0.02 + uTime * 0.01).r) * 0.25;

  vec3 col = mix(body, refl, F);
  col += glitter(uSunDir, uSunLight, V, N, s2 * 1.3 + 0.0016) * open;
  col += glitter(uMoonDir, uMoonLight, V, N, s2 * 1.3 + 0.0016) * open;
  col *= mix(0.6, 1.0, shade);

  // Foam: torn, not painted on. More of the lace shows as there is more of it, until it closes over.
  float l1 = texture(uFoamTex, vX * 0.075).r, l2 = texture(uFoamTex, mat2(0.8, 0.6, -0.6, 0.8) * vX * 0.27).r, close = exp(-dist / 60.0);
  float tear = mix(l1, l1 * 0.55 + l2 * 0.45, close), froth = texture(uFoamTex, vX * 0.5).g;
  foam = clamp(foam, 0.0, 1.7);
  float cover = foam > 0.01 ? smoothstep(0.98 - foam * 0.86, 1.30 - foam * 0.80, tear + 0.12) : 0.0;
  vec3 beam = beamOn(vP);
  float lump = 0.62 + 0.30 * tear + 0.22 * (froth - 0.5) * close;
  vec3 foamLit = lump * shade * (amb * 0.9 + uSunLight * (0.18 + 0.4 * max(dot(N, uSunDir), 0.0)) * smoothstep(-0.02, 0.1, uSunDir.y) + uMoonLight * 0.4 + beam * 0.9);
  col = mix(col, foamLit, cover * 0.92);

  // The beam itself on the water: a sheen, and sparks where a facet catches it.
  if (uBeam.w > 0.0) {
    vec3 L = normalize(uBeam.xyz - vP);
    col += beam * (uScatter * 0.018 + 0.004) + glitter(L, beam * 2.2, V, N, s2 * 1.3 + 0.004) * smoothstep(-0.01, 0.0, L.y);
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
      foam: new Program(gl, 'foam', SCREEN_VS, FOAM_FS),
    };
    this.foam = texture(gl, { w: 1024, h: 1024, format: 'rgba8', wrap: 'repeat', mips: true, aniso: 4 });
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
    this.sea = { a: [0, 0, 0], b: [0, 0, 0], chop: 1 };
    this.time = 0;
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
    if (!this.foamed) {
      const fb = framebuffer(gl, [this.foam]);
      bind(gl, fb);
      P.foam.use();
      drawScreen(gl);
      mipmap(gl, this.foam);
      gl.deleteFramebuffer(fb.fbo);
      this.foamed = true;
    }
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
    return { uDisp: this.disp[this.flip], uDeriv: this.deriv, uL: BANDS, uTail: flat, uFoamTex: this.foam };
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

  /** Which bit of still water has drifted over a fixed point of the world, and how high it stands. */
  rest(x, z) {
    let X = x, Z = z, d = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      d = this.#displace(X, Z);
      X = x - d[0];
      Z = z - d[2];
    }
    return [X, Z, d[1]];
  }

  heightAt(x, z) { return this.rest(x, z)[2]; }

  /** Where a hull of length L and beam B sits on the waves being drawn. */
  float(x, z, yaw, L, B, still = 1) {
    const s = Math.sin(yaw), c = Math.cos(yaw), h = (dx, dz) => this.heightAt(x + dx, z + dz);
    const f = h(-s * L * 0.33, -c * L * 0.33), b = h(s * L * 0.33, c * L * 0.33), r = h(c * B * 0.45, -s * B * 0.45), l = h(-c * B * 0.45, s * B * 0.45);
    return m4.trs([x, ((f + b) * 0.35 + (r + l) * 0.15) * still, z], yaw, Math.atan2(f - b, L * 0.66) * still, Math.atan2(r - l, B * 0.9) * 0.55 * still);
  }

  draw(u) {
    const { gl } = this;
    this.programs.sea.use(u);
    this.programs.sea.set(this.uniforms());
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }
}
