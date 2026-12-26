/**
 * home.js — the page. One bubble, ten scenes, and the scroll that joins them.
 *
 * The words are ordinary HTML and scroll the ordinary way. Behind them one canvas
 * holds one bubble: it is the o in the name, then the thing the harbour is reflected
 * in, then what everybody pours into, then the place a single voice comes from.
 */

import { Film, calm, coarse, clamp, mix, ease, span, wrap, VOICE } from './run.js';
import { drawWordmark, drawNote, METRICS, HALF } from './wordmark.js';
import { Crowd, Lights, Drops, Cluster, letterI } from './layers.js';
import { Bubble, discOf, REST } from './bubble.js';
import { Traits, Work } from './manners.js';
import { Voice } from './sound.js';
import { Breath } from './breath.js';
import { reflect } from './optics.js';

const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const root = document.documentElement;

const NAME = 0, GDANSK = 1, EVERYONE = 2, INSIDE = 3, VOICE_ = 4, CHIEF = 5, AM = 6, DO = 7, MAYBE = 8, SEND = 9;

const film = new Film($('#film'));
let s, sim, stage, crowd, drops, raft, lights, wordmark, wordNow = '';
let W = 1, H = 1, A = 1, tall = innerWidth / innerHeight < 0.95, vh = 1, spans = [], slot = {};
const bubble = new Bubble(), sound = new Voice(), breath = new Breath();
bubble.still = calm;

/* ---------- pointer ---------- */

const ptr = { x: 9, y: 9, vx: 0, vy: 0, lx: 9, ly: 9, seen: 0, down: false };
addEventListener('pointermove', e => { ptr.x = (e.clientX - W / 2) / H; ptr.y = (H / 2 - e.clientY) / H; if (!ptr.seen) { ptr.lx = ptr.x; ptr.ly = ptr.y; } ptr.seen = 1; }, { passive: true });
addEventListener('pointerdown', e => { ptr.x = ptr.lx = (e.clientX - W / 2) / H; ptr.y = ptr.ly = (H / 2 - e.clientY) / H; ptr.seen = 1; ptr.down = true; if (!e.target.closest('a,button,input,textarea,li')) boop(); }, { passive: true });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { ptr.down = false; }, { passive: true });
document.addEventListener('pointerleave', () => { ptr.seen = 0; });

/** A touch that is not a press: the film dents, rings, and a ripple runs round it. */
function boop() {
  const n = bubble.under(ptr.x, ptr.y);
  if (!n || !cur || cur.on < 0.5) return;
  bubble.shake(n[0], n[1], n[2], 0.55);
  const [u, v] = discOf(n);
  sim.poke(u, v, 0, 0, { r: 0.05, push: 0.25, ripple: 1.3 });
  sound.tone(180 * (0.34 / Math.max(0.08, bubble.r)) ** 0.5, { to: 120, dur: 0.28, vol: 0.06 });
}

/* ---------- layout ---------- */

function layout() {
  [W, H] = film.fit(); A = W / H; tall = A < 0.95;
  vh = $('#name').offsetHeight;
  spans = $$('main > section').map(el => ({ el, top: el.offsetTop, len: el.offsetHeight }));

  if (tall) {
    // Z above, the o in the middle, sia below, and room left for the words underneath
    let r = Math.min(0.405 * A, 0.205), xh = Math.min(0.235 * A, 0.118);
    const m = Math.max(22 / H, 0.052 * A), foot = (W < 350 ? 145 : 122) + 2.48 * clamp(0.05 * W, 19, 30), high = () => 3.12 * xh + 2 * r;      // two lines of words, the hint, a row of buttons
    const fit = top => Math.min(1, ((vh - foot + 18 - top) / H - 0.042) / high());
    let k = fit(18);
    if (m + METRICS.z * xh * k > $('#bar nav').getBoundingClientRect().left / H) k = fit(46);                                        // too wide to stand beside the links, so under them
    r *= k; xh *= k;
    const y = 0.5 - clamp(vh - foot + 18 - (high() + 0.042) * H, 18, 56) / H - METRICS.cap * xh - 0.012 - r;
    slot = { x: 0, y, r, xh, zx: -A / 2 + m, zy: y + r + 0.012, sx: A / 2 - m - METRICS.sia * xh, sy: y - r - 1.50 * xh, px: 0.62, py: 0.62 };
  } else {
    let xh = 0.22, r = 0.36, gap = 0.045;
    const m = Math.max(0.055 * A, 22 / H), total = METRICS.z * xh + 2 * gap + 2 * r + METRICS.sia * xh, k = Math.min(1, (A - 2 * m) / total);
    xh *= k; r *= k; gap *= k;
    const left = (-total * k) / 2, x = left + METRICS.z * xh + gap + r, y = 0.045;
    slot = { x, y, r, xh, zx: left, zy: y - xh / 2, sx: x + r + gap, sy: y - xh / 2, px: 1, py: 0 };
  }
  // the few words that sit under the letters
  const n = $('#name').style, X = q => `${((q + A / 2) * H).toFixed(1)}px`, Y = q => `${((0.5 - q) * H).toFixed(1)}px`;
  if (tall) {
    n.setProperty('--zx', X(slot.zx + METRICS.z * slot.xh + 0.03)); n.setProperty('--zy', Y(Math.min(slot.zy + METRICS.cap * slot.xh * 0.60, 0.5 - 56 / H)));
    n.setProperty('--sx', X(slot.zx)); n.setProperty('--sy', Y(slot.sy - 0.028)); n.setProperty('--sw', `${((A / 2 - slot.zx - 0.052 * A) * H).toFixed(0)}px`);
  } else {
    n.setProperty('--zx', X(slot.zx)); n.setProperty('--zy', Y(slot.zy - 0.030));
    n.setProperty('--sx', X(slot.sx)); n.setProperty('--sy', Y(slot.sy - 0.034)); n.setProperty('--sw', `${(METRICS.sia * slot.xh * H * 1.04).toFixed(0)}px`);
  }
  const place = (el, x, y, r) => { const d = 2 * r * H; Object.assign(el.style, { width: `${d}px`, height: `${d}px`, transform: `translate(${(x + A / 2) * H - d / 2}px,${(0.5 - y) * H - d / 2}px)` }); };
  place(oName, slot.x, slot.y, slot.r);
  for (const R of [traits, work]) R.layout(R.list.clientWidth, R.list.clientHeight, tall);
}

