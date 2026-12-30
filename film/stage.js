/**
 * stage.js — draws one frame.
 *
 * Order of work: sky map -> scene (bubble, wordmark, background) in linear light
 * -> additive extras (crowd, lights, droplets) -> glow -> tone, grain, screen.
 */

import { program, texture, target, bind, draw, drawSome } from './gl.js';
import { TABLE, spectrum, MAX_NM } from './optics.js';
import { FILM_UV } from './sim.js';
import { drawShore, drawShips, SKY_FS, ENV, NEAR, NEAR_EL, STRIP } from './world.js';

const LUT_W = 512, LUT_H = 48;

/**
 * film(nm, cos): reflected colour of the film. Needs `lut` bound.
 *
 * Reads that happen inside a branch use textureLod throughout. A plain texture() asks for a
 * gradient, and Direct3D then has to work out both sides of the branch for every pixel.
 *
 * Never more than 1: at a glancing angle the sum lands a little above it, and pow(1.-F, gain) of a
 * negative number is undefined. Many graphics cards answer NaN, which shows as black.
 */
export const FILM = `
uniform sampler2D lut;
vec3 film(float um,float ci){return min(textureLod(lut,vec2(clamp(um*${(1000 / MAX_NM).toFixed(6)},0.,1.)*${((LUT_W - 1) / LUT_W).toFixed(6)}+${(0.5 / LUT_W).toFixed(6)},ci),0.).rgb,1.);}
`;

/** The big bubble's shape, and where a ray through the screen goes in and comes out. Needs Stage.body(). */
export const BODY = `
uniform vec2 res;uniform vec3 camP;uniform mat3 camR;uniform float focal;uniform vec2 shift;
uniform vec4 ball;
uniform vec3 ax[4],am[4];
uniform vec4 bump[5];uniform float bumpW[5];uniform int bumps,steps;

float disp(vec3 n){
  float s=0.;
  for(int i=0;i<4;i++){float c=dot(n,ax[i]),c2=c*c;s+=dot(am[i],vec3(1.5*c2-.5,c*(2.5*c2-1.5),(35.*c2*c2-30.*c2+3.)*.125));}
  for(int i=0;i<bumps;i++){float g=1.-dot(n,bump[i].xyz);s+=bump[i].w*exp(-g*bumpW[i]);}
  return s;
}
vec3 dgrad(vec3 n){
  vec3 g=vec3(0.);
  for(int i=0;i<4;i++){float c=dot(n,ax[i]),c2=c*c;g+=ax[i]*dot(am[i],vec3(3.*c,7.5*c2-1.5,c*(17.5*c2-7.5)));}
  for(int i=0;i<bumps;i++){float q=1.-dot(n,bump[i].xyz);g+=bump[i].xyz*(bump[i].w*bumpW[i]*exp(-q*bumpW[i]));}
  return g;
}
vec3 normalAt(vec3 n,float D){vec3 g=dgrad(n);g-=n*dot(n,g);return normalize(n*(1.+D)-g);}

// oc: the camera, seen from the middle of the bubble. n0, n1: where the ray goes in and out. Returns how much of the pixel it covers.
float meet(vec3 oc,vec3 rd,out vec3 n0,out vec3 n1,out float D0,out float D1){
  float R=ball.w,b=dot(oc,rd),d2=dot(oc,oc)-b*b,reach=R*1.45;
  n0=n1=vec3(0.,0.,1.);D0=D1=0.;
  if(d2>=reach*reach)return 0.;
  // nearest approach decides the outline
  vec3 mid=oc+rd*(-b);float m=length(mid);vec3 mn=mid/max(m,1e-4);
  float D=disp(mn),rim=R*(1.+D)-m,px=1.4*max(-b,.2)/(focal*res.y),cov=smoothstep(-px,px,rim);
  if(cov<=0.)return 0.;
  float h=sqrt(max(R*R*(1.+D)*(1.+D)-d2,1e-5)),t0=-b-h,t1=-b+h;n0=n1=mn;D0=D1=D;
  for(int i=0;i<steps;i++){
    vec3 p=oc+rd*t0;float r=length(p);n0=p/r;D0=disp(n0);t0+=(r-R*(1.+D0))/max(-dot(rd,n0),.35);
    p=oc+rd*t1;r=length(p);n1=p/r;D1=disp(n1);t1-=(r-R*(1.+D1))/max(dot(rd,n1),.35);
  }
  return cov;
}
`;

