/** The homepage. Scroll position goes in, a film comes out, and the words keep time with it. */

import { Stage, guessTier } from './stage.js';
import { Film } from './film.js';
import { Governor } from './governor.js';
import { clamp, smooth, damp } from './math.js';

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ask = new URLSearchParams(location.search); // ?film=still or ?film=force, for testing

/* ------------------------------------------------- scroll, as film time */

const scenes = $$('main section').map((el) => ({ el, from: +el.dataset.from, to: +el.dataset.to }));
const END = scenes.at(-1).to;
let length = 1;

function measure() {
  const plain = root.classList.contains('still');
  scenes.forEach((s, i) => {
    s.top = s.el.offsetTop;
    s.run = i < scenes.length - 1 ? scenes[i + 1].el.offsetTop - s.top : s.el.offsetHeight - (plain ? 0 : innerHeight);
  });
  length = Math.max(1, root.scrollHeight - innerHeight);
  $$('.horizon li').forEach((li) => li.style.setProperty('--at', clamp(pageY(+li.dataset.p) / length)));
}
function filmTime(y) {
  let s = scenes[0];
  for (const q of scenes) if (q.top <= y + 0.5) s = q;
  return clamp(s.from + ((y - s.top) / Math.max(1, s.run)) * (s.to - s.from), 0, END);
}
function pageY(p) {
  const s = scenes.find((q) => p < q.to) || scenes.at(-1);
  return s.top + ((p - s.from) / (s.to - s.from)) * s.run;
}

/* ------------------------------------------------------------- the words */

/** Wrap each word, keeping the markup around it and the spaces between. */
function split(el) {
  const words = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), texts = [];
  while (walk.nextNode()) texts.push(walk.currentNode);
  for (const node of texts) {
    const bits = document.createDocumentFragment();
    for (const part of node.data.split(/(\s+)/)) {
      if (!part.trim()) { bits.append(part); continue; }
      const w = document.createElement('span');
      w.className = 'w';
      w.textContent = part;
      words.push({ el: w, was: -1 });
      bits.append(w);
    }
    node.replaceWith(bits);
  }
  return words;
}

let cues = [];
function readCues() {
  cues = $$('[data-in]').map((el) => ({
    el, in: +el.dataset.in, out: +(el.dataset.out || 1e6), was: -1,
    words: 'words' in el.dataset ? split(el) : null,
  }));
}
const put = (o, a, rise) => {
  if (Math.abs(a - o.was) < 0.004 && a !== 0 && a !== 1) return;
  if (a === o.was) return;
  o.was = a;
  o.el.style.opacity = a.toFixed(3);
  if (rise !== undefined) o.el.style.transform = rise > 0.001 ? `translateY(${(rise * 0.42).toFixed(3)}em)` : '';
};
function speak(p) {
  for (const c of cues) {
    const near = p > c.in - 0.2 && p < c.out + 0.2;
    if (!near && c.gone) continue;
    const leave = 1 - smooth(c.out - 0.15, c.out, p);
    if (c.words) {
      const step = Math.min(0.05, 0.5 / c.words.length), veil = (smooth(c.in, c.in + 0.35, p) * leave).toFixed(2);
      if (veil !== c.veil) c.el.style.setProperty('--veil', c.veil = veil);
      c.words.forEach((w, i) => { const a = smooth(c.in + i * step, c.in + i * step + 0.15, p); put(w, a * leave, 1 - a); });
    } else put(c, smooth(c.in, c.in + 0.18, p) * leave);
    c.el.classList.toggle('off', leave < 0.5 || p < c.in);
    c.gone = !near;
  }
}

/* --------------------------------------------------- going somewhere else */

const film = { p: 0, time: 0, dip: 1, dipTo: 1, look: [0, 0], lookTo: [0, 0] };
let live = false;

