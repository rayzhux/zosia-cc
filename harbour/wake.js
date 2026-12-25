/**
 * Every explainer is a ship on the same sea. This lays a strip of that sea above
 * the page and a stretch of it below, and touches nothing in between: no text, no
 * styles, no layout. src/worker.ts puts it on /pages/<slug>, so the pages do not
 * know about it and never need rebuilding for it.
 */

import { shipFor } from './trades.js';

const me = document.querySelector('script[data-pages]').dataset; // where the links go: data-pages, data-page, data-home
const here = new URL('.', import.meta.url).href;
const slug = decodeURIComponent(location.pathname.match(/pages\/([^/]+)/)?.[1] || '');
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Per photograph: where the horizon is, and what a narrow screen should keep in view. */
const HORIZON = 0.56, BAND = 0.52, KEEP = 0.64;

/* ------------------------------------------------------ a moving photograph */

const VS = 'attribute vec2 a; varying vec2 v; void main() { v = a * vec2(.5, -.5) + .5; gl_Position = vec4(a, 0, 1); }';
const FS = `precision highp float;
varying vec2 v; uniform sampler2D img; uniform vec2 scale, shift; uniform float t, horizon, swell;
vec2 ripple(float x, float z, float t) {
  return vec2(sin(z * 3.1 + t * 1.1 + sin(x * 1.7 + t * .5) * 1.3) + .6 * sin(x * 4.3 - t * .9 + z * 5.0),
              sin(z * 4.7 - t * 1.4 + x * .9) + .7 * sin(z * 9.1 + x * 3.1 + t * 1.9));
}
void main() {
  vec2 p = v * scale + shift; float d = (p.y - horizon) / (1.0 - horizon);
  if (d <= 0.0) { gl_FragColor = texture2D(img, p); return; }
  // Ripples in perspective: far water moves less and finer than near water.
  float z = 1.0 / (d + 0.05), x = (p.x - .5) * z * 3.0; vec2 k = vec2(.0016, .0042) * swell * smoothstep(.02, .45, d);
  vec4 a = texture2D(img, p + ripple(x, z, t) * k), b = texture2D(img, p + ripple(x + 5.0, z * 1.1, -t * .8 + 3.0) * k);
  gl_FragColor = mix(a, b, .5 + .5 * sin(t * .7 + x * 2.3 + z * 3.0));
}`;