const SCENE_FS = `#version 300 es
precision highp float;precision highp sampler2D;
out vec4 o;
${BODY}
uniform float ballOn,thin,gain,backGain;
uniform vec4 hole;uniform float holeRim,holeSeed,brittle;
uniform sampler2D filmT,waveT;uniform float rip;
uniform vec4 hum;                       // amplitude, order, phase, twist
uniform vec4 veil;uniform float veilOn; // where the film has drained to black: direction, offset, softness
uniform vec3 bgA,bgB;uniform float time;
uniform float split,bright,horizon,wide,grade;      // the dawn: where its edge is, how light, horizon height, lens
uniform sampler2D word;uniform vec4 wordA,wordB;uniform float wordOn,wordLod,drawn,noteOn,halves;uniform vec3 wordInk;
uniform vec2 yaw;
${ENV}${FILM}${FILM_UV}
vec3 turn(vec3 d){return vec3(yaw.x*d.x+yaw.y*d.z,d.y,-yaw.y*d.x+yaw.x*d.z);}
#ifdef YOU
uniform sampler2D you;uniform float youOn;uniform vec2 reach;
// You are in front of it and a little above, so the near side has you over the horizon and the far side, which turns
// everything over, has you under it. d: where the mirror looks. a: how much of what it sees is you.
vec4 you_(vec3 d){
  vec2 p=(vec2(atan(d.x+1e-9,d.z),asin(clamp(d.y,-1.,1.)))-vec2(0.,.60))/reach;
  float a=smoothstep(1.,.66,length(p*vec2(1.,1.04)))*youOn;
  vec3 c=textureLod(you,.5+.5*vec2(-p.x,p.y),0.).rgb;
  return vec4(c*(c*(c*.305306011+.682171111)+.012522878)*2.7,a);
}
#endif

// smooth reads of the film: bands are steep, bilinear shows its diamonds
float filmAt(vec2 uv){
  vec2 sz=vec2(textureSize(filmT,0)),p=uv*sz-.5,i=floor(p),f=p-i;
  vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2;
  vec2 a=(i-.5)/sz,b=(i+.5+w2/w12)/sz,c=(i+2.5)/sz;
  float s=textureLod(filmT,vec2(b.x,a.y),0.).r*w12.x*w0.y+textureLod(filmT,vec2(a.x,b.y),0.).r*w0.x*w12.y+textureLod(filmT,b,0.).r*w12.x*w12.y
         +textureLod(filmT,vec2(c.x,b.y),0.).r*w3.x*w12.y+textureLod(filmT,vec2(b.x,c.y),0.).r*w12.x*w3.y;
  float k=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y;
  return max(s/k,.002);
}
// a voice makes standing waves: six crossed plane waves, a quasi-crystal on the sphere
float voice(vec3 n){
  float k=hum.y,p=hum.z,s=0.;
  s+=cos(k*dot(n,vec3(.5257,.8507,0.))+p);s+=cos(k*dot(n,vec3(-.5257,.8507,0.))-p);
  s+=cos(k*dot(n,vec3(0.,.5257,.8507))+p*.7);s+=cos(k*dot(n,vec3(0.,-.5257,.8507))-p*.7);
  s+=cos(k*dot(n,vec3(.8507,0.,.5257))+p*1.3);s+=cos(k*dot(n,vec3(.8507,0.,-.5257))-p*1.3);
  return s/6.;
}
vec3 wire(vec2 q){                      // coverage, drawing order, place along the wire
  if(wordOn<.002)return vec3(0.);
  vec2 a=(q-wordA.xy)/wordA.zw,b=(q-wordB.xy)/wordB.zw;
  vec3 c=vec3(0.);
  if(all(greaterThan(a,vec2(.004)))&&all(lessThan(a,vec2(.996))))c+=textureLod(word,vec2(a.x/halves,a.y),wordLod).rgb;
  if(all(greaterThan(b,vec2(.004)))&&all(lessThan(b,vec2(.996))))c+=textureLod(word,vec2(b.x*.5+.5,b.y),wordLod).rgb;
  return c;
}
float bent(vec3 t){return t.r<.002?0.:t.r*smoothstep(drawn+.004,drawn-.012,t.g/t.r);}
vec3 wet(vec3 t){                            // the wire is wet, and the colour runs along it
  vec3 f=film(.15+.47*(.5+.5*sin(6.2831853*(t.b/max(t.r,.01)*.55+time*.035))),.93);
  return mix(vec3(1.),f/max(max(f.r,max(f.g,f.b)),1e-4),.40)*wordInk*wordOn;
}
vec3 letters(vec2 q,vec2 d){
  vec3 m=wire(q+d);float g=bent(m);
  if(dot(d,d)<1e-9)return g*wet(m);
  return vec3(bent(wire(q+d*.72)),g,bent(wire(q+d*1.28)))*wet(m);
}
vec3 dawn(vec2 q){
  vec3 d=normalize(vec3(-q.x,q.y-horizon,wide));
  vec3 c=env(d,max(0.,log2(652./(wide*res.y))))*bright;
  c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,grade);
  return max(c,0.)*mix(vec3(1.10,.94,.88),vec3(.80,.93,1.18),smoothstep(-.02,.42,abs(q.y-horizon)));
}
vec3 ground(vec2 q){
  float r=length((q-vec2(0.,-.12))*vec2(.62,1.));
  vec3 c=mix(bgA,bgB,smoothstep(1.25,.05,r));
  if(split>-.5){
    float e=q.y-split;
    if(e<.004)c=mix(dawn(q),c,smoothstep(-.001,.001,e));
    vec3 f=film(.22+.5*(.5+.5*sin(q.x*3.1+time*.25)),.8);
    c+=f/max(max(f.r,max(f.g,f.b)),1e-4)*(exp(-abs(e)*res.y*.42)*.9+exp(-max(e,0.)*26.)*.05*step(0.,e))*smoothstep(-.5,-.46,split);
  }
  return c;
}
void main(){
  vec2 q=(gl_FragCoord.xy-.5*res)/res.y;
  vec3 rd=normalize(camR*vec3(q+shift,-focal));
  vec3 col=ground(q);
  float R=ball.w;vec3 oc=camP-ball.xyz;float b=dot(oc,rd);
  bool hit=false;
  if(ballOn>.001){
    vec3 n0,n1;float D0,D1,cov=meet(oc,rd,n0,n1,D0,D1);
    if(cov>0.){
      vec3 N0=normalAt(n0,D0),N1=normalAt(n1,D1);
      vec3 zc=normalize(oc),xc=normalize(cross(vec3(0,1,0),zc)),yc=cross(zc,xc);
      vec3 l0=vec3(dot(n0,xc),dot(n0,yc),dot(n0,zc)),l1=vec3(-dot(n1,xc),dot(n1,yc),abs(dot(n1,zc)));
      l0.z=max(l0.z,0.);
      vec2 u0=discUV(l0),u1=discUV(l1);
      // ripples lean the mirror
      vec2 e=vec2(1.5/float(textureSize(waveT,0).x),0.);
      float w0=textureLod(waveT,u0,0.).r;
      vec2 g0=vec2(textureLod(waveT,u0+e.xy,0.).r-w0,textureLod(waveT,u0+e.yx,0.).r-w0)*rip;
      N0=normalize(N0-(xc*g0.x+yc*g0.y));
      float th0=filmAt(u0)*thin,th1=textureLod(filmT,u1,0.).r*thin;
      if(veilOn>.001){                        // film this thin reflects nothing at all
        float v=smoothstep(-veil.w,veil.w,dot(q,veil.xy)-veil.z+(th0-.4)*.16);
        v=mix(1.,v*v*(1.4-.4*v)+.004,veilOn);th0*=v;th1*=v;
      }
      if(hum.x>.001){
        float a=voice(n0),x=voice(normalize(n0+xc*.02))-a,y=voice(normalize(n0+yc*.02))-a;
        N0=normalize(N0-(xc*x+yc*y)*hum.x*11.);th0*=max(.05,1.+a*hum.x*2.1);
        float a1=voice(n1);N1=normalize(N1+(xc*a1-yc*a1)*hum.x*.4);
      }
      // the hole that opens when it bursts
      float k0=1.,k1=1.;vec3 edge=vec3(0.);
      if(hole.w>0.){
        vec3 hx=normalize(cross(hole.xyz,vec3(.13,.97,.21))),hy=cross(hole.xyz,hx);
        for(int s=0;s<2;s++){
          vec3 n=s==0?n0:n1;float a=acos(clamp(dot(n,hole.xyz),-1.,1.)),ph=atan(dot(n,hy),dot(n,hx));
          float dd=a-hole.w*(1.+.030*sin(ph*3.+holeSeed)+.016*sin(ph*7.-holeSeed*2.));
          float keep=smoothstep(-.003,.006,dd);
          // the rim gathers what it eats, so it is thick and round
          float band=exp(-max(dd,0.)*mix(30.,12.,holeRim))*step(0.,dd);
          float tb=(dd-.012)*95.,tube=exp(-tb*tb);              // not pow(): tb is negative inside the hole, and that draws black on real graphics cards
          // and it leaves threads behind that neck off into drops
          float N=mix(26.,40.,float(s)),f=ph/6.2831853*N+holeSeed*3.,id=floor(f),x=fract(f)-.5;
          float r1=fract(sin(id*127.1+holeSeed)*43758.5),r2=fract(sin(id*311.7+holeSeed)*24634.6);
          float len=(.05+.26*r1*r1)*max(smoothstep(.12,.7,hole.w),1e-4),al=-dd/len;
          float side=abs(x-(r2-.5)*.55)*6.2831853/N*max(sin(a),.05);
          float hw=.0085*mix(1.,.30,al)*(1.+.35*sin(al*9.+r1*20.));
          float thread=smoothstep(hw,hw*.35,side)*step(0.,al)*step(al,1.);
          thread=max(thread,smoothstep(.016*(.5+r2),.006*(.5+r2),length(vec2(side,(al-1.)*len))));
          vec3 wetc=vec3(.80,.88,1.)*(.25+.9*smoothstep(hw,0.,abs(side-hw*.3)));
          if(s==0){k0=keep;th0=mix(th0,1.25,band*.8);edge+=vec3(.92,.96,1.)*tube*1.5+wetc*thread*(1.-keep);}
          else{k1=keep;th1=mix(th1,1.25,band*.8);edge+=(vec3(.7,.8,1.)*tube*.7+wetc*thread*(1.-keep)*.45)*(1.-k0*.5);}
        }
      }
      float c0=clamp(-dot(rd,N0),0.,1.),c1=clamp(dot(rd,N1),0.,1.);
      vec3 F0=film(th0,c0)*k0,F1=film(th1,c1)*k1;
      // what is behind it is bent a little, and split where the wall is steep
      float w=pow(1.-c0,2.2);
      vec2 bend=-normalize(l0.xy+1e-5)*w*.055*k0;
      vec3 through=ground(q+bend)+letters(q,bend)*(1.-noteOn);
      vec3 m0=reflect(rd,N0),m1=reflect(rd,-N1),r0=turn(m0),r1=turn(m1);
      float foot=2.*max(-b,.2)/(focal*res.y*R)*652.;
      vec3 e0=env(r0,max(0.,log2(foot/sqrt(max(c0,.05)))-.6)),e1=env(r1,max(0.,log2(foot/sqrt(max(c1,.05)))-.2));
      vec3 G0=1.-pow(1.-F0,vec3(gain)),G1=1.-pow(1.-F1,vec3(gain*backGain));
#ifdef YOU
      vec4 y0=you_(m0),y1=you_(m1);                                    // a face needs a steadier mirror than a sunrise does
      e0=mix(e0,y0.rgb,y0.a);G0=mix(G0,vec3(dot(G0,vec3(.33)))*.7+.18,y0.a*.58);
      e1=mix(e1,y1.rgb,y1.a);G1=mix(G1,vec3(dot(G1,vec3(.33)))*.8+.10,y1.a*.40);
#endif
      vec3 c=through*(1.-G1)+e1*G1;
      c=c*(1.-G0)+e0*G0;
      if(noteOn>.001)c=mix(c,max(wordInk,0.),bent(wire(q-g0*.02+bend*.4))*noteOn*k0);
      c+=edge*.42*smoothstep(3.1,1.6,hole.w)*(1.-brittle);
      col=mix(col+letters(q,vec2(0.))*(1.-noteOn),c,cov*ballOn);
      hit=true;
    }
  }
  if(!hit)col+=letters(q,vec2(0.))*(1.-noteOn);
  o=vec4(max(col,0.),1.);
}`;

