// What I am: five words, each a slider, each doing what it says. They share one
// window, so turning one up squeezes the others.

import { $, $$, calm, clamp, lerp, scene, smooth } from './kit.js';

const CAP = 70, TOP = 15;   // capitals sit at 15–85 in a 100px line (see kit.css)
const HAN = 95;             // Chinese characters fill 0–95 of the same line
const TRUE = { sharp: 0.93, proactive: 0.86, opinionated: 1, bilingual: 0.5, servile: 0 };

export function initBands() {
  const root = $('#am'), stage = $('.stage', root), head = $('header', root);
  const bands = $$('.band', root).map(el => ({
    el, name: el.dataset.k, v: 0, to: 0, vel: 0, h: 0, hv: 0, grip: 0,
    fill: $('.fill', el), words: $$('.w', el), widths: [],
  }));
  let W, H, top, awake = false, t = 0;
  const queue = [], later = (s, fn) => (calm.matches ? fn() : queue.push([t + s, fn]));

  function layout() {
    W = stage.clientWidth; top = head.offsetHeight; H = stage.clientHeight - top;
    for (const b of bands) { b.stale = true; b.h = b.h || H / bands.length; }
  }
  const measure = b => { b.widths = b.words.map(w => w.offsetWidth || 1); b.stale = false; };
  const set = (w, x, y, sx, sy, more = '') => { w.style.transform = `translate(${x.toFixed(2)}px, ${(y - TOP * sy).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}) ${more}`; };

  function draw(b) {
    const { h, words } = b, v = clamp(b.v), pad = Math.max(6, W * 0.012), room = W - pad * 2, gap = Math.min(h * 0.12, 14), sy = (h - gap * 2) / CAP;
    b.fill.style.transform = `scaleX(${b.name === 'servile' ? clamp(b.v) * 0.9 : v})`;
    if (b.name === 'sharp') {
      // contrast axis: the thin strokes become blades, and the word is cut with one of them
      const c = Math.round(v * 85);
      if (c !== b.c) { b.el.style.setProperty('--ctrs', c); b.c = c; b.stale = true; }
      if (b.stale) measure(b);
      const sx = room / b.widths[0], slip = smooth((v - 0.35) / 0.6) * W * 0.017;
      set(words[0], pad - slip, gap, sx, sy);
      set(words[1], pad + slip, gap + slip * 0.25, sx, sy);
    } else if (b.name === 'proactive') {
      // leans in, and is already ahead of its own echoes
      if (b.stale) measure(b);
      const lean = v * 0.42 + b.vel * 0.05, run = v * W * 0.012 + b.vel * W * 0.02, slack = lean * CAP * sy;
      const sx = (room - slack - run * 3) / b.widths[0];
      words.forEach((w, i) => { w.style.transform = `translate(${pad + run * (3 - i)}px, ${gap}px) matrix(1,0,${-lean},1,${slack},0) scale(${sx}, ${sy}) translateY(${-TOP}px)`; });
    } else if (b.name === 'opinionated') {
      // from a whisper to the heaviest weight there is
      const wg = Math.round((100 + 800 * v) / 10) * 10;
      if (wg !== b.wg) { b.el.style.setProperty('--wg', wg); b.wg = wg; b.stale = true; }
      if (b.stale) measure(b);
      set(words[0], pad, gap, room / b.widths[0], sy);
    } else if (b.name === 'bilingual') {
      // the two scripts share the same space, in slats
      if (b.stale) measure(b);
      b.el.style.setProperty('--v', v.toFixed(3));
      set(words[0], pad, gap, room / b.widths[0], sy);
      words[1].style.transform = `translate(${pad}px, ${gap}px) scale(${room / b.widths[1]}, ${(h - gap * 2) / HAN})`;
    } else {
      // the harder you push, the bigger the NOT
      if (b.stale) measure(b);
      const a = clamp(b.v), not = lerp(0.27, 0.8, smooth(a)) * room, g = W * 0.034;
      set(words[0], pad, gap, not / b.widths[0], sy);
      set(words[1], pad + not + g, gap, (room - not - g) / b.widths[1], sy);
    }
  }

  function frame(dt, _, rect) {
    t += dt;
    for (let i = queue.length; i--;) if (queue[i][0] <= t) queue.splice(i, 1)[0][1]();
    if (!awake && rect.top < innerHeight * 0.45) wake();
    let sum = 0;
    const want = bands.map(b => {
      const loud = b.name === 'opinionated' ? 0.55 + 1.5 * clamp(b.v) : b.name === 'servile' ? 0.95 : 0.7 + 0.45 * clamp(b.v);
      const w = loud * (b.grip ? 1.35 : 1);
      sum += w;
      return w;
    });
    // left alone, she keeps switching language
    const two = bands[3];
    if (awake && !two.grip && t > (two.rest || 0)) two.to = 0.5 - 0.5 * clamp(1.7 * Math.cos((t - (two.rest || 0)) * 1.1), -1, 1);
    let y = top;
    bands.forEach((b, i) => {
      const k = b.name === 'servile' ? (b.grip ? 60 : 210) : b.grip ? 420 : 90, d = b.name === 'servile' ? 11 : b.grip ? 34 : 13;
      b.vel += ((b.to - b.v) * k - b.vel * d) * dt;
      b.v += b.vel * dt;
      b.hv += (((want[i] / sum) * H - b.h) * 130 - b.hv * 17) * dt;
      b.h += b.hv * dt;
    });
    const f = H / bands.reduce((s, b) => s + b.h, 0);
    for (const b of bands) {
      const h = b.h * f;
      b.el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      b.el.style.height = Math.ceil(h + 1) + 'px';
      const save = b.h; b.h = h; draw(b); b.h = save;
      y += h;
    }
  }

  function wake() {
    awake = true;
    bands.forEach((b, i) => later(0.1 + i * 0.16, () => {
      b.to = TRUE[b.name];
      if (b.name === 'servile') { b.to = 0.6; b.grip = 1; later(0.45, () => { b.to = 0; b.grip = 0; }); }
      say(b);
    }));
  }

  // ---------------------------------------------------------------- the controls
  const say = b => {
    const n = Math.round(b.to * 100);
    b.el.setAttribute('aria-valuenow', n);
    if (b.name === 'bilingual') b.el.setAttribute('aria-valuetext', n < 35 ? 'English' : n > 65 ? '中文' : 'both, 中英');
    if (b.name === 'servile') b.el.setAttribute('aria-valuetext', 'No.');
  };
  for (const b of bands) {
    const at = e => { b.to = clamp((e.clientX - stage.getBoundingClientRect().left) / W); if (b.name === 'servile') b.to = 0.15 + b.to * 0.85; else say(b); };
    b.el.addEventListener('pointerdown', e => { if (e.button) return; b.grip = 1; b.el.setPointerCapture(e.pointerId); at(e); });
    b.el.addEventListener('pointermove', e => { if (b.grip) at(e); });
    const drop = () => { b.grip = 0; b.rest = t + 5; if (b.name === 'servile') b.to = 0; };
    b.el.addEventListener('pointerup', drop);
    b.el.addEventListener('pointercancel', drop);
    b.el.addEventListener('keydown', e => {
      const step = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.2, PageDown: -0.2, Home: -1, End: 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      if (b.name === 'servile') { if (step > 0) { b.to = 0.6; b.grip = 1; later(0.3, drop); } }
      else { b.to = clamp(b.to + step); b.rest = t + 5; say(b); }
      if (calm.matches) still();
    });
  }

  layout();
  if (calm.matches) { root.style.height = 'auto'; still(); } else scene(root, { frame });
  function still() {
    let y = top, sum = 0;
    const want = bands.map(b => { if (!awake) b.to = TRUE[b.name]; b.v = b.name === 'servile' ? 0 : b.to; b.vel = 0; const w = b.name === 'opinionated' ? 0.55 + 1.5 * b.v : 1; sum += w; return w; });
    awake = true;
    bands.forEach((b, i) => { b.h = (want[i] / sum) * H; b.el.style.transform = `translateY(${y}px)`; b.el.style.height = b.h + 1 + 'px'; draw(b); say(b); y += b.h; });
  }
  return { relayout() { layout(); if (calm.matches) still(); } };
}
