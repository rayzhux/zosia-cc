/**
 * frost.js — what happens to a bubble that is left alone in the cold.
 *
 * Ice grows into the film the way it grows on a window. Every point knows how solid it is and
 * how warm (a phase field, after Kobayashi, 1993). Freezing gives off heat and heat slows the
 * freezing, so whichever tip reaches furthest into the cold outruns the rest, and feathers
 * grow. They branch at sixty degrees because water does.
 *
 * Nobody pays for this until it happens: the page fetches it once a bubble has been left alone.
 */

import { program, pair, bind, draw } from './gl.js';
import { FILM_UV } from './sim.js';
import { BODY, FILM } from './stage.js';
import { ENV } from './world.js';

const SEEDS = 8, FINGERS = 4;

const GROW = `#version 300 es
precision highp float;precision highp sampler2D;
out vec4 o;                                   // how solid, how warm, which way the crystal is turned, when it froze
uniform sampler2D s;uniform vec2 px;uniform float dt,now,cool,rough;
uniform vec4 seed[${SEEDS}];uniform int seeds;                 // x, y, turned, size
uniform vec4 finger[${FINGERS}];uniform int fingers;           // x, y, radius, warmth
const float H=.03,TAU=.0003,EPS=.0100,SIX=.040,LATENT=1.85;
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 at(float x,float y){return textureLod(s,(gl_FragCoord.xy+vec2(x,y))*px,0.);}
// what flows through one side of a cell: surface tension, stronger along some directions of the crystal than others
vec2 flow(vec2 g,vec2 turn){
  float m=dot(g,g);if(m<1e-6)return EPS*EPS*g;
  vec2 u=vec2(g.x*turn.x+g.y*turn.y,-g.x*turn.y+g.y*turn.x)/sqrt(m);
  float c=u.x*u.x-u.y*u.y,n=2.*u.x*u.y,c6=c*(4.*c*c-3.),s6=n*(3.-4.*n*n);
  float e=EPS*(1.+SIX*c6),d=-6.*EPS*SIX*s6;
  return e*e*g+e*d*vec2(-g.y,g.x);
}
void main(){
  vec4 c=at(0.,0.),r=at(1.,0.),l=at(-1.,0.),t=at(0.,1.),b=at(0.,-1.),rt=at(1.,1.),lt=at(-1.,1.),rb=at(1.,-1.),lb=at(-1.,-1.);
  vec2 uv=gl_FragCoord.xy*px;
  // liquid next to ice freezes the way that ice is turned
  float ang=c.b;
  if(c.r<.04){float m=c.r;
    if(r.r>m){m=r.r;ang=r.b;}if(l.r>m){m=l.r;ang=l.b;}if(t.r>m){m=t.r;ang=t.b;}if(b.r>m){m=b.r;ang=b.b;}
    if(rt.r>m){m=rt.r;ang=rt.b;}if(lt.r>m){m=lt.r;ang=lt.b;}if(rb.r>m){m=rb.r;ang=rb.b;}if(lb.r>m){m=lb.r;ang=lb.b;}}
  vec2 turn=vec2(cos(ang),sin(ang));
  vec2 R=flow(vec2(r.r-c.r,.25*(t.r+rt.r-b.r-rb.r))/H,turn),L=flow(vec2(c.r-l.r,.25*(t.r+lt.r-b.r-lb.r))/H,turn);
  vec2 T=flow(vec2(.25*(r.r+rt.r-l.r-lt.r),t.r-c.r)/H,turn),B=flow(vec2(.25*(r.r+rb.r-l.r-lb.r),c.r-b.r)/H,turn);
  float n=h21(gl_FragCoord.xy+fract(now*7.13)*vec2(311.,173.))-.5;
  float push=.2864789*atan(10.*(1.-c.g))+rough*n;
  float dp=((R.x-L.x+T.y-B.y)/H+c.r*(1.-c.r)*(c.r-.5+push))*dt/TAU;
  float p=clamp(c.r+dp,0.,1.);
  float lap=((r.g+l.g+t.g+b.g)*.6666667+(rt.g+lt.g+rb.g+lb.g)*.1666667-c.g*3.3333333)/(H*H);
  float w=c.g+dt*lap+LATENT*(p-c.r)-dt*cool*c.g;
  float when=p<.5?now:c.a;
  for(int i=0;i<seeds;i++){vec2 d=uv-seed[i].xy;if(dot(d,d)<seed[i].w*seed[i].w&&c.r<.5){p=1.;ang=seed[i].z;when=now;}}
  for(int i=0;i<fingers;i++){vec2 d=uv-finger[i].xy;float k=min(exp(-dot(d,d)/(finger[i].z*finger[i].z))*finger[i].w,1.);p*=1.-k;w=mix(w,1.35,k);}
  o=vec4(p,w,ang,when);
}`;

