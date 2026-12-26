/**
 * world.js — what the bubble sees.
 *
 * The page itself is dark. Behind you is Gdańsk at first light: the old town and its
 * port crane on one side, the shipyard on the other, open water between them and
 * ships leaving. You only ever see it in the film, until the last scene turns round.
 *
 * Everything is drawn here, in code. There are no image files.
 */

/* ---------- the shoreline: one strip, 360 degrees, drawn once ---------- */

const TAU = Math.PI * 2;
export const STRIP = { lo: -0.012, hi: 0.236 };   // elevation range covered by the strip, radians

/** Azimuth covered by the close-up strip, either side of straight behind you. */
export const NEAR = 0.95;
export const NEAR_EL = 0.60;

/** Draw the shoreline into a 2D canvas. R = solid, G = lights, B = haze (distance). `half` = half the arc drawn. */
export function drawShore(w = 4096, h = 256, half = Math.PI) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);

  // px() maps azimuth (radians, 0 = straight behind you) and elevation to canvas pixels.
  const X = az => ((az / (2 * half)) + 0.5) * w;
  const Y = el => h - ((el - STRIP.lo) / (STRIP.hi - STRIP.lo)) * h;
  const kx = w / (2 * half), ky = h / (STRIP.hi - STRIP.lo);
  let rnd = 7;
  const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  // ink(haze): solid silhouettes, paler the further away they stand
  const ink = z => `rgb(255,0,${Math.round(z * 255)})`;
  const lamp = a => `rgba(255,255,0,${a})`;
  const at = (az, el, s, fn) => { g.save(); g.translate(X(az), Y(el)); g.scale(kx * s, -ky * s); fn(); g.restore(); };
  const box = (x, y, ww, hh) => g.fillRect(x, y, ww, hh);
  const poly = pts => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const beam = (pts, lw) => { g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const truss = (x0, y0, x1, y1, d, lw, n) => {
    const nx = -(y1 - y0), ny = x1 - x0, L = Math.hypot(nx, ny), ox = (nx / L) * d, oy = (ny / L) * d;
    beam([[x0, y0], [x1, y1]], lw); beam([[x0 + ox, y0 + oy], [x1 + ox * 0.35, y1 + oy * 0.35]], lw);
    const z = [];
    for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - 0.65 * t, k = i % 2 ? s : 0; z.push([x0 + (x1 - x0) * t + ox * k, y0 + (y1 - y0) * t + oy * k]); }
    beam(z, lw * 0.6);
  };

  // far low coast all the way round, except the sea gate
  g.fillStyle = ink(0.86);
  g.beginPath(); g.moveTo(0, Y(-0.02));
  for (let i = 0; i <= 720; i++) {
    const az = (i / 720 - 0.5) * TAU, open = Math.min(1, Math.max(0, (Math.abs(az - 0.08) - 0.40) / 0.35));
    const el = open * (0.010 + 0.006 * Math.sin(az * 7) + 0.004 * Math.sin(az * 23 + 1) + 0.0025 * Math.sin(az * 71));
    g.lineTo(X(az), Y(el));
  }
  g.lineTo(w, Y(-0.02)); g.fill();

  /* old town, left */
  const houses = (a0, a1, z, hMin, hMax) => {
    g.fillStyle = ink(z);
    for (let a = a0; a < a1;) {
      const ww = 0.012 + R() * 0.012, hh = hMin + R() * (hMax - hMin);
      at(a, 0, 1, () => {
        poly([[0, 0], [0, hh], [ww * 0.14, hh], [ww * 0.14, hh * 1.1], [ww * 0.3, hh * 1.1], [ww * 0.3, hh * 1.2], [ww * 0.5, hh * 1.36], [ww * 0.7, hh * 1.2], [ww * 0.7, hh * 1.1], [ww * 0.86, hh * 1.1], [ww * 0.86, hh], [ww, hh], [ww, 0]]);
      });
      if (R() > 0.35) at(a, 0, 1, () => { g.fillStyle = lamp(0.7); for (let k = 0; k < 3; k++) if (R() > 0.5) box(ww * (0.2 + 0.25 * k), hh * (0.25 + 0.5 * R()), ww * 0.1, hh * 0.09); g.fillStyle = ink(z); });
      a += ww * 1.02;
    }
  };
  houses(-2.35, -0.86, 0.62, 0.018, 0.030);

  // St Mary's: one enormous brick nave, one blunt tower, small corner turrets
  g.fillStyle = ink(0.52);
  at(-1.52, 0, 0.145, () => {
    poly([[-0.05, 0], [-0.05, 0.36], [0.07, 0.50], [0.16, 0.37], [0.25, 0.50], [0.34, 0.37], [0.43, 0.50], [0.55, 0.36], [0.98, 0.36], [1.06, 0.50], [1.14, 0.36], [1.14, 0]]);
    poly([[-0.36, 0], [-0.36, 0.86], [-0.33, 0.86], [-0.33, 0.93], [-0.27, 1.0], [-0.15, 1.0], [-0.09, 0.93], [-0.09, 0.86], [-0.05, 0.86], [-0.05, 0]]);
    for (const x of [0.0, 0.27, 0.55, 0.80, 1.10]) poly([[x - 0.018, 0.3], [x - 0.018, 0.56], [x, 0.70], [x + 0.018, 0.56], [x + 0.018, 0.3]]);
    g.fillStyle = lamp(0.8); for (let i = 0; i < 6; i++) box(0.12 + i * 0.15, 0.10, 0.022, 0.17);
  });
  // Main Town Hall: the thin one with the spire
  g.fillStyle = ink(0.55);
  at(-1.79, 0, 0.158, () => poly([[-0.06, 0], [-0.06, 0.52], [-0.075, 0.52], [-0.075, 0.55], [-0.05, 0.60], [-0.05, 0.66], [-0.03, 0.70], [-0.03, 0.76], [-0.012, 0.82], [0, 1.0], [0.012, 0.82], [0.03, 0.76], [0.03, 0.70], [0.05, 0.66], [0.05, 0.60], [0.075, 0.55], [0.075, 0.52], [0.06, 0.52], [0.06, 0]]));
  houses(-1.16, -0.74, 0.40, 0.024, 0.040);

  // Żuraw: the medieval port crane, two brick drums and the timber hoist leaning over the quay
  g.fillStyle = ink(0.26);
  at(-0.80, 0, 0.088, () => {
    poly([[-0.42, 0], [-0.42, 0.52], [-0.45, 0.52], [-0.25, 0.82], [-0.08, 0.52], [-0.10, 0.52], [-0.10, 0]]);
    poly([[0.10, 0], [0.10, 0.52], [0.08, 0.52], [0.25, 0.82], [0.45, 0.52], [0.42, 0.52], [0.42, 0]]);
    poly([[-0.17, 0.20], [-0.19, 0.60], [-0.24, 0.86], [-0.21, 0.88], [-0.10, 1.06], [0.0, 1.28], [0.10, 1.06], [0.21, 0.88], [0.24, 0.86], [0.19, 0.60], [0.17, 0.20]]);
    g.fillStyle = '#000'; poly([[-0.075, 0], [-0.075, 0.30], [0, 0.38], [0.075, 0.30], [0.075, 0]]);
    g.fillStyle = lamp(0.9); box(-0.12, 0.70, 0.05, 0.06); box(0.06, 0.70, 0.05, 0.06); box(-0.33, 0.30, 0.04, 0.06); box(0.28, 0.24, 0.04, 0.06);
  });
  houses(-0.735, -0.52, 0.34, 0.022, 0.036);

  // breakwater and its light
  g.fillStyle = ink(0.34);
  at(-0.53, 0, 1, () => poly([[0, 0], [0, 0.010], [0.05, 0.008], [0.16, 0.006], [0.215, 0.007], [0.22, 0]]));
  at(-0.325, 0.004, 0.052, () => {
    poly([[-0.10, 0], [-0.065, 0.72], [-0.10, 0.72], [-0.10, 0.77], [0.10, 0.77], [0.10, 0.72], [0.065, 0.72], [0.10, 0]]);
    poly([[-0.05, 0.77], [-0.05, 0.92], [0, 1.02], [0.05, 0.92], [0.05, 0.77]]);
    g.fillStyle = lamp(1); box(-0.045, 0.79, 0.09, 0.11);
  });

  /* shipyard, right */
  const luffing = (az, s, z, reach, tilt) => at(az, 0, s, () => {   // the tall green cranes
    g.fillStyle = g.strokeStyle = ink(z);
    poly([[-0.20, 0], [-0.10, 0.34], [-0.055, 0.34], [-0.13, 0]]); poly([[0.20, 0], [0.10, 0.34], [0.055, 0.34], [0.13, 0]]);
    box(-0.14, 0.32, 0.28, 0.045); truss(-0.05, 0.36, -0.03, 0.70, 0.09, 0.014, 6);
    poly([[-0.17, 0.68], [-0.17, 0.80], [0.07, 0.80], [0.10, 0.68]]);
    const d = Math.sign(reach);
    truss(0.02 * d, 0.79, reach, tilt, -0.055 * d, 0.013, 12);
    beam([[-0.04 * d, 0.80], [-0.06 * d, 1.02], [reach * 0.55, 0.79 + (tilt - 0.79) * 0.58]], 0.012);
    beam([[-0.06 * d, 1.02], [-0.24 * d, 0.80]], 0.012); poly([[-0.27 * d, 0.74], [-0.27 * d, 0.84], [-0.17 * d, 0.84], [-0.17 * d, 0.74]]);
    beam([[reach, tilt], [reach, tilt - 0.24]], 0.007);
    g.fillStyle = lamp(1); box(reach - 0.012, tilt + 0.005, 0.024, 0.024); box(-0.10, 0.72, 0.05, 0.03);
  });
  const gantry = (az, s, z) => at(az, 0, s, () => {
    g.fillStyle = g.strokeStyle = ink(z);
    truss(-0.62, 0, -0.52, 0.74, 0.05, 0.016, 8); truss(0.62, 0, 0.52, 0.74, -0.05, 0.016, 8);
    box(-0.78, 0.73, 1.56, 0.045); box(-0.78, 0.80, 1.56, 0.018); for (let i = 0; i < 20; i++) beam([[-0.77 + i * 0.078, 0.77], [-0.73 + i * 0.078, 0.81]], 0.010);
    box(-0.1, 0.62, 0.16, 0.10); beam([[-0.02, 0.62], [-0.02, 0.36]], 0.008);
    g.fillStyle = lamp(1); for (const x of [-0.7, -0.35, 0.3, 0.68]) box(x, 0.825, 0.022, 0.022);
  });
  g.fillStyle = ink(0.60); at(0.62, 0, 1, () => { box(0, 0, 0.30, 0.017); box(0.33, 0, 0.12, 0.026); box(0.5, 0, 0.42, 0.015); });
  luffing(0.70, 0.105, 0.55, -0.62, 1.10);
  luffing(0.86, 0.118, 0.46, 0.60, 1.22);
  gantry(1.20, 0.128, 0.42);
  luffing(1.02, 0.150, 0.24, -0.70, 1.16);
  luffing(1.52, 0.146, 0.30, -0.56, 1.30);
  luffing(1.78, 0.120, 0.44, 0.66, 1.04);
  g.fillStyle = ink(0.32); at(0.93, 0, 1, () => { box(0, 0, 0.055, 0.028); box(0.06, 0, 0.16, 0.019); box(0.24, 0, 0.09, 0.033); box(0.36, 0, 0.30, 0.021); box(0.70, 0, 0.12, 0.030); });
  for (let i = 0; i < 90; i++) { g.fillStyle = lamp(0.35 + R() * 0.6); const a = 0.62 + R() * 1.5; box(X(a), Y(0.004 + R() * R() * 0.022), Math.max(1, kx * 0.0024), Math.max(1, ky * 0.0013)); }
  // the unlit side, ahead of you
  houses(2.05, 3.13, 0.72, 0.010, 0.022); houses(-3.13, -2.4, 0.72, 0.010, 0.020);
  return c;
}

