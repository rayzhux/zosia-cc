/**
 * layers.js — everything that joins the big bubble on screen: the crowd, the lights
 * inside it, the droplets it leaves, and the rafts of smaller bubbles with words in them.
 *
 * Coordinates are "q": x and y in screen heights, origin in the middle, y up.
 */

import { program, bind } from './gl.js';
import { ENV } from './world.js';
import { FILM_UV } from './sim.js';
import { FILM } from './stage.js';
import { RAFT, MAX_CELLS } from './raft.js';

const HASH = `float h1(float n){return fract(sin(n*127.1)*43758.5453);}`;

/* ---------- the crowd: hundreds of small bubbles ---------- */

export class Crowd {
  constructor(gl, max = 420) {
    this.gl = gl; this.max = max;
    this.data = new Float32Array(max * 8);          // x, y, r, seed, um, alpha, depth, –
    this.count = 0;
    this.pr = program(gl, `#version 300 es
      precision highp float;precision highp sampler2D;in vec2 k;flat in vec4 a,b;out vec4 o;uniform sampler2D sky;uniform float now,gain;${FILM}
      vec3 see(vec3 d){return textureLod(sky,vec2(atan(d.x+1e-9,d.z)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5),0.).rgb;}
      void main(){
        float r2=dot(k,k),r=sqrt(r2),fw=fwidth(r);if(r2>1.)discard;
        float z=sqrt(1.-r2);
        vec3 n=vec3(k,z);
        float um=b.x*(1.-.34*k.y+.16*sin(k.x*3.1+a.w*20.+now*.6)+.12*sin(k.y*4.7-k.x*3.3+a.w*9.-now*.4));
        vec3 F=1.-pow(1.-film(um,z),vec3(gain)),B=1.-pow(1.-film(um*1.12,z),vec3(gain*.5));
        vec3 c=F*see(reflect(vec3(0,0,-1),n))+B*(1.-F)*see(reflect(vec3(0,0,-1),vec3(-k,z)));
        float e=smoothstep(1.,1.-2.*fw,r)*b.y;
        o=vec4(c*e,e*.10);
      }`, `#version 300 es
      layout(location=0) in vec4 A;layout(location=1) in vec4 B;out vec2 k;flat out vec4 a,b;uniform float aspect;
      void main(){int i=gl_VertexID;vec2 c=vec2(i==1||i==2||i==4?1.:-1.,i==2||i==4||i==5?1.:-1.);k=c*1.02;a=A;b=B;vec2 q=A.xy+k*A.z;gl_Position=vec4(q.x*2./aspect,q.y*2.,0,1);}`);
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
  }

  begin() { this.count = 0; }
  add(x, y, r, seed, um, alpha) {
    if (this.count >= this.max || alpha <= 0.003 || r <= 0) return;
    const d = this.data, i = this.count++ * 8;
    d[i] = x; d[i + 1] = y; d[i + 2] = r; d[i + 3] = seed; d[i + 4] = um; d[i + 5] = alpha;
  }

  draw = (stage, s) => {
    if (!this.count) return;
    const gl = this.gl, { p, u } = this.pr;
    gl.useProgram(p); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 8);
    bind(gl, 0, stage.sky.tex, u.sky); bind(gl, 1, stage.lut, u.lut);
    gl.uniform1f(u.now, s.time); gl.uniform1f(u.gain, 6); gl.uniform1f(u.aspect, stage.w / stage.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage.hdr.fbo); gl.viewport(0, 0, stage.hdr.w, stage.hdr.h);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  };
}

/* ---------- the lights: everyone, then a voice, then one letter ---------- */