const DOWN_FS = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D s;uniform vec2 px;uniform float first;
vec3 t(vec2 u){vec3 c=texture(s,u).rgb;return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.12):c;}
void main(){vec2 u=gl_FragCoord.xy*px*2.;vec2 d=px;
 vec3 c=t(u)*.25+(t(u+d*vec2(-1,-1))+t(u+d*vec2(1,-1))+t(u+d*vec2(-1,1))+t(u+d*vec2(1,1)))*.125
 +(t(u+d*vec2(-2,0))+t(u+d*vec2(2,0))+t(u+d*vec2(0,-2))+t(u+d*vec2(0,2)))*.0625;o=vec4(c,1);}`;
const UP_FS = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D s;uniform vec2 px;uniform float k;
void main(){vec2 u=gl_FragCoord.xy*px;vec2 d=px*1.0;
 vec3 c=texture(s,u).rgb*4.+(texture(s,u+vec2(d.x,0)).rgb+texture(s,u-vec2(d.x,0)).rgb+texture(s,u+vec2(0,d.y)).rgb+texture(s,u-vec2(0,d.y)).rgb)*2.
 +texture(s,u+d).rgb+texture(s,u-d).rgb+texture(s,u+vec2(d.x,-d.y)).rgb+texture(s,u+vec2(-d.x,d.y)).rgb;o=vec4(c/16.*k,1);}`;
