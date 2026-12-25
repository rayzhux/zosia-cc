/**
 * The gallery, seen from the lighthouse. The girl on the pier wondered where the
 * ships were going; this is where they went. Every page is a vessel. The light
 * turns to the one you are reading about, and the ones that do not match a
 * search go dark.
 *
 * The list itself is plain HTML made by the page. This only adds the sea.
 */

import { Stage, guessTier } from './stage.js';
import { Governor } from './governor.js';
import { Stars, Lanterns } from './lights.js';
import * as model from './models.js';
import { hash, shipFor } from './trades.js';
import { Track, m4, v3, clamp, lerp, smooth, damp, rng, TAU, DEG } from './math.js';

const root = document.documentElement;
const $ = (s) => document.querySelector(s);
const ask = new URLSearchParams(location.search);
const { pages, list } = window.gallery;

/* ------------------------------------------------------------- who sails */

/**
 * r: distance from the lamp. turn: how the hull lies across the beam. back, side, up: where the
 * camera stands, measured from the lamp. aim: the height the beam looks for.
 */
const HULLS = {
  freighter: { make: model.freighter, r: 168, turn: 1.25, back: 58, side: 30, up: 34, aim: 14 },
  boxes: { make: model.containerShip, r: 180, turn: -1.0, back: 58, side: 30, up: 36, aim: 15 },
  research: { make: model.researchShip, r: 124, turn: 1.15, back: 46, side: 25, up: 33, aim: 11 },
  ferry: { make: model.ferry, r: 164, turn: 1.1, back: 58, side: 30, up: 34, aim: 14 },
  tall: { make: model.tallShip, r: 140, turn: -0.95, back: 56, side: 29, up: 33, aim: 18 },
  tug: { make: model.tug, r: 96, turn: -0.85, back: -26, side: 18, up: 13, aim: 7 },
  trawler: { make: model.trawler, r: 92, turn: 1.15, back: -30, side: 18, up: 12, aim: 6 },
};
/** Lamps have colours the way lighthouses do, so a category can be told apart in the dark. */
const LAMP = {
  architecture: [1, 0.78, 0.48], 'grok-bot': [1, 0.42, 0.22], 'x-snapshot': [0.66, 0.86, 1], cloudflare: [1, 0.60, 0.20], openclaw: [1, 0.66, 0.32],
  health: [0.46, 1, 0.66], research: [0.80, 0.90, 1], devops: [1, 0.88, 0.40], observability: [0.60, 0.94, 0.94], zosia: [1, 0.92, 0.80],
};

/** One night's watch, from the newest page down to the oldest: dusk, the middle of the night, first light. */
const WATCH = new Track([
  { at: 0, sunEl: -4.3, night: 0.35, stars: 0.3, milky: 0, moonPow: 0.10, ev: 0.12, cloud: [0.48, 0.45, 7600, 800], cloud2: [12500, 0.45, 0.42, 0.33], sat: 1.25 },
  { at: 0.05, sunEl: -5.4, night: 0.5 },
  { at: 0.13, sunEl: -9.5, night: 0.8, stars: 0.7, milky: 0.05, cloud: [0.34, 0.9, 3200, 850], cloud2: [7000, 0.9, 0.42, 0.34] },
  { at: 0.26, sunEl: -20, night: 1, stars: 1.2, milky: 0.55, moonPow: 0.16, ev: 0.25, cloud: [0.18, 0.8, 1600, 800], cloud2: [5600, 1.2, 0.42, 0.34], sat: 1.15 },
  { at: 0.74, sunEl: -20, night: 1, stars: 1.2, milky: 0.55, moonPow: 0.16, ev: 0.25, cloud: [0.16, 0.8, 1600, 800] },
  { at: 0.90, sunEl: -8, night: 0.7, stars: 0.6, milky: 0.02, moonPow: 0.1, ev: 0.1, cloud: [0.38, 0.6, 5000, 850], cloud2: [10000, 0.6, 0.42, 0.34] },
  { at: 1, sunEl: -2.6, night: 0.1, stars: 0.15, milky: 0, moonPow: 0, ev: 0, cloud: [0.48, 0.42, 7600, 800], cloud2: [12500, 0.45, 0.42, 0.33], sat: 1.25 },
]);
/** Compass bearing, in degrees, of an angle around the lamp. */
const compass = (a) => Math.atan2(Math.cos(a), -Math.sin(a)) / DEG;
const AIR = {
  mie: 1.2, sunPow: 1, drift: [0.3, 0.1], shafts: 0, contrast: 1.14, bloom: 0.085, moonAz: 150, moonEl: 32, fog: [0.0011, 0.025, 0.00003, 0], lamps: 1, letters: 0, wet: 0.4, windy: 1.2,
  deep: [0.008, 0.035, 0.045], scatter: [0.023, 0.18, 0.185], vignette: 0.6, near: 0.5, glow: 1, rain: 0,
  sea: { a: [0.30, 0.56, 0.86], b: [0, 0, 0], chop: 1, foam: 0.9, gust: 0.8, glass: 0 },
};