/* ---------- scenes: what the bubble wants to be, by section and how far through it we are ---------- */

const BASE = {
  x: 0, y: 0, r: 0.3, on: 1, thin: 1, gain: 5, back: 0.6, top: 0.10, bottom: 0.86, stir: 1,
  day: 0.45, yaw: 0, veil: 0, va: 0, vo: 0, vs: 0.4, hum: 0, order: 15,
  lit: 0, globe: 0, drum: 0, letter: 0, jitter: 1, crowd: 0, pour: 0, sail: 0,
  bright: 0.42, horizon: -0.10, glow: 0.10, vig: 0.35, sea: 0, choir: 0, one: 0,
};

function scene(k, p) {
  const side = tall ? 0 : A * 0.19;
  switch (k) {
    case NAME: return { ...BASE, x: slot.x, y: slot.y, r: slot.r, sea: 0.5 };
    case GDANSK: return {
      ...BASE, x: tall ? 0.02 : 0.30 - 0.06 * p, y: tall ? -0.17 : -0.09, r: tall ? mix(0.56, 0.68, ease(p)) : mix(0.92, 1.16, ease(p)),
      veil: 1, va: tall ? -Math.PI / 2 : 0, vo: tall ? -0.13 : 0.03, vs: tall ? 0.20 : 0.36, day: mix(0.5, 0.85, p), sail: p, sea: 1, glow: 0.08,
    };
    case EVERYONE: return {
      ...BASE, x: side, y: tall ? -0.08 : 0.01, r: mix(tall ? 0.045 : 0.06, tall ? Math.min(0.19, A * 0.42) : 0.39, ease(p) ** 0.8),
      crowd: 1, pour: p, lit: 0.75 * span(p, 0.08, 0.9), thin: mix(1, 0.62, p), sail: 1, day: 0.7, sea: 0.5, choir: 0.35 + 0.65 * p,
    };
    case INSIDE: return {
      ...BASE, x: side, y: tall ? -0.08 : 0, r: tall ? Math.min(0.205, A * 0.445) : 0.415, thin: 0.060, gain: 4, back: 0.5,
      lit: 1, globe: 1, sail: 1, day: 0.6, sea: 0.2, choir: 1, glow: 0.13,
    };
    case VOICE_: {
      const d = ease(span(p, 0.03, 0.34)), l = ease(span(p, 0.54, 0.86));
      return { ...BASE, x: side, y: tall ? -0.08 : 0, r: tall ? Math.min(0.205, A * 0.445) : 0.415, thin: mix(0.060, 0.42, d) * (1 - 0.35 * l), back: 0.5,
        lit: 1, globe: 1, drum: d, letter: l, hum: 0.20 * d * (1 - l * 0.85), order: 15 + 2 * span(p, 0.2, 0.6), sail: 1, day: 0.6, choir: 1, one: ease(span(p, 0.10, 0.80)) };
    }
    case CHIEF: return { ...BASE, x: lead.x, y: lead.y, r: tall ? 0.062 : 0.085, thin: 0.9, sail: 1, lit: 0, letter: 1, globe: 1, drum: 1, sea: 0.3 };
    case AM: case DO: return { ...BASE, x: k === AM ? lead.x : 0, y: k === AM ? 0 : -0.7, r: 0.01, on: 0, sail: 1, sea: 0.3, thin: 1 };
    case MAYBE: return { ...BASE, x: tall ? 0.10 : A * 0.30, y: tall ? -0.27 : -0.02, r: tall ? 0.30 : 0.60, thin: 0.85, veil: 1, va: tall ? -Math.PI / 2 : 0, vo: tall ? 0.10 : 0.17, vs: tall ? 0.18 : 0.30, day: 0.75, sail: 1, sea: 0.4 };
    default: {                                                          // sits where the page has left a round hole for it
      const b = oSend.getBoundingClientRect();
      return { ...BASE, x: (b.left + b.width / 2 - W / 2) / H, y: (H / 2 - b.top - b.height / 2) / H, r: b.width / 2 / H, day: 0.5, yaw: Math.PI, sail: 1, bright: 0.32, gain: 6, back: 0.6, thin: 0.95, glow: 0.030, vig: 0.10, sea: 1, horizon: tall ? 0.045 : -0.10 };
    }
  }
}

/** Which section holds the screen, how far it has come in (e), how far through it is (p). */
function whereabouts() {
  const y = scrollY;
  let i = 0;
  for (let k = 1; k < spans.length; k++) if (y > spans[k].top - vh) i = k;
  const c = spans[i];
  return { i, e: i ? clamp((y - (c.top - vh)) / vh) : 1, p: clamp((y - c.top) / Math.max(1, c.len - vh)) };
}

let cur = null, at = { i: 0, e: 1, p: 0 }, now = 0;

