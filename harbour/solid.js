/** The one material everything solid is made of, and its shadow. */

import { ENV_GLSL } from './sky.js';
import { BEAM_GLSL } from './ocean.js';

const VERTEX = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aSway;
layout(location=3) in vec4 aCol; layout(location=4) in vec4 aMat;
uniform mat4 uVP, uModel;
uniform float uMirrored, uTime, uWindy;
vec3 place(out vec3 wn) {
  vec3 p = aPos, n = aNor;
  if (aSway > 0.0) {
    // Hair, scarf, coat hem: pushed by the same wind that moves the water.
    float ph = uTime * 3.1 + p.y * 3.3 + p.x * 2.0, a = aSway * aSway;
    p.x -= a * uWindy * (0.13 + 0.07 * sin(ph) + 0.035 * sin(ph * 2.3 + 1.0));
    p.z += a * uWindy * (0.05 * sin(ph * 1.3 + 2.0));
    p.y += a * uWindy * 0.05 * sin(ph * 1.7);
  }
  wn = mat3(uModel) * n;
  return (uModel * vec4(p, 1)).xyz;
}
`;

export const SOLID_VS = `${VERTEX}
out vec3 vP, vN, vL, vLN; out vec4 vCol; flat out vec4 vMat; out vec2 vName;
void main() {
  vec3 n, p = place(n);
  vP = p; vN = n; vL = aPos; vLN = aNor; vCol = aCol; vMat = aMat; vName = aMat.yz / 255.0;
  if (uMirrored > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1);
}`;

export const SHADOW_VS = `${VERTEX}
void main() { vec3 n, p = place(n); gl_Position = uVP * vec4(p, 1); }`;
export const SHADOW_FS = 'void main() {}';

export const SHADOW_GLSL = `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowVP;
uniform float uShadowOn;
float sunShadow(vec3 P, vec3 N) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 q = uShadowVP * vec4(P + N * 0.06, 1); vec3 s = q.xyz * 0.5 + 0.5;
  if (any(lessThan(s, vec3(0.002))) || any(greaterThan(s, vec3(0.998)))) return 1.0;
  float t = 1.0 / float(textureSize(uShadow, 0).x), r = 0.0;
  s.z -= 0.0012;
  r += texture(uShadow, s) * 0.28;
  r += (texture(uShadow, s + vec3(t, t * 0.4, 0)) + texture(uShadow, s + vec3(-t * 0.4, t, 0)) + texture(uShadow, s + vec3(-t, -t * 0.4, 0)) + texture(uShadow, s + vec3(t * 0.4, -t, 0))) * 0.18;
  return r;
}
`;

export const SOLID_FS = `
${ENV_GLSL}
${BEAM_GLSL}
${SHADOW_GLSL}
in vec3 vP, vN, vL, vLN; in vec4 vCol; flat in vec4 vMat; in vec2 vName;
uniform vec3 uCam, uSunDir, uSunLight, uMoonDir, uMoonLight, uDeep, uTint;
uniform vec4 uLamp[4]; // position, brightness
uniform sampler2D uGrain, uNames;
uniform float uLetters, uMirrored, uLamps, uWet, uTime, uGlowGain, uClipLow, uReveal, uFade;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/** A line drawn at whole numbers of x, kept one pixel wide at any distance. */
float rule(float x, float w) {
  float f = fwidth(x) + 1e-5, d = abs(fract(x - 0.5) - 0.5);
  return (1.0 - smoothstep(w, w + f, d)) * clamp(w * 6.0 / f, 0.0, 1.0);
}