export class Lights {
  /** globe: Float32Array of unit vectors. glyph: Float32Array of xy pairs in -1..1. */
  constructor(gl, globe, glyph, keep = 1) {
    this.gl = gl;
    const n = this.n = Math.floor((globe.length / 3) * keep);
    const d = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      d.set([globe[i * 3], globe[i * 3 + 1], globe[i * 3 + 2], Math.random()], i * 8);
      const g = Math.floor(Math.random() * (glyph.length / 2));
      d.set([glyph[g * 2], glyph[g * 2 + 1], Math.random(), Math.random()], i * 8 + 4);
    }
    this.pr = program(gl, `#version 300 es
      precision highp float;in vec4 c;in float soft;out vec4 o;
      void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;o=vec4(c.rgb*c.a*mix(exp(-d*3.2),smoothstep(1.,.5,d),soft),0.);}`, `#version 300 es
      layout(location=0) in vec4 P;layout(location=1) in vec4 G;
      out vec4 c;out float soft;
      uniform vec4 ball;uniform mat3 spin;uniform vec4 form;uniform vec4 hum;uniform float aspect,now,size,on,jitter;
      ${HASH}
      vec2 field(vec3 n){                                            // the same standing wave the film carries
        float k=hum.y,p=hum.z,s=0.;
        s+=cos(k*dot(n,vec3(.5257,.8507,0.))+p);s+=cos(k*dot(n,vec3(-.5257,.8507,0.))-p);
        s+=cos(k*dot(n,vec3(0.,.5257,.8507))+p*.7);s+=cos(k*dot(n,vec3(0.,-.5257,.8507))-p*.7);
        s+=cos(k*dot(n,vec3(.8507,0.,.5257))+p*1.3);s+=cos(k*dot(n,vec3(.8507,0.,-.5257))-p*1.3);
        return vec2(s/6.,0.);
      }
      vec3 settle(vec3 n){                                           // like sand on a drum: slide to where it is still
        for(int i=0;i<5;i++){
          float e=.012;vec3 t=normalize(cross(n,vec3(.31,.95,.07))),b=cross(n,t);
          float f=field(n).x,x=(field(normalize(n+t*e)).x-f)/e,y=(field(normalize(n+b*e)).x-f)/e;
          float g=x*x+y*y;vec2 st=-f*vec2(x,y)/(g+.35);st*=min(1.,.16/max(length(st),1e-4));
          n=normalize(n+t*st.x+b*st.y);
        }
        return n;
      }
      void main(){
        vec3 g=spin*P.xyz;
        float a=now*(.10+.18*P.w)+P.w*40.;
        vec3 cloud=normalize(P.xyz+vec3(sin(a),cos(a*.8),sin(a*1.3))*.7)*(.18+.66*pow(G.z,.45));
        cloud.xz=mat2(cos(a*.35),-sin(a*.35),sin(a*.35),cos(a*.35))*cloud.xz;
        vec3 globe=g*.90;
        vec3 seed=normalize(vec3(h1(P.w+1.)-.5,h1(P.w+2.)-.5,h1(P.w+3.)-.5));
        vec3 drum=form.z>0.?settle(normalize(mix(g,seed,.72))):g;
        drum*=.988-.075*G.w*G.w*jitter;
        vec3 I=vec3(G.xy*.92+vec2(sin(now*.9+P.w*50.),cos(now*.7+P.w*70.))*.006,.12*(G.z-.5));
        float lag=.35*G.z;
        #define E(x) smoothstep(0.,1.,clamp((x)*(1.+.35)-lag,0.,1.))
        vec3 p=cloud;p=mix(p,globe,E(form.y));p=mix(p,drum,E(form.z));p=mix(p,I,E(form.w));
        // on the way they lift off the surface a little
        float t=E(form.z)*(1.-E(form.z))*4.;p*=1.+.10*t*(G.w-.3);
        vec2 q=ball.xy+p.xy*ball.z;
        gl_Position=vec4(q.x*2./aspect,q.y*2.,0.,1.);
        float front=smoothstep(-1.,.6,p.z);
        float tw=.72+.28*sin(now*(1.5+3.*P.w)+G.w*60.);
        float solid=max(E(form.y)*(1.-E(form.z)),0.);
        gl_PointSize=max(1.,size*(.65+.75*G.w)*mix(.72,1.08,front)*(1.+.25*form.w));
        vec3 warm=mix(vec3(1.,.66,.34),vec3(1.,.90,.72),G.w);
        c=vec4(mix(warm,vec3(1.,.95,.88),form.w*.7),on*tw*mix(mix(.30,.10,solid),1.,front)*1.35);
        soft=.25;
      }`);
    this.vao = gl.createVertexArray(); const b = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    gl.bindVertexArray(null);
  }

  draw = (stage, s) => {
    const L = s.lights;
    if (!L || L.on < 0.004) return;
    const gl = this.gl, { p, u } = this.pr;
    gl.useProgram(p); gl.bindVertexArray(this.vao);
    gl.uniform4f(u.ball, L.x, L.y, L.r, 0); gl.uniformMatrix3fv(u.spin, false, L.spin); gl.uniform4fv(u.form, L.form); gl.uniform4fv(u.hum, L.hum);
    gl.uniform1f(u.aspect, stage.w / stage.h); gl.uniform1f(u.now, s.time); gl.uniform1f(u.on, L.on); gl.uniform1f(u.jitter, L.jitter);
    gl.uniform1f(u.size, Math.max(1.4, stage.hdr.h * 0.0036 * Math.min(1.6, Math.max(0.55, L.r / 0.36))));
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage.hdr.fbo); gl.viewport(0, 0, stage.hdr.w, stage.hdr.h);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, this.n);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  };
}

/* ---------- droplets: what is left when a bubble goes ---------- */

