/**
 * more.js — what comes after the last line of an explainer: its neighbours, as foam.
 *
 * Loaded only when a reader is nearly at the end. The list comes from the gallery page
 * itself, so there is no second index to keep up to date. Nothing here touches the page
 * above it; it is one more block after </body>, in its own shadow root.
 */

import { open, whenCompiled } from './gl.js';
import { FilmSim } from './sim.js';
import { Stage, defaults } from './stage.js';
import { Foam } from './foam.js';
import { pack, heart } from './raft.js';
import { Pace, Rest } from './pace.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slugOf = href => href.replace(/[?#].*$/, '').replace(/\/(index\.html)?$/, '').split('/').pop();

async function neighbours(gallery) {
  const doc = new DOMParser().parseFromString(await (await fetch(gallery)).text(), 'text/html');
  const all = [...doc.querySelectorAll('#foam li')].map(li => ({
    href: new URL(li.querySelector('a').getAttribute('href'), new URL(gallery, location.href)).href, title: li.querySelector('b').textContent,
    cat: li.dataset.cat, made: li.dataset.created, label: li.querySelector('em')?.textContent || li.dataset.cat,
  }));
  const me = all.find(p => slugOf(p.href) === slugOf(location.pathname));
  if (!me) return null;
  const far = p => Math.abs(Date.parse(p.made) - Date.parse(me.made)) + (p.cat === me.cat ? 0 : 4e12);
  const list = all.filter(p => p !== me).sort((a, b) => far(a) - far(b)).slice(0, innerWidth < 700 ? 4 : 6);
  return { list, me, same: list.every(p => p.cat === me.cat) };
}

