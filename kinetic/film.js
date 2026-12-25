// The opening, in one shot. WE collides into I, I opens into ZOSIA, a ship leaves
// Gdańsk, she becomes everyone, and inside all of that there is one voice.

import { $, $$, calm, clamp, fitWord, justify, scene, smooth, span, touch, trace } from './kit.js';
import { kind, shoot } from './reel.js';
import { Voices } from './voices.js';

// Where each act begins, in window heights of scroll.
const ACTS = [['zosia', 0], ['gdansk', 0.5], ['everyone', 1.7], ['one', 2.7]];
const ZOOM = [3.2, 4.9], VOICE = [4.2, 6.1], END = 6.6;
const CAPTIONS = [[0.72, 1.62], [1.9, 2.62], [2.95, 4.75], [5.92, 99]];

// Yellow under pink reads red, yellow under blue reads green, pink under blue navy.
const PAIR = { Z: [2, 0], O: [2, 1], S: [0, 1], A: [2, 0], W: [2, 0], E: [2, 1], G: [0, 1], D: [2, 1], Ń: [2, 0], K: [2, 1] };
const LOOP = [[2, 0], [2, 1], [0, 1]];
const inks = (L, i) => (L.boat ? [1, 1] : PAIR[L.c] || LOOP[i % 3]);

