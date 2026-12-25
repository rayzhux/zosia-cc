// The wall: every title is a line of wood type and all of them share one box. A
// lens opens the one you are on. The fewer there are, the bigger they get.
// Used by the gallery and at the foot of every page.

import { BLUE, GREEN, NAVY, PINK, RED, YELLOW, calm, clamp, tick } from './kit.js';

// Six inks, then the same inks as tints.
const INKS = [YELLOW, BLUE, RED, GREEN, PINK, NAVY, '#ff9ec5', '#80d1ff', '#ff997f', '#7fc47f'];
export function inks(pages) {
  const n = {}, ink = {};
  for (const p of pages) n[p.cat] = (n[p.cat] || 0) + 1;
  Object.keys(n).sort((a, b) => n[b] - n[a]).forEach((c, i) => { ink[c] = INKS[i % INKS.length]; });
  return ink;
}
export const over = ink => (ink === NAVY ? '#fff' : '#000'); // what can be read on it

// Titles arrive from the pages' own markup, entities and all.
export const plain = html => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

const TYPE = '900 100px "Zosia Narrow", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const SIGMA = 1.55, SPREAD = SIGMA * Math.sqrt(Math.PI); // how many neighbours the lens takes with it
const PRINT = 1280;                                      // width of the small prints

const mixed = {};
function ash(hex, t) { // an ink on its way to black
  const k = Math.round((1 - t) * 24), id = hex + k;
  return (mixed[id] ||= `rgb(${[1, 3, 5].map(i => Math.round((parseInt(hex.slice(i, i + 2), 16) * k) / 24)).join()})`);
}

export class Wall {
  // rows: [{ title, url, ink }]. slide: a finger drags the lens, and so does the wheel.
  constructor(box, rows, { slide = false, light } = {}) {
    Object.assign(this, { box, slide, onlight: light, canvas: box.querySelector('canvas'), link: box.querySelector('a') });
    this.ctx = this.canvas.getContext('2d');
    this.rows = rows.map((r, n) => Object.assign(r, { n, on: true, goal: 0, y: 0, h: 0, vy: 0, vh: 0, lit: 0, k: 1 }));
    this.shown = this.rows;
    this.hot = null;
    this.lens = this.aimed = this.speed = 0;
    this.pointer = this.stop = this.prints = null;
    this.#listen();
  }

  // A new order, a new selection. Whoever is left spreads out.
  arrange(rows) {
    this.rows = rows;
    this.shown = rows.filter(r => r.on);
    this.aim(0);
  }

  // Point at a row by its number.
  aim(i) {
    this.pointer = null;
    this.touring = false;
    this.aimed = clamp(i, 0, Math.max(0, this.shown.length - 1));
    this.#light(this.shown[this.aimed]);
    this.wake();
  }
  get at() { return this.shown.indexOf(this.hot); }

