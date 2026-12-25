// The ending. E pluribus unum, acted out by the same crowd. Many become I, which
// is also how Rome wrote "one". It falls over and is 一, one in Chinese. It gets
// up with a dot on and is i, Polish for "and". And then it says hi.

import { $, $$, calm, fitWord, scene, smooth } from './kit.js';

// Where each act begins, in window heights of scroll.
const ACTS = [['many', -9], ['one', 0.9], ['yi', 1.8], ['and', 2.7], ['hi', 3.6]], END = 4.2;
const PAIR = [[2, 0], [2, 1], [0, 1]];
const inks = (L, i) => PAIR[i % 3];

export function initUnum(crowd) {
  const root = $('#unum'), stage = $('.stage', root), end = $('.end', root), caps = $$('.cap', root), { T } = crowd;
  let W, H, F, size, act = '', crew = [], fall = null, shake = 0, t = 0;

  function layout() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    crowd.resize(W, H);
    size = crowd.n;
    const tall = W / H < 0.85, m = Math.round(Math.max(12, W * 0.018)), foot = H - end.offsetTop + m;
    const own = letters => { for (const l of letters) if (l.c === 'I') l.black = true; return letters; };
    const block = (rows, x, y, w, h) => {
      const gap = h * 0.045, rh = (h - gap * (rows.length - 1)) / rows.length;
      return own(rows.flatMap((r, i) => fitWord(T, r, x, y + i * (rh + gap), w, rh)));
    };
    // The i, in two pieces: a stem that is still the same I, and a dot.
    const dotted = (x, y, w, h) => {
      const stem = h * (512 / 736), dot = h * (175 / 736);
      return [{ c: 'I', x, y: y + h - stem, w, h: stem, black: true }, { c: '·', x, y, w, h: dot, black: true }];
    };
    // Room for it to lie down where it is going to fall.
    const long = Math.min(H * 0.64, W * 0.68), thick = long * 0.27, ground = H * (tall ? 0.6 : 0.78);
    const post = { c: 'I', x: (W - long - thick) / 2, y: ground - long, w: thick, h: long, black: true };
    const ih = Math.min(H * 0.68, W * 1.3), iw = ih * 0.3;
    const big = [m, m, W - 2 * m, H - foot - m * 2];
    const [h] = fitWord(T, 'h', 0, 0, 10, 10); // only to know that the font has it
    const hw = big[2] * (tall ? 0.6 : 0.64), gap = big[2] * 0.05, gh = h && fitWord(T, 'h', big[0], big[1], hw, big[3] * (700 / 736))[0];
    if (gh) gh.path = grow(gh, big[1], big[3]);
    const make = {
      many: () => crowd.compose(block(tall ? ['E PLU', 'RIBUS', 'UNUM'] : ['E PLURIBUS', 'UNUM'], m, m, W - 2 * m, H - foot - m * 2), inks),
      one: () => crowd.compose([post], inks),
      and: () => crowd.compose(dotted((W - iw) / 2, H * (tall ? 0.4 : 0.44) - ih / 2, iw, ih), inks),
      hi: () => crowd.compose([gh, ...dotted(big[0] + hw + gap, big[1], big[2] - hw - gap, big[3])], () => [2, 0]),
    };
    F = { post, pivot: [post.x + thick, ground] };
    for (const k in make) Object.defineProperty(F, k, { configurable: true, get: () => { const v = make[k](); Object.defineProperty(F, k, { value: v }); return v; } });
  }
  // fitWord sets capitals; the h has an ascender, so it is scaled to its own height.
  const grow = (l, y, h) => { const p = new Path2D(), k = h / (l.h * (736 / 700)); p.addPath(l.path, new DOMMatrix([1, 0, 0, k, 0, y + h - (l.y + l.h) * k])); Object.assign(l, { y, h }); return p; };

  function go(next) {
    if (next === act) return;
    const from = act;
    act = next;
    if (from === 'yi') { for (let i = 0; i < crowd.n; i++) crowd.a[i] += crowd.tilt; crowd.tilt = 0; }
    fall = null;
    if (next === 'many') crowd.form(F.many, { dur: 0.9, spread: 0.35 });
    if (next === 'one') crowd.form(F.one, { dur: 0.75, spread: 0.2, heat: from === 'many' ? 0.9 : 0.3 });
    if (next === 'yi') {
      if (from !== 'one') crowd.form(F.one, { instant: true });
      crew = Array.from({ length: crowd.n }, (_, i) => [crowd.tx[i] - F.pivot[0], crowd.ty[i] - F.pivot[1]]);
      fall = { a: from === 'one' ? 0.03 : 1.2, v: 0, down: false };
    }
    if (next === 'and') crowd.form(F.and, { dur: 0.7, spread: 0.2, heat: 0.5 });
    if (next === 'hi') crowd.form(F.hi, { dur: 0.85, spread: 0.35, heat: 0.8 });
  }

  // It goes over the way a tree does: slowly, then all at once.
  function topple(dt) {
    if (fall.a < Math.PI / 2 || fall.v < 0) {
      fall.v += Math.sin(Math.max(0.04, fall.a)) * 13 * dt;
      fall.a += fall.v * dt;
    }
    if (fall.a >= Math.PI / 2 && fall.v > 0) {
      fall.a = Math.PI / 2;
      if (fall.v > 0.6) {
        if (!fall.down) { shake = 1; crowd.hit(F.pivot[0] + F.post.h * 0.6, F.pivot[1] + H * 0.12, 1500, 500); }
        fall.down = true;
        fall.v *= -0.2;
      } else fall.v = 0;
    }
    const s = Math.sin(fall.a), c = Math.cos(fall.a), [px, py] = F.pivot;
    for (let i = 0; i < crowd.n; i++) { const [x, y] = crew[i]; crowd.tx[i] = px + x * c - y * s; crowd.ty[i] = py + x * s + y * c; crowd.stiff[i] = 5; }
    crowd.tilt = fall.a;
  }

  function frame(dt, _, rect) {
    const p = -rect.top / H;
    t += dt;
    if (crowd.pace() || size !== crowd.n) { layout(); act = ''; }
    go(ACTS.findLast(a => p >= a[1])[0]);
    const at = ACTS.findIndex(a => a[0] === act);
    caps.forEach((c, i) => c.classList.toggle('on', i === at && (i > 0 || p > -0.35)));
    root.classList.toggle('done', act === 'hi');
    if (fall) topple(dt);
    crowd.speak(dt, act === 'hi' && { x: W * 0.7, y: H * 0.3, w: W * 0.2, h: 1 });
    crowd.push(dt, act !== 'yi' || fall.down);
    crowd.step(dt);
    crowd.render();
    shake *= Math.exp(-dt * 7);
    crowd.canvas.style.transform = shake > 0.01 ? `translate(${Math.sin(t * 90) * 7 * shake}px, ${Math.cos(t * 75) * 16 * shake}px)` : '';
  }

  if (!calm.matches) {
    root.classList.remove('flat');
    root.style.height = (END + 1) * 100 + 'vh';
    root.style.height = (END + 1) * 100 + 'lvh';
    layout();
    crowd.listen(stage);
    // the address is there for the Tab key before the ending has been reached
    end.addEventListener('focusin', () => { if (act !== 'hi') scrollTo(0, root.offsetTop + END * H); });
    scene(root, {
      frame,
      enter() { crowd.move(stage); layout(); act = ''; crowd.arrive(); },
      leave() { crowd.canvas.style.transform = ''; },
    });
  }
  return { relayout() { if (calm.matches || crowd.canvas.parentNode !== stage) return; layout(); act = ''; } };
}