function go(p) {
  const y = pageY(p);
  if (!live) { scrollTo({ top: y }); return; }
  if (Math.abs(p - film.p) < 1.6) { scrollTo({ top: y, behavior: 'smooth' }); return; }
  // Far away: a blink instead of a blur.
  film.dipTo = 0;
  setTimeout(() => { scrollTo({ top: y, behavior: 'instant' }); film.p = filmTime(y); film.dipTo = 1; }, 420);
}
const timeOf = (el) => { const c = el.closest('[data-in]') || el.querySelector('[data-in]'); return Math.max(0, (c ? +c.dataset.in : +el.dataset.from) + 0.55); };

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.metaKey || e.ctrlKey) return;
  const li = a.closest('[data-p]'), to = $(a.hash === '#top' ? 'main section' : a.hash);
  e.preventDefault();
  if (root.classList.contains('still')) { (li ? scenes.find((s) => +li.dataset.p < s.to) || scenes.at(-1) : { el: to }).el.scrollIntoView(); return; }
  go(li ? +li.dataset.p : a.hash === '#top' ? 0 : timeOf(to));
  if (!li) { to.tabIndex = -1; to.focus({ preventScroll: true }); }
});
// Tabbing to a link in a scene that is not on screen should bring the scene.
document.addEventListener('focusin', (e) => {
  const c = live && e.target.closest('main [data-in]');
  if (c && c.classList.contains('off') && e.target.matches('a, button')) go(timeOf(e.target));
});

/* ----------------------------------------------------------- the pictures */

/** The same scenes as photographs. */
function photographs() {
  $('#still').media = 'all';
  root.classList.add('still');
  root.classList.remove('live');
  live = false;
  const tall = matchMedia('(max-aspect-ratio: 4/5)'), base = $('#poster img').src.replace(/[^/]+$/, '');
  let front = $('#poster img');
  front.src = front.currentSrc || front.src;
  $('#poster').replaceWith(front);
  const back = front.cloneNode();
  back.style.opacity = 0;
  front.after(back);
  let two = back, now = front.src;
  const show = (name) => {
    const src = `${base}${name}${tall.matches ? '-tall' : ''}.webp`;
    if (src === now) return;
    now = src;
    two.onload = () => { two.style.opacity = 1; front.style.opacity = 0; [front, two] = [two, front]; };
    two.src = src;
  };
  // The photograph belongs to whichever scene holds the middle of the window.
  const turn = () => {
    let s = scenes[0];
    for (const q of scenes) if (q.el.offsetTop <= scrollY + innerHeight / 2) s = q;
    show(s.el.dataset.still);
    root.classList.toggle('under-way', scrollY > innerHeight * 0.6);
  };
  measure();
  turn();
  addEventListener('scroll', turn, { passive: true });
  addEventListener('resize', () => { measure(); turn(); });
}

/* --------------------------------------------------------------- the film */

