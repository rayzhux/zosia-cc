/**
 * run.js — the parts every page with a live film shares: starting it, sizing it,
 * keeping the air moving, and keeping it smooth.
 */

import { open } from './gl.js';
import { FilmSim } from './sim.js';
import { Stage, defaults } from './stage.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const coarse = matchMedia('(pointer: coarse)').matches;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => t * t * (3 - 2 * t);
export const span = (x, a, b) => clamp((x - a) / (b - a));
export const VOICE = '"Poltawski Nowy", "Noto Serif SC", "Songti SC", STSong, SimSun, Georgia, serif';

export class Film {
  /** Check .ok before anything else: false means this browser cannot run it. */
  constructor(canvas) {
    this.canvas = canvas; this.gl = open(canvas); this.ok = !!this.gl;
    this.quality = 1; this.gust = 1.5; this.breeze = null; this.time = 0;
    if (this.ok) this.build();
  }

  build() {
    const gl = this.gl;
    this.sim = new FilmSim(gl, coarse ? { film: 448, flow: 128, wave: 192, iterations: 14 } : {});
    this.stage = new Stage(gl, this.sim, { shoreW: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), coarse ? 2048 : 4096), skyW: coarse ? 768 : 1024 });
    this.state = defaults();
    const sim = this.sim;
    sim.seed = 8 + Math.random() * 3; sim.reset();
    // stir it before anyone sees it, so the first frame already has swirls
    for (let i = 0; i < (calm ? 90 : 40); i++) {
      if (i > 8) sim.poke(0.28 + i * 0.011, 0.56 + 0.12 * Math.sin(i * 0.13), 0.7, 0.3 * Math.cos(i * 0.13), { r: 0.036 });
      sim.step(1 / 50);
    }
  }

  /** Fit the drawing buffer to the canvas. Returns [width, height] in CSS pixels. */
  fit() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * pr); this.canvas.height = Math.round(h * pr);
    this.stage.resize(this.canvas.width, this.canvas.height, this.quality);
    return [w, h];
  }

  /** The room is never quite still: every few seconds a draught crosses the film. */
  air(dt) {
    if ((this.gust -= dt) < 0 && !this.breeze) {
      const a = Math.random() * 6.28;
      this.breeze = { t: 0, a, x: 0.5 - Math.cos(a) * 0.30, y: 0.5 - Math.sin(a) * 0.30, b: Math.random() * 2.4 - 1.2, len: 0.7 + Math.random() * 0.6 };
      this.gust = 3.4 + Math.random() * 3;
    }
    const b = this.breeze;
    if (!b) return;
    b.t += dt; b.a += b.b * dt; b.x += Math.cos(b.a) * dt * 0.55; b.y += Math.sin(b.a) * dt * 0.55;
    this.sim.poke(b.x, b.y, Math.cos(b.a) * 0.55, Math.sin(b.a) * 0.55, { r: 0.040, ripple: 0.05 });
    if (b.t > b.len) this.breeze = null;
  }

  /** Call frame(dt) for every frame, trading sharpness for smoothness and never the other way round. */
  run(frame) {
    let last = 0, sum = 0, n = 0, tries = 0;
    const loop = t => {
      requestAnimationFrame(loop);
      const raw = (t - last) / 1000; last = t;
      if (raw <= 0) return;
      frame(Math.min(raw, 0.05));
      if (raw < 0.2) { sum += raw; n++; }
      if (n < 45) return;
      const ms = (sum / n) * 1000, was = this.quality; sum = n = 0;
      if (ms > 21 && was > 0.5) this.quality = Math.max(0.5, was * 0.82);
      else if (ms < 11 && was < 1 && tries < 3) this.quality = Math.min(1, was * 1.15);
      if (this.quality !== was) { tries++; this.stage.resize(this.canvas.width, this.canvas.height, this.quality); }
    };
    requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  }

  /** Reduced motion: a still, redrawn only when something the person did changes it. */
  hold(frame, busy) {
    let asked = false;
    const paint = () => { asked = false; const live = busy(); frame(live ? 1 / 60 : 0); if (live) ask(); };
    const ask = () => { if (!asked) { asked = true; requestAnimationFrame(paint); } };
    for (const t of ['scroll', 'resize', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'input', 'click']) addEventListener(t, ask, { passive: true });
    ask();
    return ask;
  }

  /** The graphics driver can take the canvas away. Give the page its plain clothes back until it returns. */
  onlost(lost, back) {
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost(); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.build(); back(); });
  }
}

/* ---------- words in a link ---------- */

export const wrap = t => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unwrap(h) {
  try {
    const raw = Uint8Array.from(atob(h.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(raw).replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  } catch { return ''; }
}
