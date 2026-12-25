// The crowd. Thousands of words, all of them "we" in some language, printed in
// three inks that multiply where they overlap. Nothing here ever draws in black:
// black is what happens when enough voices stand in the same place.

import { clamp, smooth, TAU } from './kit.js';

const INKS = [[1, 0.239, 0.545], [0, 0.639, 1], [1, 0.851, 0], [0, 0, 0]]; // pink, blue, yellow, black
const SOLID = 63; // atlas cell that is simply filled

const VERT = `#version 300 es
layout(location=0) in vec4 box;    // centre, size
layout(location=1) in vec2 turn;   // angle, word + ink * 64
uniform vec2 res;
uniform vec3 inks[4];
uniform vec4 cell[64];
uniform vec4 wave;                 // x, y, radius, strength
out vec2 uv;
flat out vec3 ink;
void main() {
  vec2 k = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1);
  float d = (distance(box.xy, wave.xy) - wave.z) / 90.0;
  vec2 o = k * box.zw * 0.5 * (1.0 + wave.w * exp(-d * d));
  float s = sin(turn.x), c = cos(turn.x);
  vec2 p = (box.xy + vec2(o.x * c - o.y * s, o.x * s + o.y * c)) / res * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  int id = int(turn.y + 0.5);
  vec4 r = cell[id & 63];
  uv = mix(r.xy, r.zw, k * 0.5 + 0.5);
  ink = inks[id >> 6];
}`;
const FRAG = `#version 300 es
precision mediump float;
uniform sampler2D atlas;
in vec2 uv;
flat in vec3 ink;
out vec4 colour;
void main() {
  float a = texture(atlas, uv).r, w = max(fwidth(a) * 0.7, 0.02);
  colour = vec4(mix(vec3(1.0), ink, smoothstep(0.5 - w, 0.5 + w, a)), 1.0);
}`;

export class Crowd {
  constructor(canvas, T, n, atlas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    Object.assign(this, { canvas, gl, T, n, n0: n, size: atlas, words: T.voices });
    for (const k of ['x', 'y', 'vx', 'vy', 'h', 'w', 'a', 'tx', 'ty', 'th', 'tw', 'drift', 'wrap', 'delay', 'stiff', 'r1', 'r2']) this[k] = new Float32Array(n);
    this.word = new Uint8Array(n);
    this.next = new Uint8Array(n);
    this.group = new Uint8Array(n);
    this.byInk = [[], [], []];
    for (let i = 0; i < n; i++) {
      this.r1[i] = Math.random();
      this.r2[i] = Math.random();
      this.word[i] = this.next[i] = Math.random() * this.words.length;
      this.byInk[i % 3].push(i);
    }
    this.dyn = new Float32Array((n + 1) * 6);
    this.#setup();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { this.#setup(); this.resize(this.W, this.H, this.dpr); });

    this.t = this.t0 = 0;
    this.dur = 1;
    this.heat = 0;
    this.cam = { x: 0, y: 0, z: 1 };
    this.voice = null;                              // the one black word: { x, y, w, h }
    this.wave = { x: 0, y: 0, r: -1e4, a: 0 };
    this.pointer = { x: -1e4, y: -1e4, r: 120, p: 0 };
    this.hand = { x: -1e4, y: -1e4, v: 0 };
    this.shout = 2;
    this.tongue = -1;                               // the one language everybody is speaking, if any
    this.late = 16; this.watched = this.eased = 0;  // how well we are keeping up
    this.tilt = 0;                                  // turns every word at once
    this.shift = Array.from({ length: 32 }, () => [0, 0]); // whole letters can bob or sail
    this.flow = new Float32Array(GX * GY * 2);
  }