const OUT_FS = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform sampler2D s,g;uniform vec2 res;uniform float glow,expo,time,fade,vig;uniform vec3 wash;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec2 u=gl_FragCoord.xy/res;
  vec3 c=texture(s,u).rgb;
  c=mix(c,texture(g,u).rgb,glow);
  vec2 v=u-.5;c*=1.-vig*dot(v,v)*1.5;
  c*=expo;
  // shoulder on luminance keeps the interference hues, a touch per channel keeps highlights honest
  float L=dot(c,vec3(.2126,.7152,.0722));
  vec3 a=c*((1.-exp(-L*1.15))/max(L*1.15,1e-4))*1.08,b=1.-exp(-c*1.25);
  c=mix(a,b,.62);
  c=mix(wash,c,fade);
  c=clamp(c,0.,1.);
  c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
  float n=h(gl_FragCoord.xy+fract(time)*vec2(61.7,113.1))+h(gl_FragCoord.xy+fract(time*1.3)*vec2(17.3,71.9)+37.)-1.;
  o=vec4(c+n*(.0085+.004*(1.-c)),1);
}`;

export class Stage {
  /** scene: false gives just the world and the colours, for pages that draw their own bubbles. */
  constructor(gl, sim, { skyW = 1024, shoreW = 4096, scene = true } = {}) {
    this.gl = gl; this.sim = sim;
    this.pTable = program(gl, TABLE);
    this.sky = target(gl, skyW, skyW / 2, 'rgba', { wrapS: gl.REPEAT });
    const sprite = (cv, repeat) => {
      const x = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    };
    this.sprite = sprite;
    this.shore = sprite(drawShore(shoreW, shoreW / 16), true);
    this.ships = sprite(drawShips(), false);
    this.near = texture(gl, 1, 1, 'rgba8', { data: new Uint8Array(4) });
    this.nearOn = 0;
    this.shoreW = shoreW;
    this.word = texture(gl, 1, 1, 'rgba8', { data: new Uint8Array(4) });
    this.pSky = program(gl, SKY_FS);
    if (scene) { this.pScene = program(gl, SCENE_FS); this.pDown = program(gl, DOWN_FS); this.pUp = program(gl, UP_FS); this.pOut = program(gl, OUT_FS); }
    this.layers = [];
  }

  resize(w, h, scale) {
    const gl = this.gl;
    this.w = w; this.h = h;
    const sw = Math.max(2, Math.round(w * scale)), sh = Math.max(2, Math.round(h * scale));
    if (this.hdr && this.hdr.w === sw && this.hdr.h === sh) return;
    this.hdr?.free(); this.glow?.forEach(g => g.free());
    this.hdr = target(gl, sw, sh, 'rgba');
    this.glow = [];
    let gw = sw, gh = sh;
    for (let i = 0; i < 6 && Math.min(gw, gh) > 12; i++) {
      gw = Math.ceil(gw / 2); gh = Math.ceil(gh / 2);
      this.glow.push(target(gl, gw, gh, 'light'));
    }
  }

  /** A square of words, or two side by side: the left and the right of the name. */
  setWord(canvas) {
    const gl = this.gl;
    this.halves = canvas.width / canvas.height;
    gl.bindTexture(gl.TEXTURE_2D, this.word);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  /** The shoreline again, close up, for the scenes that look straight at it. */
  sharpen() {
    if (this.nearOn) return;
    const w = this.shoreW, h = Math.round((w * (STRIP.hi - STRIP.lo)) / (2 * NEAR) / 1.35);
    this.gl.deleteTexture(this.near);
    this.near = this.sprite(drawShore(w, h, NEAR), false);
    this.nearOn = 1;
  }

  /** Clouds and water take their time, so each frame redraws a band of the sky, unless the light has moved on too far for that. */
  bakeSky(time, day, close) {
    const gl = this.gl, { p, u } = this.pSky;
    if (!this.lut) this.bakeTable();
    gl.useProgram(p);
    gl.uniform1f(u.time, time); gl.uniform1f(u.day, day);
    const paint = (map, w, h, seconds) => {
      const dt = time - map.time, near = dt >= 0 && dt < 0.4 && Math.abs(day - map.day) <= (dt ? 0.04 : 0);
      if (!near || !map.row) map.day = day;
      map.time = time;
      gl.uniform2f(u.res, map.w, map.h); gl.uniform4f(u.win, 0, 0, w, h);
      drawSome(gl, map, near ? dt / seconds : 1);
    };
    paint(this.sky, Math.PI * 2, Math.PI, 0.13);
    if (close) paint(this.skyN ??= target(gl, 1024, 640, 'rgba'), 2 * NEAR, 2 * NEAR_EL, 0.07);
  }

  /** Every colour a film can have. Once is enough. */
  bakeTable() {
    const gl = this.gl, { p, u } = this.pTable, { band, rgb } = spectrum(gl.space), table = target(gl, LUT_W, LUT_H, 'rgba');
    gl.useProgram(p);
    gl.uniform2f(u.size, LUT_W, LUT_H); gl.uniform3fv(u.band, band); gl.uniformMatrix3fv(u.rgb, false, rgb);
    draw(gl, table);
    this.lut = table.tex;
  }

  /** Everything env() needs. Returns the next free texture unit. */
  bindEnv(u, s, unit = 0) {
    const gl = this.gl;
    bind(gl, unit, this.sky.tex, u.sky); bind(gl, unit + 1, this.shore, u.shore); bind(gl, unit + 2, this.ships, u.ships); bind(gl, unit + 3, this.near, u.near); bind(gl, unit + 4, (this.skyN || this.sky).tex, u.skyN);
    gl.uniform1f(u.nearOn, this.nearOn); gl.uniform1f(u.skyOn, s.close && this.skyN ? 1 : 0);
    gl.uniform4fv(u.ship, s.ships);
    const d = s.day;
    const mix = (a, b, c) => a.map((v, i) => (d < 1 ? v + (b[i] - v) * d : b[i] + (c[i] - b[i]) * (d - 1)));
    gl.uniform3fv(u.shoreInk, mix([0.020, 0.026, 0.055], [0.070, 0.050, 0.070], [0.16, 0.18, 0.24]));
    gl.uniform3fv(u.shoreHaze, mix([0.62, 0.46, 0.56], [1.9, 1.35, 1.05], [2.2, 2.2, 2.2]));
    gl.uniform1f(u.lamps, Math.max(0, 1.7 - d * 1.1));
    return unit + 5;
  }

  /** The same scene with somebody in front of it. Few people ask, so it is not compiled until one does. */
  face(you) { this.you = you; this.pYou ??= program(this.gl, SCENE_FS.replace('\n', '\n#define YOU\n')); }

  /** Everything BODY needs. */
  body(u, s) {
    const gl = this.gl;
    gl.uniform2f(u.res, this.hdr.w, this.hdr.h);
    gl.uniform3fv(u.camP, s.camP); gl.uniformMatrix3fv(u.camR, false, s.camR); gl.uniform1f(u.focal, s.focal); gl.uniform2fv(u.shift, s.shift);
    gl.uniform4fv(u.ball, s.ball); gl.uniform3fv(u.ax, s.axes); gl.uniform3fv(u.am, s.modes);
    // The rounder it is, the fewer steps a ray needs to land on it: always to well under a tenth of a pixel.
    let bend = 0;
    for (const m of s.modes) bend += Math.abs(m);
    for (let i = 0; i < s.dents; i++) bend += 3 * Math.abs(s.bumps[i * 4 + 3]);
    gl.uniform1i(u.steps, bend < 0.012 ? 1 : bend < 0.05 ? 2 : bend < 0.1 ? 3 : 4);
    gl.uniform1i(u.bumps, s.dents); gl.uniform4fv(u.bump, s.bumps); gl.uniform1fv(u.bumpW, s.bumpW);
  }

  render(s) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    this.bakeSky(s.time, s.day, s.close);

    const { p, u } = this.you?.level && this.pYou.ready ? this.pYou : this.pScene;
    gl.useProgram(p);
    let k = this.bindEnv(u, s);
    bind(gl, k++, this.lut, u.lut); bind(gl, k++, this.sim.h.read.tex, u.filmT); bind(gl, k++, this.sim.w.read.tex, u.waveT); bind(gl, k++, this.word, u.word);
    if (u.you) { bind(gl, k++, this.you.tex, u.you); gl.uniform1f(u.youOn, this.you.level); gl.uniform2fv(u.reach, this.you.reach); }
    this.body(u, s);
    gl.uniform1f(u.ballOn, s.ballOn); gl.uniform1f(u.thin, s.thin); gl.uniform1f(u.gain, s.gain); gl.uniform1f(u.backGain, s.backGain);
    gl.uniform4fv(u.hole, s.hole); gl.uniform1f(u.holeRim, s.holeRim); gl.uniform1f(u.holeSeed, s.holeSeed); gl.uniform1f(u.brittle, s.brittle);
    gl.uniform1f(u.rip, s.ripple); gl.uniform4fv(u.hum, s.hum); gl.uniform4fv(u.veil, s.veil); gl.uniform1f(u.veilOn, s.veilOn);
    gl.uniform3fv(u.bgA, s.bgA); gl.uniform3fv(u.bgB, s.bgB);
    gl.uniform1f(u.split, s.split); gl.uniform1f(u.bright, s.bright); gl.uniform1f(u.horizon, s.horizon); gl.uniform1f(u.wide, s.wide); gl.uniform1f(u.grade, s.grade); gl.uniform1f(u.noteOn, s.noteOn);
    gl.uniform4fv(u.wordA, s.wordA); gl.uniform4fv(u.wordB, s.wordB); gl.uniform1f(u.wordOn, s.wordOn); gl.uniform1f(u.drawn, s.drawn); gl.uniform1f(u.halves, this.halves || 1);
    gl.uniform1f(u.wordLod, Math.max(0, Math.log2(1024 / Math.max(1, s.wordA[2] * this.hdr.h)) - 0.35) + s.noteBlur); gl.uniform3fv(u.wordInk, s.wordInk);
    gl.uniform2f(u.yaw, Math.cos(s.yaw), Math.sin(s.yaw)); gl.uniform1f(u.time, s.time);
    draw(gl, this.hdr);

    for (const layer of this.layers) layer(this, s);

    // glow
    gl.disable(gl.BLEND);
    gl.useProgram(this.pDown.p);
    let src = this.hdr;
    this.glow.forEach((g, i) => {
      gl.uniform2f(this.pDown.u.px, 0.5 / g.w, 0.5 / g.h); gl.uniform1f(this.pDown.u.first, i === 0 ? 1 : 0);
      bind(gl, 0, src.tex, this.pDown.u.s); draw(gl, g); src = g;
    });
    gl.useProgram(this.pUp.p);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.glow.length - 1; i > 0; i--) {
      const d = this.glow[i - 1];
      gl.uniform2f(this.pUp.u.px, 1 / d.w, 1 / d.h); gl.uniform1f(this.pUp.u.k, 0.86);
      bind(gl, 0, this.glow[i].tex, this.pUp.u.s); draw(gl, d, 0, 0, true);
    }
    gl.disable(gl.BLEND);

    const O = this.pOut;
    gl.useProgram(O.p);
    bind(gl, 0, this.hdr.tex, O.u.s); bind(gl, 1, this.glow[0].tex, O.u.g);
    gl.uniform2f(O.u.res, this.w, this.h); gl.uniform1f(O.u.glow, s.glow); gl.uniform1f(O.u.expo, s.expo); gl.uniform1f(O.u.time, s.time);
    gl.uniform1f(O.u.fade, s.fade); gl.uniform1f(O.u.vig, s.vig); gl.uniform3fv(O.u.wash, s.wash);
    draw(gl, null, this.w, this.h);
  }
}

export const defaults = () => ({
  time: 0, day: 0.45, yaw: 0,
  ships: new Float32Array([-0.10, 0.075, 0, 1, 0.20, 0.05, 1, 1, 0.36, 0.035, 2, -1]),
  camP: [0, 0, 4.6], camR: [1, 0, 0, 0, 1, 0, 0, 0, 1], focal: 1.9, shift: [0, 0],
  ball: [0, 0, 0, 1], ballOn: 1, thin: 1, gain: 5, backGain: 0.6,
  axes: new Float32Array([0, 1, 0, 1, 0, 0, 0, 0, 1, 0.577, 0.577, 0.577]), modes: new Float32Array(12),
  bumps: new Float32Array(20), bumpW: new Float32Array(5).fill(20), dents: 0,
  hole: [0, 0, 1, 0], holeRim: 0, holeSeed: 0, brittle: 0,
  ripple: 1, hum: [0, 12, 0, 0], veil: [1, 0, 0, 0.3], veilOn: 0,
  bgA: [0.0010, 0.0013, 0.0036], bgB: [0.0052, 0.0060, 0.0150], split: -1, bright: 0.42, horizon: -0.10, wide: 1.05, grade: 1.75, close: false, noteOn: 0, noteBlur: 0,
  wordA: [0, 0, 1, 1], wordB: [0, 0, 1, 1], wordOn: 0, drawn: 1.1, wordInk: [0.86, 0.86, 0.9],
  glow: 0.10, expo: 1, fade: 1, vig: 0.35, wash: [0, 0, 0],
});
