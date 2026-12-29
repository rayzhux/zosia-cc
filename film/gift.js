/**
 * gift.js — what someone sees when you send them a bubble.
 *
 * It comes in off the sea, close enough to touch. The words are in the link (after the #,
 * the part browsers never send to a server) and only come out when the film breaks.
 */

import { Film, calm, clamp, mix, ease, unwrap, VOICE } from './run.js';
import { drawNote, pieces } from './wordmark.js';
import { Drops, Crowd } from './layers.js';
import { Bubble, discOf } from './bubble.js';
import { Voice } from './sound.js';

const $ = s => document.querySelector(s), root = document.documentElement;
let note = unwrap(location.hash.slice(1));
if (!note) try { note = sessionStorage.getItem('zosia.note') || ''; } catch { /* private window */ }

const words = $('#words'), pop = $('#pop'), hint = $('#hint'), next = $('#next');
if (!note) { hint.textContent = 'This one is empty. You could fill it and send it on.'; $('#next .main').textContent = 'Put words in one'; }

let read = false;
function reveal(byKey) {
  if (read) return;
  read = true;
  pop.hidden = true; next.hidden = false; root.classList.add('read');
  const wide = note.replace(/[\u2e80-\ud7ff\uf900-\ufaff\uff00-\uff60]/g, '  ').length, all = pieces(note || 'Nothing in it but sky.');      // a Chinese letter is as wide as two
  words.classList.toggle('long', wide > 64); words.classList.toggle('longer', wide > 130);
  words.replaceChildren(...all.flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w.trim(); s.style.setProperty('--i', i * Math.min(1, 34 / all.length)); return w[0] === ' ' ? [' ', s] : s; }));
  if (byKey) next.querySelector('a').focus({ preventScroll: true });
}

const film = new Film($('#film')), sound = new Voice(), ball = new Bubble();
const drops = film.ok && new Drops(film.gl, 1900), crowd = film.ok && new Crowd(film.gl);
ball.still = calm;

const plain = () => { root.classList.remove('on'); root.classList.add('still'); reveal(); root.classList.remove('read'); hint.hidden = true; };
if (!film.ok) plain(); else film.when(() => {
  let W, H, A, now = 0, tiny = [];
  const { stage, sim, state: s } = film;
  stage.layers = [crowd.draw, drops.draw];
  stage.sharpen();
  Object.assign(s, { split: 2, day: 0.5, yaw: Math.PI, bright: 0.32, gain: 6, glow: 0.03, vig: 0.1, close: true, noteOn: 1, wordOn: 1, drawn: 1.1, wordInk: [0.016, 0.018, 0.034] });
  s.wordB = [9, 9, 1, 1];
  const write = () => stage.setWord(drawNote(note || ' ', VOICE));
  write(); document.fonts.load(`500 100px ${VOICE}`).then(write).catch(() => {});

  let t = { x: 0, y: 0, r: 0.31 };                                         // where it comes to rest
  const layout = () => {
    [W, H] = film.fit(); A = W / H;
    const under = 0.5 - (hint.offsetTop + hint.offsetHeight + 16) / H;       // clear of the words above, however short the window
    t = { x: 0, r: A < 0.95 ? Math.min(0.40 * A, 0.24) : Math.min(0.31, (under + 0.465) / 2) };
    t.y = Math.min(A < 0.95 ? -0.045 : -0.075, under - t.r);
    const d = 2 * t.r * H;
    Object.assign(pop.style, { width: `${d}px`, height: `${d}px`, transform: `translate(${W / 2 - d / 2 + t.x * H}px,${(0.5 - t.y) * H - d / 2}px)` });
    s.horizon = A < 0.95 ? -0.16 : -0.13; s.wide = 1.05;
  };
  root.classList.add('on'); pop.hidden = false; $('#sound').hidden = false;
  layout(); addEventListener('resize', layout);
  $('#sound').addEventListener('click', async e => { const on = !sound.on; e.currentTarget.setAttribute('aria-pressed', on); await sound.set(on); });

  const p = { x: 9, y: 9, lx: 9, ly: 9 };
  addEventListener('pointermove', e => { p.x = (e.clientX - W / 2) / H; p.y = (H / 2 - e.clientY) / H; }, { passive: true });
  pop.addEventListener('click', e => {
    const n = e.detail ? ball.under((e.clientX - W / 2) / H, (H / 2 - e.clientY) / H) : null;
    ball.burst(n ? n[0] : -0.3, n ? n[1] : 0.35);
    pop.hidden = true;
    setTimeout(reveal, calm ? 0 : 420, !e.detail);
  });
  ball.onburst = cm => { sound.pop(cm + 4); tiny = Array.from({ length: 26 }, () => ({ a: Math.random() * 6.28, v: 0.10 + Math.random() * 0.5, r: 0.004 + 0.016 * Math.random() ** 3, u: 0.12 + Math.random() * 0.5, s: Math.random() })); };

  const frame = dt => {
    now += dt;
    const come = calm ? 1 : ease(clamp((now - 0.3) / 3.2)), far = 1 - come;
    if (ball.phase === 'gone') ball.t = 0;                                  // once is enough
    ball.step(dt, t.x + Math.sin(now * 0.5) * 0.016 + far * 0.10, mix(t.y + Math.sin(now * 0.8) * 0.010, s.horizon + 0.05, far), mix(t.r, 0.012, far ** 0.55), 14);
    ball.write(s);
    const vx = (p.x - p.lx) / Math.max(dt, 1e-3), vy = (p.y - p.ly) / Math.max(dt, 1e-3), sp = Math.hypot(vx, vy);
    if (dt && sp > 0.03 && p.lx < 8) { const n = ball.under(p.x, p.y); if (n) { const [u, v] = discOf(n), k = Math.min(1.1 / sp, 1.1) * 0.62; sim.poke(u, v, vx * k, vy * k, { r: 0.034, ripple: Math.min(0.35, sp * 0.1) }); } }
    p.lx = p.x; p.ly = p.y;
    film.air(dt);
    // what is left of it carries on out to sea
    crowd.begin();
    const b = ball.drops;
    for (const o of tiny) { const q = (o.t = (o.t || 0) + dt), d = ball.r * (0.9 + o.v * (1 - Math.exp(-q * 1.6)) * 1.7); crowd.add(t.x + Math.cos(o.a) * d + Math.sin(q * 0.9 + o.s * 9) * 0.02, t.y + Math.sin(o.a) * d + q * 0.035 * (1 + o.s), o.r, o.s, o.u, clamp(q * 4)); }
    if (b) b.gather = 0;
    s.time = now; s.ballOn = ball.there ? 1 : 0; s.thin = 0.95;
    s.hum[0] = 0; s.noteBlur = 4.4;
    const h = ball.r * 0.84;
    s.wordA = [ball.x - h, ball.y - h, 2 * h, 2 * h]; s.wordOn = ball.phase === 'burst' || !ball.there ? 0 : 1;
    s.ships.set([-0.05, 0.030, 0, 1, 0.115, 0.022, 1, -1, 0.26, 0.016, 2, -1]);
    sound.mix({ sea: 1 });
    if (dt) sim.step(dt);
    stage.render(s);
  };
  if (calm) film.hold(frame, () => ball.busy && ball.phase !== 'gone'); else film.run(frame);
  film.onlost(plain);
}, plain);
