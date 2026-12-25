// What I do. The six words arrive as a heap of heavy letters. She puts them in
// order. Pull one out and the whole thing comes down; she puts it back.

import { $, $$, BLUE, GREEN, NAVY, PINK, RED, YELLOW, calm, clamp, fitWord, scene, touch, trace } from './kit.js';

const M = 100; // pixels to a metre, for the physics
const INKS = [PINK, BLUE, RED, GREEN, YELLOW, NAVY];

export function initMess(T) {
  const root = $('#do'), stage = $('.stage', root), canvas = $('canvas', root), button = $('button', root), rows = $$('dl > div', root);
  const ctx = canvas.getContext('2d');
  let W, H, letters = [], world = null, mouse = null, state = 'wait', clock = 0, tidyAt = Infinity, spare = 0, P = null;

  // ------------------------------------------------------------------- letters
  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2), s0 = stage.getBoundingClientRect();
    canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    letters = rows.flatMap((row, r) => {
      const dt = $('dt', row), b = dt.getBoundingClientRect();
      return fitWord(T, dt.textContent.toUpperCase(), b.left - s0.left, b.top - s0.top, b.width, b.height, { gap: 0.05 }).map(l => {
        const hx = l.x + l.w / 2, hy = l.y + l.h / 2, path = new Path2D();
        trace(l.glyph, path, l.sx, l.sy, -l.w / 2 - l.glyph.x0 * l.sx, l.h / 2);
        return { c: l.c, r, w: l.w, h: l.h, hx, hy, path, hulls: hulls(l), x: hx, y: hy, a: 0, s: 1, vx: 0, vy: 0, va: 0, vs: 0, home: 1, tint: 0 };
      });
    });
  }

  // Collision shapes: the convex hull of the letter, except T and Y, which have waists.
  function hulls(l) {
    const { w, h } = l, x = w / 2, y = h / 2;
    if (l.c === 'T') { const t = h * 0.24, s = Math.min(w * 0.2, h * 0.2); return [[[-x, -y], [x, -y], [x, -y + t], [-x, -y + t]], [[-s, -y + t], [s, -y + t], [s, y], [-s, y]]]; }
    if (l.c === 'Y') { const s = Math.min(w * 0.2, h * 0.2); return [[[-x, -y], [x, -y], [s, h * 0.12], [-s, h * 0.12]], [[-s, h * 0.1], [s, h * 0.1], [s, y], [-s, y]]]; }
    const pts = [], g = l.glyph;
    const add = (px, py) => pts.push([px, py]);
    trace(g, { moveTo: add, lineTo: add, quadraticCurveTo(cx, cy, ex, ey) { const p = pts[pts.length - 1]; for (const t of [0.5, 1]) add((1 - t) ** 2 * p[0] + 2 * t * (1 - t) * cx + t * t * ex, (1 - t) ** 2 * p[1] + 2 * t * (1 - t) * cy + t * t * ey); }, closePath() {} }, l.sx, l.sy, -l.w / 2 - g.x0 * l.sx, l.h / 2);
    return [simplify(convex(pts), 8)];
  }

  // -------------------------------------------------------------------- physics
  async function engine() {
    if (P) return P;
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = new URL('./vendor/planck.min.js', import.meta.url);
      s.onload = ok; s.onerror = no;
      document.head.append(s);
    });
    return (P = window.planck);
  }
  function build(scale) {
    world = new P.World({ gravity: { x: 0, y: 26 } });
    const box = world.createBody(), wall = (x1, y1, x2, y2) => box.createFixture({ shape: new P.Edge({ x: x1 / M, y: y1 / M }, { x: x2 / M, y: y2 / M }), friction: 0.7 });
    wall(-20, H, W + 20, H); wall(0, -H * 3, 0, H); wall(W, H, W, -H * 3);
    for (const l of letters) {
      l.body = world.createBody({ type: 'dynamic', position: { x: l.x / M, y: l.y / M }, angle: l.a, linearDamping: 0.05, angularDamping: 0.4, bullet: false });
      for (const h of l.hulls) l.body.createFixture({ shape: new P.Polygon(h.map(([x, y]) => ({ x: (x * scale) / M, y: (y * scale) / M }))), density: 1, friction: 0.55, restitution: 0.16 });
      l.body.setUserData(l);
      l.s = scale; l.home = 0;
    }
  }

  function pour() { // the heap she inherits
    const big = W < 700 ? 1.1 : 1.28;
    const order = letters.map((_, i) => i).sort(() => Math.random() - 0.5);
    let x = 0, y = -H * 0.15;
    for (const i of order) {
      const l = letters[i], w = l.w * big + 14;
      if (x + w > W) { x = 0; y -= letters[0].h * big * 1.35; }
      l.x = clamp(x + w / 2 + Math.random() * 8, w / 2, W - w / 2); l.y = y - Math.random() * 40; l.a = (Math.random() - 0.5) * 1.6; l.tint = 1;
      x += w;
    }
    build(big);
    for (const l of letters) l.body.setAngularVelocity((Math.random() - 0.5) * 5);
    mess(3.1);
  }
  function mess(patience) {
    state = 'mess'; tidyAt = clock + patience;
    rows.forEach(r => r.classList.add('lost'));
    label('Fine. I’ll get it.');
  }
  function collapse(kick) {
    if (state !== 'tidy' || !P) return;
    build(1);
    for (const l of letters) { l.body.setLinearVelocity({ x: (Math.random() - 0.5) * 3, y: -Math.random() * 2 }); l.body.setAngularVelocity((Math.random() - 0.5) * 3); }
    if (kick) blast(kick.x, kick.y, 15);
    mess(2.8);
  }
  function blast(x, y, power) {
    for (const l of letters) {
      if (!l.body) continue;
      const dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy) + 60, f = power * Math.exp(-d / (W * 0.35));
      l.body.setAwake(true);
      const v = l.body.getLinearVelocity();
      l.body.setLinearVelocity({ x: v.x + (dx / d) * f, y: v.y + (dy / d) * f - f * 0.5 });
      l.body.setAngularVelocity(l.body.getAngularVelocity() + (Math.random() - 0.5) * f);
    }
  }
  function tidy() {
    state = 'tidying';
    let_go();
    letters.forEach((l, i) => { l.go = clock + i * 0.028; });
  }
  const label = t => { button.textContent = t; };

  // --------------------------------------------------------------------- pointer
  const spot = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = p => letters.findLast(l => {
    const c = Math.cos(-l.a), s = Math.sin(-l.a), dx = p.x - l.x, dy = p.y - l.y;
    return Math.abs(dx * c - dy * s) < (l.w * l.s) / 2 + 4 && Math.abs(dx * s + dy * c) < (l.h * l.s) / 2 + 4;
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.button || !P) return;
    const p = spot(e), l = hit(p);
    if (!l) return;
    if (state === 'tidy') collapse(touch.matches ? p : null);
    if (state !== 'mess' || !l.body) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('grab');
    const at = { x: p.x / M, y: p.y / M };
    mouse = world.createJoint(new P.MouseJoint({ maxForce: 900 * l.body.getMass(), frequencyHz: 6, dampingRatio: 0.8 }, world.createBody(), l.body, at));
    l.body.setAwake(true);
    tidyAt = Infinity;
  });
  canvas.addEventListener('pointermove', e => {
    const p = spot(e);
    if (mouse) mouse.setTarget({ x: p.x / M, y: p.y / M });
    else if (e.pointerType === 'mouse') canvas.style.cursor = hit(p) ? '' : 'default';
  });
  function let_go() {
    if (mouse && world) world.destroyJoint(mouse);
    mouse = null;
    canvas.classList.remove('grab');
  }
  const up = () => { if (mouse) { let_go(); tidyAt = clock + 2.6; } };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  button.addEventListener('click', () => {
    if (state === 'tidy') collapse({ x: W * (0.2 + Math.random() * 0.4), y: H * 0.75 });
    else if (state === 'mess') tidyAt = clock;
  });

  // ------------------------------------------------------------------------ loop
  function frame(dt, _, rect) {
    clock += dt;
    if (state === 'wait' && P && rect.top < innerHeight * 0.55) pour();
    if (state === 'mess') {
      spare = Math.min(spare + dt, 0.05);
      while (spare >= 1 / 90) { world.step(1 / 90, 8, 4); spare -= 1 / 90; }
      if (clock > tidyAt) tidy();
    }
    let out = 0, moving = state === 'mess';
    for (const l of letters) {
      if (l.body && !(state === 'tidying' && clock > l.go)) {
        const p = l.body.getPosition();
        l.x = p.x * M; l.y = p.y * M; l.a = l.body.getAngle();
        l.tint = Math.min(1, l.tint + dt * 5);
        out++;
        continue;
      }
      if (l.body) { // picked up: it flies home along a spring
        const v = l.body.getLinearVelocity();
        l.vx = v.x * M * 0.4; l.vy = v.y * M * 0.4 - H * 0.6; l.va = l.body.getAngularVelocity();
        l.a = Math.atan2(Math.sin(l.a), Math.cos(l.a));
        world.destroyBody(l.body); l.body = null; l.fly = 0;
      }
      if (l.home) continue;
      moving = true;
      l.fly += dt;
      const K = 60 + 320 * clamp(l.fly / 0.5), D = 2 * Math.sqrt(K) * 0.66;
      l.vx += ((l.hx - l.x) * K - l.vx * D) * dt; l.vy += ((l.hy - l.y) * K - l.vy * D) * dt;
      l.va += (-l.a * K - l.va * D) * dt; l.vs += ((1 - l.s) * K - l.vs * D) * dt;
      l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.va * dt; l.s += l.vs * dt;
      l.tint = Math.max(0, l.tint - dt * 2.2);
      if (l.fly > 0.75 && Math.abs(l.hx - l.x) + Math.abs(l.hy - l.y) < 0.6 && Math.abs(l.a) < 0.01 && !l.tint) Object.assign(l, { home: 1, x: l.hx, y: l.hy, a: 0, s: 1, vx: 0, vy: 0, va: 0, vs: 0 });
      else out++;
    }
    if (state === 'tidying') {
      rows.forEach((r, i) => { if (letters.every(l => l.r !== i || l.home || (l.fly > 0.45 && !l.body))) r.classList.remove('lost'); });
      if (!out) { state = 'tidy'; world = null; label('Make a mess'); }
    }
    if (moving || state === 'tidying' || !frame.still) { draw(); frame.still = !moving; }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (state === 'wait' && P) return; // about to fall in
    ctx.globalCompositeOperation = 'multiply';
    for (const l of letters) {
      ctx.save();
      ctx.translate(l.x, l.y); ctx.rotate(l.a); ctx.scale(l.s, l.s);
      ctx.fillStyle = l.tint > 0 ? mix(INKS[l.r], l.tint) : '#000';
      ctx.fill(l.path);
      ctx.restore();
    }
  }

  layout();
  root.classList.add('drawn');
  if (calm.matches) { state = 'tidy'; button.hidden = true; draw(); }
  else {
    rows.forEach(r => r.classList.add('lost'));
    new IntersectionObserver((e, io) => { if (e[0].isIntersecting) { io.disconnect(); engine().then(() => { frame.still = false; }).catch(() => { state = 'tidy'; rows.forEach(r => r.classList.remove('lost')); button.hidden = true; }); } }, { rootMargin: '150%' }).observe(root);
    scene(root, { frame });
  }
  return { relayout() { layout(); world = null; mouse = null; if (state !== 'wait') { state = 'tidy'; rows.forEach(r => r.classList.remove('lost')); label('Make a mess'); } frame.still = false; draw(); } };
}

// from an ink towards black
const cache = {};
function mix(hex, t) {
  const k = Math.round(t * 12), id = hex + k;
  return (cache[id] ||= `rgb(${[1, 3, 5].map(i => Math.round((parseInt(hex.slice(i, i + 2), 16) * k) / 12)).join()})`);
}

function convex(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half(pts.reverse())];
}
function simplify(h, max) { // drop the corners that matter least
  h = h.slice();
  while (h.length > max) {
    let best = 0, area = 1e9;
    h.forEach((p, i) => { const a = h[(i + h.length - 1) % h.length], b = h[(i + 1) % h.length], s = Math.abs((a[0] - p[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (a[1] - p[1])); if (s < area) { area = s; best = i; } });
    h.splice(best, 1);
  }
  return h;
}