const LOOK = `#version 300 es
precision highp float;precision highp sampler2D;
out vec4 o;
${BODY}${ENV}${FILM_UV}
uniform sampler2D ice;uniform float on,now;uniform vec2 yaw;uniform vec4 hole;uniform float holeSeed;
vec3 turn(vec3 d){return vec3(yaw.x*d.x+yaw.y*d.z,d.y,-yaw.y*d.x+yaw.x*d.z);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// smooth reads: the edge of a crystal is a line, not a row of steps
vec4 at(vec2 uv){
  vec2 sz=vec2(textureSize(ice,0)),p=uv*sz-.5,i=floor(p),f=p-i;
  vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;
  vec2 a=(i-.5)/sz,b=(i+.5+w2/w12)/sz,c=(i+2.5)/sz;
  vec4 s=textureLod(ice,vec2(b.x,a.y),0.)*w12.x*w0.y+textureLod(ice,vec2(a.x,b.y),0.)*w0.x*w12.y+textureLod(ice,b,0.)*w12.x*w12.y
        +textureLod(ice,vec2(c.x,b.y),0.)*w3.x*w12.y+textureLod(ice,vec2(b.x,c.y),0.)*w12.x*w3.y;
  return s/(w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y);
}
// light on one side of the bubble. n: which way it faces, d: the ray, e: the two directions of the film there
vec4 crystal(vec2 uv,vec3 n,vec3 d,vec3 ex,vec3 ey,float melt){
  float px=1./float(textureSize(ice,0).x);
  vec4 f=at(uv);
  float solid=smoothstep(.38+melt,.62+melt,f.r);
  if(solid<.004)return vec4(0.);
  vec4 near=textureLod(ice,uv,0.);
  float gx=textureLod(ice,uv+vec2(px*1.5,0.),0.).r-textureLod(ice,uv-vec2(px*1.5,0.),0.).r,gy=textureLod(ice,uv+vec2(0.,px*1.5),0.).r-textureLod(ice,uv-vec2(0.,px*1.5),0.).r;
  // every crystal lies at its own slight angle, and is ridged where it stopped to breathe
  float id=near.b*37.;vec2 lie=vec2(sin(id),cos(id*1.7))*.16;
  float ring=sin(f.a*3.4),ribs=sin(f.a*21.);
  vec3 N=normalize(n-(ex*(gx*.55-lie.x)+ey*(gy*.55-lie.y))*sign(dot(n,-d)));
  float c=clamp(dot(N,-d),0.,1.),rim=1.-clamp(dot(n,-d),0.,1.);
  vec3 soft=env(turn(N),7.),shine=env(turn(reflect(d,N)),4.);
  float through=.30+.16*ring*ring+.05*ribs;
  vec3 col=vec3(.80,.91,1.)*(soft*.34+.055)*(through+.55*rim*rim)+shine*(.05+.65*pow(1.-c,4.));
  col+=vec3(.85,.94,1.)*abs(gx*N.x+gy*N.y)*.30*(soft+.12);                       // the cut edges catch it
  float spark=h21(floor(uv/px*1.7)+floor(id*9.));
  col+=vec3(1.,.97,.92)*smoothstep(.988,1.,spark)*pow(.5+.5*sin(spark*911.+now*1.7+dot(N,vec3(41.,57.,0.))),18.)*1.6;
  return vec4(col,mix(.42,.78,rim*rim))*solid;
}
void main(){
  vec2 q=(gl_FragCoord.xy-.5*res)/res.y;
  vec3 rd=normalize(camR*vec3(q+shift,-focal)),oc=camP-ball.xyz,n0,n1;float D0,D1,cov=meet(oc,rd,n0,n1,D0,D1);
  if(cov<=0.)discard;
  vec3 zc=normalize(oc),xc=normalize(cross(vec3(0,1,0),zc)),yc=cross(zc,xc);
  vec3 l0=vec3(dot(n0,xc),dot(n0,yc),max(dot(n0,zc),0.)),l1=vec3(-dot(n1,xc),dot(n1,yc),abs(dot(n1,zc)));
  float k0=1.,k1=1.;
  if(hole.w>0.){                               // it does not draw back like liquid does: it breaks, piece by piece
    k0=step(hole.w,acos(clamp(dot(normalize(floor(n0*7.+holeSeed)+.5-holeSeed),hole.xyz),-1.,1.)));
    k1=step(hole.w,acos(clamp(dot(normalize(floor(n1*7.+holeSeed)+.5-holeSeed),hole.xyz),-1.,1.)));
  }
  float melt=(1.-on)*.62;
  vec2 u1=discUV(l1)-.5;u1=vec2(-.42*u1.x-.9075*u1.y,.9075*u1.x-.42*u1.y)+.5;    // the far side froze by itself
  vec4 A=crystal(discUV(l0),normalAt(n0,D0),rd,xc,yc,melt)*k0,B=crystal(u1,normalAt(n1,D1),rd,xc,yc,melt)*k1*.62;
  o=(A+B*(1.-A.a))*cov*smoothstep(0.,.25,on);
}`;

