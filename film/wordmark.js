/**
 * wordmark.js — "Zosia" bent from wire, with the o left out.
 * The o is the bubble. The letters are drawn into one texture in two halves,
 * Z on the left and "sia" on the right, so the bubble can push them apart.
 *
 * Channels: R = wire, G = how far along the drawing it is (the shader bends the
 * wire into place with this), B = where along the wire (the shader lets colour run).
 */

// Letter shapes as strokes. Units: x-height = 1, y up, baseline = 0.
const GAP = 0.235, I = 0.625 + GAP, A = I + GAP;
const arc = (cx, cy, r, a0, a1, n = 72) => Array.from({ length: n + 1 }, (_, k) => {
  const a = a0 + ((a1 - a0) * k) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const bezier = (p, ...curves) => {
  const out = [p];
  for (const [bx, by, cx, cy, dx, dy] of curves) {
    const [ax, ay] = out.at(-1);
    for (let k = 1; k <= 24; k++) {
      const t = k / 24, u = 1 - t;
      out.push([u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * dx, u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * dy]);
    }
  }
  return out;
};
const shift = (pts, x) => pts.map(([a, b]) => [a + x, b]);

const LEFT = [
  { from: 0.00, to: 0.46, pts: [[0.03, 1.62], [1.13, 1.62], [0.0, 0.0], [1.19, 0.0]] },
];
const RIGHT = [
  { from: 0.24, to: 0.62, pts: bezier([0.592, 0.795], [0.555, 0.925, 0.455, 1.0, 0.332, 1.0], [0.180, 1.0, 0.078, 0.892, 0.078, 0.762], [0.078, 0.622, 0.190, 0.566, 0.332, 0.520], [0.500, 0.466, 0.625, 0.402, 0.625, 0.256], [0.625, 0.100, 0.490, 0.0, 0.325, 0.0], [0.168, 0.0, 0.040, 0.082, 0.0, 0.232]) },
  { from: 0.42, to: 0.66, pts: [[I, 0], [I, 1]] },
  { from: 0.50, to: 0.92, pts: arc(A + 0.5, 0.5, 0.5, 0, Math.PI * 2) },
  { from: 0.80, to: 0.98, pts: [[A + 1, 1], [A + 1, 0]] },
  { from: 0.86, to: 1.00, pts: arc(I, 1.43, 0.092, -0.6, Math.PI * 2 - 0.6, 40), w: 0.62 },
  { from: 0.96, to: 1.00, pts: arc(I, 1.43, 0.052, Math.PI * 0.55, Math.PI * 0.92, 10), w: 0.42 },
];

export const METRICS = { z: 1.19, sia: A + 1.0, cap: 1.62 };
const EM = 440, SIZE = 1024, PAD = 44;       // px per x-height, half-texture size, margin

function stroke(g, s, ox, weight) {
  const P = s.pts.map(([x, y]) => [ox + PAD + x * EM, SIZE - PAD - y * EM]);
  let total = 0;
  const L = [0];
  for (let i = 1; i < P.length; i++) L.push(total += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  g.lineWidth = weight * EM * (s.w || 1);
  for (let i = 1; i < P.length; i++) {
    const n = Math.max(1, Math.round((L[i] - L[i - 1]) / 14));
    for (let k = 0; k < n; k++) {
      const a = k / n, b = (k + 1) / n, at = (L[i - 1] + (L[i] - L[i - 1]) * (a + b) / 2) / total;
      const pr = s.from + (s.to - s.from) * at, along = (((L[i - 1] + (L[i] - L[i - 1]) * a) / EM) * 0.13 + ox * 0.0003) % 1;
      g.strokeStyle = `rgb(255,${Math.round(pr * 250)},${Math.round((0.5 - 0.5 * Math.cos(along * Math.PI * 2)) * 255)})`;
      g.beginPath();
      g.moveTo(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * a, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * a);
      g.lineTo(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * b, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * b);
      g.stroke();
    }
  }
}

export function drawWordmark(weight = 0.042) {
  const c = document.createElement('canvas');
  c.width = SIZE * 2; c.height = SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.lineCap = g.lineJoin = 'round';
  for (const s of LEFT) stroke(g, s, 0, weight);
  for (const s of RIGHT) stroke(g, s, SIZE, weight);
  return c;
}

const SOLID = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]|\S{25}/u;
const LETTER = /(?:\p{Regional_Indicator}{2}|.)(?:[\p{M}\p{Emoji_Modifier}\u{e0020}-\u{e007f}]|\u200d.)*/gsu;      // with all that clings to it: an accent, a skin tone, the rest of an emoji family
const words = t => (Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(t), s => s.segment) : t.match(LETTER)).flatMap(w => (w.length > 40 ? w.match(LETTER) : w));

/**
 * A note in the pieces that may start a new line. Chinese has no spaces, so there it is cut between words, though never
 * just before a comma, and a web address after its slashes. Each piece keeps the space in front of it: joined, they are the note.
 */
export function pieces(text) {
  return text.trim().split(/\s+/).flatMap((t, i) => {
    const out = [];
    for (const w of SOLID.test(t) ? words(t) : [t]) {
      if (out.length && (/^(?![\p{Ps}\p{Pi}])[\p{P}\p{M}]/u.test(w) || /[\p{Ps}\p{Pi}]$/u.test(out.at(-1)))) out.push(out.pop() + w); else out.push(w);
    }
    if (i) out[0] = ' ' + out[0];
    return out;
  });
}

/** Any words at all, for the bubble that carries a message. */
export function drawNote(text, font) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  let size = 170, lines = [];
  const parts = pieces(text);
  const wrap = () => {
    g.font = `500 ${size}px ${font}`;
    lines = [''];
    for (const w of parts) {
      const t = lines.at(-1) + w;
      if (g.measureText(t).width > SIZE * 0.80 && lines.at(-1)) lines.push(w.trimStart()); else lines[lines.length - 1] = t;
    }
    return lines.length * size * 1.12 < SIZE * 0.72 && lines.every(l => g.measureText(l).width < SIZE * 0.86);
  };
  while (!wrap() && size > 34) size *= 0.9;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.fillStyle = `rgb(255,0,${90 + ((i * 60) % 150)})`; g.fillText(l, SIZE / 2, SIZE / 2 + (i - (lines.length - 1) / 2) * size * 1.12); });
  return c;
}

/** Texture-space box of a half, in units of x-height, relative to that half's origin on the baseline. */
export const HALF = { x: -PAD / EM, y: -PAD / EM, w: SIZE / EM, h: SIZE / EM };