/** Draws `src` over the whole of `canvas`, cropped like object-fit: cover, with the water below the horizon alive. */
class Water {
  constructor(canvas, src, { horizon, keep = 0.5, swell = 1 }) {
    Object.assign(this, { canvas, horizon, keep, swell });
    const gl = (this.gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }));
    if (!gl) return;
    const make = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    gl.useProgram(p);
    this.at = (n) => gl.getUniformLocation(p, n);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.img = new Image();
    this.img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, this.img);
      for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x);
      this.ready = true;
      canvas.style.opacity = 1;
    };
    this.img.src = src;
    canvas.addEventListener('webglcontextlost', () => { this.ready = false; canvas.style.opacity = 0; });
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) this.run(); }).observe(canvas);
  }
  run() {
    if (this.going) return;
    this.going = true;
    let last = 0;
    const step = (now) => {
      if (!this.seen || document.hidden) { this.going = false; return; }
      requestAnimationFrame(step);
      if (now - last < 30) return;
      last = now;
      this.draw(now / 1000);
    };
    requestAnimationFrame(step);
  }
  draw(t) {
    if (!this.ready) return;
    const { gl, canvas, img } = this, r = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const box = w / h, pic = img.naturalWidth / img.naturalHeight, sx = Math.min(1, box / pic), sy = Math.min(1, pic / box);
    gl.uniform2f(this.at('scale'), sx, sy);
    gl.uniform2f(this.at('shift'), (1 - sx) * this.keep, (1 - sy) * this.horizon);
    gl.uniform1f(this.at('t'), t);
    gl.uniform1f(this.at('horizon'), this.horizon);
    gl.uniform1f(this.at('swell'), this.swell);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
const waters = [];
document.addEventListener('visibilitychange', () => { if (!document.hidden) waters.forEach((w) => w.seen && w.run()); });

/* ------------------------------------------------------------- the pieces */

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; margin: 0; }
a { color: inherit; text-decoration: none; }
a:focus-visible { outline: 2px solid #ffb03b; outline-offset: 5px; border-radius: 3px; }
img, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
canvas { opacity: 0; transition: opacity .4s; }
.band { position: absolute; top: 0; left: 0; right: 0; height: var(--zosia-band); overflow: hidden; background: #171a30; color: #fdf6e9; font: 500 17px/1.3 'Zosia Sans', system-ui, sans-serif; -webkit-font-smoothing: antialiased; text-shadow: 0 0 2px rgba(6,9,18,.5), 0 0 16px rgba(6,9,18,.75); }
.band img { object-position: 50% ${BAND * 100}%; }
.band nav { position: absolute; top: 0; bottom: 0; left: 0; width: min(100%, var(--see, 100%)); display: flex; justify-content: space-between; align-items: center; padding: 0 clamp(18px, 4vw, 56px); }
.band .name { font: 500 25px/1 'Zosia Serif', Georgia, serif; }
.band a:hover { text-decoration: underline; text-underline-offset: .2em; text-decoration-thickness: 1px; }
.course { position: fixed; z-index: 2147483000; left: 0; right: 0; bottom: 0; height: 20px; pointer-events: none; opacity: 0; transition: opacity .4s; mix-blend-mode: difference; color: #cfcac0; }
.course.on { opacity: 1; }
.course i { position: absolute; left: 0; right: 0; bottom: 4px; height: 1px; background: currentColor; opacity: .4; }
.course svg { position: absolute; left: 0; bottom: 3px; width: 32px; height: 14px; fill: currentColor; transform: translateX(calc((100vw - 32px) * var(--p, 0))); }
.wake { position: relative; display: block; height: min(86svh, 820px); min-height: 520px; overflow: hidden; background: #0b1020; color: #fdf6e9; font: 400 17px/1.4 'Zosia Sans', system-ui, sans-serif; -webkit-font-smoothing: antialiased; text-shadow: 0 0 2px rgba(6,9,18,.5), 0 1px 24px rgba(6,9,18,.8); }
.wake img { object-position: ${KEEP * 100}% ${HORIZON * 100}%; }
.wake::after { content: ''; position: absolute; inset: 0; background: linear-gradient(rgba(6,9,18,.62), transparent 40%), linear-gradient(to top, rgba(6,9,18,.7), transparent 42%); pointer-events: none; }
.wake .on, .wake .off { position: absolute; z-index: 1; left: 0; width: min(100%, var(--see, 100%)); padding: 0 clamp(18px, 5.6vw, 96px); }
.wake .on { top: clamp(34px, 8svh, 84px); }
.wake .off { bottom: clamp(24px, 4.6svh, 46px); display: flex; justify-content: space-between; align-items: end; gap: 1.4em 3em; }
.wake .k { display: block; font-size: 17px; font-weight: 500; }
.wake .on .t { display: block; margin-top: .16em; max-width: 17em; font: 400 clamp(30px, 4.5vw, 72px)/1.05 'Zosia Serif', Georgia, serif; letter-spacing: -.014em; text-wrap: balance; }
.wake .on a:hover .t, .wake .off a:hover .t, .wake .all:hover { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: .14em; }
.wake .off .t { display: block; margin-top: .12em; max-width: 22em; font: 400 clamp(19px, 1.7vw, 26px)/1.18 'Zosia Serif', Georgia, serif; text-wrap: balance; }
.wake .all { font-weight: 500; white-space: nowrap; }
@media (max-width: 640px) { .wake .off { flex-direction: column; align-items: start; } }
`;
const SHIP = '<svg viewBox="0 0 46 20" aria-hidden="true"><path d="M1 11.5 44.5 10 41 17.5H5.2Z"/><path d="M7.5 11.5V5.2h10v6.2zM26 10.8 25.6 2h.8l.4 8.8zM35 10.5 34.6 3h.8l.4 7.5zM11 5V.8h3.6V5z"/></svg>';

function float(where, html) {
  const host = document.createElement('div');
  host.className = 'zosia-sea';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${STYLE}</style>${html}`;
  if (where === 'above') document.documentElement.insertBefore(host, document.body);
  else document.documentElement.append(host);
  return root;
}
const water = (root, options) => { if (!still.matches) waters.push(new Water(root.querySelector('canvas'), root.querySelector('img').src, options)); };
const picture = (name) => `${here}stills/${name}.webp`;
const safe = (s) => s.replace(/[<>"]/g, (c) => `&#${c.charCodeAt()};`); // titles arrive with their entities already written

/** Is the page light or dark right now? Its strip of sky should agree. */
function light() {
  for (const el of [document.body, document.documentElement]) {
    const c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number);
    if (c && (c.length < 4 || c[3] > 0.1)) return (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) > 128;
  }
  return !matchMedia('(prefers-color-scheme: dark)').matches;
}
const hour = () => (/-am$/.test(slug) ? 'dawn' : /-pm$/.test(slug) ? 'dusk' : light() ? 'dawn' : 'night');

const above = float('above', `<div class="band"><img src="${picture(`band-${hour()}`)}" alt=""><canvas aria-hidden="true"></canvas>
  <nav aria-label="Zosia"><a href="${me.pages}#${slug}">All pages</a><a class="name" href="${me.home}">Zosia</a></nav></div>
  <div class="course" aria-hidden="true"><i></i>${SHIP}</div>`);
water(above, { horizon: BAND, swell: 1.6 });

let below = null;
/* A third of the pages are wider than a phone. The sea is as wide as the page; its words stay where they can be seen. */
function widen() {
  const seas = [above, below].filter(Boolean).map((r) => r.host.style), page = document.documentElement;
  for (const s of seas) s.width = '';
  const w = page.scrollWidth;
  for (const s of seas) { if (w > page.clientWidth) s.width = `${w}px`; s.setProperty('--see', `${innerWidth}px`); }
}
widen();
addEventListener('load', widen);
addEventListener('resize', widen);

/* The little ship crosses the bottom of the window as you read. */
const course = above.querySelector('.course');
function steer() {
  const end = document.documentElement.scrollHeight - innerHeight - (below ? below.host.offsetHeight : 0), p = Math.min(1, Math.max(0, scrollY / Math.max(1, end)));
  course.style.setProperty('--p', p.toFixed(4));
  course.classList.toggle('on', scrollY > 140 && end > innerHeight * 0.6 && p < 0.999);
}
addEventListener('scroll', steer, { passive: true });
addEventListener('resize', steer);

/* What comes next, once the reader is close to the end. The gallery already knows; ask it. */
const mark = float('below', '<b></b>');
const near = new IntersectionObserver(async ([e]) => {
  if (!e.isIntersecting) return;
  near.disconnect();
  let pages = [];
  try { pages = JSON.parse((await (await fetch(me.pages)).text()).match(/const pages = (\[[\s\S]*?\]);\s*\n/)[1]); } catch { /* the sea alone will do */ }
  const i = pages.findIndex((p) => p.slug === slug), cat = pages[i]?.cat || document.querySelector('meta[name="x-category"]')?.content || '';
  const kind = shipFor(cat);
  const link = (p, rel, word) => (p ? `<a rel="${rel}" href="${me.page.replace('{slug}', p.slug)}"><span class="k">${word}</span><span class="t">${safe(p.title)}</span></a>` : '<span></span>');
  const next = pages[i + 1], prev = i > 0 ? pages[i - 1] : null, all = `<a class="all" href="${me.pages}#${slug}">All ${pages.length || ''} pages</a>`;
  below = float('below', `<section class="wake" aria-label="More pages"><img src="${picture(`wake-${kind}${/-am$/.test(slug) ? '-am' : ''}`)}" alt=""><canvas aria-hidden="true"></canvas>
    <div class="on">${link(next, 'next', 'Next')}</div>
    <div class="off">${link(prev, 'prev', 'Previous')}${all}</div></section>`);
  mark.host.remove();
  water(below, { horizon: HORIZON, keep: KEEP });
  widen();
  steer();
}, { rootMargin: '0px 0px 1800px 0px' });
near.observe(mark.host);
steer();