function direct(dt) {
  at = whereabouts();
  let { i, e, p } = at;
  if (calm) { if (e < 0.55) { i--; p = 1; } p = Math.round(p * 6) / 6; e = 1; }
  const b = scene(i, p);
  let want = b;
  if (e < 1) {
    const a = scene(i - 1, 1), t = ease(e);
    want = {};
    for (const k in b) want[k] = mix(a[k], b[k], t);
    want.r = Math.exp(mix(Math.log(a.r), Math.log(b.r), t));
    if (!a.on || !b.on) want.on = 1;                                   // it shrinks away rather than fading
    if (i === EVERYONE) want.crowd = ease(span(e, 0.15, 0.8));
    if (i === CHIEF) want.lit = 1 - span(e, 0.1, 0.55);
    if (i === INSIDE) want.crowd = 1 - e;
  }
  if (!cur || calm) cur = { ...want };
  else { const k = 1 - Math.exp(-dt * 8); for (const n in want) cur[n] += (want[n] - cur[n]) * k; }
}

/* ---------- knowing where you are going before you get there ---------- */

const lead = { x: 0.3, y: -0.1 };
function anticipate(dt) {
  const rest = tall ? { x: 0.05, y: -0.33 } : { x: A * 0.32, y: -0.05 };
  let tx = rest.x + Math.sin(now * 0.8) * 0.02, ty = rest.y + Math.cos(now * 0.63) * 0.03;
  if (ptr.seen && !coarse) { tx = ptr.x + clamp(ptr.vx * 0.42, -0.5, 0.5); ty = ptr.y + clamp(ptr.vy * 0.42, -0.4, 0.4) + 0.10; }
  const k = 1 - Math.exp(-dt * 11);
  lead.x += (clamp(tx, -A / 2 + 0.1, A / 2 - 0.1) - lead.x) * k; lead.y += (clamp(ty, -0.4, 0.4) - lead.y) * k;
}

/* ---------- everyone ---------- */

let dice = 20771;
const roll = () => { dice = (dice * 48271) % 2147483647; return dice / 2147483647; };   // the same crowd every visit
const folk = Array.from({ length: coarse ? 210 : 400 }, () => {
  const c = roll();
  return { a: roll() * Math.PI * 2, d: 0.42 + 1.05 * roll() ** 0.8, r: 0.0055 + 0.034 * c ** 5 + 0.006 * roll(), due: 0.05 + 0.92 * roll(), seed: roll(), um: 0.08 + 0.55 * roll(), swirl: (roll() - 0.5) * 2.2, z: roll() * 1.4 - 0.4, in: false };
});

function swarm() {
  crowd.begin();
  if (cur.crowd < 0.01) return;
  let taps = 0;
  const R = bubble.r;
  for (const f of folk) {
    const u = span(cur.pour, f.due - 0.42, f.due), done = u >= 1;
    if (done && !f.in && at.i === EVERYONE) {
      f.in = true;
      const a = f.a, z = 0.5 + f.z * 0.5;
      bubble.join(Math.cos(a), Math.sin(a), z, Math.min(0.30, (f.r / R) * 1.1), 26);
      if (taps++ < 3) { const m = Math.hypot(1, z), [x, y] = discOf([Math.cos(a) / m, Math.sin(a) / m, z / m]); sim.poke(x, y, -Math.cos(a) * 0.5, -Math.sin(a) * 0.5, { r: 0.05, dh: (f.seed - 0.45) * 0.5, ripple: 0.7 }); sound.plink(f.seed, Math.cos(a)); }
    } else if (!done && f.in) f.in = false;
    if (done) continue;
    const pull = u * u * (3 - 2 * u), a = f.a + f.swirl * (1 - pull) * 0.55 + now * 0.03 * (1 - pull);
    const far = R + (f.d * Math.max(1, A * 0.72) - R) * (1 - pull) + f.r * 0.4;
    const x = cur.x + Math.cos(a) * far + Math.sin(now * 0.5 + f.seed * 40) * 0.012 * (1 - pull), y = cur.y + Math.sin(a) * far + Math.cos(now * 0.43 + f.seed * 70) * 0.014 * (1 - pull);
    crowd.add(x, y, f.r, f.seed, f.um, clamp(cur.crowd));
  }
}

/* ---------- lights ---------- */

let spin = -1.5, spinV = 0;
async function gather() {
  const [{ people }] = await Promise.all([import('./people.js'), document.fonts.load('500 200px "Poltawski Nowy"', 'I').catch(() => {})]);
  lights = new Lights(film.gl, people(), letterI(VOICE), coarse ? 0.62 : 1);
  stage.layers.unshift(lights.draw);
}

/* ---------- blowing ---------- */

const oName = $('#name .o'), oSend = $('#send .o'), gauge = $('.gauge'), mic = $('#breath');
let press = 0, pressed = null, spread = 0, spreadV = 0, room = '', best = 0, idle = gauge.innerHTML;
try { best = +localStorage.getItem('zosia.best') || 0; } catch { /* private window */ }

for (const o of [oName, oSend]) {
  const start = e => { if (e.button || pressed) return; pressed = o; press = 0.0001; };
  const stop = () => {
    if (pressed !== o) return;
    pressed = null;
    if (bubble.phase === 'blowing') bubble.letGo();
    else if (press && press < 0.26) tapped();
    press = 0;
  };
  const drop = () => { if (pressed !== o) return; pressed = null; press = 0; if (bubble.phase === 'blowing') bubble.letGo(); };
  o.addEventListener('pointerdown', start);
  addEventListener('pointerup', stop); addEventListener('pointercancel', drop);
  o.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start({ button: 0 }); ptr.x = ptr.lx = 9; } if (e.key === ' ' || e.key === 'Enter') e.preventDefault(); });
  o.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(); });
  o.addEventListener('blur', drop);
  o.addEventListener('contextmenu', e => e.preventDefault());
}

function tapped() {
  if (bubble.phase !== 'rest') return;
  const n = bubble.under(ptr.x, ptr.y) || [-0.35, 0.4, 0.85];
  bubble.burst(n[0], n[1]);
}

