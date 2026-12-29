/**
 * shell.js — the one thing every explainer page shares with the rest of the site.
 *
 * A single live bubble in the corner. It leads back to all the pages, and its film
 * drains as you read: thick and violet at the top, gold, then silver, then nearly
 * nothing at the end. It lives in its own shadow root and touches nothing on the page,
 * so the page stays exactly what it was. The Worker adds it on the way out; the files
 * under /pages are never edited for it.
 */

import { open, program, whenCompiled, bind, draw } from './gl.js';
import { Rest } from './pace.js';
import { FilmSim, FILM_UV } from './sim.js';
import { Stage, FILM, defaults } from './stage.js';
import { ENV } from './world.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIZE = 80, BALL = 28;                                            // CSS px: canvas, and bubble radius

const host = document.createElement('zosia-bubble');
const root = host.attachShadow({ mode: 'open' });
const up = new URL('../pages/', import.meta.url), home = /(^|\.)zosia\.cc$|\.workers\.dev$/.test(location.hostname) ? '/pages' : new URL('index.html', up).href;
root.innerHTML = `<style>
:host{all:initial;position:fixed;right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));z-index:2147483000;display:block;contain:layout style}
a{display:flex;align-items:center;justify-content:flex-end;width:${SIZE}px;height:${SIZE}px;border-radius:50%;position:relative;text-decoration:none;-webkit-tap-highlight-color:transparent}
canvas,i{position:absolute;inset:0;width:${SIZE}px;height:${SIZE}px;pointer-events:none}
i{inset:${SIZE / 2 - BALL}px;width:${BALL * 2}px;height:${BALL * 2}px;border-radius:50%;background:conic-gradient(from 200deg,#ff9bd2,#ffd76b,#8ff0d0,#8cc4ff,#c69bff,#ff9bd2);opacity:.75}
span{position:absolute;right:${SIZE - 4}px;top:50%;transform:translate(6px,-50%);opacity:0;pointer-events:none;white-space:nowrap;padding:9px 16px;border-radius:20px;background:#0b0c14;color:#f4f1ea;font:500 16px/1.25 Jost,system-ui,sans-serif;transition:opacity .18s,transform .18s}
a:hover span,a:focus-visible span{opacity:1;transform:translate(0,-50%)}
a:focus-visible{outline:none}
a:focus-visible::after{content:"";position:absolute;inset:4px;border-radius:50%;box-shadow:0 0 0 2px #0b0c14,0 0 0 4px #f4f1ea}
@media(prefers-reduced-motion:reduce){span{transition:none}}
@media print{:host{display:none}}
</style><a href="${home}"><i></i><canvas aria-hidden="true"></canvas><span>All pages</span></a>`;

const link = root.querySelector('a'), canvas = root.querySelector('canvas'), plain = root.querySelector('i');
const dpr = Math.min(devicePixelRatio || 1, 2);
canvas.width = canvas.height = SIZE * dpr;

