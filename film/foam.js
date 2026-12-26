/**
 * foam.js — hundreds of bubbles that share walls, drawn cheaply.
 *
 * Same rule as raft.js (a power diagram: you belong to whichever bubble you are deepest
 * inside), but each bubble is drawn on its own square and only asks its neighbours.
 * On a dark page you see the light the film sends back. On a light page you see what
 * is left after the film has taken its share, which is the complementary colour.
 */

import { program, bind } from './gl.js';
import { ENV } from './world.js';
import { FILM_UV } from './sim.js';
import { FILM } from './stage.js';

const NEAR = 8, FLOATS = 8 + NEAR * 3;

const VS = `#version 300 es
layout(location=0) in vec4 A;layout(location=1) in vec4 B;
layout(location=2) in vec4 N0;layout(location=3) in vec4 N1;layout(location=4) in vec4 N2;layout(location=5) in vec4 N3;layout(location=6) in vec4 N4;layout(location=7) in vec4 N5;
uniform vec2 size;uniform float soft;
out vec2 at;flat out vec4 a,b;flat out vec4 n0,n1,n2,n3,n4,n5;
void main(){
  int i=gl_VertexID;vec2 c=vec2(i==1||i==2||i==4?1.:-1.,i==2||i==4||i==5?1.:-1.);
  at=c*(A.z+soft*3.+8.);a=A;b=B;n0=N0;n1=N1;n2=N2;n3=N3;n4=N4;n5=N5;
  vec2 p=(A.xy+at)/size*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);
}`;

