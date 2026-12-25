// The ambiguity. Two readings are printed on top of each other, one in pink and
// one in blue. A sheet of colour hides its own ink and leaves the other, so each
// colour gives you a different sentence. The darken blend does all of the optics.

import { $, $$, calm, clamp, lerp, scene } from './kit.js';

const CAP = 70, TOP = 15; // capitals sit at 15–85 in a 100px line (see kit.css)

export function initGels() {
  const root = $('#soul'), gels = $$('.gel', root).map((el, i) => ({ el, i, x: 0, y: 0, vx: 0, vy: 0, own: null, held: false }));
  let W, H, R, lines, t = 0;

  function layout() {
    W = root.clientWidth; H = root.offsetHeight; R = gels[0].el.offsetWidth / 2;
    const top = root.getBoundingClientRect().top;
    lines = $$('.both', root).map(box => {
      const b = box.getBoundingClientRect(), sy = b.height / CAP;
      for (const w of $$('b', box)) w.style.transform = `translateY(${-TOP * sy}px) scale(${b.width / w.offsetWidth}, ${sy})`;
      return b.top - top + b.height / 2;
    });
  }
  // Scrolling alone carries each colour across its line, so nobody misses the trick.
  const rest = (g, p) => ({
    x: (g.i ? lerp(W * 0.95, W * 0.2, p) : lerp(W * 0.05, W * 0.8, p)) + Math.sin(t * 0.7 + g.i * 2) * W * 0.012,
    y: lines[g.i] + Math.cos(t * 0.9 + g.i) * H * 0.012,
  });
  const place = g => { g.el.style.transform = `translate3d(${(g.x - R).toFixed(1)}px, ${(g.y - R).toFixed(1)}px, 0)`; };

  function frame(dt, _, rect) {
    t += dt;
    const p = clamp(((innerHeight - rect.top) / (innerHeight + rect.height)) * 1.7 - 0.35);
    for (const g of gels) {
      const to = g.own || rest(g, p), k = g.held ? 320 : 40, d = g.held ? 32 : 9;
      g.vx += ((to.x - g.x) * k - g.vx * d) * dt; g.vy += ((to.y - g.y) * k - g.vy * d) * dt;
      g.x += g.vx * dt; g.y += g.vy * dt;
      place(g);
    }
  }

  for (const g of gels) {
    let dx = 0, dy = 0;
    const at = e => { const r = root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    g.el.addEventListener('pointerdown', e => {
      if (e.button) return;
      const p = at(e);
      dx = g.x - p.x; dy = g.y - p.y;
      g.held = true; g.own = { x: g.x, y: g.y };
      g.el.setPointerCapture(e.pointerId);
    });
    g.el.addEventListener('pointermove', e => {
      if (!g.held) return;
      const p = at(e);
      g.own = { x: clamp(p.x + dx, 0, W), y: clamp(p.y + dy, 0, H) };
      if (calm.matches) { Object.assign(g, g.own); place(g); }
    });
    const drop = () => { g.held = false; };
    g.el.addEventListener('pointerup', drop);
    g.el.addEventListener('pointercancel', drop);
  }

  function reset() {
    layout();
    for (const g of gels) { g.own = null; Object.assign(g, rest(g, calm.matches ? 0.45 : 0)); place(g); }
  }
  reset();
  if (!calm.matches) scene(root, { frame });
  return { relayout: reset };
}
