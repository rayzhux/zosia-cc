/**
 * manners.js — the two small rafts on the homepage.
 *
 * Traits: five bubbles that each behave the way they are named.
 * Work: six that share walls. Lean on one and it grows at its neighbours' expense;
 * pop it and they close over the gap until it heals.
 *
 * Positions are CSS pixels inside the list element. The labels are the real HTML.
 */

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const move = (el, x, y) => { el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; };

class Body {
  constructor(o) { Object.assign(this, { x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, r: 50, s: 0, sv: 0, want: 1, heat: 0, hot: 0, seed: Math.random(), um: 0.4, mass: 1, back: 0, wait: 0 }, o); }
  get R() { return Math.max(0, this.r * this.s); }
  pop(back) { if (this.want === 0) return false; this.want = 0; this.back = back; this.gone = true; return true; }
}

function settle(b, dt, still) {
  if (b.want === 0) {
    b.s *= Math.exp(-dt * 34); b.sv = 0;
    if ((b.back -= dt) <= 0) b.want = 1;
  } else if (still) b.s = 1;
  else if (b.wait > 0) { b.wait -= dt; b.s = 0; }
  else { b.sv += ((b.want * (b.swell || 1) - b.s) * 90 - b.sv * 9) * dt; b.s += b.sv * dt; }
  b.heat += (b.hot - b.heat) * (1 - Math.exp(-dt * 9));
}

