// 我们, "we", is 我, I, with 们 beside it: a person and a door. The person takes
// the door with them, and 我 spreads out into the room that is left.

import { $, $$, GREEN, RED, TAU, calm, clamp, lerp, scene, smooth, span } from './kit.js';

const JOINT = [176, -600], LEG = 694;      // the hip of 亻, and how long its leg is
const SWING = 0.32, STANCE = 0.6;          // radians each way; share of a step spent on the ground
const WALK = [0.35, 1.6], END = 2.1;       // in window heights of scroll
const CAPTIONS = [[-0.3, 0.5], [0.62, 1.5], [1.62, 9]];

export function initDoor(T) {
  const root = $('#door'), stage = $('.stage', root), canvas = $('canvas', root), caps = $$('.cap', root), ctx = canvas.getContext('2d');
  const me = T.han['我'], they = T.han['们'];
  const ink = (h, ids) => { const p = new Path2D(); for (const i of ids) p.addPath(new Path2D(h.s[i])); return p; };
  const ME = ink(me, me.s.keys()), DOOR = ink(they, [0, 1, 2, 3]), BODY = ink(they, [4]), FOOT = ink(they, [5]);
  let W, H, m, s, tall, row, x2, base, far, edge, v = 0, walk = 0;

  function layout() {
    W = stage.clientWidth; H = stage.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2), foot = H - Math.min(...caps.map(c => c.offsetTop));
    canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    tall = W / H < 0.85;
    m = Math.max(12, W * 0.018);
    const room = H - foot - m * 2;
    s = tall ? Math.min((W - m * 2) / 960, room / 1960) : Math.min((W - m * 2) / 1930, room / 955);
    row = tall ? 1000 * s : 0;
    x2 = tall ? (W - 942 * s) / 2 : W - m - 942 * s;           // where 们 stands
    base = m + 857 * s + (room - (tall ? 1951 : 951) * s) / 2; // baseline of the first character
    far = W - x2 + 60 * s;
    edge = null;
  }

  // Where the two characters leave room for 我: its right edge, or on a phone its bottom one.
  const space = x => (tall ? (x > far * 0.88 ? base + row + 94 * s : base + 94 * s) : Math.min(W - m, x2 + x - 24 * s));

  function draw(x) {
    const step = (2 * LEG * Math.sin(SWING) * s) / STANCE, u = (x / step + STANCE / 2) % 1, amt = smooth(x / (step * 0.4));
    const air = u > STANCE ? (u - STANCE) / (1 - STANCE) : 0, high = Math.sin(air * Math.PI);
    const a = amt * (air ? lerp(SWING, -SWING, smooth(air)) : lerp(-SWING, SWING, u / STANCE));
    const hop = high * LEG * s * 0.13, dip = LEG * s * (1 - Math.cos(a)) * (1 - high), ground = base + row + 94 * s;
    ctx.clearRect(0, 0, W, H);

    ctx.save();                                                // 我 fills what it is given
    ctx.translate(m, base - 852 * s);
    if (tall) ctx.scale((W - m * 2) / 961, (edge - base + 852 * s) / 951);
    else ctx.scale((edge - m) / 961, s);
    ctx.translate(-25, 852);
    ctx.fill(ME);
    ctx.restore();
    if (x >= far) return;

    ctx.globalCompositeOperation = 'multiply';
    ctx.save();                                                // the door is pushed, and rocks on its corner
    ctx.translate(x2 + Math.max(0, x - 40 * s) + 942 * s, ground - hop * 0.45);
    ctx.rotate(amt * (0.045 + 0.05 * Math.sin((u + 0.1) * TAU)));
    ctx.scale(s, s);
    ctx.translate(-942, -94);
    ctx.fillStyle = GREEN;
    ctx.fill(DOOR);
    ctx.restore();
    ctx.save();                                                // the person has one good leg and vaults over it
    ctx.translate(x2 + x + JOINT[0] * s, base + row + JOINT[1] * s + dip - hop);
    ctx.scale(s, s);
    ctx.fillStyle = RED;
    for (const [part, turn] of [[FOOT, a], [BODY, amt * 0.09 - a * 0.55]]) {
      ctx.save();
      ctx.rotate(turn);
      ctx.translate(-JOINT[0], -JOINT[1]);
      ctx.fill(part);
      ctx.restore();
    }
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  function frame(dt, _, rect) {
    const p = -rect.top / H;
    caps.forEach((c, i) => c.classList.toggle('on', p > CAPTIONS[i][0] && p < CAPTIONS[i][1]));
    walk += (span(p, ...WALK) - walk) * (1 - Math.exp(-dt * 7));
    const x = walk > 0.997 ? far : walk * far, to = space(x);
    edge ??= to;
    v += ((to - edge) * 210 - v * 15) * dt;
    edge += v * dt;
    draw(clamp(x, 0, far));
  }

  function still() { edge = space(0); draw(0); }

  if (calm.matches) root.classList.add('flat');
  layout();
  if (calm.matches) still();
  else { root.style.height = (END + 1) * 100 + 'vh'; scene(root, { frame }); }
  return { relayout() { layout(); if (calm.matches) still(); } };
}