export function initFilm(crowd) {
  const root = $('#film'), stage = $('.stage', root), poster = $('.poster', root), lead = $('.lead', root), tag = $('#lang');
  const caps = $$('.cap', root), { T } = crowd, line = lead.textContent;
  let W, H, F, size, act = '', said = '', held = false, script = [], clock = 0, boat = null, sailed = 0, eye = null;
  let show = '', take = 0, reel = null, ready = null; // what is playing on request: 'voices' or 'film'

  if (!calm.matches) {
    root.classList.remove('flat');
    root.style.height = (END + 1) * 100 + 'vh';
    root.style.height = (END + 1) * 100 + 'lvh';
  }

  // ---------------------------------------------------------------- formations
  const tall = () => W / H < 0.85;
  const block = (rows, x, y, w, h, gap = 0.05) => {
    const g = h * gap, rh = (h - g * (rows.length - 1)) / rows.length;
    return rows.flatMap((r, i) => fitWord(T, r, x, y + i * (rh + g), w, rh));
  };
  // Whatever is written here, the I in it is black. 我 is I too.
  const spellOut = letters => {
    for (const l of letters) if (l.c === 'I' || l.c === '我') l.black = true;
    return Object.assign(crowd.compose(letters, inks), { I: letters.find(l => l.black) });
  };
  const tell = text => { lead._words = text.split(' '); justify(lead, W < 560 ? 3 : W < 900 ? 2 : 1); };

  function layout() {
    W = stage.clientWidth;
    H = crowd.canvas.clientHeight;
    crowd.resize(W, H);
    size = crowd.n;
    tell(line);
    now.style.fontSize = Math.min(lead.offsetHeight, W * 0.135) + 'px';
    const m = Math.round(Math.max(12, W * 0.018)), floor = calm.matches ? poster.getBoundingClientRect().top - stage.getBoundingClientRect().top : poster.offsetTop;
    const hero = [m, m, W - 2 * m, Math.max(160, floor - m * 2)];
    const ih = H * (tall() ? 0.6 : 0.76), iw = Math.min(ih * 0.27, W * 0.42);
    const bar = { c: 'I', x: (W - iw) / 2, y: (H - ih) / 2, w: iw, h: ih, black: true };
    const sh = hero[3] * (tall() ? 0.8 : 0.94), solo = { ...bar, w: Math.min(sh * 0.27, W * 0.42), h: sh };
    solo.x = (W - solo.w) / 2; solo.y = m + (hero[3] - sh) / 2;
    const make = {
      zosia: () => spellOut(block(tall() ? ['ZO', 'SIA'] : ['ZOSIA'], ...hero)),
      we: () => crowd.compose(block(tall() ? ['W', 'E'] : ['WE'], ...hero), inks),
      clash: () => crowd.compose(tall() ? block(['W', 'E'], m, m + hero[3] * 0.24, hero[2], hero[3] * 0.52, -0.3) : block(['WE'], W * 0.27, m, W * 0.46, hero[3]), inks),
      one: () => crowd.compose([bar], inks),
      solo: () => crowd.compose([solo], inks),
      gdansk: () => {
        const letters = block(tall() ? ['GDA', 'ŃSK'] : ['GDAŃSK'], m, H * (tall() ? 0.08 : 0.16), W - 2 * m, H * 0.5, 0.24);
        boat = launch(letters.find(l => l.c === 'Ń'));
        boat.group = letters.length;
        return crowd.compose([...letters, boat], inks);
      },
      everyone: () => {
        const q = crowd.q, all = () => true, wall = { x: -W * 0.25, y: -8, w: W * 1.5, h: H + 16 };
        return crowd.bake([
          ...crowd.rows(wall, { min: 13 * q, max: 30 * q, lead: 1.1, gap: 0.25, ink: 2, drift: 26 }, all),
          ...crowd.rows(wall, { min: 26 * q, max: 150 * q, pow: 1.7, lead: 1.05, gap: 0.2, ink: 0, drift: 44 }, all),
          ...crowd.rows(wall, { min: 16 * q, max: 74 * q, pow: 1.5, lead: 1.08, gap: 0.22, ink: 1, drift: 34 }, all),
        ]);
      },
    };
    F = { hero, box: solo, mid: { x: W / 2, y: m + hero[3] / 2 } };
    for (const k in make) Object.defineProperty(F, k, { configurable: true, get: () => { const v = make[k](); Object.defineProperty(F, k, { value: v }); return v; } });
  }

  // The accent on the ń comes off and is given a hull of its own.
  function launch(n) {
    const { glyph: g, sx, sy } = n, ox = n.x - g.x0 * sx, oy = n.y + n.h, accent = [];
    let s = 0;
    for (const e of g.ends) {
      let low = 1e9;
      for (let k = s; k <= e; k++) low = Math.min(low, g.p[k * 2 + 1]);
      accent.push(low > 700);
      s = e + 1;
    }
    n.path = trace(g, new Path2D(), sx, sy, ox, oy, i => !accent[i]);
    const xs = [], ys = [], note = (x, y) => { xs.push(x); ys.push(y); };
    const path = trace(g, new Path2D(), sx, sy, ox, oy, i => accent[i]);
    trace(g, { moveTo: note, lineTo: note, quadraticCurveTo: (a, b, x, y) => note(x, y), closePath() {} }, sx, sy, ox, oy, i => accent[i]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { c: '´', boat: true, path, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  // ------------------------------------------------------------------- the acts
  const at = (t, fn) => { script.push([clock + t, fn]); script.sort((a, b) => a[0] - b[0]); };
  // Sends the crowd somewhere. With motion off, they are simply there.
  const send = (S, how = {}) => {
    crowd.form(S, calm.matches ? { instant: true, dx: how.dx } : how);
    if (calm.matches) crowd.render();
  };
  const word = () => (said ? spell(said) : F.zosia);

  function intro() {
    F.we; F.clash; F.solo; word(); // set all the type before anything moves
    crowd.arrive();
    crowd.form(F.we, { dur: 1, spread: 0.6 });
    act = 'intro';
    script = [];
    at(2.0, () => crowd.form(F.clash, { dur: 0.3, spread: 0.02, heat: 0 }));
    at(2.24, () => { crowd.hit(F.mid.x, F.mid.y, 2600); crowd.form(F.solo, { dur: 0.85, spread: 0.2 }); });
    at(3.9, () => {
      act = 'zosia';
      crowd.hit(F.mid.x, F.mid.y, 1000);
      crowd.form(word(), { dur: 0.9, spread: 0.32, from: F.mid });
    });
  }

  function go(next) {
    if (act === 'intro' && next === 'zosia' || next === act) return;
    if (show) end(true);
    const back = ACTS.findIndex(a => a[0] === next) < ACTS.findIndex(a => a[0] === act);
    act = next;
    script = [];
    sailed = 0;
    if (next === 'zosia') crowd.form(word(), { dur: 0.9, spread: 0.25 });
    if (next === 'gdansk') { crowd.form(F.gdansk, { dur: 0.8, spread: 0.3 }); castOff(); }
    if (next === 'everyone') { if (!back) crowd.hit(W / 2, H / 2, 700, 900); crowd.form(F.everyone, { dur: 0.9, spread: 0.35 }); }
    if (next === 'one') crowd.form(F.one, { dur: 0.75, spread: 0.18, heat: back ? 0 : 0.8 });
  }

  // The boat's words are looser than the rest, so they trail behind it as a wake.
  function castOff() {
    boat.crew = [];
    for (let i = 0; i < crowd.n; i++) if (crowd.group[i] === boat.group) { boat.crew.push([i, crowd.tx[i], crowd.ty[i]]); crowd.stiff[i] = 0.12 + crowd.r2[i] ** 2 * 1.6; }
  }
  function sail(dt, p, t) {
    sailed += dt;
    const way = Math.max(smooth((sailed - 1.6) / 9), smooth(span(p, 0.95, 1.7))) * (W * 1.15 - boat.x);
    const rock = Math.sin(t * 1.9) * boat.h * 0.12;
    for (const [i, x, y] of boat.crew) { crowd.tx[i] = x + way; crowd.ty[i] = y + rock + Math.sin(t * 1.9 + (x + way) * 0.012) * 5; }
  }

  // --------------------------------------------------------------- your own name
  const spelled = new Map();
  function spell(text) {
    if (!spelled.has(text)) {
      const [x, y, w, h] = F.hero, t = text.toUpperCase(), n = t.length, rows = [];
      const per = Math.max(2, Math.min(n, Math.round(Math.sqrt((n * w) / h) * 1.7)));
      if (t.includes(' ') && n > per) rows.push(...t.split(' ').filter(Boolean));
      else for (let i = 0; i < n; i += per) rows.push(t.slice(i, i + per).trim());
      spelled.set(text, spellOut(block(rows, x, y, w, h)));
    }
    return spelled.get(text);
  }
  // Chinese names need a heavy Chinese face. It is only fetched if someone types one.
  let han = null;
  function chinese(text) {
    if (!/\p{Script=Han}/u.test(text)) return;
    han ||= new Promise(ok => {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@900&display=swap';
      l.onload = l.onerror = ok;
      document.head.append(l);
    });
    han.then(() => Promise.all(['"Noto Sans SC"', '"Zosia Han"'].map(f => document.fonts.load(`900 40px ${f}`, text)))).then(([f]) => { if (f.length && said === text) { spelled.delete(text); if (act === 'zosia') send(word(), { dur: 0.5, spread: 0.1, heat: 0.3 }); } }).catch(() => {});
  }
  function say(text) {
    if (show) end(true);
    said = [...text.replace(/\s+/g, ' ')].slice(0, 24).join('').trimStart();
    const self = /[iı我]/i.test(said), name = said.trim().toUpperCase();
    hint.textContent = name ? (self ? `There is an I in ${name}.` : `There is no I in ${name}.`) : ask0;
    if (box.value.trim() !== said.trim()) box.value = said;
    form.classList.toggle('said', !!name);
    ready = null;
    tools[2].textContent = 'Save film';
    chinese(said);
    try { history.replaceState(null, '', name ? link() : location.pathname); } catch { /* not allowed inside some frames */ }
    if (act === 'intro') { script = []; act = 'zosia'; }
    if (act === 'zosia') send(word(), { dur: 0.6, spread: 0.15, heat: 0.7 });
  }
  const link = () => `${location.pathname}?say=${encodeURIComponent(said.trim())}`;
  const hint = $('.hint', root), ask0 = hint.textContent, form = $('.ask', root), box = $('input', form), tools = $$('button', form);
  box.addEventListener('input', () => { if (!touch.matches || calm.matches) say(box.value); });
  form.addEventListener('submit', e => { // on a phone the keyboard leaves first, then the crowd moves
    e.preventDefault();
    box.blur();
    if (touch.matches && !calm.matches) at(0.4, () => { crowd.hit(F.mid.x, F.mid.y, 900); say(box.value); });
  });
  addEventListener('keydown', e => {
    const on = e.target.closest?.('input,textarea') || (/^( |Enter)$/.test(e.key) && e.target.closest?.('a,button'));
    if (on || e.ctrlKey || e.metaKey || e.altKey || !(act === 'zosia' || act === 'intro') || scrollY > innerHeight * 0.45) return;
    if (e.key === 'Escape' && (show || said)) show ? end() : say('');
    else if (e.key === 'Backspace' && said) { e.preventDefault(); say(said.slice(0, -1)); }
    else if (e.key.length === 1 && (e.key !== ' ' || said)) { e.preventDefault(); say(said + e.key); }
  });

  // ----------------------------------------------------------------- to send on
  tools[0].addEventListener('click', async () => {
    const url = new URL(link(), location.origin).href;
    if (touch.matches && navigator.share) return navigator.share({ url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); flash(tools[0], 'Copied'); } catch { hint.textContent = url; }
  });
  tools[1].addEventListener('click', () => {
    if (show) end(true);
    if (act === 'intro') { script = []; act = 'zosia'; }
    const { dpr } = crowd, big = Math.max(dpr, Math.min(1800 / W, 4000 / H)), s = sheet(big);
    crowd.form(word(), { instant: true }); // nobody blinks
    crowd.wave.a = 0;
    crowd.resize(W, H, big);
    crowd.render(); // drawn and copied in one breath, before the browser clears it
    s.draw(true);
    crowd.resize(W, H, dpr);
    crowd.render();
    s.out.toBlob(b => hand(new File([b], `${slug()}.png`, { type: b.type })));
  });
  // The film is the whole story again, with your name at the end of it.
  tools[2].hidden = !kind || calm.matches;
  tools[2].addEventListener('click', () => {
    if (ready) return hand(ready);
    if (show) end(true);
    show = 'film';
    const s = sheet(Math.min(crowd.dpr, 1920 / W)), mine = ++take;
    tools[2].disabled = true;
    tools[2].textContent = 'Filming';
    intro();
    s.draw();
    reel = { ...s, stop: shoot(s.out) };
    at(7.8, async () => {
      const film = reel.stop();
      reel = null;
      const b = await film;
      if (mine !== take) return;
      end(true);
      const file = new File([b], `${slug()}.${b.type.split('/')[1]}`, { type: b.type });
      if (canSend(file)) { ready = file; tools[2].textContent = 'Send film'; } else hand(file); // sharing needs a fresh tap
    });
  });
  const slug = () => said.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'zosia';
  const canSend = file => touch.matches && !!navigator.canShare?.({ files: [file] });
  function hand(file) {
    if (canSend(file)) return navigator.share({ files: [file] }).catch(() => {});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 9e3);
  }
  const flash = (b, text) => { const was = b.textContent; b.textContent = text; setTimeout(() => { b.textContent = was; }, 1600); };

  // What leaves the page: the name, whether there is an I in it, and an address.
  function sheet(scale) {
    const [x, y, w, h] = F.hero, out = document.createElement('canvas'), g = out.getContext('2d', { alpha: false });
    const text = hint.textContent, face = n => `900 ${n}px "Zosia Gothic"`, even = v => Math.round((v * scale) / 2) * 2;
    g.font = face(100);
    const big = Math.min((100 * w) / g.measureText(text).width, h * 0.2), small = Math.max(16, W * 0.018), top = y + h;
    out.width = even(W);
    out.height = even(top + big * 1.12 + small * 1.5 + y);
    return { out, draw(named) {
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, W, H * 2);
      g.drawImage(crowd.canvas, 0, 0, W, H);
      if (!named) return;
      g.fillRect(0, top + 3, W, H);
      g.fillStyle = '#000';
      g.font = face(big);
      g.fillText(text, x, top + big);
      g.font = face(small);
      g.fillText('zosia.cc', x, top + big * 1.12 + small * 1.2);
    } };
  }

  // ------------------------------------------------------------------- out loud
  const voices = new Voices(T.voices), hear = $('.hear', root), now = $('.now', root), hear0 = hear.textContent;
  voices.ready(() => { hear.hidden = false; });
  hear.addEventListener('click', () => {
    if (show === 'voices') return end();
    if (show) end(true);
    if (act === 'intro') { script = []; act = 'zosia'; send(word()); }
    if (act !== 'zosia') return;
    show = 'voices';
    const mine = ++take;
    hear.textContent = 'Stop';
    root.classList.add('aloud');
    voices.play({
      we(i, k) { // everyone answers in the language of whoever is speaking, a little louder every time
        now.textContent = T.voices[i].l;
        crowd.tongue = i;
        crowd.shout = 5.5;
        if (calm.matches) { crowd.speak(9); crowd.render(); }
        else crowd.hit(F.mid.x, F.mid.y, 140 + k * 60, 900);
      },
      quiet() {
        now.textContent = '';
        crowd.tongue = -1;
        send(F.solo, { dur: 0.7, spread: 0.2, heat: 0.7 });
      },
      one(v) {
        crowd.shout = 5.5;
        root.classList.remove('aloud');
        if (/zosia/i.test(v.name + v.voiceURI)) tell('That voice came with your device. Her name is Zosia.');
        else if (/zofia/i.test(v.name)) tell('That voice is called Zofia. Zosia is short for Zofia.');
      },
    }).then(() => setTimeout(() => { if (mine === take) end(); }, 3800));
  });
  function end(moving) {
    take++;
    if (show === 'voices') {
      voices.stop();
      crowd.tongue = -1;
      root.classList.remove('aloud');
      hear.textContent = hear0;
      now.textContent = '';
      tell(line);
    } else {
      reel?.stop(false);
      reel = null;
      tools[2].disabled = false;
      tools[2].textContent = 'Save film';
    }
    show = '';
    if (!moving) send(word(), { dur: 0.9, spread: 0.3, from: F.mid });
  }

  // -------------------------------------------------------------- press and hold
  let press = 0;
  stage.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('a,button,input,.cap') || act !== 'zosia' || show) return;
    press = setTimeout(() => {
      held = true;
      navigator.vibrate?.(12);
      const half = F.box.w / 2 + 8, x = clamp(e.clientX, half, W - half);
      send(F.solo, { dur: 0.55, spread: 0.12, heat: 0.7, dx: x - W / 2 });
      eye = { x, y: F.mid.y };
    }, touch.matches ? 180 : 60);
  });
  const release = () => {
    clearTimeout(press);
    if (!held) return;
    held = false;
    if (act !== 'zosia') return;
    crowd.hit(eye.x, eye.y, 1500);
    send(word(), { dur: 0.9, spread: 0.3, from: eye });
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  addEventListener('blur', release);
  stage.addEventListener('contextmenu', e => { if (held) e.preventDefault(); });
  crowd.listen(stage);

  // -------------------------------------------------------------------- the reel
  let asked = 0;
  function frame(dt, _, rect) {
    const p = -rect.top / H, t = (clock += dt);
    if (t > 0.1) root.classList.add('live');
    if (!show && crowd.pace() || size !== crowd.n) relayout();
    while (script.length && script[0][0] <= clock) script.shift()[1]();
    if (!held) go(ACTS.findLast(a => p >= a[1])?.[0] || 'zosia');
    caps.forEach((c, i) => c.classList.toggle('on', p > CAPTIONS[i][0] && p < CAPTIONS[i][1]));
    root.classList.toggle('away', p > 0.25 && document.activeElement !== box);

    if (p >= VOICE[1]) { if (!crowd.dark) { crowd.black(); } return; }
    crowd.dark = false;

    // letters ride at anchor
    for (let g = 0; g < 12; g++) crowd.shift[g][1] = act === 'gdansk' ? Math.sin(t * 1.5 + g * 0.85) * H * 0.007 * smooth(sailed / 2) : crowd.shift[g][1] * 0.9;
    if (act === 'gdansk') sail(dt, p, t);

    if (show === 'voices') crowd.speak(crowd.shout > 4 ? dt * 4 : 0, crowd.tongue < 0 ? F.box : word().I || { ...F.mid, w: 0, h: 0 });
    else crowd.speak(dt, act === 'zosia' && !held && word().I);
    crowd.push(dt, (act === 'zosia' || act === 'gdansk') && !held && show !== 'film');
    if (!touch.matches && (asked -= dt) < 0) { asked = 0.12; name(p); }

    // into the letter
    const zoom = span(p, ...ZOOM), deep = span(p, ZOOM[1], VOICE[1]);
    crowd.cam.z = Math.exp(3.75 * (zoom * zoom * (3 - 2 * zoom)) + 1.9 * deep);
    const v = span(p, ...VOICE), vh = H * 0.012 * Math.exp(Math.log((Math.max(W / 0.27, H) * 1.06) / (H * 0.012)) * v);
    crowd.voice = v > 0 ? { x: W / 2, y: H / 2, w: vh * 0.27, h: vh } : null;

    crowd.step(dt);
    crowd.render();
    reel?.draw(act === 'zosia');
  }

  // Rest on a word and it tells you whose it is.
  function name(p) {
    const { x, y } = crowd.hand, w = act === 'everyone' && p < ZOOM[0] && x > 0 ? crowd.at(x, y) : null;
    tag.hidden = !w;
    if (w) { tag.textContent = w.l; tag.style.transform = `translate(${Math.min(x + 14, W - 130)}px, ${y + 18}px)`; }
  }

  // ---------------------------------------------------------------- curtain up
  root.classList.add('printed');
  layout();
  const start = -root.getBoundingClientRect().top / H, asked4 = new URLSearchParams(location.search).get('say');
  if (calm.matches) still();
  else {
    if (start < 0.3) {
      intro();
      // the next scenes are set while nobody is looking
      at(7.2, () => { F.gdansk; });
      at(7.8, () => { F.everyone; });
      at(8.4, () => { F.one; });
    } else crowd.arrive();
    scene(root, { frame, enter() { if (crowd.canvas.parentNode !== stage) { crowd.move(stage); act = ''; } }, leave() { if (show) end(true); } });
  }
  if (asked4) { const playing = act; act = ''; say(asked4); act = playing; if (calm.matches) still(); }

  // Motion off: the same poster, printed once.
  function still() {
    act = 'zosia';
    send(word());
  }

  function relayout() {
    if (show) end(true);
    layout();
    spelled.clear();
    if (calm.matches) return still();
    const was = act;
    act = '';
    go(was === 'intro' ? 'zosia' : was || 'zosia');
  }
  return { say, relayout };
}
