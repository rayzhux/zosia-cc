/**
 * gone.js — the page for addresses that lead nowhere. A bubble breaks as you arrive,
 * and what is left of it gathers into the next one.
 */

import { Film, calm } from './run.js';
import { Drops } from './layers.js';
import { Bubble, discOf } from './bubble.js';

const film = new Film(document.querySelector('#film')), ball = new Bubble(), o = document.querySelector('.o');
const drops = film.ok && new Drops(film.gl, 1900);
ball.still = calm;

if (film.ok) film.when(() => {
  document.documentElement.classList.add('on'); o.hidden = false;
  const { stage, sim, state: s } = film, p = { x: 9, y: 9, lx: 9, ly: 9 };
  let W, H, at, now = 0, due = calm ? 1e9 : 1.5;
  stage.layers = [drops.draw]; s.gain = 5; s.vig = 0.35;

  const layout = () => {
    [W, H] = film.fit();
    const A = W / H;
    at = A < 0.95 ? { x: 0, y: 0.17, r: Math.min(0.38 * A, 0.24) } : { x: A * 0.235, y: 0.01, r: 0.36 };
    const d = 2 * at.r * H;
    Object.assign(o.style, { width: `${d}px`, height: `${d}px`, transform: `translate(${(at.x + A / 2) * H - d / 2}px,${(0.5 - at.y) * H - d / 2}px)` });
  };
  layout(); addEventListener('resize', layout);
  Object.assign(ball, { x: at.x, y: at.y, r: at.r });
  addEventListener('pointermove', e => { p.x = (e.clientX - W / 2) / H; p.y = (H / 2 - e.clientY) / H; }, { passive: true });
  o.addEventListener('click', e => { const n = e.detail && ball.under((e.clientX - W / 2) / H, (H / 2 - e.clientY) / H); if (ball.phase === 'rest') ball.burst(...(n || [])); });

  const frame = dt => {
    now += dt;
    if (now > due) { due = 1e9; ball.burst(-0.3, 0.35); }
    ball.step(dt, at.x, at.y + (calm ? 0 : Math.sin(now * 0.8) * 0.008), at.r); ball.write(s);
    const vx = (p.x - p.lx) / Math.max(dt, 1e-3), vy = (p.y - p.ly) / Math.max(dt, 1e-3), sp = Math.hypot(vx, vy);
    if (dt && sp > 0.03 && p.lx < 8) { const n = ball.under(p.x, p.y); if (n) { const [u, v] = discOf(n), k = Math.min(1.1 / sp, 1.1) * 0.62; sim.poke(u, v, vx * k, vy * k, { r: 0.034, ripple: Math.min(0.35, sp * 0.1) }); } }
    p.lx = p.x; p.ly = p.y;
    film.air(dt);
    s.time = now; s.ballOn = ball.there ? 1 : 0;
    if (dt) sim.step(dt);
    stage.render(s);
  };
  if (calm) film.hold(frame, () => ball.busy); else film.run(frame);
  film.onlost(() => { document.documentElement.classList.remove('on'); o.hidden = true; });
});