export class Drops {
  constructor(gl, n = 1500) {
    this.gl = gl; this.n = n;
    this.vao = gl.createVertexArray();
    this.pr = program(gl, `#version 300 es
      precision highp float;in vec4 c;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);if(d>1.)discard;
      float s=smoothstep(.34,.0,length(p-vec2(-.32,-.34)));o=vec4(c.rgb*(exp(-d*1.6)*.55+s*1.6)*c.a,0.);}`, `#version 300 es
      precision highp float;precision highp sampler2D;
      out vec4 c;uniform vec4 ball,hole;uniform float t,speed,aspect,size,seed,ice;uniform vec2 home;uniform float gather;${FILM}${HASH}
      void main(){
        float i=float(gl_VertexID)+seed*17.;
        float z=h1(i)*2.-1.,a=h1(i+.31)*6.2831853,s=sqrt(1.-z*z);
        vec3 n=vec3(s*cos(a),s*sin(a),z);
        float th=acos(clamp(dot(n,hole.xyz),-1.,1.));
        float t0=th/speed,u=t-t0;
        if(u<0.){gl_Position=vec4(9.);gl_PointSize=0.;c=vec4(0.);return;}
        vec3 tan_=normalize(hole.xyz-n*dot(n,hole.xyz)+1e-5);
        float r1=h1(i+.7),r2=h1(i+.9),r3=h1(i+.53);
        vec3 v=-tan_*(.55+1.5*r1*r1)+n*(.10+.55*r2)+vec3(h1(i+2.)-.5,h1(i+3.)-.5,0.)*.35;
        float k=2.6+2.*r3;
        vec3 p=n+v*(1.-exp(-k*u))/k*1.35;
        p.y-=.16*u*u*(.4+r1);p.x+=.05*u*sin(u*1.4+i);
        vec2 q=ball.xy+p.xy*ball.z;
        q=mix(q,home,smoothstep(0.,1.,clamp(gather*1.6-.6*r2,0.,1.)));
        gl_Position=vec4(q.x*2./aspect,q.y*2.,0.,1.);
        float big=.35+2.6*pow(r2,5.);
        gl_PointSize=max(1.,size*big*(1.-.4*smoothstep(1.,3.,u))*(1.-.62*ice));
        vec3 f=film(.12+.6*r3,.9);
        c=vec4(mix(vec3(1.),f/max(max(f.r,max(f.g,f.b)),1e-4),.55*(1.-ice)),(1.-smoothstep(1.6,3.4,u*(1.-gather)))*(1.-smoothstep(.86,1.,gather)));
      }`);
  }

  draw = (stage, s) => {
    const D = s.drops;
    if (!D || D.t < 0) return;
    const gl = this.gl, { p, u } = this.pr;
    gl.useProgram(p); gl.bindVertexArray(this.vao);
    bind(gl, 0, stage.lut, u.lut);
    gl.uniform4f(u.ball, D.x, D.y, D.r, 0); gl.uniform4f(u.hole, D.dir[0], D.dir[1], D.dir[2], 0);
    gl.uniform1f(u.t, D.t); gl.uniform1f(u.speed, D.speed); gl.uniform1f(u.seed, D.seed); gl.uniform1f(u.ice, D.ice || 0); gl.uniform1f(u.aspect, stage.w / stage.h);
    gl.uniform2f(u.home, D.hx, D.hy); gl.uniform1f(u.gather, D.gather);
    gl.uniform1f(u.size, stage.hdr.h * 0.0085 * Math.min(1.5, D.r / 0.34));
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage.hdr.fbo); gl.viewport(0, 0, stage.hdr.w, stage.hdr.h);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, this.n);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  };
}

/* ---------- a raft of real bubbles: same film, same harbour, walls where they touch ---------- */