export async function more({ gallery, light }) {
  const found = await neighbours(gallery);
  if (!found?.list.length) return;
  const type = new URL('type/', import.meta.url).href;
  for (const [family, file] of [['Poltawski Nowy', 'poltawski'], ['Jost', 'jost']]) {
    const f = new FontFace(family, `url(${type}${file}.woff2)`, { weight: '300 700' });
    document.fonts.add(f); f.load().catch(() => {});
  }
  const host = document.createElement('zosia-more'), root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
:host{all:initial;display:block;position:relative;clear:both;width:100%;overflow:clip;background:var(--g);color:var(--k);font:400 17px/1.4 Jost,system-ui,sans-serif;--g:#05060c;--k:#f4f1ea;--d:#aeb0c0}
:host(.light){--g:#eef0f6;--k:#14161f;--d:#555a6e}
:host::before{content:"";position:absolute;inset:0 0 auto;height:2px;background:linear-gradient(90deg,#ff9bd2,#ffd76b,#8ff0d0,#8cc4ff,#c69bff,#ff9bd2)}
*{box-sizing:border-box;margin:0}
header{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 30px;padding:52px clamp(18px,4vw,64px) 0}
h2{font:500 clamp(30px,3.6vw,54px)/1.06 "Poltawski Nowy",Georgia,serif;letter-spacing:-.02em}
header a{color:inherit;min-height:44px;display:inline-flex;align-items:center;text-underline-offset:.22em}
ul{position:relative;list-style:none;padding:0;margin-top:10px}
canvas{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
li{position:absolute;left:0;top:0;text-align:center}
li a{color:inherit;text-decoration:none;display:block}
li a::after{content:"";position:absolute;left:50%;top:50%;width:var(--hit);height:var(--hit);transform:translate(-50%,-50%);border-radius:50%}
a:focus-visible{outline:2px solid var(--k);outline-offset:4px;border-radius:8px}
li a:focus-visible{outline:none}li a:focus-visible::after{outline:2px solid var(--k);outline-offset:-8px}
b{display:block;font:500 1em/1.13 "Poltawski Nowy",Georgia,serif;text-wrap:balance;overflow-wrap:anywhere}
time{display:block;margin-top:5px;font-size:max(13px,.68em);color:var(--d)}
:host(:not(.light)) li{text-shadow:0 0 10px rgba(5,6,12,.85),0 0 3px rgba(5,6,12,.7)}
.plain ul{padding:16px clamp(18px,4vw,64px) 70px}.plain li{position:static;text-align:left;border-top:1px solid color-mix(in srgb,var(--k) 25%,transparent)}.plain li a{padding:16px 0;font-size:21px;position:relative}
@media print{:host{display:none}}
</style><div><header><h2></h2><a></a></header><ul></ul></div>`;
  const dark = matchMedia('(prefers-color-scheme: dark)'), tint = () => host.classList.toggle('light', light());
  tint(); dark.addEventListener('change', () => setTimeout(tint, 400));    // the page may fade from one to the other
  root.querySelector('h2').textContent = found.same ? `More in ${found.me.label}` : 'Pages nearby';
  Object.assign(root.querySelector('header a'), { href: gallery, textContent: 'All pages' });
  const ul = root.querySelector('ul'), day = 864e5;
  const cells = found.list.map((p, i) => {
    const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), t = document.createElement('time');
    a.href = p.href; b.textContent = p.title; t.dateTime = p.made;
    t.textContent = new Date(`${p.made}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    a.append(b, t); li.append(a); ul.append(li);
    return { li, a, n: p.title.length, x: 0, y: 0, r: 0, tr: 0, v: 0, seed: (i * 0.618 + 0.27) % 1, um: 0.085 + 0.635 * Math.exp(-Math.max(0, Date.now() - Date.parse(p.made)) / day / 140), heat: 0, hot: 0, swell: 1, wait: i * 0.10 };
  });
  document.documentElement.append(host);

  const canvas = document.createElement('canvas'), gl = open(canvas, { alpha: true, premultipliedAlpha: true });
  if (!gl) { root.querySelector('div').className = 'plain'; return; }
  canvas.setAttribute('aria-hidden', 'true'); ul.prepend(canvas);
  const sim = new FilmSim(gl, { film: 320, flow: 96, wave: 32, iterations: 10 });
  sim.seed = 11;
  const stir = () => { for (let i = 0; i < 60; i++) { sim.poke(0.28 + i * 0.007, 0.56 + 0.12 * Math.sin(i * 0.13), 0.7, 0.3 * Math.cos(i * 0.13), { r: 0.04 }); sim.step(1 / 50); } };
  const stage = new Stage(gl, sim, { skyW: 512, shoreW: 2048, scene: false }), foam = new Foam(gl, stage, 16), s = defaults();
  s.ships.set([-0.16, 0.10, 0, 1, 0.14, 0.055, 1, -1, 0.3, 0.035, 2, -1]);
  const pace = new Pace(0.5), rest = new Rest();
  let W = 0, H = 0, dpr = 1, narrow = false, now = 0, last = 0, tick = 0, seen = false, going = false;

  function layout() {
    W = ul.clientWidth; narrow = W < 700; dpr = Math.min(devicePixelRatio || 1, 2) * pace.scale;
    const base = cells.map(c => Math.max(narrow ? 74 : 104, Math.sqrt((c.n * (narrow ? 6.6 : 8.2) * (narrow ? 17 : 21) + 2500) / 0.8)));
    const pad = narrow ? 17 : 12;
    let best;
    for (const k of [1.7, 1.5, 1.3, 1.15, 1]) { best = pack(base.map(r => ({ r: r * k })), W - pad * 2, { center: true }); if (best.height < Math.max(380, innerHeight * 0.62) && base.every(r => r * k * 2 < W * (narrow ? 0.7 : 0.34))) break; }
    const at = best.spots.map(q => ({ x: q.x + pad, y: q.y, r: q.r * 1.2 })), lift = 14 - Math.min(...at.map(c => c.y - c.r));
    H = 0;
    at.forEach((q, i) => { q.y += lift; H = Math.max(H, q.y + q.r + 34); Object.assign(cells[i], { x: q.x, y: q.y, tr: q.r }); });
    at.forEach((q, i) => {
      const h = heart(at, i, 7, 0, W), c = cells[i]; c.room = Math.max(40, h.room);
      c.li.style.cssText = `width:${(c.room * 1.72).toFixed(0)}px;font-size:${clamp(c.room * 0.205, 15, narrow ? 24 : 30).toFixed(1)}px;--hit:${(c.room * 1.94).toFixed(0)}px`;
    });
    H = Math.ceil(H + (narrow ? 44 : 0));                               // leave the corner to the other bubble
    ul.style.height = `${H}px`;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }

  function paint(dt) {
    now += dt;
    for (const c of cells) {
      c.heat += (c.hot - c.heat) * (1 - Math.exp(-dt * 10));
      if (calm) c.r = c.tr; else if ((c.wait -= dt) < 0) { c.v += ((c.tr * c.swell - c.r) * 95 - c.v * 11) * dt; c.r = Math.max(0.5, c.r + c.v * dt); }
    }
    const list = cells.filter(c => c.r > 1);
    list.forEach((c, i) => {
      const h = heart(list, i, 7, 0, W);
      c.li.style.transform = `translate(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px) translate(-50%,-50%) scale(${clamp(h.room / c.room, 0.2, 1.12).toFixed(3)})`;
      c.li.style.opacity = clamp((c.r / c.tr) * 2.4 - 1.3).toFixed(2);
    });
    foam.load(list);
    const lit = host.classList.contains('light');
    s.time = now; s.day = lit ? 1.1 : 0.62; stage.bakeSky(now, s.day);
    foam.draw(s, { w: W, h: H, scale: dpr, light: lit, soft: narrow ? 6.5 : 8.5, menis: narrow ? 30 : 42, paper: lit ? [0.855, 0.871, 0.922] : [0.0015, 0.0018, 0.0037], origin: 0 });
  }
  function frame(t) {
    if (!seen || document.hidden) { going = false; return; }
    requestAnimationFrame(frame);
    const raw = (t - last) / 1000, dt = Math.min(0.05, raw), gap = rest.idle > 10 ? 30 : rest.gap;
    if (raw <= 0 || raw * 1000 < gap) return;
    last = t;
    if (++tick % 60 === 0) tint();                                     // some pages have a switch of their own
    if (gap < 20 && pace.tick(raw)) { if (pace.hopeless) { plain(); return; } layout(); }
    if (Math.random() < dt * 1.6) { const a = Math.random() * 6.28; sim.poke(0.5 + Math.cos(a) * 0.2, 0.5 + Math.sin(a) * 0.2, -Math.sin(a) * 0.7, Math.cos(a) * 0.7, { r: 0.07 }); }
    sim.step(dt); paint(dt);
  }
  const plain = () => { seen = false; canvas.remove(); ul.removeAttribute('style'); for (const c of cells) c.li.removeAttribute('style'); root.querySelector('div').className = 'plain'; };
  canvas.addEventListener('webglcontextlost', plain);
  const go = () => { if (going || !seen || document.hidden) return; if (calm) { paint(0.001); return; } going = true; last = performance.now(); requestAnimationFrame(frame); };
  for (const c of cells) {
    const on = v => { c.hot = v; c.swell = v && !calm ? 1.10 : 1; };
    c.a.addEventListener('pointerenter', () => on(1)); c.a.addEventListener('pointerleave', () => on(0));
    c.a.addEventListener('focus', () => on(1)); c.a.addEventListener('blur', () => on(0));
  }
  layout();
  document.fonts.ready.then(() => { layout(); if (calm && seen) paint(0.001); });
  addEventListener('resize', () => { if (ul.clientWidth !== W) { layout(); if (calm) paint(0.001); } });
  document.addEventListener('visibilitychange', go);
  if (calm) dark.addEventListener('change', () => setTimeout(go, 420));
  whenCompiled(gl, () => {
    stir();
    new IntersectionObserver(e => { seen = canvas.isConnected && e.at(-1).isIntersecting; tint(); go(); }, { rootMargin: '80px' }).observe(host);
  }, plain);
}