/* --------------------------------------------------------------- the sea */

class Lookout {
  constructor(stage) {
    this.stage = stage;
    const { gl } = stage;
    this.stars = new Stars(gl);
    stage.galaxy = this.stars.galaxy;
    // Every page also has its light on the horizon.
    this.far = pages.map((p) => {
      const R = rng(hash(p.slug)), a = R() * TAU, r = 620 + 3600 * Math.pow(R(), 1.4);
      return { pos: [Math.cos(a) * r, 11 + R() * 18, Math.sin(a) * r], colour: LAMP[p.cat] || [1, 0.8, 0.5], size: 9, on: -1, period: 4 + (hash(p.cat) % 7), dark: hash(p.cat) % 3 ? 0.14 : 0, phase: R(), wait: r / 4200 };
    });
    this.lanterns = new Lanterns(gl, this.far);
    this.lanterns.levels.fill(0);
    stage.passes = [this.stars, this.lanterns];
    this.mesh = {};
    this.order = list.shown.slice();
    this.#muster();
    this.s = 0;
    this.night = 0;
    this.dawn = compass(this.berths.at(-1));
    this.present = 0;
    this.woken = 0;
    this.hot = -1;
  }

  /** Give every ship in the list her own water: long hulls need a wider berth. */
  #muster() {
    this.berths = [0.6];
    const half = (k) => { const h = HULLS[this.kind(k)]; return ({ freighter: 124, boxes: 150, research: 72, ferry: 118, tall: 96, tug: 30, trawler: 26 }[this.kind(k)] / 2) * Math.abs(Math.sin(h.turn)) / h.r; };
    for (let k = 1; k < this.order.length; k++) this.berths[k] = this.berths[k - 1] + half(k - 1) + half(k) + 0.13;
  }
  bearing(x) { const k = Math.floor(x), a = this.berths[k] ?? 0.6; return lerp(a, this.berths[k + 1] ?? a, x - k); }

  kind(slot) { const p = pages[this.order[slot]]; return p ? shipFor(p.cat) : null; }

  async build(breathe) {
    const { gl } = this.stage, need = new Set([0, 1, 2].map((i) => this.kind(i)).filter(Boolean));
    await this.stage.names(['PLURIBUS', 'GDAŃSK', 'UNUM'], '700 $ Signika, sans-serif');
    this.mesh.lighthouse = model.lighthouse(gl);
    for (const k of need) { await breathe(); this.mesh[k] = HULLS[k].make(gl); }
  }
  async buildRest(breathe) {
    for (const k in HULLS) if (!this.mesh[k]) { await breathe(); this.mesh[k] = HULLS[k].make(this.stage.gl); }
  }

  /** target: which row to light, as a fraction between rows. */
  frame(target, t, dt, look, wide) {
    // The list changed under us: let the ships go dark, swap them, bring them back.
    const same = this.order.length === list.shown.length && this.order.every((x, i) => x === list.shown[i]);
    this.present = clamp(this.present + (same ? dt / 0.7 : -dt / 0.22));
    if (!same && this.present === 0) { this.order = list.shown.slice(); this.#muster(); this.s = clamp(target, 0, Math.max(0, this.order.length - 1)); }
    const last = Math.max(0, this.order.length - 1);
    target = clamp(target, 0, last);
    this.woken += dt;

    // Rest on a ship, then swing to the next.
    const step = target - this.s;
    this.s += step * damp(Math.abs(step) > 3 ? 3.2 : 4.6, dt);
    if (Math.abs(target - this.s) < 0.0005) this.s = target;
    const i = Math.floor(this.s), f = this.s - i, dwell = (a, b) => i + smooth(a, b, f);
    const beam = dwell(0.30, 0.70), turn = dwell(0.16, 0.84);
    const pick = (x) => { const k = Math.floor(x), A = HULLS[this.kind(k)] || HULLS.trawler, B = HULLS[this.kind(Math.min(last, k + 1))] || A; return (n) => lerp(A[n], B[n], x - k); };

    const watch = list.total > 1 ? (last ? this.s / Math.max(last, 6) : 0.45) : 0.5;
    this.night += (watch - this.night) * damp(1.6, dt);
    const v = { ...AIR, ...WATCH.at(clamp(this.night)), sway: 0.5 };
    // The sun goes down behind the newest ship and comes up behind the oldest.
    const dawn = compass(this.berths[last] ?? 0.6) + 9;
    this.dawn += (((dawn - this.dawn + 540) % 360) - 180) * damp(1.5, dt);
    v.sunAz = this.night < 0.5 ? compass(0.6) - 9 : this.dawn;

    /* lights on the horizon, near ones first */
    let moved = false;
    const L = this.lanterns.levels;
    this.far.forEach((q, n) => {
      const want = list.set.has(n) && this.woken > 0.3 + q.wait * 1.8 ? 1 : 0, was = L[n];
      L[n] += (want - was) * damp(want ? 5 : 7 - 4 * q.wait, dt);
      if (Math.abs(L[n] - was) > 0.0005) moved = true;
    });
    if (moved) this.lanterns.refresh();
    v.lanterns = { now: 1, gain: 2.6, wet: 0.5, hot: this.hot };

    /* the camera stands behind the lamp's shoulder and turns with it */
    const q = pick(turn), th = this.bearing(turn), c = Math.cos(th), s = Math.sin(th);
    const back = q('back'), side = q('side'), r = q('r');
    v.eye = [-c * back + s * side, q('up'), -s * back - c * side];
    v.target = [c * r, q('aim') * 0.62, s * r];
    v.fov = 42;
    v.shift = wide ? [-0.34, 0.06] : [0, 0.02];
    if (!wide) v.zoom = 0.86;
    const d = v3.norm(v3.sub(v.target, v.eye)), right = [-d[2], 0, d[0]];
    v.eye = v3.add(v.eye, v3.add(v3.mul(right, look[0] * 1.6), [0, -look[1] * 0.7, 0]));
    v.eye[0] += Math.sin(t * 0.31) * 0.05;
    v.eye[1] += Math.sin(t * 0.37) * 0.05;

    /* the light */
    const p = pick(beam), az = this.bearing(beam) + Math.sin(t * 0.23) * 0.01, open = smooth(0.2, 2.6, this.woken);
    const el = -Math.atan((29.7 - p('aim') - 3) / p('r'));
    v.beam = { pos: [0, 29.7, 0], az: az - 2.4 * (1 - open) ** 2, el, power: 9 * smooth(0, 1.2, this.woken) * lerp(0.55, 1, this.present), width: lerp(0.075, 0.055, smooth(90, 160, p('r'))), air: lerp(0.009, 0.030, smooth(-20, 40, p('back'))), thin: 0.0009 };
    if (this.gone) {
      // Leaving: the lamp comes round and looks straight at you.
      const k = smooth(0, 0.5, (this.gone += dt)), to = Math.atan2(v.eye[2], v.eye[0]);
      v.beam.az = lerp(v.beam.az, v.beam.az + Math.atan2(Math.sin(to - v.beam.az), Math.cos(to - v.beam.az)), k);
      v.beam.power *= 1 + 3 * k;
      v.white = smooth(0.22, 0.55, this.gone);
    }

    /* the ships nearest to being read about */
    const { ocean } = this.stage, solids = [{ mesh: this.mesh.lighthouse, matrix: m4.identity() }], wakes = { a: new Float32Array(8), b: new Float32Array(8) };
    this.near = [];
    for (let k = Math.max(0, Math.floor(this.s) - 3); k <= Math.min(last, Math.ceil(this.s) + 3); k++) {
      const kind = this.kind(k), mesh = this.mesh[kind], fade = this.present * (1 - smooth(2.5, 3.4, Math.abs(k - this.s)));
      if (!mesh || fade <= 0.01) continue;
      const h = HULLS[kind], a = this.bearing(k), flip = k % 2 ? -1 : 1, yaw = -a - Math.PI / 2 + h.turn * flip, way = Math.sin(t * 0.03 + k * 2.1) * 9;
      const x = Math.cos(a) * h.r - Math.sin(yaw) * way, z = Math.sin(a) * h.r - Math.cos(yaw) * way;
      const R = rng(hash(pages[this.order[k]].slug)), warm = 0.8 + R() * 0.35, tint = [warm, 0.86 + R() * 0.2, 1.72 - warm];
      solids.push({ mesh, matrix: ocean.float(x, z, yaw, mesh.L, mesh.B), fade, tint: kind === 'trawler' || kind === 'tug' ? tint : undefined });
      this.near.push({ k, at: [x, h.aim * 0.7, z], bow: [x - Math.sin(yaw) * mesh.L / 2, 4, z - Math.cos(yaw) * mesh.L / 2], stern: [x + Math.sin(yaw) * mesh.L / 2, 4, z + Math.cos(yaw) * mesh.L / 2], tall: mesh.hi?.[1] ?? 20 });
      const slot = wakes.b[1] === 0 ? 0 : wakes.b[5] === 0 ? 4 : -1;
      if (slot >= 0 && Math.abs(k - this.s) < 1.2) { wakes.a.set([x, z, -yaw, mesh.L], slot); wakes.b.set([mesh.B, 0.5 * fade, 0, 0], slot); }
    }
    this.stage.solids = solids;
    this.stage.wakes = wakes;
    this.stage.lamps = new Float32Array([0, 31, 0, 160, ...new Array(12).fill(0)]);
    return v;
  }

  /** What is under the pointer: {slot} for a ship, {page} for a light on the horizon. Coordinates 0..1 of the canvas. */
  find(x, y, w, h) {
    const px = (p) => { const q = this.stage.project(p); return q && [q[0] * w, q[1] * h, q[2]]; };
    x *= w; y *= h;
    for (const n of this.near || []) {
      const a = px(n.bow), b = px(n.stern), top = px([n.at[0], n.tall, n.at[2]]);
      if (!a || !b || !top) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], u = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
      const cx = a[0] + dx * u, cy = a[1] + dy * u, high = Math.max(18, cy - top[1]);
      if (Math.abs(x - cx) < 16 && y < cy + 14 && y > cy - high) return { slot: n.k, page: this.order[n.k], at: [px(n.at)[0], Math.max(40, top[1])] };
    }
    let best = null, near = 16;
    this.far.forEach((f, n) => {
      if (!list.set.has(n)) return;
      const q = px(f.pos), d = q ? Math.hypot(q[0] - x, q[1] - y) : 99;
      if (d < near) { near = d; best = { page: n, at: [q[0], q[1]] }; }
    });
    return best;
  }
}