  #light(r) {
    if (r === this.hot) return;
    this.hot = r;
    this.link.hidden = !r;
    if (r) { this.link.href = r.url; this.link.title = r.title; this.link.setAttribute('aria-label', r.title); }
    this.onlight?.(r);
  }

  // The first look: the lens runs down the wall once and comes back.
  tour() {
    let t = 0;
    this.touring = true;
    const end = tick(dt => {
      if (!this.touring || this.pointer != null) { this.touring = false; end(); return; }
      t += dt / 2.2;
      if (t >= 1) { end(); this.aim(0); return; }
      this.aimed = (0.5 - Math.cos(t * Math.PI * 2) / 2) * (this.shown.length - 1);
      this.#light(this.shown[Math.round(this.aimed)]);
      this.wake();
    });
  }

  // ------------------------------------------------------------- typesetting
  // `fresh` says that the type has arrived. Nothing is printed before it has.
  layout(fresh) {
    const { box, canvas } = this;
    if (fresh) { this.typed = true; this.prints = null; }
    this.W = box.clientWidth; this.H = box.clientHeight;
    if (!this.W || !this.H) return;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(this.W * this.dpr); canvas.height = Math.round(this.H * this.dpr);
    if (this.typed && !this.prints) {
      for (const r of this.rows) r.lines = this.#breaks(r.title.toUpperCase());
      this.prints = [30, 9].map(h => this.#print(h));
    }
    this.wake();
  }

  // The same title in one, two, three... lines, each filling the measure.
  #breaks(text) {
    const { ctx } = this, sets = [];
    // dashes and arrows stay with the word before them, so no line starts with one
    const words = text.split(' ').reduce((a, w) => { if (a.length && /^[—–·→↔]$/.test(w)) a[a.length - 1] += ' ' + w; else a.push(w); return a; }, []);
    ctx.font = TYPE;
    for (let n = 1; n <= 8; n++) {
      const lines = [];
      let line = [];
      for (const w of words) {
        const left = n - lines.length, goal = (text.length - lines.join(' ').length) / left;
        if (line.length && left > 1 && line.join(' ').length + w.length / 2 > goal) { lines.push(line.join(' ')); line = []; }
        line.push(w);
      }
      lines.push(line.join(' '));
      sets.push(lines.map(t => {
        const m = ctx.measureText(t);
        return { t, x: m.actualBoundingBoxLeft, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight };
      }));
    }
    return sets;
  }
  // How many lines bring the letters closest to their natural shape?
  #shape(r, w, h) {
    let best = 0, off = 1e9;
    r.lines.forEach((set, i) => {
      const stay = i === r.k - 1 ? 0.86 : 1; // do not flicker between two that are as good
      const k = Math.abs(Math.log((w / Math.max(...set.map(l => l.w))) / (h / set.length / 86) / 0.86)) * stay;
      if (k < off) { off = k; best = i; }
    });
    r.k = best + 1;
    return r.lines[best];
  }
  #set(g, lines, x, y, w, h, lean = 0) {
    const lead = h / lines.length, cap = lead * 0.85;
    lines.forEach((l, i) => {
      g.save();
      g.translate(x, y + i * lead + (lead + cap) / 2);
      if (lean) g.transform(1, 0, lean, 1, 0, 0);
      g.scale(w / l.w, cap / 70);
      g.fillText(l.t, l.x, 0);
      g.restore();
    });
  }
  // Thin rows are drawn from small prints made once.
  #print(h) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = PRINT; c.height = this.rows.length * h;
    g.font = TYPE;
    for (const r of this.rows) { g.fillStyle = over(r.ink); this.#set(g, r.lines[0], 0, r.n * h, PRINT, h); }
    return { c, h };
  }

  // ------------------------------------------------------------------ motion
  wake() { if (this.prints && this.W && !this.stop) this.stop = tick(dt => this.#frame(dt)); }

  #frame(dt) {
    const { W, H, dpr, ctx, shown, rows } = this, n = shown.length, still = calm.matches;
    if (n) {
      // every row gets a sliver, and the lens shares out what is left
      const even = H / n, tall = Math.min(clamp(H * 0.19, 74, 190), (H - 2.2 * n) / SPREAD);
      const peak = even > tall * 0.8 ? even * 0.45 : tall, base = Math.max(1.5, (H - peak * SPREAD) / n), room = peak * SPREAD;
      const at = this.pointer != null ? clamp((n * (this.pointer - room / 2)) / Math.max(1, H - room) - 0.5, 0, n - 1) : this.aimed;
      const was = this.lens, size = [];
      this.lens += (at - was) * (still ? 1 : 1 - Math.exp(-dt * 16));
      this.speed += ((this.lens - was) / dt - this.speed) * 0.25;
      let sum = 0;
      for (let i = 0; i < n; i++) { const d = (i - this.lens) / SIGMA; sum += size[i] = base + (n > 1 ? peak * Math.exp(-d * d) : 0); }
      for (let i = 0; i < n; i++) shown[i].goal = (size[i] * H) / sum;
    }
    let y = 0, busy = Math.abs(this.speed) > 0.05;
    for (const r of rows) {
      const goal = r.on ? r.goal : 0;
      if (still) { r.h = goal; r.y = y; r.vh = r.vy = 0; }
      else { // height and place ride the same spring, so the rows never come apart
        const k = 260, d = 27;
        r.vh += ((goal - r.h) * k - r.vh * d) * dt; r.h += r.vh * dt;
        r.vy += ((y - r.y) * k - r.vy * d) * dt; r.y += r.vy * dt;
        if (Math.abs(goal - r.h) + Math.abs(y - r.y) > 0.05 || Math.abs(r.vh) + Math.abs(r.vy) > 0.5) busy = true;
      }
      y += goal;
    }
    if (this.pointer != null && n) this.#light(shown.findLast(r => r.y <= this.pointer) || shown[0]);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = TYPE;
    const pad = Math.max(8, W * 0.008), w = W - pad * 2, lean = clamp(-this.speed * 0.012, -0.5, 0.5);
    for (const r of rows) {
      const to = r === this.hot ? 1 : 0;
      r.lit += (to - r.lit) * (still ? 1 : 1 - Math.exp(-dt * 22));
      if (Math.abs(to - r.lit) > 0.02) busy = true;
      if (r.h < 0.3) continue;
      ctx.fillStyle = ash(r.ink, r.lit);
      ctx.fillRect(0, r.y, W, r.h + 0.6);
      const gap = Math.min(r.h * 0.06, 9), h = r.h - gap * 2;
      if (h * dpr < 3) continue;
      if (h > 24) {
        ctx.fillStyle = r.lit > 0.45 ? '#fff' : over(r.ink);
        this.#set(ctx, this.#shape(r, w, h), pad, r.y + gap, w, h, lean * Math.min(1, r.h / 120));
      } else {
        const s = this.prints[h * dpr > 9 ? 0 : 1];
        ctx.globalAlpha = clamp((h - 2) / 9, 0.12); // far away it is only colour
        ctx.drawImage(s.c, 0, r.n * s.h, PRINT, s.h, pad, r.y + gap, w, h);
        ctx.globalAlpha = 1;
      }
      if (r.h > 14) { ctx.fillStyle = '#000'; ctx.fillRect(0, r.y + r.h - 0.75, W, 1.5); }
    }
    if (this.hot) { this.link.style.transform = `translateY(${this.hot.y.toFixed(1)}px)`; this.link.style.height = Math.max(0, this.hot.h).toFixed(1) + 'px'; }
    if (!busy) { this.stop?.(); this.stop = null; }
  }

  // ------------------------------------------------------------- the visitor
  #listen() {
    const { box } = this;
    const spot = e => clamp(e.clientY - box.getBoundingClientRect().top, 0, this.H - 1);
    const under = y => { const h = this.hot; return h && y >= h.y && y < h.y + h.h ? h : null; };
    let down = null, wheel = 0;
    box.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') {
        if (!down) return;
        if (Math.abs(e.clientY - down.y) > 7) down.moved = true;
        if (!this.slide) return;
      }
      this.pointer = spot(e);
      this.wake();
    });
    box.addEventListener('pointerleave', () => { if (this.pointer != null) this.aim(Math.max(0, this.at)); });
    // A finger finds a page first, and a tap on the open one goes there.
    box.addEventListener('pointerdown', e => {
      const touch = e.pointerType === 'touch', y = spot(e);
      this.link.style.pointerEvents = touch ? 'none' : '';
      if (!touch) return;
      down = { y: e.clientY, open: under(y) };
      if (this.slide) { this.pointer = y; this.wake(); }
    });
    box.addEventListener('pointerup', e => {
      if (!down) return;
      const { moved, open } = down;
      down = null;
      if (moved) return;
      if (open) this.link.click();
      else if (!this.slide) { this.pointer = spot(e); this.wake(); }
    });
    box.addEventListener('pointercancel', () => { down = null; });
    if (this.slide) box.addEventListener('wheel', e => {
      if (e.ctrlKey) return;
      e.preventDefault();
      wheel += e.deltaY * (e.deltaMode ? 30 : 1);
      const step = Math.trunc(wheel / 28);
      if (step) { wheel -= step * 28; this.aim(this.at + step); }
    }, { passive: false });
  }
}

// The narrow cut is all the wall needs, and Chinese titles need a heavy Chinese face.
export async function loadRows(rows, ready) {
  await document.fonts.load(TYPE, 'Zosia');
  ready();
  const han = rows.map(r => r.title).join('').match(/\p{Script=Han}/gu);
  if (han) document.fonts.load('900 100px "Noto Sans SC"', han.join('')).then(f => { if (f.length) ready(); }, () => {});
}