export class Traits {
  constructor(list, { still, say }) {
    this.list = list; this.still = still; this.say = say; this.zh = false; this.t = 0; this.cool = 0;
    const li = [...list.children];
    this.bodies = li.map((el, i) => new Body({ name: el.dataset.is, el: el.querySelector('button'), um: [0.13, 0.30, 0.46, 0.38, 0.24][i], seed: [0.11, 0.63, 0.31, 0.77, 0.43][i], wait: i * 0.13, mass: el.dataset.is === 'opinionated' ? 9 : 1 }));
    const twin = li.find(e => e.dataset.is === 'bilingual').querySelector('span');
    this.a = this.by('bilingual');
    this.b = new Body({ name: 'twin', el: twin, um: 0.56, seed: 0.21, wait: 0.5 });
    this.bodies.push(this.b);
    for (const b of this.bodies) {
      b.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.touch(b); });
      b.el.addEventListener('pointerleave', () => { b.hot = 0; });
      b.el.addEventListener('focus', () => { b.hot = 0.7; });
      b.el.addEventListener('blur', () => { b.hot = 0; });
      b.el.addEventListener('click', () => this.act(b));
    }
  }

  by(name) { return this.bodies.find(b => b.name === name); }

  layout(w, h, tall) {
    this.w = w; this.h = h;
    const at = tall
      ? { sharp: [0.25, 0.15, 0.86], proactive: [0.71, 0.24, 1.06], opinionated: [0.33, 0.46, 1.22], bilingual: [0.66, 0.66, 1.02], twin: [0.885, 0.79, 0.62], servile: [0.27, 0.80, 1.06] }
      : { sharp: [0.13, 0.36, 0.80], proactive: [0.325, 0.66, 1.02], opinionated: [0.51, 0.32, 1.20], bilingual: [0.695, 0.66, 1.04], twin: [0.808, 0.50, 0.66], servile: [0.905, 0.79, 0.96] };
    const u = tall ? Math.min(w * 0.215, h * 0.165) : Math.min(w * 0.098, h * 0.262);
    for (const b of this.bodies) {
      const [x, y, r] = at[b.name];
      b.hx = x * w; b.hy = y * h; b.r = r * u;
      if (!this.ready) { b.x = b.hx; b.y = b.hy; }
    }
    // the pair always shares a wall
    const d = (this.a.r + this.b.r) * 0.76, k = Math.atan2(this.b.hy - this.a.hy, this.b.hx - this.a.hx);
    this.b.hx = this.a.hx + Math.cos(k) * d; this.b.hy = this.a.hy + Math.sin(k) * d;
    this.ready = true; this.u = u;
  }

  /** Something came near. */
  touch(b) {
    b.hot = 1;
    if (this.still) return;
    if (b.name === 'opinionated') this.shove(b, 260);
  }

  shove(b, k) {
    b.swell = 1.16; clearTimeout(b.tid); b.tid = setTimeout(() => { b.swell = 1; }, 900);
    for (const o of this.bodies) if (o !== b) { const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1, f = k * clamp(2.4 - d / (b.r + o.r), 0, 1); o.vx += (dx / d) * f; o.vy += (dy / d) * f; }
    this.say('thud', b);
  }

  /** Something pressed it. */
  act(b) {
    if (b === this.a || b === this.b) {
      this.zh = !this.zh;
      for (const o of this.bodies) if (o.el.dataset.zh) { o.en ??= o.el.textContent; o.el.textContent = this.zh ? o.el.dataset.zh : o.en; o.el.lang = this.zh ? 'zh' : 'en'; if (!this.still) o.sv += 2.2; }
      return this.say('turn', b);
    }
    if (this.still) return;
    if (b.name === 'sharp') {
      const o = this.bodies.filter(x => x !== b && x !== this.b && x.want).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
      if (o) { this.aim = o; this.fly = 0.5; }
    } else if (b.name === 'proactive') { b.pop(0.05); this.say('pop', b); }        // gone and back before you have finished
    else if (b.name === 'opinionated') this.shove(b, 620);
    else if (b.name === 'servile') { b.pop(1.6); this.say('pop', b); }
  }

  step(dt, ptr) {
    if (!this.ready) return;
    this.t += dt; this.cool -= dt;
    const sharp = this.by('sharp'), quick = this.by('proactive'), no = this.by('servile');
    for (const b of this.bodies) settle(b, dt, this.still);
    if (this.still) { for (const b of this.bodies) { b.x = b.hx; b.y = b.hy; move(b.el, b.x, b.y); } return; }

    for (const b of this.bodies) {
      let tx = b.hx + Math.sin(this.t * 0.7 + b.seed * 9) * b.r * 0.07, ty = b.hy + Math.cos(this.t * 0.56 + b.seed * 17) * b.r * 0.09, k = 15, c = 4.4;
      if (ptr.near) {
        const px = ptr.x + ptr.vx * 0.34, py = ptr.y + ptr.vy * 0.34;           // where the cursor is about to be
        const over = this.bodies.some(o => o !== b && Math.hypot(ptr.x - o.x, ptr.y - o.y) < o.R);
        if (b === quick && !over) { const dx = px - b.hx, dy = py - b.hy, d = Math.hypot(dx, dy) || 1, m = Math.min(d, b.r * 1.7); tx = b.hx + (dx / d) * m; ty = b.hy + (dy / d) * m; k = 60; c = 11; }
        if (b === no) { const dx = b.x - ptr.x, dy = b.y - ptr.y, d = Math.hypot(dx, dy) || 1, f = clamp(1.5 - d / (b.r * 1.35)); tx += (dx / d) * f * b.r * 1.25; ty += (dy / d) * f * b.r * 1.25; k = 34; c = 7; }
      }
      if (b === sharp && this.aim) {
        this.fly -= dt; tx = this.aim.x; ty = this.aim.y; k = 190; c = 8;
        const hit = Math.hypot(b.x - tx, b.y - ty) < b.R + this.aim.R * 0.72;
        if (hit) { this.aim.pop(1.5); this.say('pop', this.aim); this.aim = null; } else if (this.fly < 0) this.aim = null;
      }
      b.vx += ((tx - b.x) * k - b.vx * c) * dt; b.vy += ((ty - b.y) * k - b.vy * c) * dt;
    }
    // they are soft, but they do take up room
    for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i], b = this.bodies[j], pair = a === this.a && b === this.b;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, want = (a.R + b.R) * (pair ? 0.76 : 0.93);
      if (d >= want && !pair) continue;
      if (!a.R || !b.R) continue;
      const f = (want - d) * (pair ? 60 : 46) * dt, ma = b.mass / (a.mass + b.mass), mb = 1 - ma;
      a.vx -= (dx / d) * f * ma * 2; a.vy -= (dy / d) * f * ma * 2; b.vx += (dx / d) * f * mb * 2; b.vy += (dy / d) * f * mb * 2;
    }
    for (const b of this.bodies) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      const m = b.r * 0.92;
      b.x = clamp(b.x, m, Math.max(m, this.w - m)); b.y = clamp(b.y, m * 0.8, Math.max(m, this.h - m * 0.8));
      move(b.el, b.x, b.y);
      b.el.style.opacity = clamp(b.s * 2.4 - 1.1).toFixed(2);
    }
  }
}