const FS = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;
uniform vec2 res;uniform float rad,thin,light,now,puff;uniform sampler2D filmT;
${ENV}${FILM}${FILM_UV}
void main(){
  vec2 q=(gl_FragCoord.xy-.5*res)/res.y;
  float a=atan(q.y,q.x),R=rad*(1.+puff*(.030*cos(2.*a+now*2.2)+.018*cos(3.*a-now*3.1)));
  vec2 s=q/R;float r=length(s),px=1./(res.y*R);
  if(r>1.+px*2.){                                               // a breath of shade, so it sits on any page
    float sh=smoothstep(1.55,1.,length((q+vec2(0.,.022))/R));o=vec4(vec3(0.),sh*sh*.20);return;}
  s*=min(1.,.995/max(r,1e-4));float z=sqrt(max(1.-dot(s,s),0.));
  vec3 n=vec3(s,z),m=vec3(-s,z);
  float um=textureLod(filmT,mix(vec2(.5),discUV(n),.62),0.).r*thin,ub=textureLod(filmT,mix(vec2(.5),discUV(vec3(-s.x,s.y,z)),.62),0.).r*thin;   // look closer than usual: it is small
  vec3 F=1.-pow(1.-film(um,z),vec3(5.)),B=1.-pow(1.-film(ub,z),vec3(3.));
  vec3 E=env(reflect(vec3(0,0,-1),n),3.),E2=env(reflect(vec3(0,0,-1),m),3.);
  vec3 c=F*E+B*(1.-F)*E2;float L=dot(c,vec3(.2126,.7152,.0722));
  c=1.-exp(-c*mix(1.9,1.2,light));
  vec3 T=(1.-F)*(1.-B);float keep=dot(T,vec3(.3333));
  float cov=smoothstep(1.+px,1.-px,r);
  // dark page: mostly light. light page: the film also takes its share out of what is behind it
  float al=clamp(mix(max(c.r,max(c.g,c.b))*.80,1.-keep*.72,light),0.,1.);
  c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
  float rim=smoothstep(.80,1.,r);al=max(al,rim*.55);
  o=vec4(c*max(al,.35),al)*cov;
}`;

/** Pages here come in both themes, and some only in one. Ask the page, not the system. */
function pageIsLight() {
  const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)?.map(Number) || [];
  const b = c.length < 3 || c[3] === 0 ? getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g)?.map(Number) || [] : c;
  if (b.length < 3 || b[3] === 0) return !matchMedia('(prefers-color-scheme: dark)').matches;
  return b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11 > 128;
}

function start() {
  const gl = open(canvas, { alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
  if (!gl) return;
  const sim = new FilmSim(gl, { film: 160, flow: 64, wave: 32, iterations: 8 });
  sim.seed = 8 + Math.random() * 4;
  const stage = new Stage(gl, sim, { skyW: 256, shoreW: 1024, scene: false }), pr = program(gl, FS), s = defaults();
  const away = () => { canvas.hidden = true; plain.hidden = false; };   // a phone can take the graphics away. The way back stays
  canvas.addEventListener('webglcontextlost', away);
  whenCompiled(gl, () => live(gl, sim, stage, pr, s), away);
}

function live(gl, sim, stage, pr, s) {
  for (let i = 0; i < 60; i++) { sim.poke(0.3 + i * 0.007, 0.56 + 0.1 * Math.sin(i * 0.2), 0.7, 0.3 * Math.cos(i * 0.2), { r: 0.06 }); sim.step(1 / 40); }
  s.day = 0.8; stage.bakeSky(3, s.day);
  plain.hidden = true;

  let light = pageIsLight(), now = 0, last = 0, thin = 1, y0 = scrollY, puff = 0.4, running = false, tick = 0;
  const depth = () => { const d = document.scrollingElement || document.documentElement, m = d.scrollHeight - innerHeight; return m > 40 ? Math.min(1, Math.max(0, d.scrollTop / m)) : 0; };

  function paint() {
    gl.useProgram(pr.p);
    let k = stage.bindEnv(pr.u, s);
    bind(gl, k++, stage.lut, pr.u.lut); bind(gl, k++, sim.h.read.tex, pr.u.filmT);
    gl.uniform2f(pr.u.res, canvas.width, canvas.height); gl.uniform1f(pr.u.rad, BALL / SIZE); gl.uniform1f(pr.u.now, now);
    gl.uniform1f(pr.u.thin, thin); gl.uniform1f(pr.u.light, light ? 1 : 0); gl.uniform1f(pr.u.puff, puff);
    draw(gl, null, canvas.width, canvas.height);
  }
  const want = () => 1.02 * Math.exp(-2.75 * depth());                  // a film drains fast at first
  function frame(t) {
    if (document.hidden || canvas.hidden || rest.idle > 40) { running = false; return; }  // you are reading: it can wait
    requestAnimationFrame(frame);
    if (t - last < (rest.idle < 8 ? 28 : 60)) return;                   // thirty a second is plenty for something this small
    const dt = Math.min(0.05, (t - last) / 1000); last = t; now += dt;
    const v = scrollY - y0; y0 = scrollY;
    if (Math.abs(v) > 2) { sim.poke(0.5 + Math.sin(now * 2) * 0.2, 0.5, 0, Math.max(-0.9, Math.min(0.9, v * 0.012)), { r: 0.12 }); puff = Math.min(1.6, puff + Math.abs(v) * 0.004); }
    puff += (0.4 - puff) * (1 - Math.exp(-dt * 2));
    thin += (want() - thin) * (1 - Math.exp(-dt * 5));
    if (++tick % 60 === 0) light = pageIsLight();
    sim.step(dt); paint();
  }
  if (calm) {
    const still = () => { if (canvas.hidden) return; thin = want(); puff = 0; light = pageIsLight(); paint(); };
    still(); addEventListener('scroll', () => requestAnimationFrame(still), { passive: true });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(still, 400));
    return;
  }
  const rest = new Rest(), go = () => { if (!running && !document.hidden && !canvas.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', go);
  for (const t of ['scroll', 'pointermove', 'keydown']) addEventListener(t, go, { passive: true, capture: true });
  link.addEventListener('pointerenter', () => { puff = 1.8; sim.poke(0.4, 0.5, 0.8, 0.3, { r: 0.14 }); });
  go();
}

/** Near the end of the page, bring up its neighbours. */
function watchEnd() {
  let asked = false;
  const near = () => {
    const d = document.scrollingElement || document.documentElement;
    if (asked || d.scrollHeight - d.scrollTop - innerHeight > innerHeight * 1.5) return;
    asked = true; removeEventListener('scroll', near);
    import('./more.js').then(m => m.more({ gallery: home, light: pageIsLight })).catch(() => { /* the page is complete without it */ });
  };
  addEventListener('scroll', near, { passive: true }); near();
}

// the page itself comes first
const idle = window.requestIdleCallback || (f => setTimeout(f, 200));
const begin = () => { document.documentElement.append(host); idle(start); watchEnd(); };
if (document.readyState === 'complete') begin(); else addEventListener('load', begin, { once: true });
