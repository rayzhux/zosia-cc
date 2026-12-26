/**
 * gallery.js — every page is a bubble in one foam.
 *
 * The list in the HTML is the data; this only arranges it. Type, and whatever does not
 * match pops; the rest grow to fill the room it left. The older a page is, the thinner
 * its film, so the colours are the dates.
 */

import { open, equip, whenCompiled } from './gl.js';
import { FilmSim } from './sim.js';
import { Stage, defaults } from './stage.js';
import { Foam } from './foam.js';
import { pack, heart } from './raft.js';
import { reflect } from './optics.js';
import { Voice } from './sound.js';
import { Pace, Rest } from './pace.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
const paper = matchMedia('(prefers-color-scheme: light)');
const DAY = 864e5, sound = new Voice();

/** How thick the film of a page is, in micrometres, after this many days of draining. */
const drained = days => 0.085 + 0.635 * Math.exp(-Math.max(0, days) / 140);

const list = $('#foam'), search = $('#search'), count = $('#resultCount'), empty = $('.empty'), sort = $('#sortSelect'), strip = $('.age i');
const items = [...list.children].map((el, i) => {
  const a = el.querySelector('a'), d = el.dataset, title = a.querySelector('b').textContent;
  const hint = a.querySelector('span'), inner = document.createElement('span');
  inner.textContent = hint.textContent; hint.replaceChildren(inner);
  return {
    el, a, title, cat: d.cat, made: d.created, changed: d.updated || d.created, when: el.querySelector('time'),
    text: `${title} ${inner.textContent} ${el.querySelector('small').textContent} ${decodeURI(a.pathname)}`.toLowerCase(),
    um: drained((Date.now() - Date.parse(d.created)) / DAY), seed: (i * 0.61803 + 0.21) % 1,
    x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, tx: 0, ty: 0, tr: 0, on: true, heat: 0, hot: 0, due: 0, room: 60, fresh: true, swell: 1,
  };
});

let cat = 'all', view = 'list', shown = items, W = 0;

/* ---------- colour of age ---------- */