export class Work {
  constructor(list, { still, say }) {
    this.list = list; this.still = still; this.say = say; this.t = 0;
    this.bodies = [...list.children].map((el, i) => new Body({ el, name: el.querySelector('h3').textContent, um: [0.16, 0.42, 0.27, 0.115, 0.34, 0.50][i], seed: [0.17, 0.71, 0.36, 0.55, 0.05, 0.89][i], wait: 0.1 * i }));
    this.bodies.forEach(b => {
      b.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.lean(b, true); });
      b.el.addEventListener('pointerleave', () => this.lean(b, false));
      b.el.addEventListener('click', () => {
        if (this.still) return;
        b.pop(b.name === 'systems' ? 0.05 : b.name === 'memory' ? 0.9 : 1.8); this.say('pop', b); this.lean(b, false);   // systems heals itself
      });
    });
  }

  lean(b, on) { for (const o of this.bodies) { o.hot = on && o === b ? 1 : 0; o.swell = on ? (o === b ? 1.11 : 0.965) : 1; } }

  layout(w, h, tall) {
    this.w = w; this.h = h;
    const q = 0.845, cols = tall ? 2 : 3, rows = tall ? 3 : 2;
    const R = Math.min(w / (2 + (cols - 1) * 2 * q + (tall ? 0.06 : q)), h / (2.08 + (rows - 1) * 1.47 + (tall ? 0.24 : 0)));
    const dx = 2 * R * q, dy = R * 1.47, y0 = (h - (rows - 1) * dy) / 2, wide = (cols - 1) * dx + (tall ? 0 : dx / 2), x0 = (w - wide) / 2;
    this.bodies.forEach((b, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      b.r = R * (1 + 0.035 * Math.sin(i * 2.4)); b.hx = x0 + c * dx + (!tall && r % 2 === 0 ? dx / 2 : 0) + (tall ? (r % 2 ? 1 : -1) * R * 0.05 : 0); b.hy = y0 + r * dy;
      if (tall) b.hy += (c ? 1 : -1) * R * 0.13;
      if (!this.ready) { b.x = b.hx; b.y = b.hy; }
    });
    this.list.style.setProperty('--cell', Math.round(R * (tall ? 1.46 : 1.36)) + 'px');
    this.ready = true; this.R = R;
  }

  step(dt) {
    if (!this.ready) return;
    this.t += dt;
    for (const b of this.bodies) {
      settle(b, dt, this.still);
      if (this.still) { b.x = b.hx; b.y = b.hy; } else {
        // lean into any gap a neighbour left
        let tx = b.hx + Math.sin(this.t * 0.5 + b.seed * 20) * b.r * 0.022, ty = b.hy + Math.cos(this.t * 0.43 + b.seed * 31) * b.r * 0.026;
        for (const o of this.bodies) if (o !== b) { const dx = o.hx - b.hx, dy = o.hy - b.hy, d = Math.hypot(dx, dy); if (d < b.r * 2.2) { const f = (1 - clamp(o.s)) * 0.17; tx += dx * f; ty += dy * f; } }
        b.vx += ((tx - b.x) * 60 - b.vx * 9) * dt; b.vy += ((ty - b.y) * 60 - b.vy * 9) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt;
      }
      move(b.el, b.x, b.y);
      b.el.style.opacity = clamp(b.s * 2.4 - 1.1).toFixed(2);
    }
  }
}