/** Three ships, side by side in one strip: a container ship, a tall ship, a ferry. Same channels. */
export function drawShips(w = 1536, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const cell = w / 3, ink = 'rgb(255,0,40)', lamp = a => `rgba(255,255,0,${a})`;
  const frame = (i, fn) => { g.save(); g.translate(cell * i + cell / 2, h * 0.94); g.scale(cell / 2, -cell / 2); g.fillStyle = g.strokeStyle = ink; fn(); g.restore(); };
  const poly = pts => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const line = (x0, y0, x1, y1, lw) => { g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  let rnd = 11; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  frame(0, () => {
    poly([[-0.92, 0], [-0.96, 0.15], [-0.80, 0.15], [0.78, 0.15], [0.96, 0.21], [0.88, 0]]);
    for (let i = 0; i < 19; i++) { const x = -0.50 + i * 0.066, n = 2 + Math.floor(R() * 4); g.fillRect(x, 0.15, 0.060, n * 0.052); }
    poly([[-0.76, 0.15], [-0.76, 0.50], [-0.80, 0.50], [-0.80, 0.55], [-0.56, 0.55], [-0.56, 0.50], [-0.60, 0.50], [-0.60, 0.15]]);
    g.fillRect(-0.70, 0.55, 0.06, 0.12); line(-0.62, 0.55, -0.62, 0.70, 0.010); line(0.84, 0.18, 0.84, 0.38, 0.010);
    g.fillStyle = lamp(0.95); for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) if (R() > 0.25) g.fillRect(-0.745 + j * 0.05, 0.22 + k * 0.075, 0.022, 0.022);
    g.fillRect(-0.78, 0.515, 0.20, 0.018); g.fillRect(0.832, 0.38, 0.018, 0.018); g.fillRect(-0.629, 0.70, 0.018, 0.018);
  });
  frame(1, () => {
    poly([[-0.62, 0.02], [-0.72, 0.17], [-0.60, 0.13], [0.40, 0.12], [0.66, 0.19], [0.50, 0.0], [-0.5, 0.0]]);
    line(0.60, 0.17, 0.92, 0.30, 0.014);
    for (const [x, t] of [[-0.42, 0.74], [-0.02, 0.86], [0.34, 0.80]]) {
      line(x, 0.1, x, t + 0.05, 0.014);
      for (let k = 0; k < 4; k++) { const y0 = 0.20 + k * (t - 0.22) / 4, y1 = y0 + (t - 0.22) / 4 - 0.014, a = 0.19 - k * 0.030; poly([[x - a, y0], [x - a + 0.022, y1], [x + a - 0.012, y1], [x + a, y0], [x + a * 0.4, y0 + 0.02], [x - a * 0.4, y0 + 0.02]]); }
    }
    poly([[0.40, 0.70], [0.88, 0.285], [0.44, 0.24]]); poly([[-0.46, 0.55], [-0.80, 0.26], [-0.46, 0.20]]);
    g.fillStyle = lamp(1); g.fillRect(-0.70, 0.18, 0.024, 0.024); g.fillRect(-0.03, 0.92, 0.018, 0.018);
  });
  frame(2, () => {
    poly([[-0.90, 0], [-0.92, 0.18], [0.74, 0.18], [0.94, 0.24], [0.84, 0]]);
    poly([[-0.88, 0.18], [-0.86, 0.38], [0.52, 0.38], [0.66, 0.18]]); poly([[-0.80, 0.38], [-0.78, 0.50], [0.34, 0.50], [0.42, 0.38]]);
    poly([[-0.42, 0.50], [-0.46, 0.68], [-0.28, 0.68], [-0.22, 0.50]]); line(0.20, 0.5, 0.20, 0.68, 0.012);
    g.fillStyle = lamp(0.95); for (let r = 0; r < 3; r++) for (let i = 0; i < 34; i++) if (R() > 0.22) g.fillRect(-0.84 + i * 0.041, 0.215 + r * 0.082, 0.018, 0.024);
    g.fillRect(0.191, 0.68, 0.018, 0.018);
  });
  return c;
}

