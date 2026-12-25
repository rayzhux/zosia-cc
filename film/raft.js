/**
 * raft.js — bubbles that touch.
 *
 * A raft of bubbles is a power diagram: every bubble owns the points that are deepest
 * inside it, and where two meet they share a flat wall. Pull them apart and each one is
 * a circle again. Shrink one to nothing and its neighbours close over the gap.
 * That single rule draws the traits, the six-cell foam and the whole page index.
 */

export const MAX_CELLS = 56;

export const RAFT = `
#define CELLS ${MAX_CELLS}
uniform vec4 cell[CELLS];     // x, y, radius, seed
uniform vec4 look[CELLS];     // thickness (um), heat 0..1, alpha, shade under the label
uniform int cells;
uniform float soft;           // how rounded the corners are, in local units
uniform float menis;          // how far the film curls up to a wall
uniform float now;

float rh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float rn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y);}
float rfbm(vec2 p){return rn(p)*.55+rn(p*2.13+7.1)*.28+rn(p*4.31+3.3)*.17;}

struct Hit{int id;float wall;vec2 to;vec2 rel;float r;float rim;};

// which bubble are we in, how far is the nearest wall, and which way is it
Hit raft(vec2 p){
  Hit h;h.id=-1;h.wall=-1.;h.to=vec2(0.);h.rel=vec2(0.);h.r=1.;h.rim=0.;
  float best=1e12;
  for(int i=0;i<cells;i++){vec2 d=p-cell[i].xy;float w=dot(d,d)-cell[i].z*cell[i].z;if(w<best){best=w;h.id=i;}}
  if(h.id<0)return h;
  vec4 c=cell[h.id];vec2 d=p-c.xy;float r=max(length(d),1e-4);
  h.rel=d;h.r=c.z;h.rim=c.z-r;
  float a=exp(-min((c.z-r)/soft,40.)),sum=a;vec2 g=d/r*a;
  for(int j=0;j<cells;j++){
    if(j==h.id)continue;
    vec2 e=cell[j].xy-c.xy;float L=length(e);
    if(L<1e-3||L>c.z+cell[j].z)continue;
    vec2 f=p-cell[j].xy;float w=(dot(f,f)-cell[j].z*cell[j].z-best)/(2.*L);
    float k=exp(-min(w/soft,40.));sum+=k;g+=e/L*k;
  }
  h.wall=-soft*log(sum);h.to=g/sum;
  return h;
}
`;

/* ---------- layout ---------- */

/**
 * Pack circles into a column `width` wide, keeping reading order.
 * items: [{r}], returns [{x,y,r}] and the height used.
 */
export function pack(items, width, { squeeze = 0.86, steps = 170, center = false } = {}) {
  const n = items.length;
  if (!n) return { spots: [], height: 0 };
  const spots = [];
  let x = 0, y = 0, row = [], rowIndex = 0, flip = 0;
  const rows = [];
  const flush = () => { if (row.length) { rows.push({ row, w: x, h: Math.max(...row.map(i => items[i].r)) * 2 * squeeze }); row = []; x = 0; } };
  for (let i = 0; i < n; i++) {
    const w = items[i].r * 2 * squeeze;
    if (x + w > width * 1.04 && row.length) flush();
    row.push(i); x += w;
  }
  flush();
  // a last row with one lonely bubble borrows from the row above
  if (rows.length > 1 && rows.at(-1).row.length === 1 && rows.at(-2).row.length > 2) {
    const a = rows.at(-2), b = rows.at(-1), k = a.row.pop();
    b.row.unshift(k); const w = items[k].r * 2 * squeeze; a.w -= w; b.w += w; b.h = Math.max(b.h, w);
  }
  for (const R of rows) {
    const spare = width - R.w, stretch = center || R === rows.at(-1) && rows.length > 1 && spare > R.w * 0.35 ? 0 : spare / R.row.length;
    let cx = stretch ? 0 : spare / 2;
    for (const i of R.row) {
      const w = items[i].r * 2 * squeeze + stretch;
      spots[i] = { x: cx + w / 2 + ((flip % 2) ? 1 : -1) * Math.min(12, spare * 0.02), y: y + R.h / 2 + (((i * 7919) % 13) / 13 - 0.5) * R.h * 0.16, r: items[i].r };
      cx += w;
    }
    y += R.h * 0.93; flip++;
  }
  const home = spots.map(s => ({ x: s.x, y: s.y }));
  for (let k = 0; k < steps; k++) {
    const cool = 1 - k / steps;
    for (let i = 0; i < n; i++) {
      const a = spots[i];
      for (let j = i + 1; j < n; j++) {
        const b = spots[j], dy = b.y - a.y;
        if (dy > 420 || dy < -420) continue;
        const dx = b.x - a.x, d = Math.hypot(dx, dy) || 0.01, want = (a.r + b.r) * squeeze;
        if (d < want) {
          const m = ((want - d) / d) * 0.5 * 0.55, wa = b.r / (a.r + b.r);
          a.x -= dx * m * wa * 2; a.y -= dy * m * wa * 2; b.x += dx * m * (1 - wa) * 2; b.y += dy * m * (1 - wa) * 2;
        }
      }
      a.x += (home[i].x - a.x) * 0.03 * cool; a.y += (home[i].y - a.y) * 0.03 * cool - 0.35 * cool;
      const m = a.r * squeeze * 0.92;
      a.x = Math.max(Math.min(m, width / 2), Math.min(Math.max(width - m, width / 2), a.x));
      if (a.y < m) a.y += (m - a.y) * 0.5;
    }
  }
  const top = Math.min(...spots.map(s => s.y - s.r * squeeze));
  for (const s of spots) s.y -= top;
  return { spots, height: Math.max(...spots.map(s => s.y + s.r * squeeze)) };
}

