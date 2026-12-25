// Joins the explainer pages to the rest of the site. The Worker adds this script
// to each page as it is served (see src/worker.ts), so their files are not
// touched and nothing they say changes. It brings two things:
//   an I at the edge of the window that goes down the page with you, lies down
//   as 一 when you have read it all, and takes you back to the gallery
//   a piece of the gallery wall at the foot, open at the next page

(() => {
  if (window.top !== window || document.querySelector('zosia-i')) return;
  const here = new URL('.', document.currentScript.src).href, root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // Nothing of ours leaks into the page, and nothing of the page's into ours.
  const host = (name, css, html) => {
    const el = document.createElement(name);
    el.style.cssText = `all: initial; ${css}`;
    el.attachShadow({ mode: 'open' }).innerHTML = html;
    return el;
  };

  const LONG = 88, THICK = 8;
  const I = host('zosia-i', `position: fixed; left: 0; top: 0; z-index: 2147483000; width: ${THICK}px; height: ${LONG}px; view-transition-name: zosia-i; transform-origin: 100% 100%;`, `
    <style>
      a { position: absolute; inset: 0; background: #000; box-shadow: 0 0 0 1.5px #fff; color: #fff; text-decoration: none; }
      a::before { content: ''; position: absolute; inset: 0 -12px 0 0; }
      span { position: absolute; left: 0; bottom: 0; height: 100%; display: flex; align-items: center; padding: 0 16px 0 18px; background: #000; box-shadow: 0 0 0 1.5px #fff; font: 900 17px/1 'Zosia Narrow', 'Arial Black', sans-serif; white-space: nowrap; transform: scaleX(0); transform-origin: 0 0; transition: transform .28s cubic-bezier(.2, 1.2, .3, 1); }
      a:focus-visible { outline: 3px solid #ff3400; outline-offset: 3px; }
      @media (hover: hover) { a:hover span { transform: none; } }
      a:focus-visible span { transform: none; }
      @media (prefers-reduced-motion: reduce) { span { transition: none; } }
      @media print { a { display: none; } }
    </style>
    <a href="/pages" aria-label="All pages"><span>All pages</span></a>`);
  root.append(I);

  let foot = null, queued = false, y = 0, v = 0, turn = 0, spin = 0, last = 0;
  // Reading ends where the page's own content does, and the I comes to rest on the wall.
  const read = () => {
    const end = (foot ? foot.offsetTop : root.scrollHeight) - innerHeight;
    return end < 8 ? 1 : Math.min(1, Math.max(0, scrollY / end));
  };
  function move(now) {
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016), p = read(), rest = foot ? foot.getBoundingClientRect().top : innerHeight, to = Math.max(0, Math.min(p * (innerHeight - LONG), rest - LONG)), lie = p > 0.997 ? 1 : 0;
    last = now;
    if (calm.matches) { y = to; turn = lie; }
    else {
      v += ((to - y) * 190 - v * 22) * dt; y += v * dt;
      spin += ((lie - turn) * 150 - spin * 13) * dt; turn += spin * dt;
    }
    I.style.transform = `translateY(${y.toFixed(1)}px) rotate(${(turn * 90).toFixed(2)}deg)`;
    if (Math.abs(to - y) + Math.abs(v) > 0.3 || Math.abs(lie - turn) + Math.abs(spin) > 0.002) requestAnimationFrame(move);
    else queued = false;
  }
  const wake = () => { if (!queued) { queued = true; last = performance.now(); requestAnimationFrame(move); } };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);

  addEventListener('DOMContentLoaded', () => {
    // the link holds the place of the wall for the Tab key until the wall is built
    foot = host('zosia-wall', 'display: block; position: relative; z-index: 1; height: 64vh; min-height: 400px; clear: both; background: #000;', `<a href="/pages" style="position: absolute; left: max(16px, 1.8vw); bottom: 20px; color: #fff; text-decoration: none; font: 900 18px/1.2 'Zosia Narrow', 'Arial Black', sans-serif;">All pages</a>`);
    root.append(foot);
    new FontFace('Zosia Narrow', `url(${here}fonts/zosia-narrow.woff2)`, { weight: '900' }).load().then(f => document.fonts.add(f), () => {});
    new IntersectionObserver((e, io) => {
      if (!e.some(x => x.isIntersecting)) return;
      io.disconnect();
      import(here + 'foot.js').then(m => m.build(foot)).catch(() => foot.remove());
    }, { rootMargin: '900px' }).observe(foot);
    wake();
  });
})();
