/**
 * run.js — the parts every page with a live film shares: starting it, sizing it,
 * keeping the air moving, and keeping it smooth.
 */

import { open, equip, whenCompiled } from './gl.js';
import { Pace, Rest } from './pace.js';
import { FilmSim } from './sim.js';
import { Stage, defaults } from './stage.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const coarse = matchMedia('(pointer: coarse)').matches;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => t * t * (3 - 2 * t);
export const span = (x, a, b) => clamp((x - a) / (b - a));
const MOST = 8.3e6;                             // pixels worth drawing: a 4K screen. Beyond that the film is enlarged a little, the words never
export const VOICE = '"Poltawski Nowy", "Noto Serif SC", "Songti SC", STSong, SimSun, Georgia, serif';

/** The page before this one may have found out already how sharp this device can draw. */
const remembered = () => { try { return clamp(+sessionStorage.getItem('zosia.pace') || 1, 0.42, 1); } catch { return 1; } };

export class Film {
  /** Check .ok before anything else: false means this browser cannot run it. */
  constructor(canvas) {
    this.canvas = canvas; this.gl = open(canvas); this.ok = !!this.gl;
    this.quality = remembered(); this.gust = 1.5; this.breeze = null; this.lost = () => {};
    if (this.ok) this.build();
  }

  build() {
    const gl = this.gl;
    this.sim = new FilmSim(gl, coarse ? { film: 448, flow: 128, wave: 192, iterations: 14 } : {});
    this.stage = new Stage(gl, this.sim, { shoreW: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), coarse ? 2048 : 4096), skyW: coarse ? 768 : 1024 });
    this.state = defaults();
    this.sim.seed = 8 + Math.random() * 3;
  }

  /** Call then() when the first frame can be drawn without holding up the page, or fail() if there will not be one. */
  when(then, fail = () => {}) {
    whenCompiled(this.gl, () => {
      // stir it before anyone sees it, so the first frame already has swirls
      const { gl, sim } = this, end = calm ? 90 : 40;
      let i = 0, best = Infinity;
      const stir = () => {
        const from = performance.now(), n = 10, watched = !document.hidden;
        for (const to = i + n; i < to; i++) {
          if (i > 8) sim.poke(0.28 + i * 0.011, 0.56 + 0.12 * Math.sin(i * 0.13), 0.7, 0.3 * Math.cos(i * 0.13), { r: 0.036 });
          sim.step(1 / 50);
        }
        const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const wait = () => {
          if (gl.isContextLost()) { this.over = true; fail(); return; }
          if (gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED) { setTimeout(wait, 2); return; }
          gl.deleteSync(done);
          if (watched && !document.hidden) best = Math.min(best, (performance.now() - from) / n);      // in a tab nobody has opened yet, time means nothing
          if (i < end) stir(); else { this.step = best; then(); }
        };
        wait();
      };
      stir();
    }, () => { this.over = true; fail(); });
  }

  /**
   * How sharp to begin. The stirring was timed, and the rest of a frame costs about four times as much for every
   * million pixels, so a slow graphics card can start small instead of stuttering through its first second.
   */
  guess() {
    const ms = this.step * (1 + 3.9 * (this.canvas.width * this.canvas.height) / 1e6);
    if (this.quality === 1 && ms > 26 && ms < Infinity) this.quality = clamp(Math.sqrt(15 / ms), 0.5, 1);
  }

  /** Fit the drawing buffer to the canvas. Returns [width, height] in CSS pixels. */
  fit() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * pr); this.canvas.height = Math.round(h * pr);
    this.sharpen();
    return [w, h];
  }

  sharpen() {
    const { width, height } = this.canvas;
    this.stage.resize(width, height, this.quality * Math.min(1, Math.sqrt(MOST / (width * height))));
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
    this.guess(); this.sharpen();
    const pace = new Pace(0.42, this.quality), rest = new Rest();
    let last = 0;
    const loop = t => {
      if (this.over) return;
      requestAnimationFrame(loop);
      if (this.away) { last = t; return; }
      const { gap } = rest, raw = (t - last) / 1000;
      if (raw <= 0 || raw * 1000 < gap) return;
      last = t;
      frame(Math.min(raw, 0.05));
      if (gap > 20 || !pace.tick(raw)) return;                               // slow on purpose says nothing about the graphics card
      if (pace.hopeless) { this.over = true; this.lost(); return; }
      this.quality = pace.scale; this.sharpen();
      try { sessionStorage.setItem('zosia.pace', this.quality.toFixed(3)); } catch { /* private window */ }
    };
    requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
  }

  /** Reduced motion: a still, redrawn only when something the person did changes it. */
  hold(frame, busy) {
    let asked = false;
    const paint = () => { asked = false; if (this.away) return; const live = busy(); frame(live ? 1 / 60 : 0); if (live) ask(); };
    const ask = () => { if (!asked) { asked = true; requestAnimationFrame(paint); } };
    for (const t of ['scroll', 'resize', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'input', 'click']) addEventListener(t, ask, { passive: true });
    ask();
    return ask;
  }

  /** The graphics driver can take the canvas away, or turn out to be far too slow. Either way the page goes back to its plain clothes. */
  onlost(lost, back) {
    this.lost = lost;
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.away = true; lost(); });
    this.canvas.addEventListener('webglcontextrestored', () => {
      if (!back || this.over || !equip(this.gl)) return;
      this.build(); this.when(() => { this.away = false; back(); }, lost);
    });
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