const cmText = v => `${v < 10 ? v.toFixed(1) : Math.round(v)} cm`;
/** The line under the bubble: one line, so at most 49 letters, or it runs into the words above it on a phone. While the numbers are running, screen readers are asked to wait for the last one. */
function tell(html, running = false) { if (gauge.innerHTML !== html) { gauge.setAttribute('aria-busy', running); gauge.innerHTML = html; } }
function record(cm) {
  if (cm <= best) return false;
  best = cm;
  try { localStorage.setItem('zosia.best', cm.toFixed(1)); } catch { /* fine */ }
  return true;
}
let blown = 0;
bubble.onburst = cm => {
  if (cold.on > 0.5) { cold.broke(); return; }
  sound.pop(cm, clamp(bubble.x / A * 2, -1, 1));
  if (cm < 8) return;
  const top = record(cm);
  tell(`Burst at <b>${cmText(cm)}</b>. ${top ? 'That is your biggest.' : `Your biggest is <b>${cmText(best)}</b>.`}`);
};
bubble.onloose = cm => {
  const top = record(cm); blown = cm;
  tell(`<b>${cmText(cm)}</b>${top ? ', your biggest yet' : ' across'}. <a href="#send">Send one to someone</a>`);
};

function blowing(dt) {
  const first = at.i === NAME || (at.i === GDANSK && at.e < 0.4), here = first || at.i === SEND;
  if (pressed) {
    press += dt;
    if (press > 0.26 && here) bubble.blow(1);
  }
  if (!first) hold();                                                  // the switch is out of sight, so it should not be on
  if (breath.on) {
    const v = breath.read();
    if (here && v > 0.10) { bubble.blow(v); breath.quiet = 0; }
    else if (bubble.phase === 'blowing' && !pressed) { bubble.level = v; if ((breath.quiet = (breath.quiet || 0) + dt) > 0.4) bubble.letGo(); }
  }
  if (!here && bubble.phase === 'blowing') bubble.letGo();
  if (bubble.phase === 'blowing') {
    const l = bubble.level;
    tell(`<b>${cmText(bubble.cm)}</b> across, film <b>${Math.round(bubble.nm)}</b> nanometres thick`, true);
    sim.poke(0.5 + Math.sin(now * 2.1) * 0.06, 0.10, Math.sin(now * 3) * 0.25, 0.9 * l, { r: 0.05, dh: 0.05 * l });
    if (Math.random() < dt * 7) bubble.shake(Math.random() - 0.5, -1, 0.6, 0.05 * l);
  }
  // the letters make room, and spring back
  const R = bubble.there && bubble.phase !== 'burst' && bubble.phase !== 'loose' && at.i <= GDANSK ? Math.max(0, slot.r * bubble.size - slot.r) : 0;
  if (calm) spread = R; else { spreadV += ((R - spread) * 120 - spreadV * 15) * dt; spread += spreadV * dt; }
  const busy = clamp(1 - span(spread, slot.r * 0.12, slot.r * 0.5)).toFixed(2);
  if (busy !== room) $('#name').style.setProperty('--calm', room = busy);
  root.classList.toggle('big', bubble.size > 1.35 && bubble.there);
}

/** A switch says what it will do next, in fewer words on a phone. */
function label(b, on = false) {
  b.replaceChildren(...b.dataset[on ? 'on' : 'off'].split('|').map(t => { const e = document.createElement('span'); e.textContent = t; return e; }));
  if (b.dataset.on) b.setAttribute('aria-pressed', on);
}
$$('button[data-off]').forEach(b => label(b));

/** Pressing again while the browser is still asking for permission does nothing, so nothing is ever opened twice. */
const once = f => { let busy = null; return () => (busy ??= f().finally(() => { busy = null; wake(); })); };
let wake = () => {};                                                   // where nothing moves by itself, draw again

/* hold, leave and hush switch these off, also while they are still opening */
function hold() { if (breath.wanted) { breath.stop(); label(mic); tell(idle); if (!pressed) bubble.letGo(); } }
mic.addEventListener('click', once(async () => {
  if (breath.on) { hold(); return; }
  try {
    await breath.start();
    if (!breath.on) return;                                            // they went on before it opened
    label(mic, true);
    tell('Blow on the microphone. Nothing is recorded.');
  } catch { breath.stop(); mic.hidden = true; tell('No microphone here. Press and hold instead.'); }
}));

/* ---------- a mirror, twice over ---------- */

const mirror = $('#you');
let you = null;
function leave() {
  if (!you?.wanted) return;
  you.stop(); label(mirror); tell(idle);
}
mirror.addEventListener('click', once(async () => {
  if (you?.on) { leave(); return; }
  try {
    const { You } = await import('./you.js');
    if (!root.classList.contains('on')) return;
    if (you?.gl !== film.gl) you = new You(film.gl);
    stage.face(you);
    await you.start();
    if (!you.on) return;
    label(mirror, true);
    tell('That is you, twice. Nobody else can see this.');
  } catch { you?.stop(); mirror.hidden = true; tell('There is no camera to look through here.'); }
}));
document.addEventListener('visibilitychange', () => { if (document.hidden) { hold(); leave(); hush(); } });

/* ---------- your voice ---------- */

const hum = $('#hum'), heard = $('#heard');
let ear = null, nameOf;
function hush() {
  if (!ear?.wanted) return;
  ear.stop(); label(hum); heard.textContent = '';
}
hum.addEventListener('click', once(async () => {
  if (ear?.on) { hush(); return; }
  try {
    const m = await import('./ear.js');
    if (!root.classList.contains('on')) return;
    nameOf = m.nameOf; ear ??= Object.assign(new m.Ear(), { note: 7.6, hold: 0, share: 0, told: 0, few: [] });
    await ear.start();
    if (!ear.on) return;
    label(hum, true); heard.textContent = 'Hum one note and hold it.';
  } catch { ear?.stop(); hum.hidden = true; heard.textContent = 'The microphone is not available here.'; }
}));