const css = c => `rgb(${c.map(v => Math.max(0, Math.min(1, v))).map(v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))).join(' ')})`;
function tint(um) {
  const f = reflect(um * 1000, 0.96).map(v => 1 - (1 - Math.min(1, Math.max(0, v))) ** 5);
  return paper.matches ? css(f.map(v => 0.97 * (1 - v * 0.92))) : css(f);
}
function key() { strip.style.background = `linear-gradient(90deg, ${Array.from({ length: 40 }, (_, i) => tint(drained((i / 39) * 365))).join(', ')})`; }
key();
for (const p of items) p.when.textContent = new Date(`${p.made}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date().getFullYear() - +p.made.slice(0, 4) ? { year: 'numeric' } : {}) });

/* ---------- which pages, in what order ---------- */

const ORDER = {
  newest: (a, b) => b.made.localeCompare(a.made), updated: (a, b) => b.changed.localeCompare(a.changed),
  oldest: (a, b) => a.made.localeCompare(b.made), alpha: (a, b) => a.title.localeCompare(b.title),
};

function choose() {
  const q = search.value.toLowerCase().trim();
  const was = new Set(shown);
  shown = items.filter(p => (cat === 'all' || p.cat === cat) && (!q || p.text.includes(q))).sort(ORDER[sort.value]);
  count.textContent = `${shown.length} ${shown.length === 1 ? 'page' : 'pages'}`;
  empty.hidden = shown.length > 0;
  const now = new Set(shown);
  list.append(...shown.map(p => p.el), ...items.filter(p => !now.has(p)).map(p => p.el));
  if (view === 'list') { for (const p of items) p.el.hidden = !now.has(p); return; }
  let n = 0;
  for (const p of items) {
    if (now.has(p) === p.on) continue;
    p.on = now.has(p);
    p.el.inert = !p.on;
    if (p.on) p.due = 0.10 + Math.random() * 0.22; else p.due = calm ? 0 : 0.012 * Math.min(n++, 26) + Math.random() * 0.06;
  }
  arrange(was.size !== shown.length ? 0.14 : 0);
  // keep the answers in sight
  const top = list.getBoundingClientRect().top + scrollY - $('.find').offsetHeight - 8;
  if (scrollY > top) scrollTo({ top, behavior: 'instant' });
}

/* ---------- foam ---------- */

let gl, stage, sim, foam, canvas, s, quality = 1, tall = 0, hold = 0, wake = () => {};
const PAD = 220;

function size(p, narrow) { return Math.max(narrow ? 66 : 90, Math.sqrt((p.title.length * (narrow ? 6.6 : 8.2) * (narrow ? 17 : 21) + (narrow ? 1900 : 2500)) / 0.80)); }

function arrange(wait = 0) {
  W = list.clientWidth;
  const narrow = W < 700, room = innerHeight * 0.80, base = shown.map(p => size(p, narrow));
  let best;
  for (const k of shown.length < 40 ? [2.1, 1.8, 1.55, 1.35, 1.18, 1.08, 1] : [1]) {
    if (base.some(r => r * k * 2 > W * (narrow ? 0.80 : 0.42)) && k > 1) continue;
    best = { k, ...pack(base.map(r => ({ r: r * k })), W - 12, { center: shown.length < 12 }) };
    if (best.height < room) break;
  }
  if (!shown.length) best = { k: 1, spots: [], height: innerHeight * 0.2 };
  const cells = best.spots.map(q => ({ x: q.x + 6, y: q.y, r: q.r * 1.20 }));
  const drop = 10 - Math.min(0, ...cells.map(c => c.y - c.r));             // room for the round tops of the first row
  for (const c of cells) c.y += drop;
  hold = wait;
  const lo = -list.getBoundingClientRect().top - PAD, hi = lo + innerHeight + 2 * PAD, near = (y, r) => y + r > lo && y - r < hi;
  shown.forEach((p, i) => {
    const c = cells[i], h = heart(cells, i, narrow ? 5 : 7, 0, W);
    p.tx = c.x; p.ty = c.y; p.tr = c.r; p.room = Math.max(40, h.room);
    if (p.fresh || p.r < 1) { p.x = c.x; p.y = c.y; p.r = 0; p.vr = 0; if (p.fresh) p.due = calm ? 0 : 0.05 + clamp((c.y / innerHeight) * 0.5, 0, 0.9) + Math.random() * 0.12; p.fresh = false; }
    if (!near(p.y, p.r) && !near(c.y, c.r)) Object.assign(p, { x: c.x, y: c.y, r: c.r, vx: 0, vy: 0, vr: 0, due: 0 });     // nobody is watching this one
    const f = clamp(p.room * (narrow ? 0.215 : 0.205), narrow ? 14.5 : 15.5, narrow ? 24 : 30);
    p.el.style.cssText = `width:${(p.room * 1.72).toFixed(0)}px;font-size:${f.toFixed(1)}px;--hit:${(p.room * 1.94).toFixed(0)}px;transform:translate(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px) translate(-50%,-50%)${p.r < 1 ? ';visibility:hidden' : ''}`;      // no words before there is a bubble for them
  });
  for (const p of items) if (!p.on && !near(p.y, p.r)) { p.r = 0; p.gone = true; }
  list.style.height = `${Math.ceil(Math.max(best.height, ...cells.map(c => c.y + c.r)) + 40)}px`;
  live = 2; wake();
}

let opened = null, live = 0, T = 0, dust = [];

function lean(p) {
  if (opened === p) return;
  if (opened) { opened.hot = 0; opened.swell = 1; opened.el.classList.remove('open'); }
  opened = p; live = 1.2; wake();
  if (!p) return;
  p.hot = 1;
  if (coarse || calm) return;
  const need = Math.max(p.tr * 1.10, 158);
  p.swell = clamp(need / p.tr, 1.08, 1.75);
  p.el.classList.add('open');
}

function spray(p) {
  if (calm) return;
  const n = Math.round(6 + p.r * 0.09);
  for (let i = 0; i < n && dust.length < 170; i++) { const a = Math.random() * 6.283, v = p.r * (0.5 + Math.random() * 2.2); dust.push({ x: p.x + Math.cos(a) * p.r * 0.8, y: p.y + Math.sin(a) * p.r * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1.6 + 6 * Math.random() ** 3, t: 0, seed: Math.random(), um: 0.15 + Math.random() * 0.4 }); }
}

function step(dt) {
  T += dt; hold -= dt; live -= dt;
  let moving = false;
  for (const p of items) {
    p.heat += (p.hot - p.heat) * (1 - Math.exp(-dt * 10));
    if (!p.on) {
      if (p.r <= 0) continue;
      moving = true;
      if ((p.due -= dt) < 0) { if (!p.gone) { p.gone = true; spray(p); sound.pop(4 + Math.random() * 6, (p.x / W) * 1.6 - 0.8); } p.r = calm ? 0 : p.r * Math.exp(-dt * 40); if (p.r < 2) p.r = 0; }
      continue;
    }
    p.gone = false;
    if (p.due > 0) { p.due -= dt; moving = true; if (!calm) continue; }
    const tr = p.tr * p.swell;
    if (calm) { p.x = p.tx; p.y = p.ty; p.r = tr; continue; }
    if (hold <= 0) { p.vx += ((p.tx - p.x) * 62 - p.vx * 12.5) * dt; p.vy += ((p.ty - p.y) * 62 - p.vy * 12.5) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    p.vr += ((tr - p.r) * 105 - p.vr * 12.5) * dt; p.r = Math.max(0.5, p.r + p.vr * dt);
    if (Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.vr) + Math.abs(tr - p.r) > 0.6) moving = true;
  }
  for (const d of dust) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= Math.exp(-dt * 4.5); d.vy = d.vy * Math.exp(-dt * 4.5) + 46 * dt; }
  dust = dust.filter(d => d.t < 0.9);
  return moving || dust.length > 0;
}

/** Put the labels where the room is. Only while something moves; they are plain text otherwise. */
function label(cells, from) {
  cells.forEach((c, i) => {
    const p = c.p;
    if (!p) return;
    const h = heart(cells, i, 6, 0, W), k = p === opened && p.swell > 1.02 ? clamp(h.room / (p.room * 1.02), 0.6, 1.6) : clamp(h.room / p.room, 0.2, 1.12);
    p.el.style.transform = `translate(${h.x.toFixed(1)}px,${(h.y + from).toFixed(1)}px) translate(-50%,-50%) scale(${(p === opened ? Math.min(k, 1.06) : k).toFixed(3)})`;
    p.el.style.opacity = p.on ? clamp((p.r / p.tr) * 2.4 - 1.3).toFixed(2) : clamp(p.r / 60 - 0.6).toFixed(2);
    p.el.style.visibility = '';
  });
}

function draw(moving) {
  const box = list.getBoundingClientRect(), h = innerHeight + 2 * PAD, from = Math.round(-box.top - PAD);
  canvas.style.top = `${from}px`;
  const cells = [];
  for (const p of items) if (p.r > 1 && p.y + p.r > from - 40 && p.y - p.r < from + h + 40) cells.push({ x: p.x, y: p.y - from, r: p.r, seed: p.seed, um: p.um, heat: p.heat, alpha: 1, p });
  if (moving || live > 0 || from !== was) { label(cells, from); was = from; }
  for (const p of items) if (p.r <= 1) p.el.style.visibility = 'hidden';
  for (const d of dust) cells.push({ x: d.x, y: d.y - from, r: d.r * (1 - d.t * 0.6), seed: d.seed, um: d.um, heat: 0, alpha: clamp((0.9 - d.t) * 3), loose: true });
  foam.load(cells);
  const light = paper.matches;
  s.time = T; s.day = light ? 1.1 : 0.62;
  stage.bakeSky(T, s.day);
  foam.draw(s, { w: W, h, scale: dpr * quality, light, soft: W < 700 ? 6.5 : 8.5, menis: W < 700 ? 30 : 42, paper: light ? [0.855, 0.871, 0.922] : [0.0015, 0.0018, 0.0037], origin: from });
}
let was = NaN, dpr = 1;

function fit() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.style.height = `${innerHeight + 2 * PAD}px`;
  canvas.width = Math.round(list.clientWidth * dpr * quality); canvas.height = Math.round((innerHeight + 2 * PAD) * dpr * quality);
  was = NaN;
}

function dress() {
  sim = new FilmSim(gl, { film: 384, flow: 112, wave: 64, iterations: 12 });
  sim.seed = 11;
  stage = new Stage(gl, sim, { skyW: 768, shoreW: 2048, scene: false });
  foam = new Foam(gl, stage);
  s = defaults();
  s.ships.set([-0.16, 0.10, 0, 1, 0.14, 0.055, 1, -1, 0.3, 0.035, 2, -1]);
}
/** Without the film, or if it turns out too slow, the list is the whole page. */
const plain = () => { show('list'); $('.view').hidden = true; };
const begin = (which, y) => whenCompiled(gl, () => {
  stir(); $('.view').hidden = false;
  if (y == null) { show(performance.now() > 2500 && scrollY > 200 ? 'list' : which); return; }      // it took so long that someone is already reading the list
  show(which); if (which === 'foam') scrollTo({ top: y, behavior: 'instant' });      // the list was there all the time, and may have been read on
}, plain);
const stir = () => { for (let i = 0; i < 70; i++) { if (i > 8) sim.poke(0.28 + i * 0.007, 0.56 + 0.12 * Math.sin(i * 0.13), 0.7, 0.3 * Math.cos(i * 0.13), { r: 0.04 }); sim.step(1 / 50); } };

function start() {
  canvas = Object.assign(document.createElement('canvas'), { id: 'film' });
  canvas.setAttribute('aria-hidden', 'true');
  gl = open(canvas, { alpha: true, premultipliedAlpha: true });
  if (!gl) return false;
  dress();
  $('#sound').hidden = calm;

  let last = 0, gust = 0, moving = true;
  const pace = new Pace(), rest = new Rest();
  const frame = t => {
    if (view === 'list') { asleep = true; return; }
    requestAnimationFrame(frame);
    const raw = (t - last) / 1000, gap = moving ? 0 : rest.idle > 10 ? 30 : rest.gap;
    if (raw <= 0 || raw * 1000 < gap) return;
    last = t;
    const dt = Math.min(raw, 0.05);
    moving = step(dt);
    if ((gust -= dt) < 0) { const a = Math.random() * 6.28; sim.poke(0.5 + Math.cos(a) * 0.2, 0.5 + Math.sin(a) * 0.2, -Math.sin(a) * 0.7, Math.cos(a) * 0.7, { r: 0.07 }); gust = 0.5; }
    sim.step(dt); draw(moving);
    if (gap > 20 || !pace.tick(raw)) return;
    if (pace.hopeless) { plain(); return; }
    quality = pace.scale; fit();
  };
  let asleep = true;
  wake = calm
    ? () => { if (asleep) { asleep = false; requestAnimationFrame(() => { asleep = true; if (view === 'list') return; step(1); draw(true); }); } }
    : () => { if (asleep) { asleep = false; requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); }); } };
  if (calm) addEventListener('scroll', () => wake(), { passive: true });
  addEventListener('resize', () => { if (view !== 'foam') return; const w = list.clientWidth; fit(); if (Math.abs(w - W) > 1) arrange(); wake(); });
  let had, y;                                                            // a phone can take the graphics away while you look elsewhere. When they come back, so does what you were looking at
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); had = view; y = scrollY; plain(); });
  canvas.addEventListener('webglcontextrestored', () => { if (equip(gl)) { dress(); begin(had, y); } });

  for (const p of items) {
    p.a.addEventListener('pointerenter', e => { if (view === 'foam' && e.pointerType === 'mouse') lean(p); });
    p.a.addEventListener('pointerleave', () => { if (opened === p) lean(null); });
    p.a.addEventListener('focus', () => { if (view === 'foam' && p.a.matches(':focus-visible')) lean(p); });
    p.a.addEventListener('blur', () => { if (opened === p) lean(null); });
  }
  return true;
}

function show(which) {
  view = which; list.classList.add('ready'); strip.parentElement.hidden = which === 'list';      // the key to the colours, where there are colours
  for (const b of $$('.view button')) b.setAttribute('aria-pressed', b.dataset.view === which);
  list.classList.toggle('foam', which === 'foam'); list.classList.toggle('list', which === 'list');
  if (which === 'foam') { for (const p of items) { p.el.hidden = false; p.fresh = true; p.on = true; p.r = 0; } list.prepend(canvas); fit(); choose(); arrange(); }
  else { canvas?.remove(); lean(null); list.style.height = ''; for (const p of items) { p.el.style.cssText = ''; p.el.inert = false; } choose(); }
}

/* ---------- controls ---------- */

search.addEventListener('input', choose);
sort.addEventListener('change', choose);
$('#filters').addEventListener('click', e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  for (const c of $$('.chip')) { c.classList.toggle('active', c === chip); c.setAttribute('aria-pressed', c === chip); }
  cat = chip.dataset.cat; choose();
});
$('.view').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dataset.view === view) return; show(b.dataset.view); try { localStorage.setItem('zosia.view', view); } catch { /* private window */ } });
$('#sound').addEventListener('click', async e => { const on = !sound.on; e.currentTarget.setAttribute('aria-pressed', on); await sound.set(on); });
document.addEventListener('keydown', e => {
  if (e.isComposing) return;                                             // the keyboard is still busy with a Chinese word
  if (e.key === '/' && document.activeElement !== search && !e.metaKey && !e.ctrlKey) { e.preventDefault(); search.focus(); }
  if (e.key === 'Escape' && (search.value || document.activeElement === search)) { search.value = ''; search.blur(); choose(); }
});
paper.addEventListener('change', () => { key(); wake(); });

const stuck = () => document.documentElement.classList.toggle('stuck', $('.find').getBoundingClientRect().top <= 0 && scrollY > 0);
addEventListener('scroll', stuck, { passive: true }); stuck();
$('.tools').hidden = false;
let first = 'foam';
try { first = localStorage.getItem('zosia.view') || first; } catch { /* private window */ }
if (start()) document.fonts.ready.then(() => begin(first)); else plain();