/* ---------- GLSL ---------- */

export const NOISE3 = `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn3(p);p=p*2.03+vec3(1.7,9.2,3.1);a*=.5;}return s;}
`;

/** The sky and the water, baked into an equirectangular map (rgb = light). day: 0 first light, 1 sunrise, 2 morning. */
export const SKY_FS = `#version 300 es
precision highp float;out vec4 o;uniform vec2 res;uniform float time,day;uniform vec4 win;
${NOISE3}
const vec3 SUN=vec3(.0897,.052,.9946);
vec3 pal(vec3 a,vec3 b,vec3 c){return day<1.?mix(a,b,smoothstep(0.,1.,day)):mix(b,c,smoothstep(1.,2.,day));}
vec3 sky(vec3 d){
  float y=max(d.y,0.);
  float sd=max(dot(d,normalize(SUN)),0.);
  float back=smoothstep(-1.,.75,d.z);                         // brighter towards the sunrise
  vec3 zen=pal(vec3(.36,.46,.86)*.95,vec3(.50,.66,1.02)*1.5,vec3(.62,.80,1.10)*2.1);
  vec3 mid=pal(vec3(.72,.80,1.08)*1.35,vec3(1.02,.98,1.04)*2.2,vec3(1.02,1.06,1.12)*2.9);
  vec3 low=pal(vec3(1.08,.66,.58)*1.9,vec3(1.30,.86,.52)*3.6,vec3(1.18,1.06,.92)*3.4);
  vec3 c=mix(low,mid,smoothstep(.0,.30,y));
  c=mix(c,zen,smoothstep(.22,.95,y));
  // high thin cloud, combed by the wind
  vec2 q=d.xz/(y+.16);
  float cl=fbm3(vec3(q*vec2(.9,1.7)+vec2(time*.012,0.),time*.01));
  float st=fbm3(vec3(q*vec2(.5,4.2)+vec2(time*.016,3.),7.));
  float k=smoothstep(.36,.72,cl*.72+st*.38);
  c*=mix(.62,1.42,k);
  c=mix(c,c*vec3(1.16,.98,.92),k*(1.-smoothstep(.1,.6,y))*.8);
  c*=mix(.30,1.,back);
  vec3 g=pal(vec3(1.25,.62,.42)*1.6,vec3(1.40,.88,.46)*5.,vec3(1.2,1.05,.85)*3.);
  c+=g*(pow(sd,9.)*.35+pow(sd,60.)*.9);
  c+=pal(vec3(0.),vec3(1.5,1.1,.66)*26.,vec3(1.3,1.2,1.)*20.)*smoothstep(.99935,.9998,sd);
  return c;
}
void main(){
  vec2 uv=gl_FragCoord.xy/res;
  float az=win.x+(uv.x-.5)*win.z,el=win.y+(uv.y-.5)*win.w;
  vec3 d=vec3(sin(az)*cos(el),sin(el),cos(az)*cos(el));
  vec3 c;
  if(d.y>=0.)c=sky(d);
  else{
    float y=-d.y;                                               // the Baltic, never quite flat
    vec2 q=d.xz/max(y,.012);
    float w1=vn3(vec3(q*vec2(.55,2.7),time*.25)),w2=vn3(vec3(q*vec2(1.7,8.5)+4.,time*.4)),w3=vn3(vec3(q*vec2(4.,23.)+9.,time*.8));w1=mix(w1,w3,.22);
    vec3 r=normalize(vec3(d.x+(w1-.5)*.10,y+.045+(w2-.5)*.10*smoothstep(0.,.08,y),d.z));
    vec3 s=sky(vec3(r.x,abs(r.y),r.z));
    float fr=mix(.82,.07,smoothstep(0.,.55,y));
    c=s*fr*vec3(.80,.94,1.06)+pal(vec3(.012,.026,.045),vec3(.03,.055,.07),vec3(.06,.12,.14));
    float gl=pow(max(dot(normalize(vec3(d.x,0,d.z)),normalize(vec3(SUN.x,0,SUN.z))),0.),420.);
    c+=pal(vec3(.9,.45,.3)*.6,vec3(1.5,1.,.55)*7.,vec3(1.3,1.15,.9)*4.)*gl*smoothstep(.52,.80,w2)*(1.-smoothstep(.05,.5,y));
  }
  o=vec4(c,1.);
}`;