/** While you hum, the lights leave the letter and run to wherever your note leaves the film standing still. */
function listen(dt) {
  const v = { hum: cur.hum, order: cur.order, drum: cur.drum, letter: cur.letter, thin: cur.thin };
  if (!ear) return v;
  if (at.i < INSIDE || at.i > CHIEF) hush();
  const hz = ear.on ? ear.read() : 0;
  if (hz) {
    const n = Math.ceil(0.12 / Math.max(dt, 0.004));
    ear.few = [...(ear.hold > 0.78 ? ear.few : []), hz].slice(-n);       // all that was heard in the last 0.12 seconds. A pause as long as that starts afresh
    ear.note += (Math.log2(hz) - ear.note) * (1 - Math.exp(-dt * (ear.hold > 0 ? 7 : 60)));
    ear.hold = 0.9;
    // the picture glides to a new note, the words go by the middle one of those few
    if (now - ear.told > 0.12 && ear.few.length > n / 2) { const f = [...ear.few].sort((a, b) => a - b)[ear.few.length >> 1]; heard.textContent = nameOf(f) + ', ' + Math.round(f) + ' hertz'; ear.told = now; }
  } else ear.hold -= dt;
  ear.share += ((ear.hold > 0 && at.i === VOICE_ ? 1 : 0) - ear.share) * (1 - Math.exp(-dt * 4));
  const k = ear.share < 0.002 ? 0 : ear.share;
  v.hum = mix(v.hum, 0.13 + 0.12 * ear.level, k); v.order = mix(v.order, clamp(5 + 7.2 * (ear.note - 6.3), 6, 32), k);      // a higher note, a finer pattern
  v.drum = mix(v.drum, 1, k); v.letter = mix(v.letter, 0, k); v.thin = mix(v.thin, 0.42, k);
  return v;
}

/* ---------- a picture to keep ---------- */

const keep = $('#keep');
keep.addEventListener('click', async () => {
  stage.render(s);                                                     // a drawn frame is gone by the next one, so draw it again and copy it at once
  const from = film.canvas, c = document.createElement('canvas'), g = c.getContext('2d', { colorSpace: film.gl.space });
  c.width = from.width; c.height = from.height;
  g.drawImage(from, 0, 0);
  const px = Math.round(Math.sqrt(c.width * c.height) * 0.025);
  g.font = `500 ${px}px ${VOICE}`; g.textAlign = 'center'; g.fillStyle = s.split > -0.44 ? '#14161f' : '#f4f1ea'; g.globalAlpha = 0.8;
  g.fillText('zosia.cc', c.width / 2, c.height - px * 1.5);
  const blob = await new Promise(done => c.toBlob(done, 'image/jpeg', 0.93)), file = new File([blob], 'zosia-bubble.jpg', { type: blob.type });
  if (coarse && navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }      // changed their mind
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
});

/* ---------- left alone in the cold ---------- */

const cold = {
  on: 0, ice: null, alone: 0, grown: 0, want: 0, next: 0, owed: 0,

  /** A quarter of a minute without a touch, and the first crystal starts at the bottom, where the film is thickest. */
  begin() {
    this.ice.clear(); this.ice.on = this.on = 1; this.grown = this.next = this.owed = 0; this.want = 2300;
    tell('It is freezing. Stroke it to melt, tap to break.');
  },
  sprout() {
    const k = this.next++, a = k ? 2.4 * k - 1.2 : -1.5, d = k ? 0.455 * Math.sqrt((k * 0.618 + 0.2) % 1) * 0.92 : 0.33;
    this.ice.seed(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, Math.random() * 1.05);
    sound.plink(0.5 + Math.random() * 0.5, Math.cos(a) * 0.6);
  },
  melt() {
    if (!this.on || !ptr.seen) return;
    const n = bubble.under(ptr.x, ptr.y), sp = Math.hypot(ptr.vx, ptr.vy);
    if (!n || (sp < 0.03 && !ptr.down)) return;
    const [u, v] = discOf(n);
    this.ice.warm(u, v, 0.042, 0.55); this.want = Math.max(this.want, this.grown + 900);
  },
  /** Ice does not draw back like liquid does. */
  broke() {
    const D = Math.sqrt((s.focal / Math.max(bubble.r, 0.002)) ** 2 + 1);
    this.ice.broken = { t: 0, x: bubble.x, y: bubble.y, far: D, focal: s.focal, hit: bubble.hole.slice(0, 3), speed: bubble.speed(), thin: s.thin };
    bubble.drops.ice = 1;
    for (let i = 0; i < 9; i++) sound.tone(2100 + Math.random() * 3900, { at: Math.random() ** 2 * 0.5, dur: 0.10 + Math.random() * 0.3, vol: 0.030 * Math.random() + 0.006, pan: Math.random() * 1.4 - 0.7 });
    tell('Frozen bubbles break like glass.');
  },

  step(dt) {
    if (calm) return;
    const here = at.i === NAME && scrollY < vh * 0.12, calmly = here && bubble.phase === 'rest' && !pressed && !breath.on && !you?.on;
    if (this.ice?.broken && (this.ice.broken.t += dt) > 3.4) this.ice.broken = null;
    if (!this.on) {
      this.alone = calmly && !ptr.down && Math.hypot(ptr.vx, ptr.vy) < 0.02 ? this.alone + dt : 0;
      if (this.alone > 6 && this.ice === null) { this.ice = false; import('./frost.js').then(m => { this.ice = new m.Frost(film.gl, coarse ? 352 : 512); stage.layers.unshift(this.ice.draw); }).catch(() => {}); }
      if (this.alone > 14 && this.ice?.ready && !this.ice.broken) try { this.begin(); } catch (e) { console.error(e); this.ice = false; }
      return;
    }
    const ice = this.ice, whole = bubble.phase === 'rest' || bubble.phase === 'burst';
    if (!here || !whole || you?.on) this.on = Math.max(0, this.on - dt * (whole ? 1.1 : 2.6));
    if (!this.on || bubble.phase === 'gone') { this.on = ice.on = this.alone = 0; if (bubble.phase !== 'gone' && bubble.phase !== 'blowing') tell(idle); return; }
    ice.on = this.on; bubble.brittle = this.on > 0.5;
    if (this.next < 9 && this.grown >= this.next * 95) this.sprout();
    this.melt();
    if (this.grown >= this.want) return;
    const n = Math.min(4, Math.floor(this.owed += dt * 165));
    this.owed = Math.min(1, this.owed - n); this.grown += n;
    if (n) ice.step(n);
  },
};