const FS = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 at;flat in vec4 a,b;flat in vec4 n0,n1,n2,n3,n4,n5;out vec4 o;
uniform float soft,menis,now,px,day_;uniform sampler2D filmT;uniform vec3 paper;uniform vec2 origin;
${ENV}${FILM}${FILM_UV}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 g=(a.xy+at+origin);
  vec2 p=at+(vec2(vn(g*.0105+now*.12),vn(g*.0105+vec2(41.,-now*.10)))-.5)*13.;    // walls are never quite still
  float R=a.z,r=max(length(p),1e-3),own=dot(p,p)-R*R;
  float k=exp(-min((R-r)/soft,40.)),sum=k;vec2 to=p/r*k;
  #define NB(q) if((q).z>.5){vec2 f=p-(q).xy;float w=dot(f,f)-(q).z*(q).z;float L=max(length((q).xy),1.);if(w-own<-.06*L)discard;float e=exp(-min((w-own)/(2.*L*soft),40.));sum+=e;to+=(q).xy/L*e;}
  NB(vec3(n0.xyz)) NB(vec3(n0.w,n1.xy)) NB(vec3(n1.zw,n2.x)) NB(vec3(n2.yzw))
  NB(vec3(n3.xyz)) NB(vec3(n3.w,n4.xy)) NB(vec3(n4.zw,n5.x)) NB(vec3(n5.yzw))
  float wall=-soft*log(sum);to/=sum;
  float cov=smoothstep(-1.1*px,.7*px,wall)*b.z;
  if(cov<=0.)discard;
  vec2 s=vec2(p.x,-p.y)/R,T=vec2(to.x,-to.y);
  float curl=1.-clamp(max(wall,0.)/menis,0.,1.);curl*=curl;
  vec2 e=s+T*curl*(1.-length(s))*.9;e*=min(1.,.992/max(length(e),1e-4));
  float z=sqrt(max(1.-dot(e,e),0.));
  vec3 n=vec3(e,z),m=vec3(-e,z);
  float t=a.w*6.2831;vec2 q=mat2(cos(t),sin(t),-sin(t),cos(t))*e*.86;q.x*=a.w>.5?-1.:1.;
  float w=sqrt(max(1.-dot(q,q),0.)),th=textureLod(filmT,discUV(vec3(q,w)),0.).r,tb=textureLod(filmT,discUV(vec3(-q.x,q.y,w)),0.).r;
  float um=b.x*(.62+.70*th)*(1.-.22*e.y),ub=b.x*(.62+.70*tb)*(1.-.22*e.y);
  vec3 F=film(um,z),B=film(ub,z);
  float quiet=smoothstep(.40,1.02,length(s)*.86+curl*.80);
  float gain=mix(5.,3.6,day_)*(1.+b.y*1.2);
  vec3 G=1.-pow(1.-F,vec3(gain)),H=1.-pow(1.-B,vec3(gain*.55));
  float foot=max(0.,log2(2./(R*sqrt(max(z,.06)))*652.*px));
  vec3 E=env(reflect(vec3(0,0,-1),n),foot),E2=env(reflect(vec3(0,0,-1),m),foot+.4);
  vec3 c;
  if(day_<.5){
    c=(G*E+H*E2*(1.-G))*mix(.060+b.y*.030,1.,quiet)*.92;
    c+=paper;
    c+=vec3(.8,.86,1.)*smoothstep(2.2*px,.2*px,abs(wall-.8*px))*.16;
    c=1.-exp(-c*1.18);
  }else{
    float K=mix(.16,1.,quiet);
    vec3 T1=mix(vec3(1.),(1.-G)*(1.-H*.7),K);
    c=paper*T1+(G*E+H*E2*(1.-G))*.30*K;
    c+=vec3(1.)*curl*curl*.30*smoothstep(-.4,1.,dot(to,normalize(vec2(-.5,-.85))));
    c*=1.-.34*smoothstep(2.4*px,.3*px,abs(wall-.8*px));
    c=mix(c,vec3(1.),b.y*.30*(1.-quiet));
  }
  c=clamp(c,0.,1.);c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
  c+=(h21(gl_FragCoord.xy+now)-.5)*.010;
  o=vec4(c*cov,cov);
}`;

export class Foam {
  constructor(gl, stage, max = 260) {
    this.gl = gl; this.stage = stage; this.max = max;
    this.data = new Float32Array(max * FLOATS); this.count = 0;
    this.pr = program(gl, FS, VS);
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < FLOATS / 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
  }

  /** cells: [{x, y, r, seed, um, heat, alpha}] in CSS pixels, top-left origin, already limited to what is in view. */
  load(cells) {
    const D = this.data, n = Math.min(cells.length, this.max);
    this.count = n;
    for (let i = 0; i < n; i++) {
      const c = cells[i], o = i * FLOATS;
      D[o] = c.x; D[o + 1] = c.y; D[o + 2] = c.r; D[o + 3] = c.seed; D[o + 4] = c.um; D[o + 5] = c.heat || 0; D[o + 6] = c.alpha ?? 1; D[o + 7] = 0;
      const near = [];
      if (!c.loose) for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const q = cells[j];
        if (q.loose || q.r < 1) continue;
        const dx = q.x - c.x, dy = q.y - c.y, reach = c.r + q.r;
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
        const L = Math.hypot(dx, dy);
        if (L < reach && L > 0.5) near.push([(L * L + c.r * c.r - q.r * q.r) / (2 * L), dx, dy, q.r]);
      }
      if (near.length > NEAR) near.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < NEAR; k++) { const v = near[k], p = o + 8 + k * 3; D[p] = v ? v[1] : 0; D[p + 1] = v ? v[2] : 0; D[p + 2] = v ? v[3] : 0; }
    }
  }

  draw(s, { w, h, scale, light, soft, menis, paper, origin }) {
    const gl = this.gl, { p, u } = this.pr;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, Math.round(w * scale), Math.round(h * scale));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.count) return;
    gl.useProgram(p); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
    let k = this.stage.bindEnv(u, s);
    bind(gl, k++, this.stage.lut, u.lut); bind(gl, k++, this.stage.sim.h.read.tex, u.filmT);
    gl.uniform2f(u.size, w, h); gl.uniform1f(u.soft, soft); gl.uniform1f(u.menis, menis); gl.uniform1f(u.now, s.time); gl.uniform1f(u.px, 1 / scale);
    gl.uniform1f(u.day_, light ? 1 : 0); gl.uniform3fv(u.paper, paper); gl.uniform2f(u.origin, 0, origin);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.count);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
}