/* ----------------------------------------------------- list and sea, joined */

function photograph() {
  root.classList.add('still');
  root.classList.remove('live');
}

async function watch() {
  const canvas = $('#sea'), force = ask.get('film') === 'force', stage = new Stage(canvas, { force, tier: ask.get('tier') || guessTier() });
  if (!stage.supported) return photograph();
  root.classList.add('sailing');
  const sea = new Lookout(stage), governor = new Governor(stage, { onGiveUp: force ? () => {} : photograph });
  const tall = matchMedia('(max-width: 820px) and (max-aspect-ratio: 1/1), (max-aspect-ratio: 4/5)');
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  let rows = [], middles = [];

  /** Where each row sits, so scrolling can be read as a place in the list. */
  const measure = () => {
    rows = [...document.querySelectorAll('.row')];
    middles = rows.map((el) => { const b = el.getBoundingClientRect(); return b.top + scrollY + b.height / 2; });
  };
  const size = () => { stage.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio || 1, 2)); measure(); };
  const reading = () => {
    // The line you are reading sits a little above the middle; on a phone, just under the picture.
    const y = scrollY + innerHeight * (tall.matches ? 0.67 : 0.46), grid = $('#pagesContainer').classList.contains('pages-grid');
    if (!middles.length || y <= middles[0]) return 0;
    if (y >= middles.at(-1)) return middles.length - 1;
    let lo = 0, hi = middles.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (middles[m] <= y) lo = m; else hi = m; }
    return grid ? lo : lo + (y - middles[lo]) / Math.max(1, middles[hi] - middles[lo]);
  };

  await stage.ready();
  await sea.build(breathe);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); photograph(); });
  size();
  addEventListener('resize', size);
  list.changed = measure;
  document.fonts?.ready.then(measure);

  /* pointing at rows, and at ships */
  let over = null, look = [0, 0], lookTo = [0, 0], stirred = performance.now(), found = null;
  const hail = $('#hail'), box = $('#pagesContainer');
  box.addEventListener('pointerover', (e) => { const r = e.pointerType === 'mouse' && e.target.closest('.row'); if (r) over = rows.indexOf(r); });
  box.addEventListener('pointerleave', () => { over = null; });
  // Tabbing through the rows turns the beam too, until the next scroll by hand.
  let tabbing = false;
  addEventListener('keydown', (e) => { tabbing = e.key === 'Tab'; });
  box.addEventListener('focusin', (e) => { const r = tabbing && e.target.closest('.row'); if (r) over = rows.indexOf(r); });
  box.addEventListener('focusout', () => { over = null; });
  for (const by of ['wheel', 'touchmove']) addEventListener(by, () => { if (tabbing) { tabbing = false; over = null; } }, { passive: true });
  const seaward = (e) => !e.target.closest('a, button, input, select, .row, .helm');
  addEventListener('pointermove', (e) => {
    stirred = performance.now();
    if (e.pointerType !== 'mouse') return;
    lookTo = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1];
    found = seaward(e) ? sea.find(e.clientX / canvas.clientWidth, e.clientY / canvas.clientHeight, canvas.clientWidth, canvas.clientHeight) : null;
    root.classList.toggle('found', !!found);
    sea.hot = found && found.slot === undefined ? found.page : -1;
    if (found) hail.firstElementChild.textContent = list.text(found.page);
  }, { passive: true });
  addEventListener('scroll', () => { stirred = performance.now(); }, { passive: true });
  addEventListener('click', (e) => {
    if (!seaward(e)) return;
    const hit = sea.find(e.clientX / canvas.clientWidth, e.clientY / canvas.clientHeight, canvas.clientWidth, canvas.clientHeight);
    if (!hit) return;
    const k = hit.slot ?? sea.order.indexOf(hit.page);
    if (hit.slot !== undefined && Math.abs(sea.s - k) < 0.4) rows[k]?.click();
    else rows[k]?.parentElement.scrollIntoView({ behavior: 'smooth' });
  });

  /* going aboard */
  box.addEventListener('click', (e) => {
    const a = e.target.closest('a.row');
    if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !root.classList.contains('live')) return;
    e.preventDefault();
    sea.gone = 0.001;
    setTimeout(() => { location.href = a.href; }, 520);
    setTimeout(() => { sea.gone = 0; }, 4000);
  });
  addEventListener('pageshow', (e) => { if (e.persisted) sea.gone = 0; });

  let last = performance.now(), lit = -1;
  const draw = (now) => {
    if (root.classList.contains('still')) return;
    requestAnimationFrame(draw);
    if (document.hidden) { last = now; return; }
    if (now - stirred > 45000 && now - last < 30) return; // nobody has moved for a while: half the frames will do
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const i of [0, 1]) look[i] += (lookTo[i] - look[i]) * damp(2.4, dt);
    const at = over ?? reading(), v = sea.frame(at, now / 1000 + 20, dt, look, !tall.matches);
    stage.render(v, now / 1000 + 20, dt);
    governor.tick(dt);
    const k = Math.round(clamp(at, 0, Math.max(0, rows.length - 1)));
    if (rows[k] !== lit) { lit?.classList?.remove('lit'); lit = rows[k]; lit?.classList.add('lit'); }
    if (found) hail.style.transform = `translate(${Math.min(innerWidth - 20, found.at[0]).toFixed(1)}px, ${found.at[1].toFixed(1)}px)`;
  };
  stage.render(sea.frame(reading(), 20, 0, look, !tall.matches), 20, 0, { still: true });
  requestAnimationFrame((now) => { last = now; root.classList.add('live'); draw(now); });
  await sea.buildRest(() => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 200 }) : setTimeout(r, 30))));
  window.lookout = { stage, sea };
}

if (ask.get('film') === 'still' || (matchMedia('(prefers-reduced-motion: reduce)').matches && ask.get('film') !== 'force')) photograph();
else watch().catch((e) => { console.error(e); photograph(); });