/** env(d): sample the world in direction d. Needs sky, shore and ships textures bound. */
export const ENV = `
#define NEAR_AZ ${NEAR.toFixed(4)}
#define NEAR_EL ${NEAR_EL.toFixed(4)}
#define NEAR_LOD ${Math.log2(Math.PI / NEAR).toFixed(4)}
uniform sampler2D sky,shore,near,ships,skyN;
uniform float nearOn;      // 1 once the close-up strip has been drawn
uniform float skyOn;       // 1 while the sky straight behind you is also drawn close up
uniform vec4 ship[3];      // azimuth, half-width (radians), sprite 0..2, facing
uniform vec3 shoreInk;     // silhouette colour at this hour
uniform vec3 shoreHaze;
uniform float lamps;
vec4 strip(sampler2D s,vec2 uv,float lod){return textureLod(s,uv,lod);}
vec3 env(vec3 d,float lod){
  d.x+=1e-9;                 // straight ahead can be minus nothing, and some machines take that for straight behind
  float az=atan(d.x,d.z),el=asin(clamp(d.y,-1.,1.));
  vec3 c=skyOn>.5&&abs(az)<NEAR_AZ-.01&&abs(el)<NEAR_EL-.01?textureLod(skyN,vec2(az/(2.*NEAR_AZ)+.5,el/(2.*NEAR_EL)+.5),0.).rgb:textureLod(sky,vec2(az*.15915494+.5,el*.31830989+.5),0.).rgb;
  float e=abs(el);
  float under=step(el,0.);
  if(e<.24){
    float rip=under*sin(e*900.)*.0022*smoothstep(0.,.02,e);
    float sv=(e*(1.+under*.25)+.012)/.248;
    vec4 s=(nearOn>.5&&abs(az)<NEAR_AZ-.01)?strip(near,vec2((az+rip)/(2.*NEAR_AZ)+.5,sv),lod+NEAR_LOD):strip(shore,vec2((az+rip)*.15915494+.5,sv),lod);
    vec3 ink=mix(shoreInk,shoreHaze,s.b/max(s.r,1e-3)*.92);
    float solid=smoothstep(.25,.75,s.r)*(1.-under*.35);
    c=mix(c,ink,solid);
    c+=vec3(1.5,.92,.45)*s.g*lamps*(1.-under*.6);
    for(int i=0;i<3;i++){
      float u=(az+rip-ship[i].x)/ship[i].y;
      if(abs(u)<1.){
        float v=e*(1.+under*.2)/(ship[i].y)+.0;
        if(v<.98){
          vec4 q=strip(ships,vec2((ship[i].z+.5+.5*u*ship[i].w)/3.,.06+v*.94),max(0.,lod+log2(.3927/ship[i].y)));
          c=mix(c,mix(shoreInk,shoreHaze,.35),smoothstep(.25,.75,q.r)*(1.-under*.45));
          c+=vec3(1.6,1.05,.55)*q.g*lamps*1.6*(1.-under*.6);
        }
      }
    }
  }
  return c;
}
`;