/** The roomiest point inside cell i: where its label goes. lo and hi are the sides of the page. Returns {x, y, room}. */
export function heart(cells, i, soft = 0, lo = -1e6, hi = 1e6) {
  const c = cells[i], near = [];
  for (let j = 0; j < cells.length; j++) {
    if (j === i || cells[j].r < 1) continue;
    const L = Math.hypot(cells[j].x - c.x, cells[j].y - c.y);
    if (L < c.r + cells[j].r && L > 0.01) near.push([cells[j], L]);
  }
  const wall = (x, y) => {
    let m = Math.min(c.r - Math.hypot(x - c.x, y - c.y), (x - lo) * 1.1, (hi - x) * 1.1);
    const own = (x - c.x) ** 2 + (y - c.y) ** 2 - c.r * c.r;
    for (const [q, L] of near) m = Math.min(m, ((x - q.x) ** 2 + (y - q.y) ** 2 - q.r * q.r - own) / (2 * L));
    return m;
  };
  let x = c.x, y = c.y, best = wall(x, y), step = c.r * 0.3;
  for (let k = 0; k < 22; k++) {
    let moved = false;
    for (let a = 0; a < 6; a++) {
      const nx = x + Math.cos(a * 1.0472 + k) * step, ny = y + Math.sin(a * 1.0472 + k) * step, w = wall(nx, ny);
      if (w > best) { best = w; x = nx; y = ny; moved = true; }
    }
    if (!moved) step *= 0.6;
  }
  return { x, y, room: best - soft };
}

/**
 * Light on a raft. Needs FILM (stage.js) and RAFT above it.
 * Dark ground: the light a film sends back. Light ground: the light it lets through.
 * Those are complementary colours, so one thickness has two honest palettes.
 */
export const RAFT_LIGHT = `
vec3 hue(vec3 c){return c/max(max(c.r,max(c.g,c.b)),1e-4);}
float um_(Hit h,vec4 L,float seed){                       // thickness here: age, gravity, and slow currents
  vec2 s=h.rel/h.r;
  vec2 q=s*.95+seed*17.;
  vec2 w=vec2(rn(q*1.4+now*.06),rn(q*1.4+vec2(9.,-now*.05)));
  float f=rfbm(q*1.25+w*1.9+vec2(0.,now*.035))-.5;
  return L.x*(1.+f*.95+s.y*.42);
}
vec4 lit(Hit h,vec4 L,float seed){                        // premultiplied rgb + coverage, on black
  float w=h.wall;
  float um=um_(h,L,seed);
  vec2 s=h.rel/h.r;
  vec2 up=normalize(vec2(-.52,-.85));
  float side=dot(h.to,up);
  float key=.42+.58*smoothstep(-.35,1.,side)+.36*smoothstep(.55,1.,-side);
  float a=exp(-max(w,0.)/(menis*.62)),b=exp(-max(w,0.)/(menis*.17));
  vec3 Fr=film(um+.16*a*L.x+.02,.62),Fi=film(um,.97);
  float body=smoothstep(.012,.10,um);                     // the thinnest films go black
  vec3 rim=mix(hue(Fr),vec3(1.),.10)*(a*.50+b*1.35)*key*mix(.45,1.,body);
  // one tall window, reflected in the shoulder of every bubble
  vec2 k=s-vec2(-.34,-.42);k=vec2(k.x*.86+k.y*.5,-k.x*.5+k.y*.86);
  float win=smoothstep(.40,.06,length(k*vec2(1.,2.1)))*.55;
  vec2 k2=s-vec2(.40,.46);float win2=smoothstep(.34,.0,length(k2))*.16;
  vec3 in_=Fi*(1.1+7.*win+4.*win2)*(1.+L.y*5.)+hue(Fi)*(.018+L.y*.10);
  in_*=1.-L.w*.45*smoothstep(.62,.10,length(s));
  float hair=smoothstep(1.7,.2,abs(w-.6));
  vec3 c=in_+rim*(1.+L.y*.9)+vec3(.92,.95,1.)*hair*.55*key;
  float cov=smoothstep(-1.1,.5,w);
  // liquid gathers where walls meet and catches a point of light
  float pool=smoothstep(0.,-7.,w);
  c=mix(vec3(.030,.034,.052)+vec3(.55,.6,.7)*pool*pool*.22,c,cov);
  return vec4(c,1.)*L.z;
}
vec4 lucid(Hit h,vec4 L,float seed,vec3 paper){           // the same film held up to daylight
  float w=h.wall,um=um_(h,L,seed);
  vec2 s=h.rel/h.r;
  float a=exp(-max(w,0.)/(menis*.55)),b=exp(-max(w,0.)/(menis*.16));
  vec3 T=pow(max(1.-film(um,.95),0.),vec3(4.2+L.y*9.));
  vec3 R=pow(max(1.-film(um+.12*a*L.x,.52),0.),vec3(3.4));
  float side=dot(h.to,normalize(vec2(-.52,-.85)));
  vec3 c=paper*mix(T,T*mix(vec3(1.),R,.85),a);
  c*=1.-b*(.26+.16*smoothstep(-1.,1.,-side));
  vec2 k=s-vec2(-.34,-.42);k=vec2(k.x*.86+k.y*.5,-k.x*.5+k.y*.86);
  c+=(1.-c)*smoothstep(.36,.10,length(k*vec2(1.,2.3)))*.75;
  float hair=smoothstep(1.5,.1,abs(w-.4));
  c=mix(c,c*vec3(.50,.52,.60),hair*.75);
  float cov=smoothstep(-1.1,.5,w);
  c=mix(paper*vec3(.86,.875,.91),c,cov);
  return vec4(c,1.)*L.z;
}
`;