/* ---------- a message inside ---------- */

const form = $('#note'), words = $('#words'), said = $('#said'), peek = $('#peek'), share = $('#share');
const text = () => words.value.trim().replace(/\s+/g, ' ') || words.placeholder;
function link() {
  const home = /(^|\.)zosia\.cc$/.test(location.hostname) ? 'https://zosia.cc/bubble' : new URL('bubble.html', location.href).href.split('#')[0];
  return `${home}#${wrap(text())}`;
}
function keepNote() { try { sessionStorage.setItem('zosia.note', text()); } catch { /* fine */ } }
words.addEventListener('input', () => { wordNow = ''; peek.href = `bubble.html#${wrap(text())}`; keepNote(); if (sim && !calm) { bubble.shake(Math.random() - 0.5, Math.random() - 0.5, 1, 0.12); sim.poke(0.5 + Math.random() * 0.2 - 0.1, 0.5, 0, 0, { r: 0.09, push: 0.06, ripple: 0.5 }); } });
words.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); form.requestSubmit(); } });      // while Chinese is being typed, Enter picks a word (229 is Safari's way of saying so)
peek.addEventListener('click', () => { peek.href = `bubble.html#${wrap(text())}`; keepNote(); });
form.addEventListener('submit', async e => {
  e.preventDefault();
  try { await navigator.clipboard.writeText(link()); said.textContent = 'Copied. Send it to someone.'; }
  catch { said.textContent = link(); getSelection().selectAllChildren(said); }
});
if (navigator.share) { share.hidden = false; share.addEventListener('click', () => navigator.share({ text: 'I blew you a bubble. There are words inside.', url: link() }).catch(() => {})); }

/* ---------- one film, two colours ---------- */

const hueA = $('.hue.a'), hueB = $('.hue.b');
const css = c => {
  const m = Math.max(...c, 1e-4), y = c.map(v => Math.max(0, v) / m).map(v => v * 0.80 + 0.20);
  return `rgb(${y.map(v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))).join(' ')})`;
};
function ambiguous() {
  const lean = (ptr.seen ? ptr.x / A : Math.sin(now * 0.35) * 0.4) + (at.i === MAYBE ? at.p * 0.8 - 0.4 : 0);
  const a = clamp(0.72 + lean * 0.5, 0.16, 1), b = clamp(0.72 - lean * 0.5 - 0.22, 0.16, 1);
  hueA.style.setProperty('--ha', css(reflect(430, a))); hueB.style.setProperty('--hb', css(reflect(430, b)));
}

if (calm) addEventListener('pointermove', () => { if (at.i === MAYBE) ambiguous(); }, { passive: true });

/* ---------- the rafts ---------- */

const say = (what, b) => { if (what === 'pop') sound.pop(4 + b.r / 40); else if (what === 'thud') sound.tone(120, { to: 70, dur: 0.25, vol: 0.2 }); else sound.plink(Math.random()); };
const traits = new Traits($('#traits'), { still: calm, say }), work = new Work($('#work'), { still: calm, say });

function rafts(dt) {
  raft.begin();
  for (const [R, k, quiet] of [[traits, AM, 0.62], [work, DO, 1]]) {
    if (Math.abs(at.i - k) > 1) { R.away = true; continue; }
    const box = R.list.getBoundingClientRect();
    if (box.bottom < -80 || box.top > H + 80) { R.away = true; continue; }
    const px = (ptr.x + A / 2) * H - box.left, py = (0.5 - ptr.y) * H - box.top;
    // they blow up as they arrive
    if (R.away) { R.away = false; R.bodies.forEach((b, i) => { if (!calm) { b.s = 0; b.sv = 0; b.want = 1; b.wait = 0.12 + i * 0.09; } }); }
    R.step(dt, { near: ptr.seen && !coarse, x: px, y: py, vx: ptr.vx * H, vy: -ptr.vy * H });
    for (const b of R.bodies) {
      if (b.gone) { b.gone = false; scatter((box.left + b.x - W / 2) / H, (H / 2 - box.top - b.y) / H, b.r / H); }
      raft.add((box.left + b.x - W / 2) / H, (H / 2 - box.top - b.y) / H, b.R / H, b.seed, b.um, b.heat, 1, quiet);
    }
  }
  s.raftMenis = tall ? 0.030 : 0.040; s.raftSoft = tall ? 0.004 : 0.005;
}
let spare = null;
function scatter(x, y, r) { spare = { x, y, r, dir: [-0.35, 0.4, 0.85], t: 0, speed: 16, seed: Math.random() * 90, hx: x, hy: y, gather: 0 }; }

/* ---------- a frame ---------- */

let lastY = 0, bootT = 0;