/* ---------- when it breaks ---------- */

/** A ball cut into triangles, none of them quite regular: three corners for every piece, each with the middle of its piece. */
function pieces() {
  const g = (1 + Math.sqrt(5)) / 2, unit = v => { const m = Math.hypot(...v); return v.map(x => x / m); };
  let v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let k = 0; k < 2; k++) {
    const seen = new Map(), half = (a, b) => { const key = Math.min(a, b) * 9999 + Math.max(a, b); if (!seen.has(key)) seen.set(key, v.push(unit(v[a].map((x, i) => x + v[b][i]))) - 1); return seen.get(key); };
    f = f.flatMap(([a, b, c]) => { const x = half(a, b), y = half(b, c), z = half(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; });
  }
  v = v.map(p => unit(p.map(x => x + (Math.random() - 0.5) * 0.19)));
  return new Float32Array(f.flatMap((t, i) => { const m = [0, 1, 2].map(k => (v[t[0]][k] + v[t[1]][k] + v[t[2]][k]) / 3); return t.flatMap(j => [...v[j], ...m, i]); }));
}

const SHARD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 P;layout(location=1) in vec4 C;
uniform vec3 place,hit;uniform float t,focal,aspect,speed;
out vec3 was,face,ray,edge;out float fade;flat out float id;
float h(float n){return fract(sin(n*127.1)*43758.5453);}
vec3 spin(vec3 v,vec3 a,float w){float c=cos(w),s=sin(w);return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c);}
void main(){
  id=C.w;vec3 m=C.xyz,out_=normalize(m);
  float u=t-acos(clamp(dot(out_,hit),-1.,1.))/speed;                    // the crack has to get here first
  if(u<0.){gl_Position=vec4(9.);return;}
  vec3 a=normalize(vec3(h(id),h(id+.3),h(id+.7))-.5);float w=(1.5+8.*h(id+.1)*h(id+.2))*u;
  vec3 v=out_*(.30+.55*h(id+.4))+normalize(out_-hit*.7)*.34+(vec3(h(id+.5),h(id+.6),h(id+.8))-.5)*.5;
  m+=v*(1.-exp(-1.8*u))/1.8;m.y-=.92*u*u*(.75+.5*h(id+.9));
  vec3 p=m+spin(P-C.xyz,a,w)*(1.-.25*smoothstep(.6,1.9,u));
  was=normalize(P);face=spin(mix(out_,normalize(P),.35),a,w);
  vec2 q=focal*p.xy/max(place.z-p.z,.3);ray=vec3(q,-focal);q+=place.xy;
  int k=gl_VertexID%3;edge=vec3(k==0,k==1,k==2);
  fade=1.-smoothstep(1.0+.7*h(id+.15),1.9+.7*h(id+.15),u);
  gl_Position=vec4(q.x*2./aspect,q.y*2.,0.,1.);
}`;

const SHARD_FS = `#version 300 es
precision highp float;precision highp sampler2D;
in vec3 was,face,ray,edge;in float fade;flat in float id;out vec4 o;
uniform sampler2D ice,filmT;uniform float now,thin;uniform vec2 yaw;
${ENV}${FILM}${FILM_UV}
vec3 turn(vec3 d){return vec3(yaw.x*d.x+yaw.y*d.z,d.y,-yaw.y*d.x+yaw.x*d.z);}
void main(){
  vec3 d=normalize(ray),n=normalize(was),N=normalize(face);if(dot(N,d)>0.)N=-N;
  vec2 uv=n.z>0.?discUV(n):discUV(vec3(-n.x,n.y,-n.z));
  vec4 f=textureLod(ice,uv,0.);float solid=smoothstep(.38,.62,f.r),c=clamp(dot(N,-d),0.,1.);
  vec3 F=1.-pow(1.-film(textureLod(filmT,uv,0.).r*thin,c),vec3(4.)),shine=env(turn(reflect(d,N)),1.),soft=env(turn(N),7.);
  vec3 col=F*shine*mix(1.,.55,solid)+vec3(.80,.91,1.)*(soft*.30+.05)*solid*(.45+.2*sin(f.a*3.4));
  vec3 e=edge/max(fwidth(edge),1e-5);float rim=1.-smoothstep(.4,1.9,min(e.x,min(e.y,e.z)));
  col+=vec3(.86,.94,1.)*rim*(.25+.5*shine);
  o=vec4(col,mix(.10,.42,solid)+rim*.2)*fade;
}`;

export class Frost {
  constructor(gl, size = 512) {
    this.gl = gl;
    this.f = pair(gl, size, size, 'rgba');
    this.pGrow = program(gl, GROW); this.pLook = program(gl, LOOK); this.pShard = program(gl, SHARD_FS, SHARD_VS);
    const d = pieces();
    this.count = d.length / 7; this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    for (const [i, n] of [[0, 3], [1, 4]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, i * 12); }
    gl.bindVertexArray(null);
    this.broken = null;                       // where and when it broke: {t, x, y, far, focal, hit, speed, thin}
    this.now = 0; this.on = 0;
    this.seeds = []; this.fingers = [];
    this.cool = 2.5; this.rough = 0.09;
  }

  get ready() { return this.pGrow.ready && this.pLook.ready && this.pShard.ready; }

  /** A crystal starts here (disc coordinates), turned this way. */
  seed(x, y, turned, r = 0.006) { this.seeds.push([x, y, turned, r]); }
  /** Something warm touches it. */
  warm(x, y, r, k) { if (this.fingers.length < FINGERS) this.fingers.push([x, y, r, k]); }

  /** n steps of growth. */
  step(n = 1) {
    const gl = this.gl, { p, u } = this.pGrow, d = this.f;
    gl.disable(gl.BLEND); gl.useProgram(p);
    gl.uniform2f(u.px, 1 / d.w, 1 / d.h); gl.uniform1f(u.dt, 0.0002); gl.uniform1f(u.cool, this.cool); gl.uniform1f(u.rough, this.rough);
    for (let i = 0; i < n; i++) {
      const s = this.seeds.splice(0, SEEDS), f = i ? [] : this.fingers.splice(0, FINGERS);
      gl.uniform1i(u.seeds, s.length); if (s.length) gl.uniform4fv(u.seed, s.flat());
      gl.uniform1i(u.fingers, f.length); if (f.length) gl.uniform4fv(u.finger, f.flat());
      gl.uniform1f(u.now, this.now += 0.01);
      bind(gl, 0, d.read.tex, u.s); draw(gl, d.write); d.swap();
    }
  }

  draw = (stage, s) => {
    if (this.broken) this.fall(stage, s);
    if (this.on < 0.004 || s.ballOn < 0.5) return;
    const gl = this.gl, { p, u } = this.pLook;
    gl.useProgram(p); gl.bindVertexArray(null);
    const k = stage.bindEnv(u, s);
    bind(gl, k, this.f.read.tex, u.ice);
    stage.body(u, s);
    gl.uniform1f(u.on, this.on); gl.uniform1f(u.now, s.time); gl.uniform2f(u.yaw, Math.cos(s.yaw), Math.sin(s.yaw));
    gl.uniform4fv(u.hole, s.hole); gl.uniform1f(u.holeSeed, s.holeSeed);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    draw(gl, stage.hdr, 0, 0, true);
    gl.disable(gl.BLEND);
  };

  fall(stage, s) {
    const gl = this.gl, { p, u } = this.pShard, b = this.broken;
    gl.useProgram(p);
    let k = stage.bindEnv(u, s);
    bind(gl, k++, stage.lut, u.lut); bind(gl, k++, this.f.read.tex, u.ice); bind(gl, k++, stage.sim.h.read.tex, u.filmT);
    gl.uniform3f(u.place, b.x, b.y, b.far); gl.uniform3fv(u.hit, b.hit); gl.uniform1f(u.t, b.t); gl.uniform1f(u.speed, b.speed); gl.uniform1f(u.focal, b.focal);
    gl.uniform1f(u.thin, b.thin); gl.uniform1f(u.aspect, stage.w / stage.h); gl.uniform1f(u.now, s.time); gl.uniform2f(u.yaw, Math.cos(s.yaw), Math.sin(s.yaw));
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage.hdr.fbo); gl.viewport(0, 0, stage.hdr.w, stage.hdr.h);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }

  /** Everything liquid again. Throws if the graphics driver would not have one of the shaders. */
  clear() {
    const gl = this.gl;
    for (const p of [this.pGrow, this.pLook, this.pShard]) p.u;
    for (const t of [this.f.read, this.f.write]) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    this.seeds.length = this.fingers.length = 0; this.now = 0;
  }
}
