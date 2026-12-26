/**
 * optics.js — every colour on this site comes out of this file.
 *
 * A soap film is two mirrors a few hundred nanometres apart. Light bouncing off
 * the front and the back of the film meets itself again slightly late; some
 * wavelengths cancel, others add up, and the thickness of the film decides which.
 *
 * We integrate that over the visible spectrum (Airy reflectance of a water film
 * in air, both polarisations, water's dispersion, D65 daylight, the CIE 1931
 * observer). reflect() does it for one colour of text. TABLE does the same sum on the
 * graphics card, once, for every thickness and angle the bubbles will ever need.
 */

export const MAX_NM = 1400;

// CIE 1931 2° observer, multi-lobe fit (Wyman, Sloan & Shirley, 2013).
const lobe = (x, mu, a, b) => Math.exp(-0.5 * ((x - mu) / (x < mu ? a : b)) ** 2);
const xBar = l => 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
const yBar = l => 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
const zBar = l => 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);

// CIE standard illuminant D65, 380–780 nm in 10 nm steps.
const D65 = [
  49.98, 54.65, 82.75, 91.49, 93.43, 86.68, 104.87, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.80,
  104.79, 107.69, 104.41, 104.05, 100.00, 96.33, 95.79, 88.69, 90.01, 89.60, 87.70, 83.29, 83.70, 80.03,
  80.21, 82.28, 78.28, 69.72, 71.61, 74.35, 61.60, 69.89, 75.09, 63.59, 46.42, 66.81, 63.38,
];

// Refractive index of water, Cornu fit (l in nm).
const nWater = l => 1.31848 + 6.662 / (l - 129.2);

const TO_RGB = {
  srgb: [3.2404542, -1.5371385, -0.4985314, -0.9692660, 1.8760108, 0.0415560, 0.0556434, -0.2040259, 1.0572252],
  'display-p3': [2.4934969, -0.9313836, -0.4027108, -0.8294890, 1.7626641, 0.0236247, 0.0358458, -0.0761724, 0.9568845],
};

// Pre-weighted spectrum: [n(l), l, X, Y, Z] so that a perfect mirror integrates to white.
const BANDS = (() => {
  const out = [];
  let Y = 0;
  for (let i = 0; i < D65.length; i++) {
    const l = 380 + i * 10;
    out.push([nWater(l), l, D65[i] * xBar(l), D65[i] * yBar(l), D65[i] * zBar(l)]);
    Y += D65[i] * yBar(l);
  }
  for (const b of out) { b[2] /= Y; b[3] /= Y; b[4] /= Y; }
  return out;
})();
const WHITE = BANDS.reduce((w, b) => [w[0] + b[2], w[1] + b[3], w[2] + b[4]], [0, 0, 0]);
const D65_XYZ = [0.95047, 1, 1.08883];

/** Reflected colour (linear RGB, mirror = 1) of a film `nm` thick seen at `cosI` to its normal. */
export function reflect(nm, cosI, space = 'srgb') {
  const sin2 = 1 - cosI * cosI;
  let X = 0, Y = 0, Z = 0;
  for (const [n, l, wx, wy, wz] of BANDS) {
    const cosT = Math.sqrt(1 - sin2 / (n * n));
    const rs = (cosI - n * cosT) / (cosI + n * cosT);
    const rp = (n * cosI - cosT) / (n * cosI + cosT);
    const s2 = Math.sin((2 * Math.PI * n * nm * cosT) / l) ** 2;
    const airy = r => { const R = r * r, f = 4 * R * s2; return f / ((1 - R) * (1 - R) + f || 1); };
    const R = 0.5 * (airy(rs) + airy(rp));
    X += R * wx; Y += R * wy; Z += R * wz;
  }
  X *= D65_XYZ[0] / WHITE[0]; Z *= D65_XYZ[2] / WHITE[2];
  const m = TO_RGB[space];
  return [
    m[0] * X + m[1] * Y + m[2] * Z,
    m[3] * X + m[4] * Y + m[5] * Z,
    m[6] * X + m[7] * Y + m[8] * Z,
  ];
}

/** Fragment shader for the lookup table: x = thickness 0..MAX_NM, y = cos(angle) 0..1. Alpha carries luminance. */
export const TABLE = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 size;uniform vec3 band[${BANDS.length}];uniform mat3 rgb;
void main(){
  vec2 p=floor(gl_FragCoord.xy);
  float nm=p.x/(size.x-1.)*${MAX_NM.toFixed(1)},c=max((p.y+.5)/size.y,.001);
  vec3 sum=vec3(0.);
  for(int i=0;i<${BANDS.length};i++){
    float l=380.+10.*float(i),n=1.31848+6.662/(l-129.2),t=sqrt(1.-(1.-c*c)/(n*n));
    vec2 r=vec2((c-n*t)/(c+n*t),(n*c-t)/(n*c+t)),R=r*r;
    float w=sin(6.28318531*n*nm*t/l);
    vec2 f=4.*R*w*w,airy=f/((1.-R)*(1.-R)+f);
    sum+=.5*(airy.x+airy.y)*band[i];
  }
  vec3 k=rgb*sum;
  // some of these colours are outside what the screen can show: bring them in without shifting their hue
  float y=dot(k,vec3(.2126,.7152,.0722)),m=min(k.r,min(k.g,k.b));
  if(m<0.)k=y+(k-y)*y/(y-m);
  o=vec4(k,y);
}`;

/** The numbers TABLE needs. */
export const spectrum = space => ({
  band: new Float32Array(BANDS.flatMap(([, , x, y, z]) => [(x * D65_XYZ[0]) / WHITE[0], y, (z * D65_XYZ[2]) / WHITE[2]])),
  rgb: new Float32Array([0, 3, 6, 1, 4, 7, 2, 5, 8].map(i => TO_RGB[space][i])),
});