  #setup() {
    const { gl } = this;
    this.#atlas(this.size);
    this.#program();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.dyn.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
    gl.vertexAttribDivisor(1, 1);
  }

  // Every word is rasterised once from its outline. Mipmaps and a sharpening step
  // in the shader keep it crisp from 6 to 400 pixels.
  #atlas(size) {
    const { gl, words } = this;
    const cv = document.createElement('canvas');
    const k = size / 4096, H = 150 * k, pad = 14 * k;
    cv.width = size;
    cv.height = size / 2;
    const g = cv.getContext('2d', { willReadFrequently: true });
    let x = pad, y = pad;
    this.uv = [];
    for (const { b, d } of words) {
      const s = H / (b[3] - b[1]), w = (b[2] - b[0]) * s;
      if (x + w + pad > size) { x = pad; y += H + pad * 2; }
      g.save();
      g.translate(x - b[0] * s, y - b[1] * s);
      g.scale(s, s);
      g.fill(new Path2D(d));
      g.restore();
      this.uv.push([x / size, y / cv.height, (x + w) / size, (y + H) / cv.height, w / H]);
      x += w + pad * 2;
    }
    g.fillRect(size - 40 * k, cv.height - 40 * k, 40 * k, 40 * k);
    this.uv[SOLID] = [1 - 24 / 4096, 1 - 24 / 2048, 1 - 16 / 4096, 1 - 16 / 2048, 1];
    const px = g.getImageData(0, 0, size, cv.height).data, mask = new Uint8Array(size * cv.height);
    for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3];
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, cv.height, 0, gl.RED, gl.UNSIGNED_BYTE, mask);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    cv.width = 0;
  }

  #program() {
    const { gl } = this, p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    gl.useProgram(p);
    const u = n => gl.getUniformLocation(p, n);
    this.uRes = u('res');
    this.uWave = u('wave');
    gl.uniform3fv(u('inks'), new Float32Array(INKS.flat()));
    const cells = new Float32Array(256);
    this.uv.forEach((v, i) => cells.set(v.slice(0, 4), i * 4));
    gl.uniform4fv(u('cell'), cells);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.clearColor(1, 1, 1, 1);
  }

  resize(W, H, dpr = Math.min(devicePixelRatio || 1, !this.eased ? 2 : W < 700 ? 1.5 : 1)) {
    Object.assign(this, { W, H, dpr });
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.q = clamp(Math.sqrt((W * H) / 1.25e6), 0.66, 1.7) * Math.sqrt(this.n0 / this.n); // words grow with the window
  }

  // Slower machines get fewer pixels first, then fewer words. True means the
  // formations have to be set again. A steady 30 a second is left alone: that is
  // a phone saving its battery, and it looks fine.
  pace() {
    const now = performance.now(), d = now - this.seen, ms = Math.min(d, 60); // one hiccup is no reason
    this.seen = now;
    if (!(d < 1000)) return false; // nobody was looking
    this.late += (ms - this.late) * (ms / 500);
    if ((this.watched += d) < 2200 || this.late < 38 || this.eased > 2) return false;
    this.watched = 0;
    if (!this.eased++ && this.dpr > 1) { this.resize(this.W, this.H); return false; }
    this.n = Math.round(this.n * 0.62);
    this.byInk = this.byInk.map(p => p.filter(i => i < this.n));
    return true;
  }

  // ------------------------------------------------------------- typesetting

  // Is a point inside the letter? Answered from a half-size bitmap.
  #inside(L) {
    const S = 0.5, cv = (this._mask ||= document.createElement('canvas'));
    const w = Math.ceil(this.W * S), h = Math.ceil(this.H * S);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(S, 0, 0, S, 0, 0);
    if (L.text) {
      g.save();
      g.font = '900 100px "Zosia Gothic", "Zosia Han", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
      const m = g.measureText(L.text), mw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      g.translate(L.x, L.y);
      g.scale(L.w / (mw || 1), L.h / (mh || 1));
      g.fillText(L.text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
      g.restore();
    } else g.fill(L.path);
    const px = g.getImageData(0, 0, w, h).data;
    return (x, y) => {
      x = (x * S) | 0; y = (y * S) | 0;
      return x >= 0 && y >= 0 && x < w && y < h && px[(y * w + x) * 4 + 3] > 127;
    };
  }

  // One ink, set inside a letter as justified rows of mixed heights, like wood type.
  rows(L, { min, max, pow = 1, lead, gap, ink, drift = 0 }, inside, group = 0) {
    const out = [], heights = [];
    let sum = 0;
    while (sum < L.h - 2) {
      const h = min + (max - min) * Math.random() ** pow;
      heights.push(h);
      sum += h * lead;
    }
    const f = L.h / sum, words = this.words.length;
    let top = L.y;
    heights.forEach((h0, ri) => {
      const h = h0 * f, y = top + (h * lead) / 2, x1 = L.x + L.w + 2;
      top += h * lead;
      const ok = x => inside(x, y - h * 0.42) && inside(x, y + h * 0.42) && inside(x, y);
      const speed = drift && (ri % 2 ? 1 : -1) * drift * (0.5 + Math.random());
      let x = L.x - 2;
      while (x < x1) {
        while (x < x1 && !ok(x)) x += 2;
        if (x >= x1) break;
        const from = x;
        while (x < x1 && ok(x)) x += 2;
        const room = x - from, line = [];
        if (room < h * 0.6) continue;
        let used = 0;
        while (used < room - h * 0.5) {
          const wi = (Math.random() * words) | 0, w = this.uv[wi][4] * h;
          if (used + w > room * 1.18 && line.length) break;
          line.push([wi, w]);
          used += w + h * gap;
        }
        used -= h * gap;
        const k = room / used;
        let px = from;
        for (const [wi, w] of line) {
          out.push({ x: px + (w * k) / 2, y, h, w: w * k, word: wi, ink, group, drift: speed, wrap: drift ? L.w + h * gap * k : 0 });
          px += (w + h * gap) * k;
        }
      }
    });
    return out;
  }

  // Letters in, formation out. Each letter gets a fine row in one ink and a bold
  // row in another; `black` letters take in every word the others left over.
  compose(letters, inks, { fine = [9, 13], bold = [14, 46], extra = [] } = {}) {
    const q = this.q, slots = [...extra], black = [];
    letters.forEach((L, i) => {
      if (L.c === ' ') return;
      if (L.black) { black.push({ L, i }); return; }
      const inside = this.#inside(L), [a, b] = inks(L, i);
      slots.push(...this.rows(L, { min: fine[0] * q, max: fine[1] * q, lead: 1.12, gap: 0.25, ink: a }, inside, i % 32));
      if (b != null) slots.push(...this.rows(L, { min: bold[0] * q, max: Math.min(bold[1] * q, L.h / 5), pow: 2, lead: 1.08, gap: 0.2, ink: b }, inside, i % 32));
    });
    return this.bake(slots, black);
  }

  bake(slots, black = []) {
    const S = [[], [], []], area = black.reduce((s, { L }) => s + L.w * L.h, 0);
    for (const s of slots) S[s.ink].push(s);
    for (const b of black) b.inside = b.L.text ? this.#inside(b.L) : x => x >= b.L.x && x <= b.L.x + b.L.w;
    for (let c = 0; c < 3; c++) {
      const have = this.byInk[c].length, room = black.length ? 0.75 : 1; // a black letter needs a quarter of every ink
      if (S[c].length > have * room) { shuffle(S[c]); S[c].length = have * room; }
      const spare = have - S[c].length, k = Math.max(1, Math.sqrt(area / (spare * 60 * this.q ** 2))); // enough layers to leave no gaps
      for (const { L, i, inside } of black) for (let want = Math.floor((spare * L.w * L.h) / area), pass = 0; want > 0;) {
        const m = Math.min([8, 11, 15, 20, 9, 13][pass++ % 6] * this.q * k, L.h / 4);
        const got = this.rows(L, { min: m, max: m * 1.5, lead: 0.98, gap: 0.08, ink: c }, inside, i % 32);
        if (!got.length) break;
        if (got.length > want) got.length = want;
        for (const g of got) g.black = 1;
        S[c].push(...got);
        want -= got.length;
      }
    }
    for (const s of S) s.sort((a, b) => this.#order(a.x, a.y) - this.#order(b.x, b.y));
    return S;
  }

  #order(x, y) { return Math.floor(clamp(x / this.W, -0.5, 1.5) * 48) * 1e5 + y; }

  // ------------------------------------------------------------------ motion

  // Sends everyone to their place in a formation. Left stays left and top stays
  // top, so the crowd flows from shape to shape instead of scrambling.
  form(S, { dur = 1, spread = 0.35, heat = 1, from = null, stiff = 1, instant = false, dx = 0, dy = 0 } = {}) {
    const { x, y, W, H } = this, diag = Math.hypot(W, H);
    this.t0 = this.t;
    this.dur = dur;
    this.heat = heat;
    this.awake = 1;
    for (let c = 0; c < 3; c++) {
      const P = this.byInk[c], Q = S[c], n = P.length, m = Q.length, key = new Float64Array(this.n);
      for (const i of P) key[i] = this.#order(x[i], y[i]);
      P.sort((i, j) => key[i] - key[j]);
      let prev = -1;
      for (let k = 0; k < n; k++) {
        const i = P[k], j = m ? Math.floor((k * m) / n) : -1, s = Q[j], first = j !== prev;
        prev = j;
        this.tx[i] = s ? s.x + dx : W / 2;
        this.ty[i] = s ? s.y + dy : H / 2;
        this.th[i] = s && first ? s.h : 0;    // spare words wait, unseen, behind another
        this.tw[i] = s && first ? s.w : 0;
        this.next[i] = s ? s.word : 0;
        this.group[i] = s ? s.group : 0;
        this.drift[i] = s ? s.drift : 0;
        this.wrap[i] = s ? s.wrap : 0;
        this.stiff[i] = (s?.black ? 2.4 : 1) * stiff;
        this.delay[i] = spread * (from && s ? (Math.hypot(s.x - from.x, s.y - from.y) / diag) * 0.85 + this.r1[i] * 0.15 : this.r2[i]);
        if (instant) {
          x[i] = this.tx[i]; y[i] = this.ty[i]; this.h[i] = this.th[i]; this.w[i] = this.tw[i];
          this.word[i] = this.next[i];
          this.vx[i] = this.vy[i] = this.a[i] = 0;
        }
      }
    }
  }

  // Everyone starts outside the window, already running.
  arrive() {
    const { W, H } = this, R = Math.max(W, H);
    for (let i = 0; i < this.n; i++) {
      const a = this.r1[i] * TAU, r = R * (0.62 + this.r2[i] * 0.6);
      this.x[i] = W / 2 + Math.cos(a) * r;
      this.y[i] = H / 2 + Math.sin(a) * r;
      this.vx[i] = -Math.sin(a) * 800 - Math.cos(a) * 300;
      this.vy[i] = Math.cos(a) * 800 - Math.sin(a) * 300;
      this.h[i] = (10 + this.r2[i] * 26) * this.q;
      this.w[i] = this.h[i] * this.uv[this.word[i]][4];
    }
  }

  // A blow at a point: words are thrown outwards, hardest near the centre.
  hit(X, Y, power, reach = 420) {
    this.awake = 1;
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - X, dy = this.y[i] - Y, d = Math.hypot(dx, dy) + 40, f = power * Math.exp(-d / reach) * (0.4 + this.r2[i]);
      this.vx[i] += (dx / d) * f * 0.55 + (this.r1[i] - 0.5) * f * 0.5;
      this.vy[i] += (dy / d) * f + (this.r2[i] - 0.5) * f * 1.6;
    }
  }

  // The visitor's hand. Words get out of its way, faster if it moves faster.
  listen(el) {
    const h = this.hand;
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      h.v = Math.min(1, h.v + Math.hypot(x - h.x, y - h.y) / 90);
      h.x = x; h.y = y;
    });
    el.addEventListener('pointerleave', () => { h.x = h.y = -1e4; });
  }
  push(dt, on) {
    const { hand: h, pointer: P } = this;
    h.v *= Math.exp(-dt * 5);
    P.x = h.x; P.y = h.y;
    P.r = clamp(this.W * 0.085, 60, 150);
    P.p = on ? h.v * 26000 : 0;
  }

  // Now and then the I says something, and it carries through the crowd.
  speak(dt, I) {
    this.shout -= dt;
    if (this.shout < 0 && I) this.shout = 5.5;
    const s = I && this.shout > 4 ? (5.5 - this.shout) / 1.5 : 1, r = s * Math.hypot(this.W, this.H);
    Object.assign(this.wave, { x: I ? I.x + I.w / 2 : 0, y: I ? I.y + I.h / 2 : 0, r, a: s < 1 ? 0.6 * (1 - s) : 0 });
    if (this.tongue >= 0) this.#babel(r);
  }

  // Whoever the wave has reached answers in the language of the moment. The word
  // takes the place it is given, wide or narrow.
  #babel(r) {
    const { x, y, n, wave: { x: X, y: Y }, word, next, tongue } = this;
    for (let i = 0; i < n; i++) if ((x[i] - X) ** 2 + (y[i] - Y) ** 2 < r * r) word[i] = next[i] = tongue;
  }

  // There is one crowd. It plays wherever it is on.
  move(stage) {
    if (this.canvas.parentNode !== stage) stage.prepend(this.canvas);
    this.voice = null;
    this.tongue = -1;
    this.dark = false;
    this.tilt = 0;
    this.cam.z = 1;
    for (const s of this.shift) s[0] = s[1] = 0;
  }

  // A swirling current, sampled on a coarse grid so 12,000 words can read it.
  #current() {
    const { flow, W, H, t } = this;
    for (let j = 0, o = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const x = (i / (GX - 1)) * 1.6 * W - 0.3 * W, y = (j / (GY - 1)) * 1.6 * H - 0.3 * H;
      let u = 0, v = 0;
      for (const [kx, ky, w, p, a] of EDDIES) {
        const c = Math.cos(kx * x + ky * y + w * t + p) * a;
        u += c * ky;
        v -= c * kx;
      }
      flow[o++] = u * 420;
      flow[o++] = v * 420;
    }
  }

  step(dt) {
    this.t += dt;
    const { n, x, y, vx, vy, tx, ty, th, tw, h, w, a, r1, delay, stiff, drift, wrap, W, H, flow } = this;
    const since = this.t - this.t0, P = this.pointer, R2 = P.r * P.r, push = P.p !== 0;
    const grow = 1 - Math.exp(-dt * 9), turn = 1 - Math.exp(-dt * 11);
    if (since < this.dur + 1.2 && this.heat) this.#current();
    const gx = (GX - 1) / (1.6 * W), gy = (GY - 1) / (1.6 * H);
    for (let i = 0; i < n; i++) {
      const q = (since - delay[i]) / this.dur, going = q > 0;
      if (drift[i] && going) {
        tx[i] += drift[i] * dt;
        const half = wrap[i] / 2, off = tx[i] - W / 2;
        if (off > half) { tx[i] -= wrap[i]; x[i] -= wrap[i]; }
        else if (off < -half) { tx[i] += wrap[i]; x[i] += wrap[i]; }
      }
      const dx = tx[i] - x[i], dy = ty[i] - y[i];
      let fx = 0, fy = 0, near = false;
      if (push) {
        const px = x[i] - P.x, py = y[i] - P.y, d2 = px * px + py * py;
        if (d2 < R2) {
          const d = Math.sqrt(d2) + 1, f = (1 - d / P.r) * P.p * (stiff[i] > 1.5 ? 0.22 : 1);
          fx = (px / d) * f; fy = (py / d) * f; near = true;
        }
      }
      // settled words sleep
      if (q >= 1 && !near && dx * dx + dy * dy < 0.05 && vx[i] * vx[i] + vy[i] * vy[i] < 9 && Math.abs(th[i] - h[i]) < 0.05) {
        x[i] = tx[i]; y[i] = ty[i]; vx[i] = vy[i] = 0; a[i] *= 0.7; w[i] = tw[i]; h[i] = th[i];
        continue;
      }
      const pull = q <= 0 ? 0 : q >= 1 ? 1 : q * q * (3 - 2 * q);
      if (q > 0.12) this.word[i] = this.next[i];
      const K = (going ? 8 + pull * pull * 150 : 2) * stiff[i], D = 2 * Math.sqrt(K) * (0.72 + 0.28 * pull);
      const hot = (1 - pull) * this.heat;
      let cu = 0, cv = 0;
      if (hot > 0.01) {
        let u = (x[i] + 0.3 * W) * gx, v = (y[i] + 0.3 * H) * gy;
        u = u < 0 ? 0 : u > GX - 1.001 ? GX - 1.001 : u;
        v = v < 0 ? 0 : v > GY - 1.001 ? GY - 1.001 : v;
        const iu = u | 0, iv = v | 0, s = u - iu, t = v - iv, o = (iv * GX + iu) * 2, o2 = o + GX * 2, k = hot * (0.7 + r1[i] * 0.6);
        cu = ((flow[o] * (1 - s) + flow[o + 2] * s) * (1 - t) + (flow[o2] * (1 - s) + flow[o2 + 2] * s) * t) * k;
        cv = ((flow[o + 1] * (1 - s) + flow[o + 3] * s) * (1 - t) + (flow[o2 + 1] * (1 - s) + flow[o2 + 3] * s) * t) * k;
      }
      fx += (going ? K * dx : 0) - D * (vx[i] - cu);
      fy += (going ? K * dy : 0) - D * (vy[i] - cv);
      vx[i] += fx * dt; vy[i] += fy * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt;
      const g = going ? grow : grow * 0.2;
      h[i] += (th[i] - h[i]) * g;
      w[i] += (tw[i] - w[i]) * g;
      // words face the way they are going, but never upside down
      const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
      let to = 0;
      if (sp > 50) {
        to = Math.atan2(vy[i], vx[i]);
        if (to > 1.5708) to -= Math.PI; else if (to < -1.5708) to += Math.PI;
        to *= smooth((sp - 50) / 450);
      }
      a[i] += (to - a[i]) * turn;
    }
  }

  render() {
    const { gl, n, x, y, vx, vy, h, w, a, dyn, cam, W, H, word, group, shift, voice, wave, tilt } = this;
    const z = cam.z, zs = z ** 0.66, cx = W / 2, cy = H / 2, fx = cam.x || cx, fy = cam.y || cy;
    let o = 0, count = 0;
    for (let i = 0; i < n; i++) {
      if (h[i] < 0.4) continue;
      const g = shift[group[i]], X = cx + (x[i] + g[0] - fx) * z, Y = cy + (y[i] + g[1] - fy) * z;
      const sp = Math.abs(vx[i]) + Math.abs(vy[i]), k = sp > 8 ? 1 + Math.min(sp / 1400, 1.1) : 1;
      const ww = w[i] * zs * k, hh = (h[i] * zs) / Math.sqrt(k);
      if (X + ww < 0 || X - ww > W || Y + ww < 0 || Y - ww > H) continue;
      dyn[o] = X; dyn[o + 1] = Y; dyn[o + 2] = ww; dyn[o + 3] = hh; dyn[o + 4] = a[i] + tilt; dyn[o + 5] = word[i] + (i % 3) * 64;
      o += 6; count++;
    }
    if (voice) { dyn.set([voice.x, voice.y, voice.w, voice.h, 0, SOLID + 3 * 64], o); count++; }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.uRes, W, H);
    gl.uniform4f(this.uWave, wave.x, wave.y, wave.r, wave.a);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dyn, 0, count * 6);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  // Every voice at once.
  black() {
    this.dark = true;
    this.gl.clearColor(0, 0, 0, 1);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
    this.gl.clearColor(1, 1, 1, 1);
  }

  // Which word is under the pointer? Used to say which language is speaking.
  at(X, Y) {
    let best = -1, bestH = 1e9;
    for (let i = 0; i < this.n; i++) {
      const g = this.shift[this.group[i]];
      if (this.h[i] > 5 && this.h[i] < bestH && Math.abs(this.x[i] + g[0] - X) < this.w[i] / 2 && Math.abs(this.y[i] + g[1] - Y) < this.h[i] / 2) { best = i; bestH = this.h[i]; }
    }
    return best < 0 ? null : this.words[this.word[best]];
  }
}

const GX = 36, GY = 26;
const EDDIES = Array.from({ length: 5 }, (_, i) => {
  const a = i * 1.257 + 0.4, k = TAU / (260 + i * 170);
  return [Math.cos(a) * k, Math.sin(a) * k, (i % 2 ? 1 : -1) * (0.7 + i * 0.23), i * 2.1, 1 / (k * (1 + i * 0.35))];
});

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
