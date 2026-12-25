// The work. Six sentences that all begin with "I". Stacked, the six I's stand as
// one tall letter, and every sentence is pulled out of it sideways.

import { $, $$, BLUE, PINK, YELLOW, calm, clamp, lerp, scene, smooth } from './kit.js';

const CAP = 70, TOP = 15; // capitals sit at 15–85 in a 100px line (see kit.css)

export function initSpeech() {
  const root = $('#work'), stage = $('.stage', root), sparks = $('canvas', root);
  const lines = $$('.line', root).map(el => ({ el, bar: $('b', el), text: $('i', el), src: $('i', el).textContent.trim(), open: 0, h: 0, v: 0, y: 0 }));
  const n = lines.length, last = lines[n - 1];
  let W, H, bar, gap, landed = -1, shake = 0, push = 0, pushV = 0, bits = [];
  const ctx = sparks.getContext('2d');

  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    const edge = parseFloat(getComputedStyle(stage).paddingLeft), small = W < 700;
    bar = Math.max(24, W * 0.062); gap = Math.max(4, H * 0.008);
    const d = Math.min(devicePixelRatio || 1, 2);
    sparks.width = W * d; sparks.height = H * d; ctx.scale(d, d);
    for (const l of lines) {
      const k = Math.ceil(l.src.length / (small ? 14 : 25)), words = l.src.split(' '), rows = [];
      let row = [];
      for (const w of words) { // even rows, so the letters end up about the same size
        const goal = l.src.length / k;
        if (row.length && rows.length < k - 1 && row.join(' ').length + w.length / 2 > goal) { rows.push(row); row = []; }
        row.push(w);
      }
      rows.push(row);
      l.text.replaceChildren(...rows.flatMap((r, i) => { const s = document.createElement('span'); s.textContent = r.join(' '); return i ? [' ', s] : [s]; }));
      l.rows = $$('span', l.text).map(s => ({ s, w: s.offsetWidth || 1 }));
      l.x = edge + bar + bar * 0.24;
      l.room = W - l.x - edge;
      l.bar.style.width = bar + 'px';
      l.bar.style.left = edge + 'px';
    }
  }

  function place(l, y, h, open) {
    l.el.style.transform = `translate3d(0,${y.toFixed(2)}px,0)`;
    const up = l === lines[0] ? 40 : 0, down = l === last ? 40 : 1.5; // the I runs off both ends of the window
    l.bar.style.top = -up + 'px';
    l.bar.style.height = (h + up + down).toFixed(2) + 'px';
    const k = l.rows.length, rh = Math.max(0, (h - gap * k) / k);
    l.rows.forEach(({ s, w }, i) => {
      const sx = (l.room / w) * open, sy = rh / CAP;
      s.style.transform = `translate(${l.x}px, ${(i * (rh + gap) + gap / 2 - TOP * sy).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      s.style.visibility = open > 0.004 ? '' : 'hidden';
    });
  }

  // -------------------------------------------------------------- it lands
  const MARKS = ['#', '@', '!', '%', '&', '*', '?', '!', '#', '!'];
  function swear(y) {
    shake = 1;
    for (const l of lines) if (l !== last) l.v -= l.h * 9;
    const INKS = [PINK, BLUE, YELLOW, '#fff'];
    bits = Array.from({ length: W < 700 ? 26 : 46 }, (_, i) => {
      const a = -Math.PI * (0.08 + 0.84 * Math.random()), s = H * (0.9 + Math.random() * 1.15);
      return { c: MARKS[i % MARKS.length], x: W * (0.1 + 0.8 * Math.random()), y, vx: Math.cos(a) * s * 0.75, vy: Math.sin(a) * s, a: Math.random() * 6, va: (Math.random() - 0.5) * 12, size: H * (0.06 + Math.random() ** 2 * 0.24), ink: INKS[i % 4] };
    });
  }
  function drawBits(dt) {
    ctx.clearRect(0, 0, W, H);
    if (!bits.length) return;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const b of bits) {
      b.vy += H * 2.6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
      ctx.font = `900 ${b.size}px "Zosia Gothic"`; ctx.fillStyle = b.ink; ctx.fillText(b.c, 0, 0);
      ctx.restore();
    }
    bits = bits.filter(b => b.y < H + b.size);
  }

  const START = 0.05, STEP = 0.135, LAND = START + STEP * 5 + 0.03;
  function frame(dt, p, rect) {
    const now = p > 0 ? p : 0;
    const f = (now - START) / STEP;                 // which sentence is speaking
    const enter = clamp(1 - rect.top / H);          // the I grows down as the section arrives
    if (p >= LAND && landed < 0) landed = 0;
    if (p < LAND - 0.02) { landed = -1; bits = []; }
    if (landed >= 0 && landed < 1) { landed += dt / 0.26; if (landed >= 1) { landed = 1; swear(H * 0.86); } }

    let sum = 0;
    const want = lines.map((l, i) => {
      // she knows what he needs before he asks: that line is out early
      const at = i === 1 ? i - 0.55 : i;
      l.open = i === n - 1 ? (landed > 0 ? 1 : 0) : smooth(clamp((f - at) / 0.55));
      // and half of it is already handled
      if (i === 2) l.text.style.setProperty('--done', `${lerp(50, 100, smooth((f - 2.5) / 0.6))}%`);
      const d = f - 0.35 - i, near = Math.exp(-d * d * 1.5);
      let w = 1 + near * 1.9;
      if (i === 3) w += near * 0.9;                 // strong opinions take more room
      if (i === n - 1 && landed >= 1) w += 1.2;
      sum += w;
      return w;
    });
    // pushing back: the stack leans against the scroll before it gives way
    const lean = f > 4 && f < 5 ? Math.sin((f - 4) * Math.PI) : 0;
    pushV += ((lean * H * 0.085 - push) * 120 - pushV * 13) * dt; push += pushV * dt;

    const inset = Math.min(H * 0.02, 18), room = (H - inset * 2) * enter;
    lines.forEach((l, i) => {
      l.v += (((want[i] / sum) * H - l.h) * 170 - l.v * 17) * dt;
      l.h = Math.max(2, l.h + l.v * dt);
    });
    const k = room / lines.reduce((s, l) => s + l.h, 0);
    let y = inset;
    lines.forEach((l, i) => {
      const h = l.h * k;
      place(l, y + (i > 4 ? push : i < 4 ? -push * 0.4 : 0), h, l.open);
      y += h;
    });
    const falling = landed >= 0 && landed < 1;
    last.text.style.transform = falling ? `translateY(${(landed * landed - 1) * H * 1.1}px)` : '';
    last.text.style.color = falling ? PINK : '';
    shake *= Math.exp(-dt * 6);
    stage.style.transform = shake > 0.01 ? `translate(${(Math.random() - 0.5) * 26 * shake}px, ${(Math.random() - 0.5) * 34 * shake}px)` : '';
    drawBits(dt);
  }

  layout();
  if (calm.matches) still(); else { root.style.height = '460vh'; scene(root, { frame }); }
  function still() {
    lines.forEach((l, i) => { place(l, (H / n) * i, H / n, 1); l.text.style.setProperty('--done', '100%'); });
  }
  return { relayout() { layout(); if (calm.matches) still(); } };
}
