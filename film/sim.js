/**
 * sim.js — the liquid in the film.
 *
 * A soap film is the closest thing in a kitchen to a two-dimensional fluid: thick
 * patches are heavy and sink, thin ones rise, and anything that touches it leaves
 * a wake. This runs that on the GPU: incompressible flow on a disc, carrying a
 * thickness field (nm / 1000), plus a wave equation for the ripples that cross it.
 *
 * The disc is the hemisphere of the bubble that faces you, unrolled with Lambert's
 * equal-area projection, so nothing pinches at a pole.
 */

import { program, pair, target, bind, draw, drawSome } from './gl.js';

/** GLSL shared by every shader that samples the film. n.z points at the viewer. */
export const FILM_UV = `
const float DISC=.455;
vec2 discUV(vec3 n){return .5+n.xy*(DISC/sqrt(max(1.+n.z,1e-3)));}
`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 px;
`;

const NOISE = `
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return s;}
vec2 curl(vec2 p){const float e=.02;float a=fbm(p+vec2(0,e)),b=fbm(p-vec2(0,e)),c=fbm(p+vec2(e,0)),d=fbm(p-vec2(e,0));return vec2(a-b,d-c)/(2.*e);}
`;

// The weather in the film: noise that changes far too slowly to be worked out for every pixel of every frame.
// x: how ragged the layers are, y: where thin patches peel off the rim, zw: draughts.
const SLOW = NOISE + `
uniform vec4 shape; // top, bottom, seed, time
uniform float time;
out vec4 o;
void main(){
  vec2 uv=gl_FragCoord.xy*px;
  float n=fbm(uv*3.1+shape.z*7.13+vec2(0.,shape.w*.013));
  float m=fbm(uv*7.7-shape.z*3.7+vec2(shape.w*.011,0.));
  o=vec4((n-.5)*.9+(m-.5)*.25,fbm(uv*9.+vec2(shape.w*.05,-shape.w*.12)),
    curl(uv*2.3+vec2(time*.021,-time*.017))*.020+curl(uv*5.1-vec2(time*.03,time*.024)+9.)*.0085);
}`;

// Where a drained film wants to be: thin on top, thick at the bottom.
const PROFILE = `
uniform vec4 shape; // top, bottom, seed, time
uniform vec2 down;
float profile(vec2 uv,float rag){return mix(shape.x,shape.y,smoothstep(1.05,-1.05,dot(uv-.5,-down)/.455+rag));}
`;

export class FilmSim {
  constructor(gl, { flow = 160, film = 640, wave = 256, iterations = 18 } = {}) {
    this.gl = gl;
    this.passes = Math.ceil(iterations / 2);
    this.v = pair(gl, flow, flow, 'rg');
    this.p = pair(gl, flow, flow, 'r');
    this.div = target(gl, flow, flow, 'r');
    this.h = pair(gl, film, film, 'r');
    this.fwd = target(gl, film, film, 'r');
    this.w = pair(gl, wave, wave, 'rg');
    const air = Math.max(96, Math.min(224, film >> 1));
    this.slow = target(gl, air, air, 'rgba');
    this.time = 0;
    this.seed = Math.random() * 40;
    this.top = 0.10; this.bottom = 0.86;   // µm
    this.gravity = [0, -1];                // tilts with the phone
    this.stir = 1; this.drain = 0.22; this.viscosity = 0.12;
    this.pokes = [];                       // {x,y,dx,dy,r,push,dh}
    this.hum = [0, 0, 0, 0];               // amplitude, order, phase, –
    this.build();
    this.fresh = true;                     // nothing in it yet: step() fills it
  }

  build() {
    const gl = this.gl;
    this.pSlow = program(gl, HEAD + SLOW);
    this.pSeed = program(gl, HEAD + PROFILE + `uniform sampler2D slow;out vec4 o;void main(){vec2 uv=gl_FragCoord.xy*px;o=vec4(profile(uv,texture(slow,uv).x));}`);

    this.pFlow = program(gl, HEAD + `
      uniform sampler2D v,h,slow;uniform float dt,stir,visc,mean;uniform vec2 g;
      uniform vec4 poke[6];uniform vec4 pokeR[6];uniform int pokes;
      out vec2 o;
      void main(){
        vec2 uv=gl_FragCoord.xy*px;
        vec2 u=texture(v,uv).xy;
        u=texture(v,uv-dt*u).xy;
        // vorticity confinement keeps the eddies from going soft
        float cL=texture(v,uv-vec2(2.*px.x,0)).y,cR=texture(v,uv+vec2(2.*px.x,0)).y,cB=texture(v,uv-vec2(0,2.*px.y)).x,cT=texture(v,uv+vec2(0,2.*px.y)).x;
        vec2 l=texture(v,uv-vec2(px.x,0)).xy,r=texture(v,uv+vec2(px.x,0)).xy,b=texture(v,uv-vec2(0,px.y)).xy,t=texture(v,uv+vec2(0,px.y)).xy;
        float w=(r.y-l.y-t.x+b.x)*.5/px.x;
        float wl=abs(u.y-cL),wr=abs(cR-u.y),wb=abs(u.x-cB),wt=abs(cT-u.x);
        vec2 eta=vec2(wr-wl,wt-wb);eta/=length(eta)+1e-4;
        u+=dt*.0016*vec2(eta.y,-eta.x)*w;
        // thick film is heavy
        float th=texture(h,uv).r;
        u+=dt*g*(th-mean)*1.15;
        // the room is never still
        vec2 c=uv-.5;
        u+=dt*stir*texture(slow,uv).zw;
        for(int i=0;i<pokes;i++){vec2 d=uv-poke[i].xy;float k=exp(-dot(d,d)/(pokeR[i].x*pokeR[i].x));u+=k*poke[i].zw+k*normalize(d+1e-5)*pokeR[i].y;}
        u*=exp(-dt*visc);
        u*=smoothstep(.5,.44,length(c));
        o=clamp(u,-1.4,1.4);
        if(isnan(o.x)||isnan(o.y))o=vec2(0.);
      }`);

    // Pressure, by Jacobi's method. Each pass does two of his steps at once, written out: the same answer from half the
    // passes. D gathers everything in those two steps that does not change from one pass to the next.
    this.pDiv = program(gl, HEAD + `uniform sampler2D v;out vec4 o;
      vec2 at(float x,float y){return texture(v,gl_FragCoord.xy*px+vec2(x,y)*px).xy;}
      void main(){
        vec2 a=at(1.,1.),b=at(-1.,1.),c=at(1.,-1.),d=at(-1.,-1.);
        float near=at(1.,0.).x-at(-1.,0.).x+at(0.,1.).y-at(0.,-1.).y;
        float far=at(2.,0.).x-at(-2.,0.).x+at(0.,2.).y-at(0.,-2.).y+(a.x+c.x-b.x-d.x)+(a.y+b.y-c.y-d.y);
        o=vec4(.03125*far+.125*near);
      }`);
    this.pJac = program(gl, HEAD + `uniform sampler2D p,d;out vec4 o;
      float at(float x,float y){return texture(p,gl_FragCoord.xy*px+vec2(x,y)*px).r;}
      void main(){
        o=vec4((4.*at(0.,0.)+at(2.,0.)+at(-2.,0.)+at(0.,2.)+at(0.,-2.)+2.*(at(1.,1.)+at(-1.,1.)+at(1.,-1.)+at(-1.,-1.)))*.0625-texture(d,gl_FragCoord.xy*px).r);
      }`);
    this.pGrad = program(gl, HEAD + `uniform sampler2D p,v;out vec2 o;void main(){vec2 uv=gl_FragCoord.xy*px;
      o=texture(v,uv).xy-.5*vec2(texture(p,uv+vec2(px.x,0)).r-texture(p,uv-vec2(px.x,0)).r,texture(p,uv+vec2(0,px.y)).r-texture(p,uv-vec2(0,px.y)).r);}`);

    // MacCormack advection: a forward step, then a correction that puts back what blur took.
    this.pFwd = program(gl, HEAD + `uniform sampler2D v,h;uniform float dt;out vec4 o;void main(){vec2 uv=gl_FragCoord.xy*px;o=texture(h,uv-dt*texture(v,uv).xy);}`);
    this.pFilm = program(gl, HEAD + PROFILE + `
      uniform sampler2D v,h,f,slow;uniform float dt,drain,breath;uniform vec4 poke[6];uniform vec4 pokeR[6];uniform int pokes;out vec4 o;
      void main(){
        vec2 uv=gl_FragCoord.xy*px;vec2 u=texture(v,uv).xy;
        float fw=texture(f,uv).r,bk=texture(f,uv+dt*u).r,h0=texture(h,uv).r;
        float n=fw+.5*(h0-bk);
        vec2 s=uv-dt*u,i=(floor(s/px-.5)+.5)*px;
        float a=texture(h,i).r,b=texture(h,i+vec2(px.x,0)).r,c=texture(h,i+vec2(0,px.y)).r,d=texture(h,i+px).r;
        n=clamp(n,min(min(a,b),min(c,d)),max(max(a,b),max(c,d)));
        vec2 air=texture(slow,uv).xy;
        float pr=profile(uv,air.x);
        float edge=smoothstep(.40,.48,length(uv-.5));
        n+=(pr-n)*(1.-exp(-dt*(drain+edge*3.)));
        // marginal regeneration: thin patches keep peeling off the rim and rising
        float rim=smoothstep(.30,.44,length(uv-.5))*smoothstep(.12,-.25,dot(uv-.5,-down));
        float pl=smoothstep(.62,.80,air.y);
        n-=dt*rim*pl*.55*breath;
        for(int k=0;k<pokes;k++){vec2 e=uv-poke[k].xy;n+=pokeR[k].z*exp(-dot(e,e)/(pokeR[k].x*pokeR[k].x));}
        o=vec4(isnan(n)?pr:clamp(n,.004,1.38));
      }`);

    this.pWave = program(gl, HEAD + `
      uniform sampler2D w;uniform float dt,c2,damp;uniform vec4 poke[6];uniform vec4 pokeR[6];uniform int pokes;out vec2 o;
      void main(){
        vec2 uv=gl_FragCoord.xy*px;vec2 s=texture(w,uv).xy;
        float l=texture(w,uv-vec2(px.x,0)).x,r=texture(w,uv+vec2(px.x,0)).x,b=texture(w,uv-vec2(0,px.y)).x,t=texture(w,uv+vec2(0,px.y)).x;
        float vel=s.y+dt*c2*(l+r+b+t-4.*s.x);
        for(int k=0;k<pokes;k++){vec2 e=uv-poke[k].xy;float q=dot(e,e)/(pokeR[k].x*pokeR[k].x*.35);vel+=pokeR[k].w*(1.-q)*exp(-q);}
        vel*=exp(-dt*damp);
        float x=s.x+dt*vel;
        float m=smoothstep(.5,.46,length(uv-.5));
        o=clamp(vec2(x,vel)*m*exp(-dt*.35),-20.,20.);
        if(isnan(o.x)||isnan(o.y))o=vec2(0.);
      }`);
  }

  use(pr, dst) {
    const gl = this.gl;
    gl.useProgram(pr.p);
    if (pr.u.px) gl.uniform2f(pr.u.px, 1 / dst.w, 1 / dst.h);
    return pr.u;
  }

  shape(u) {
    const [x, y] = this.gravity, m = Math.max(0.35, Math.hypot(x, y));
    this.gl.uniform4f(u.shape, this.top, this.bottom, this.seed, this.time); this.gl.uniform2f(u.down, x / m, y / m);
  }

  /** Redraw this share of the weather. */
  weather(share) {
    const u = this.use(this.pSlow, this.slow);
    this.shape(u); this.gl.uniform1f(u.time, this.time + this.seed * 10);
    drawSome(this.gl, this.slow, share);
  }

  /** Start again from a film that has only just settled. */
  fill() {
    const gl = this.gl;
    this.fresh = false;
    this.weather(1);
    for (let i = 0; i < 2; i++) {
      const u = this.use(this.pSeed, this.h.write);
      this.shape(u); bind(gl, 0, this.slow.tex, u.slow);
      draw(gl, this.h.write); this.h.swap();
      for (const t of [this.v, this.p, this.w]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.write.fbo);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); t.swap();
      }
    }
  }

  /** Touch the film at disc coordinates (0..1). dx,dy is a velocity in the same units per second. */
  poke(x, y, dx = 0, dy = 0, { r = 0.06, push = 0, dh = 0, ripple = 0 } = {}) {
    if (this.pokes.length < 6) this.pokes.push([x, y, dx, dy, r, push, dh, ripple]);
  }

  setPokes(u) {
    const gl = this.gl, n = this.pokes.length;
    gl.uniform1i(u.pokes, n);
    if (!n) return;
    const a = new Float32Array(24), b = new Float32Array(24);
    this.pokes.forEach((p, i) => { a.set(p.slice(0, 4), i * 4); b.set(p.slice(4), i * 4); });
    gl.uniform4fv(u.poke, a); gl.uniform4fv(u.pokeR, b);
  }

  step(dt) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    if (this.fresh) this.fill();
    dt = Math.min(dt, 1 / 30);
    this.time += dt;

    this.weather(dt * 7.5);
    let u = this.use(this.pFlow, this.v.write);
    bind(gl, 0, this.v.read.tex, u.v); bind(gl, 1, this.h.read.tex, u.h); bind(gl, 2, this.slow.tex, u.slow);
    gl.uniform1f(u.dt, dt); gl.uniform1f(u.stir, this.stir);
    gl.uniform1f(u.visc, this.viscosity); gl.uniform1f(u.mean, (this.top + this.bottom) / 2);
    gl.uniform2f(u.g, this.gravity[0], this.gravity[1]);
    this.setPokes(u);
    draw(gl, this.v.write); this.v.swap();

    u = this.use(this.pDiv, this.div);
    bind(gl, 0, this.v.read.tex, u.v);
    draw(gl, this.div);

    u = this.use(this.pJac, this.p.write);
    bind(gl, 1, this.div.tex, u.d);
    for (let i = 0; i < this.passes; i++) { bind(gl, 0, this.p.read.tex, u.p); draw(gl, this.p.write); this.p.swap(); }

    u = this.use(this.pGrad, this.v.write);
    bind(gl, 0, this.p.read.tex, u.p); bind(gl, 1, this.v.read.tex, u.v);
    draw(gl, this.v.write); this.v.swap();

    u = this.use(this.pFwd, this.fwd);
    bind(gl, 0, this.v.read.tex, u.v); bind(gl, 1, this.h.read.tex, u.h); gl.uniform1f(u.dt, dt);
    draw(gl, this.fwd);

    u = this.use(this.pFilm, this.h.write);
    bind(gl, 0, this.v.read.tex, u.v); bind(gl, 1, this.h.read.tex, u.h); bind(gl, 2, this.fwd.tex, u.f); bind(gl, 3, this.slow.tex, u.slow);
    gl.uniform1f(u.dt, dt); gl.uniform1f(u.drain, this.drain); gl.uniform1f(u.breath, this.stir);
    this.shape(u); this.setPokes(u);
    draw(gl, this.h.write); this.h.swap();

    // Ripples are the one part that breaks if a step is too long (it must stay under 1/42 s), so slow frames get more of them.
    const span = 2 * dt, n = Math.max(1, Math.ceil(span * 60 - 0.01));
    u = this.use(this.pWave, this.w.write);
    gl.uniform1f(u.dt, span / n); gl.uniform1f(u.c2, 900); gl.uniform1f(u.damp, 1.1);
    this.setPokes(u);
    for (let i = 0; i < n; i++) {
      bind(gl, 0, this.w.read.tex, u.w); draw(gl, this.w.write); this.w.swap();
      if (i === 0) gl.uniform1i(u.pokes, 0);
    }
    this.pokes.length = 0;
  }

  free() { for (const t of [this.v, this.p, this.div, this.h, this.fwd, this.w, this.slow]) t.free(); }
}