export class Cluster {
  constructor(gl) {
    this.gl = gl;
    this.cell = new Float32Array(MAX_CELLS * 4); this.look = new Float32Array(MAX_CELLS * 4);
    this.count = 0;
    this.pr = program(gl, `#version 300 es
      precision highp float;precision highp sampler2D;out vec4 o;
      uniform vec2 res;uniform sampler2D filmT;uniform float gain;
      ${ENV}${FILM}${FILM_UV}${RAFT}
      void main(){
        vec2 p=(gl_FragCoord.xy-.5*res)/res.y;
        Hit h=raft(p);
        float px=1./res.y;
        if(h.id<0||h.wall<-3.*soft){o=vec4(0.);return;}
        vec4 L=look[h.id];float sd=cell[h.id].w;
        vec2 s=h.rel/h.r;
        float w=max(h.wall,0.),curl=1.-clamp(w/menis,0.,1.);curl*=curl;
        vec2 e=s+h.to*curl*(1.-length(s))*.85;e*=min(1.,.992/max(length(e),1e-4));
        float z=sqrt(max(1.-dot(e,e),.0));
        vec3 n=vec3(e,z),m=vec3(-e,z);
        // everyone borrows the same liquid, turned a different way
        float a=sd*6.2831;vec2 r=mat2(cos(a),sin(a),-sin(a),cos(a))*e*.86;r.x*=sd>.5?-1.:1.;
        float th=textureLod(filmT,discUV(vec3(r,sqrt(max(1.-dot(r,r),0.)))),0.).r;
        float um=L.x*(.45+.95*th)*(1.-.30*e.y);
        float um2=L.x*(.45+.95*textureLod(filmT,discUV(vec3(-r.x,r.y,sqrt(max(1.-dot(r,r),0.)))),0.).r)*(1.-.30*e.y);
        vec3 F=film(um,z),B=film(um2,z);
        float foot=max(0.,log2(2.*px/(h.r*sqrt(max(z,.06)))*652.));
        vec3 E=env(reflect(vec3(0,0,-1),n),foot),E2=env(reflect(vec3(0,0,-1),m),foot+.4);
        float g=gain*(1.+L.y*1.3);
        vec3 G=1.-pow(1.-F,vec3(g)),H=1.-pow(1.-B,vec3(g*.5));
        float quiet=mix(1.,smoothstep(.46,1.04,length(s)+curl*.62),L.w);     // keep the light at the walls, where the words are not
        vec3 c=(G*E+H*E2*(1.-G))*mix(.085,1.,quiet);
        float cov=smoothstep(-1.2*px,.8*px,h.wall)*L.z;
        c+=vec3(.8,.86,1.)*smoothstep(2.4*px,.3*px,abs(h.wall-.9*px))*.30*step(h.wall,h.rim-px*2.);
        o=vec4(c*cov,cov*mix(.18,.70,1.-quiet));
      }`);
  }

  begin() { this.count = 0; }
  add(x, y, r, seed, um, heat, alpha, quiet) {
    if (this.count >= MAX_CELLS || r < 0.002 || alpha < 0.004) return;
    const { cell, look } = this, i = this.count++ * 4;
    cell[i] = x; cell[i + 1] = y; cell[i + 2] = r; cell[i + 3] = seed;
    look[i] = um; look[i + 1] = heat; look[i + 2] = alpha; look[i + 3] = quiet;
  }

  draw = (stage, s) => {
    if (!this.count) return;
    const gl = this.gl, { p, u } = this.pr;
    gl.useProgram(p); gl.bindVertexArray(null);
    let k = stage.bindEnv(u, s);
    bind(gl, k++, stage.lut, u.lut); bind(gl, k++, stage.sim.h.read.tex, u.filmT);
    gl.uniform2f(u.res, stage.hdr.w, stage.hdr.h); gl.uniform1f(u.gain, 5);
    gl.uniform4fv(u.cell, this.cell); gl.uniform4fv(u.look, this.look); gl.uniform1i(u.cells, this.count);
    const soft = s.raftSoft ?? 0.006, { w, h } = stage.hdr;
    gl.uniform1f(u.soft, soft); gl.uniform1f(u.menis, s.raftMenis ?? 0.045);
    // only the part of the screen that has bubbles in it
    let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (let i = 0; i < this.count; i++) {
      const x = this.cell[i * 4], y = this.cell[i * 4 + 1], r = this.cell[i * 4 + 2] + soft * 4;
      x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
    }
    x0 = Math.max(0, Math.floor(x0 * h + w / 2)); y0 = Math.max(0, Math.floor(y0 * h + h / 2)); x1 = Math.min(w, Math.ceil(x1 * h + w / 2)); y1 = Math.min(h, Math.ceil(y1 * h + h / 2));
    if (x1 <= x0 || y1 <= y0) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage.hdr.fbo); gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, x1 - x0, y1 - y0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
  };
}

/** Points that fill the letter I, set in Półtawski, for the lights to settle into. */
export function letterI(font, n = 5000) {
  const c = document.createElement('canvas');
  c.width = 260; c.height = 420;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = `500 430px ${font}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  g.fillText('I', 130, 370);
  const d = g.getImageData(0, 0, 260, 420).data, pts = [];
  let x0 = 260, x1 = 0, y0 = 420, y1 = 0;
  for (let y = 0; y < 420; y += 2) for (let x = 0; x < 260; x += 2) if (d[(y * 260 + x) * 4 + 3] > 128) { pts.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!pts.length) return new Float32Array([0, 0]);
  const out = new Float32Array(n * 2), k = 1.64 / (y1 - y0);
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[Math.floor(Math.random() * pts.length)];
    out[i * 2] = (x + Math.random() * 2 - (x0 + x1) / 2) * k; out[i * 2 + 1] = -(y + Math.random() * 2 - (y0 + y1) / 2) * k;
  }
  return out;
}
