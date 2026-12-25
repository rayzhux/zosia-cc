// Shared by every kinetic page: the frame loop, the scroll scenes, and type
// that can be set at any width, weight and height.

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const span = (v, a, b) => clamp((v - a) / (b - a));
export const smooth = t => (t = clamp(t)) * t * (3 - 2 * t);
export const TAU = Math.PI * 2;

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// Visitors who ask for less motion get the same posters, standing still.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const touch = matchMedia('(hover: none)');

// Three inks. Two overlap into a second colour, all three into black.
export const PINK = '#ff3d8b', BLUE = '#00a3ff', YELLOW = '#ffd900';
export const RED = '#ff3400', NAVY = '#00278b', GREEN = '#008b00';

// ---------------------------------------------------------------- frame loop
const jobs = new Set();
let last = 0, running = false;
function loop(now) {
  if (!jobs.size) { running = false; return; }
  const dt = Math.min((now - last) / 1000, 1 / 30) || 1 / 60; // below 30 frames a second time slows down, or the springs would explode
  last = now;
  for (const job of [...jobs]) job(dt, now / 1000);
  requestAnimationFrame(loop);
}
export function tick(job) {
  jobs.add(job);
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  return () => jobs.delete(job);
}

// A scene runs only while it is on screen. p goes 0 to 1 as the visitor
// scrolls through whatever is left of the element once it fills the window.
export function scene(el, { frame, enter, leave, margin = '10%' }) {
  let stop = null;
  const run = dt => {
    const r = el.getBoundingClientRect(), room = r.height - innerHeight;
    frame(dt, room > 1 ? clamp(-r.top / room) : r.top <= 0 ? 1 : 0, r);
  };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !stop) { enter?.(); stop = tick(run); }
    else if (!e.isIntersecting && stop) { stop(); stop = null; leave?.(); }
  }, { rootMargin: margin });
  io.observe(el);
}

export function onResize(fn) {
  let w = innerWidth, h = innerHeight, id;
  addEventListener('resize', () => {
    // phones fire resize when the address bar slides away: ignore small height changes
    if (innerWidth === w && Math.abs(innerHeight - h) < 140) return;
    clearTimeout(id);
    id = setTimeout(() => { w = innerWidth; h = innerHeight; fn(); }, 120);
  });
}

// ----------------------------------------------------------- lines of wood type
// Breaks a sentence into `n` lines and sets each to the full measure, the way a
// letterpress poster is justified. The text stays real, selectable text.
export function justify(el, n, { min = 0 } = {}) {
  const words = (el._words ||= el.textContent.trim().split(/\s+/));
  const len = words.join(' ').length;
  const lines = [];
  let line = [];
  for (const w of words) {
    const left = n - lines.length;
    const used = lines.flat().join(' ').length;
    const goal = (len - used) / left;
    if (line.length && left > 1 && line.join(' ').length + w.length / 2 > goal) { lines.push(line); line = []; }
    line.push(w);
  }
  lines.push(line);
  el.replaceChildren(...lines.flatMap((l, i) => {
    const s = document.createElement('span');
    s.className = 'row';
    s.textContent = l.join(' ');
    return i ? [' ', s] : [s];
  }));
  const W = el.clientWidth;
  for (const s of $$('.row', el)) {
    s.style.fontSize = '100px';
    const size = (W / s.getBoundingClientRect().width) * 100;
    s.style.fontSize = Math.max(min, Math.floor(size * 100) / 100) + 'px';
  }
}

// ------------------------------------------------------------- outlines as data
let type;
export const loadType = () => (type ||= fetch(new URL('./type.json', import.meta.url)).then(r => {
  if (!r.ok) throw new Error('type.json ' + r.status);
  return r.json();
}));

const CAP = 700; // cap height in the units of type.json

// One letter at any width (50–200) and weight (100–900), interpolated between
// the font's own masters.
export function letter(T, ch, wd = 100, wg = 900) {
  const g = T.glyphs[ch];
  if (!g) return null;
  const seg = (axis, v) => {
    let i = 0;
    while (i < axis.length - 2 && v > axis[i + 1]) i++;
    return [i, clamp((v - axis[i]) / (axis[i + 1] - axis[i]))];
  };
  const [i, u] = seg(T.wd, wd), [j, v] = seg(T.wg, wg), n = T.wd.length;
  const a = g.m[j * n + i], b = g.m[j * n + i + 1], c = g.m[(j + 1) * n + i], d = g.m[(j + 1) * n + i + 1];
  const p = new Float32Array(a.length - 1);
  let x0 = 1e9, x1 = -1e9;
  for (let k = 0; k < p.length; k++) {
    const q = lerp(a[k + 1], b[k + 1], u);
    p[k] = q + (lerp(c[k + 1], d[k + 1], u) - q) * v;
    if (!(k & 1)) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); }
  }
  return { p, ends: g.e, on: g.f, x0, x1, w: x1 - x0 };
}

// Walks a letter's quadratic outline into anything with the path methods.
export function trace(g, to, sx, sy, ox, oy, only) {
  let s = 0, ci = 0;
  for (const end of g.ends) {
    const n = end - s + 1, start = s;
    s = end + 1;
    if (only && !only(ci++)) continue;
    const on = i => g.on[start + (i % n)] === '1';
    const pt = i => { const k = (start + (i % n)) * 2; return [g.p[k] * sx + ox, oy - g.p[k + 1] * sy]; };
    let k = 0;
    while (k < n && !on(k)) k++;
    to.moveTo(...pt(k));
    for (let i = 1; i <= n; i++) {
      if (on(k + i)) { to.lineTo(...pt(k + i)); continue; }
      const c = pt(k + i);
      let e = pt(k + i + 1);
      if (on(k + i + 1)) i++;
      else e = [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2];
      to.quadraticCurveTo(...c, ...e);
    }
    to.closePath();
  }
  return to;
}

// Sets a word so that it fills a box exactly. The width axis does the work first
// and only what is left over is stretched. Letters the font lacks fall back to
// whatever the visitor's system draws.
export function fitWord(T, word, x, y, w, h, { gap = 0.045, weight = 900 } = {}) {
  const chars = [...word].filter(c => c !== ' ' || word.length > 1);
  const sy = h / CAP, G = gap * CAP;
  const known = chars.map(c => !!T.glyphs[c]);
  const ink = wd => chars.reduce((s, c, i) => s + (c === ' ' ? 0.3 * CAP : known[i] ? letter(T, c, wd, weight).w : CAP), 0);
  const want = w / sy - G * (chars.length - 1);
  let lo = 50, hi = 200;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; ink(m) < want ? (lo = m) : (hi = m); }
  const wd = (lo + hi) / 2, sx = w / (ink(wd) + G * (chars.length - 1));
  let cx = x;
  return chars.map((c, i) => {
    const box = { c, x: cx, y, h, path: new Path2D() };
    if (c === ' ') box.w = 0.3 * CAP * sx;
    else if (known[i]) {
      const g = letter(T, c, wd, weight);
      box.w = g.w * sx;
      Object.assign(box, { glyph: g, sx, sy });
      trace(g, box.path, sx, sy, cx - g.x0 * sx, y + h);
    } else { box.w = CAP * sx; box.text = c; }
    cx += box.w + G * sx;
    return box;
  });
}