function touchFilm(dt) {
  // your hand
  ptr.vx += ((ptr.x - ptr.lx) / Math.max(dt, 1e-3) - ptr.vx) * 0.35; ptr.vy += ((ptr.y - ptr.ly) / Math.max(dt, 1e-3) - ptr.vy) * 0.35;
  const sp = Math.hypot(ptr.vx, ptr.vy);
  if (ptr.seen && sp > 0.03 && cur.on > 0.5) {
    const n = bubble.under(ptr.x, ptr.y);
    if (n) {
      const [u, v] = discOf(n), k = 0.36 / Math.max(bubble.r, 0.05), g = Math.min(1.1 / sp, k);
      sim.poke(u, v, ptr.vx * g * 0.62, ptr.vy * g * 0.62, { r: 0.034, ripple: Math.min(0.35, sp * 0.10) });
      if (at.i === INSIDE) spinV += ptr.vx * dt * 1.4;
    }
  }
  ptr.lx = ptr.x; ptr.ly = ptr.y;
  // the scroll
  const v = (scrollY - lastY) / H / Math.max(dt, 1e-3); lastY = scrollY;
  if (Math.abs(v) > 0.25) sim.poke(0.5 + Math.sin(now * 1.9) * 0.24, 0.5 + Math.cos(now * 1.3) * 0.2, 0, clamp(v * 0.28, -0.9, 0.9), { r: 0.10 });
  if (!cold.on) film.air(dt);
}

function frame(dt) {
  now += dt; bootT += dt;
  direct(dt); anticipate(dt); blowing(dt); touchFilm(dt);

  const sending = at.i === SEND, stiff = at.i === CHIEF ? 14 : 9;
  bubble.step(dt, cur.x, cur.y, Math.max(0.002, cur.r), stiff);
  bubble.write(s);
  swarm(); rafts(dt); cold.step(dt);
  if (you) { if (at.i > GDANSK) leave(); you.step(dt); }

  const voice = listen(dt);
  s.time = now; s.day = cur.day; s.yaw = cur.yaw + (tall ? 0 : clamp(ptr.seen ? ptr.x * 0.05 : 0, -0.05, 0.05));
  s.ballOn = bubble.there && bubble.r > 0.006 && cur.on > 0.02 ? clamp(bubble.phase === 'forming' ? bubble.t * 6 : 1) : 0;
  s.thin = voice.thin * (bubble.phase === 'forming' ? mix(1.5, 1, clamp(bubble.t / 1.7)) : bubble.nm / 900);
  s.gain = cur.gain; s.backGain = cur.back;
  s.hum[0] = voice.hum; s.hum[1] = voice.order; s.hum[2] = now * 0.25;
  s.veilOn = clamp(cur.veil); s.veil[0] = Math.cos(cur.va); s.veil[1] = Math.sin(cur.va); s.veil[2] = cur.vo; s.veil[3] = cur.vs;
  s.bright = cur.bright; s.horizon = cur.horizon; s.glow = cur.glow; s.vig = cur.vig;
  sim.top = cur.top; sim.bottom = cur.bottom; sim.stir = cur.stir * (1 - 0.75 * cold.on);
  sim.gravity = tilt.on ? [tilt.x, tilt.y] : [0, -1];

  // ships: always leaving
  const g = cur.sail;
  const away = (k, a0, a1, w0, w1, sp, face) => { const t = clamp(g * sp + Math.min(0.25, now * 0.002)), w = w0 / (1 + t * (w0 / w1 - 1)); s.ships.set([mix(a0, a1, t), w, s.ships[k * 4 + 2], face], k * 4); };
  away(0, -0.19, 0.045, 0.150, 0.024, 0.85, 1); away(1, 0.26, 0.100, 0.085, 0.017, 0.8, -1); away(2, 0.46, 0.160, 0.060, 0.012, 1.0, -1);

  // the name scrolls with the page, the o stays with you
  const up = scrollY / H, name = at.i <= GDANSK;
  const key = name ? 'name' : sending || at.i === MAYBE ? text() : wordNow;
  if (key !== wordNow) { wordNow = key; stage.setWord(name ? wordmark : drawNote(key, VOICE)); }
  s.noteOn = name ? 0 : !sending ? 1 : calm ? +(at.e >= 0.55) : ease(span(at.e, 0.3, 0.8));      // your words come up with the sun
  if (name) {
    const x = slot.xh, box = (X, Y) => [X + HALF.x * x, Y + HALF.y * x + up, HALF.w * x, HALF.h * x], d = spread;
    s.wordA = box(slot.zx - d * slot.px, slot.zy + d * slot.py); s.wordB = box(slot.sx + d * slot.px, slot.sy - d * slot.py);
    s.wordOn = up < 1.1 ? 1 : 0; s.drawn = calm ? 1.1 : 1.1 * ease(clamp(bootT / 1.9)) + 0.0001; s.wordInk = [0.86, 0.86, 0.90];
  } else if (sending) {
    const h = bubble.r * 0.80;
    s.wordA = [bubble.x - h, bubble.y - h, 2 * h, 2 * h]; s.wordB = [9, 9, 1, 1];
    s.wordOn = bubble.phase === 'burst' || bubble.phase === 'gone' ? 0 : 1; s.drawn = 1.1; s.wordInk = [0.016, 0.018, 0.034];
  } else s.wordOn = 0;

  // the last section turns round to face the harbour
  const edge = at.i >= MAYBE ? spans[SEND].top - scrollY : H * 2;
  s.split = edge < H ? 0.5 - edge / H : -1;
  root.classList.toggle('dawn', edge < 60); root.classList.toggle('gone', scrollY > vh * 0.72);
  if (Math.abs(scrollY - turned) > 12) { root.classList.toggle('tuck', scrollY > turned && scrollY > 60); turned = scrollY; }
  s.close = at.i === GDANSK || (at.i === EVERYONE && at.e < 0.7) || (at.i === MAYBE && at.p > 0.6) || sending;
  if (s.close) stage.sharpen();

  if (cur.globe < 0.03) { spin = -1.55; spinV = 0; }                       // most people first: India and China face you
  spin += dt * (0.09 + spinV); spinV *= Math.exp(-dt * 1.6); spinV = clamp(spinV, -3, 3);
  const c = Math.cos(spin), n = Math.sin(spin), T = 0.28, ct = Math.cos(T), st = Math.sin(T);
  s.lights = lights && { on: cur.lit * (s.hole[3] > 0 ? 0 : 1), x: bubble.x, y: bubble.y, r: bubble.r, spin: [c, st * n, -ct * n, 0, ct, st, n, -st * c, ct * c], form: [0, cur.globe, voice.drum, voice.letter], hum: s.hum, jitter: cur.jitter };
  if (spare) { spare.t += dt; if (!s.drops) s.drops = spare; if (spare.t > 1.4) spare = null; }

  if (at.i >= DO && at.i <= SEND) ambiguous();
  sound.mix({ sea: cur.sea, breath: bubble.level, choir: cur.choir, one: cur.one });
  if (at.i === GDANSK && at.p > 0.12 && !horned) { horned = true; sound.horn(); } else if (at.i === NAME) horned = false;

  if (dt) sim.step(dt);
  stage.render(s);
}
let horned = false, turned = 0;