void main() {
  if (vP.y < uClipLow) discard;
  vec3 N = normalize(vN), V = uCam - vP;
  if (uMirrored > 0.5) V = vec3(uCam.x, -uCam.y, uCam.z) - vec3(vP.x, vP.y, vP.z), V.y = abs(V.y) * sign(uCam.y - 0.0);
  float dist = length(uCam - vP); V = normalize(uCam - vP);
  if (!gl_FrontFacing) N = -N;

  int mat = int(vMat.x + 0.5);
  vec3 a = pow(vCol.rgb, vec3(2.2)) * uTint;
  float rough = 0.85, metal = 0.0, wrap = 0.0, fuzz = 0.0, glow = vCol.a;
  vec3 ln = normalize(vLN);
  vec3 tan_ = abs(ln.y) > 0.8 ? vec3(1, 0, 0) : normalize(vec3(ln.z, 0, -ln.x));
  vec2 uv = abs(ln.y) > 0.8 ? vL.xz : vec2(dot(vL, tan_), vL.y);
  // A hull curves; measure along the keel instead, or the plating swims.
  if (mat == 3 || (mat == 5 && vMat.z > 127.0)) uv = vec2(abs(ln.z) > 0.8 ? vL.x : vL.z, vL.y);
  float g1 = texture(uGrain, uv * 0.053).r, g2 = texture(uGrain, uv * 0.31).g;
  float ao = 1.0; vec3 flood = vec3(0);

  if (mat == 1) {
    vec2 b = uv * vec2(3.6, 11.0); b.x += 0.5 * step(0.5, fract(b.y * 0.5));
    float m = max(rule(b.y, 0.09), rule(b.x, 0.04)), k = hash(floor(b));
    float fade = clamp(1.6 - fwidth(b.y) * 1.4, 0.0, 1.0);
    a *= mix(1.0, 0.72 + 0.5 * k, fade) * (0.75 + 0.5 * g1);
    a = mix(a, vec3(0.30, 0.27, 0.23), m * 0.55 * fade);
  } else if (mat == 2) {
    float r = rule(uv.y * 3.4, 0.10) * clamp(1.6 - fwidth(uv.y) * 5.0, 0.0, 1.0);
    a *= (0.65 + 0.6 * g1) * (1.0 - 0.45 * r); rough = 0.7;
  } else if (mat == 3) {
    // Steel plate: seams, dents that catch low light, rust that runs down.
    float seam = max(rule(uv.x / 8.5, 0.0022), rule(vL.y / 2.3 + 0.12, 0.007));
    float run = texture(uGrain, vec2(uv.x * 0.17, vL.y * 0.012)).r * texture(uGrain, vec2(uv.x * 0.61, vL.y * 0.03)).g;
    float rust = smoothstep(0.30, 0.55, run) * (0.4 + 0.6 * g2);
    float boot = 1.0 - smoothstep(-0.02, 0.02, vL.y - 1.1);
    float line = smoothstep(0.02, 0.0, abs(vL.y - 1.24) - 0.11);
    a = mix(a, vec3(0.30, 0.045, 0.030), boot); a = mix(a, vec3(0.62, 0.60, 0.55), line * 0.8);
    a = mix(a, vec3(0.17, 0.065, 0.025), rust * 0.75 * (0.35 + 0.65 * vMat.y / 255.0)); a *= 1.0 - seam * 0.45;
    a *= 0.75 + 0.4 * g1; a = mix(a, a * vec3(0.35, 0.42, 0.36), smoothstep(1.4, -0.2, vL.y) * 0.7);
    vec2 dent = vec2(texture(uGrain, uv * 0.045 + 0.01).r - texture(uGrain, uv * 0.045 - 0.01).r, texture(uGrain, uv * 0.045 + vec2(-0.01, 0.01)).r - texture(uGrain, uv * 0.045 + vec2(0.01, -0.01)).r);
    N = normalize(N + (mat3(1.0) * tan_ * dent.x + vec3(0, dent.y, 0)) * 0.35);
    rough = mix(0.42, 0.85, rust);
  } else if (mat == 4) {
    float f = fwidth(uv.x * 3.6), w = sin(uv.x * 3.6 * 6.2832);
    N = normalize(N + mat3(1.0) * tan_ * w * 0.42 * clamp(1.0 - f * 2.0, 0.0, 1.0) * step(abs(ln.y), 0.5));
    a *= (0.7 + 0.5 * g1) * (1.0 - 0.25 * smoothstep(0.55, 0.8, g2)); rough = 0.6;
  } else if (mat == 5) {
    float across = vMat.y > 127.0 ? uv.y : uv.x;
    float pl = across * 3.3, k = hash(vec2(floor(pl), 3.0)), gap = rule(pl, 0.035);
    if (vMat.w > 127.0) k = 0.8, gap = 0.0; // one plank, not a floor of them
    vec2 gu = vMat.y > 127.0 ? uv.xy : uv.yx;
    float grain = texture(uGrain, vec2(gu.x * 0.08 + k, pl * 0.37)).r;
    a *= (0.55 + 0.5 * k) * (0.6 + 0.7 * grain) * (1.0 - 0.85 * gap); rough = 0.75;
  } else if (mat == 6) {
    vec2 b = uv * vec2(0.55, 1.4); b.x += 0.5 * step(0.5, fract(b.y * 0.5));
    float m = max(rule(b.y, 0.02), rule(b.x, 0.012)) * step(abs(ln.y), 0.8);
    a *= (0.6 + 0.35 * hash(floor(b)) + 0.45 * g2) * (0.7 + 0.5 * g1) * (1.0 - 0.6 * m);
    // Weed and wet where the tide has been.
    if (vP.y < 1.2) a = mix(a, vec3(0.018, 0.028, 0.014), smoothstep(1.1, 0.1, vP.y) * (0.5 + 0.5 * g2)), rough = 0.5;
  } else if (mat == 8) {
    wrap = 0.45; a *= 0.85 + 0.3 * texture(uGrain, uv * 2.7).g; rough = 0.95;
    vec3 wool = texture(uGrain, uv * 6.0).rgb - 0.5; N = normalize(N + wool * 0.55 * exp(-dist * 0.16)); fuzz = 0.7;
  } else if (mat == 9) {
    a *= 0.7 + 0.5 * g1; rough = 0.45; metal = vMat.y / 255.0;
    a = mix(a, vec3(0.16, 0.07, 0.03), smoothstep(0.52, 0.75, g2 * 0.6 + g1 * 0.5) * 0.6);
  } else if (mat == 10) {
    rough = 0.08; a *= 0.25;
  } else if (mat == 11) {
    a *= 0.88 + 0.2 * g2; rough = 0.55;
    // Floodlights at the foot of each letter, climbing and giving out.
    float face = 0.30 + 0.70 * abs(ln.z), pool = pow(0.5 + 0.5 * cos(vL.x * 1.75), 2.0);
    pool = mix(0.55 + 1.1 * pool, 1.0, smoothstep(0.0, 11.0, vL.y));
    flood = vec3(1.0, 0.70, 0.40) * a * uLetters * face * (2.3 * exp(-vL.y * 0.20) * pool + 0.22 * exp(-vL.y * 0.045)) * (0.9 + 0.2 * g1);
  } else if (mat == 12) {
    wrap = 0.35; rough = 0.7;
  } else if (mat == 13) {
    a *= 0.72 + 0.35 * g1 + 0.18 * g2; a *= 1.0 - 0.25 * smoothstep(0.5, 0.8, texture(uGrain, vec2(uv.x * 0.4, uv.y * 0.035)).r);
  } else if (mat == 14) {
    a = mix(a, a * vec3(0.55, 0.7, 0.62), g1); rough = 0.55;
  } else if (mat == 15) {
    // Lettering on a hull: the atlas holds the word, the plate wears it down.
    float ink = texture(uNames, vec2(vName.x, (vMat.w + 1.0 - vName.y) / 8.0)).r;
    if (ink < 0.5) discard;
    a *= 0.62 + 0.4 * smoothstep(0.25, 0.6, g1 * 0.6 + g2 * 0.5); rough = 0.6;
  }

  float up = N.y * 0.5 + 0.5;
  if (uWet > 0.0) { float w = uWet * smoothstep(0.2, 0.9, N.y); a *= 1.0 - 0.55 * w; rough = mix(rough, 0.12, w * (0.5 + 0.5 * smoothstep(0.35, 0.6, g1))); }

  // Light from everywhere: the sky by direction, and what the water throws back.
  vec3 skyUp = env(normalize(vec3(N.x, max(N.y, 0.05), N.z)), 5.5), under = uDeep * 3.0 * env(vec3(0, 1, 0), 6.0) + fogColour(normalize(vec3(N.x, 0.02, N.z) + 1e-4)) * 0.16;
  vec3 amb = mix(under, skyUp, smoothstep(0.1, 0.75, up));
  ao *= mix(0.45, 1.0, clamp(vP.y * 0.25 + 0.35, 0.0, 1.0));
  vec3 col = a * amb * ao * 0.95;

  float nl = dot(N, uSunDir), sh = nl > -wrap ? sunShadow(vP, N) : 0.0;
  col += a * uSunLight * (max(nl + wrap, 0.0) / (1.0 + wrap)) * sh * 0.5;
  col += a * uMoonLight * max((dot(N, uMoonDir) + wrap) / (1.0 + wrap), 0.0) * 0.5;

  float nv = clamp(dot(N, V), 0.02, 1.0);
  if (fuzz > 0.0) { float e = pow(1.0 - nv, 3.0) * fuzz; col += a * e * (amb * 1.6 + uSunLight * pow(max(dot(-V, uSunDir), 0.0), 3.0) * 0.55); }
  float f0 = mix(0.04, 0.6, metal), F = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0) * (1.0 - rough * 0.75);
  vec3 R = reflect(-V, N);
  col += env(normalize(vec3(R.x, max(R.y, 0.0), R.z)), rough * 6.0) * F * ao * smoothstep(-0.4, 0.2, R.y) * mix(vec3(1), a * 1.6, metal);
  vec3 H = normalize(uSunDir + V); float al = max(rough * rough, 0.01), nh = max(dot(N, H), 0.0), dn = nh * nh * (al * al - 1.0) + 1.0;
  col += uSunLight * min(al * al / (3.14159 * dn * dn), 60.0) * F * max(nl, 0.0) * sh * 0.35;

  for (int i = 0; i < 4; i++) {
    if (uLamp[i].w <= 0.0) continue;
    vec3 L = uLamp[i].xyz - vP; float d2 = dot(L, L); L *= inversesqrt(d2);
    vec3 HL = normalize(L + V);
    col += vec3(1.0, 0.62, 0.30) * uLamp[i].w / (1.0 + d2) * (a * max((dot(N, L) + wrap) / (1.0 + wrap), 0.0) + pow(max(dot(N, HL), 0.0), 40.0) * 0.25 * (1.0 - rough));
  }

  vec3 beam = beamOn(vP);
  if (uBeam.w > 0.0) {
    vec3 L = normalize(uBeam.xyz - vP);
    col += beam * (a * max((dot(N, L) + wrap) / (1.0 + wrap), 0.0) + pow(max(dot(N, normalize(L + V)), 0.0), 30.0) * 0.2 * (1.0 - rough));
  }

  col += flood;

  // Lit windows, bulbs, lanterns: authored in the brightness they should have on screen.
  if (glow > 0.0) {
    float on = mat == 7 ? 1.0 : uLamps;
    vec3 e = pow(vCol.rgb, vec3(2.2));
    float flick = mat == 7 && vMat.y > 0.0 ? 0.65 + 0.35 * step(0.0, sin(uTime * 2.1 + vMat.y)) : 1.0;
    col = mix(col, e * glow * 6.0 * uGlowGain * flick, on * step(0.004, glow) * (mat == 7 ? 1.0 : 0.96));
  }

  float f = fogAmount(uCam, vP - uCam, dist);
  col = mix(col, fogColour(-V), f);
  o = vec4(max(col, 0.0), uMirrored > 0.5 ? 1.0 : dist);
  if (uFade < 1.0) { if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard; }
}`;
