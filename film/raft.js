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