/* ---------- tilt: the liquid runs downhill ---------- */

const tilt = { on: false, x: 0, y: -1 }, pour = $('#pour');
const lean = e => {
  if (e.gamma == null) return;
  const rad = Math.PI / 180, x = Math.cos(e.beta * rad) * Math.sin(e.gamma * rad), y = -Math.sin(e.beta * rad);    // gravity, as the phone feels it
  const a = (screen.orientation?.angle ?? window.orientation ?? 0) * rad, c = Math.cos(a), n = Math.sin(a);           // and as the screen does, held sideways
  tilt.on = true; tilt.x += (clamp((x * c - y * n) * 1.8, -1, 1) - tilt.x) * 0.2; tilt.y += (clamp((x * n + y * c) * 1.5, -1, 1) - tilt.y) * 0.2;
};
if (film.ok && coarse && !calm && 'DeviceOrientationEvent' in window) {
  const follow = () => addEventListener('deviceorientation', lean), ask = async () => {
    if (await (DeviceOrientationEvent.requestPermission?.() ?? 'granted') !== 'granted') throw new Error('it said no');
    follow();
  };
  ask().catch(() => {                                                    // iPhones want a tap first
    pour.hidden = false;
    pour.addEventListener('click', () => { ask().then(() => tell('Tilt your phone and the liquid runs downhill.'), () => {}); pour.hidden = true; });
  });
}

/* ---------- running ---------- */

function dress() {
  ({ sim, stage, state: s } = film);
  crowd = new Crowd(film.gl); drops = new Drops(film.gl); raft = new Cluster(film.gl);
  stage.layers = [raft.draw, crowd.draw, drops.draw];
  cold.ice = null; cold.on = cold.alone = 0; leave(); you = null;
  wordmark = drawWordmark(tall ? 0.052 : 0.042); wordNow = '';
}

function start() {
  if (root.classList.contains('still') && scrollY > 40) { film.over = true; return; }     // it took so long that someone is already reading the plain page
  root.classList.remove('still'); root.classList.add('on');
  for (const e of [oName, oSend, $('.blowing'), $('#sound'), keep]) e.hidden = false;
  if (!navigator.mediaDevices?.getUserMedia) mic.hidden = mirror.hidden = true; else $('.yours').hidden = calm;
  layout();
  bubble.form(); if (calm) { bubble.phase = 'rest'; bubble.size = 1; } else bubble.t = -0.75;
  addEventListener('resize', layout);
  document.fonts.ready.then(() => { wordNow = ''; layout(); });
  film.onlost(plain,
    () => { lights = null; dress(); turn(true); wake(); gather().then(wake); });
  $('#sound').addEventListener('click', async e => { const on = !sound.on; e.currentTarget.setAttribute('aria-pressed', on); await sound.set(on); });
  if (!calm) { film.run(frame); setTimeout(gather, 300); return; }
  wake = film.hold(frame, () => pressed || breath.on || you?.on || you?.level || bubble.busy);
  gather().then(wake); document.fonts.ready.then(wake);
}

/** What is being read: the section across the middle of the screen, and how far through it. */
function reading() {
  const all = $$('main > section'), el = all.find(v => v.getBoundingClientRect().bottom > innerHeight / 2) || all[SEND], b = el.getBoundingClientRect();
  return { el, share: -b.top / b.height };
}

/**
 * From the film to the plain page, or back. The film needs a page three times as long, so every word moves.
 * Stay with the ones being read and, if the film comes back to someone who has not moved, with the moment it was at.
 */
let left = null;
function turn(live) {
  const was = reading(), back = live && left && Math.abs(scrollY - left.y) < 2, { el, share } = back ? left : was;
  root.classList.toggle('on', live); root.classList.toggle('still', !live);
  if (live) layout(); else root.classList.remove('big', 'dawn', 'gone', 'tuck');
  const b = el.getBoundingClientRect(), into = back ? share * b.height : live && el.id !== 'name' ? Math.max(0, b.height - vh) / 2 : 0;
  scrollTo({ top: scrollY + b.top + into, behavior: 'instant' });
  left = live ? null : { ...was, y: scrollY };
}

const plain = () => {
  hold(); leave(); hush(); sound.mix({ sea: 0.5 }, true);
  if (root.classList.contains('on')) turn(false); else root.classList.add('still');
};
if (film.ok) { dress(); film.when(start, plain); } else plain();