async function roll() {
  const canvas = $('#film'), force = ask.get('film') === 'force';
  const stage = new Stage(canvas, { force, tier: ask.get('tier') || guessTier() });
  if (!stage.supported) return photographs();
  root.classList.add('sailing');
  readCues();
  measure();
  film.p = filmTime(scrollY);
  speak(film.p);

  const reel = new Film(stage, { fleet: +document.body.dataset.pages || 79 });
  let long = 0, names = null;
  const size = () => {
    stage.resize(canvas.clientWidth, canvas.clientHeight, Math.min(devicePixelRatio || 1, 2));
    measure();
    lockup(stage, reel);
    // Turning a phone changes how long the page is. Stay in the same scene.
    if (live && root.scrollHeight !== long) scrollTo({ top: pageY(film.p), behavior: 'instant' });
    long = root.scrollHeight;
    names = null;
  };
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  await stage.ready();
  await reel.build(breathe);
  if (film.p > 3) await reel.buildRest(breathe);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); photographs(); });

  const governor = new Governor(stage, { onGiveUp: force ? () => {} : photographs });
  const jobs = $$('#jobs > div'), traits = $$('#traits li'), glyph = $('.horizon');
  const tall = matchMedia('(max-width: 820px) and (max-aspect-ratio: 1/1), (max-aspect-ratio: 4/5)');
  let last = performance.now(), sailed = -1, stirred = last;

  const draw = (now) => {
    if (!root.classList.contains('sailing') || root.classList.contains('still')) return;
    requestAnimationFrame(draw);
    if (document.hidden) { last = now; return; }
    // Nobody has touched anything for a while: half the frames will do.
    if (now - stirred > 45000 && now - last < 30) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    film.time += dt;
    const target = filmTime(scrollY);
    film.p += (target - film.p) * damp(5.5, dt);
    if (Math.abs(target - film.p) < 0.0004) film.p = target;
    film.dip += (film.dipTo - film.dip) * damp(9, dt);
    for (const i of [0, 1]) film.look[i] += (film.lookTo[i] - film.look[i]) * damp(2.4, dt);

    const v = reel.frame(film.p, film.time + 11, dt, film);
    v.fade = clamp(film.dip * 1.02);
    stage.render(v, film.time + 11, dt);
    governor.tick(dt);

    speak(film.p);
    reel.sound?.update(film.p, v, film.time);
    if (film.p > 12.7 && film.p < 14.6 && !tall.matches) {
      names ??= { edge: $('.am h2').offsetLeft, wide: traits.map((li) => li.offsetWidth) };
      const at = reel.lines.map((l) => stage.project(l.to) || [0, 0]);
      const x = abreast(at.map((q) => q[0] * canvas.clientWidth), names.wide, names.edge, canvas.clientWidth - names.edge);
      traits.forEach((li, i) => { li.style.transform = `translate(${(x[i] - names.wide[i] / 2).toFixed(1)}px, ${(at[i][1] * canvas.clientHeight + 14).toFixed(1)}px)`; });
    }
    if (film.p > 14.4 && film.p < 18.6) jobs.forEach((j, i) => j.classList.toggle('lit', i === reel.job));
    const at = clamp(pageY(film.p) / length);
    if (Math.abs(at - sailed) > 0.0002) { sailed = at; glyph.style.setProperty('--p', at.toFixed(4)); }
    root.classList.toggle('under-way', film.p > 1.2);
  };

  size();
  addEventListener('resize', size);
  addEventListener('scroll', () => { stirred = performance.now(); }, { passive: true });
  addEventListener('pointermove', (e) => { stirred = performance.now(); if (e.pointerType === 'mouse') film.lookTo = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1]; }, { passive: true });

  // One frame in the dark to warm the driver, then raise the curtain.
  stage.render(reel.frame(film.p, 11, 0, film), 11, 0, { still: true });
  requestAnimationFrame((now) => { last = now; draw(now); live = true; root.classList.add('live'); });
  if (location.hash && $(location.hash)) { const p = timeOf($(location.hash)); film.p = p; scrollTo({ top: pageY(p), behavior: 'instant' }); }
  if (!reel.complete) await reel.buildRest(() => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 200 }) : setTimeout(r, 30))));

  const button = $('#sound');
  button.hidden = false;
  button.addEventListener('click', async () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', on);
    button.firstElementChild.textContent = on ? 'Sound on' : 'Sound off';
    if (!reel.sound) { const { Sound } = await import('./sound.js'); reel.sound = new Sound(); }
    reel.sound.play(on);
  });
  window.voyage = { stage, reel, film, go };
}

/** Keep a row of names near where they want to be, in order, on the page and off each other. */
function abreast(x, wide, from, to, gap = 22) {
  for (let i = 0, edge = from; i < x.length; i++) { x[i] = Math.max(x[i], edge + wide[i] / 2); edge = x[i] + wide[i] / 2 + gap; }
  for (let i = x.length - 1, edge = to; i >= 0; i--) { x[i] = Math.min(x[i], edge - wide[i] / 2); edge = x[i] - wide[i] / 2 - gap; }
  return x;
}

/** Line the words up with the letters standing in the water. */
function lockup(stage, reel) {
  const t = reel.mesh?.title;
  if (!t) return;
  stage.aim(reel.frame(0, 0, 0));
  const a = stage.project([8 + t.lo[0], 0, -42.5]), b = stage.project([8 + t.hi[0], 0, -42.5]);
  const s = $('.hero').style, w = stage.canvas.clientWidth, h = stage.canvas.clientHeight;
  s.setProperty('--tl', `${a[0] * w}px`);
  s.setProperty('--tw', `${(b[0] - a[0]) * w}px`);
  s.setProperty('--tb', `${a[1] * h}px`);
}

$$('.horizon li a').forEach((a) => { a.dataset.name = a.textContent; });
if (ask.get('film') === 'still' || (matchMedia('(prefers-reduced-motion: reduce)').matches && ask.get('film') !== 'force')) photographs();
else roll().catch((e) => { console.error(e); photographs(); });
