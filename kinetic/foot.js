// The foot of every explainer page: the same wall as the gallery, a little lower,
// already open at the next page.

import { onResize } from './kit.js';
import { Wall, inks, loadRows, plain } from './rows.js';

export async function build(host) {
  const r = await fetch('/pages/index.json');
  if (!r.ok) throw new Error('index.json ' + r.status);
  const pages = await r.json(), ink = inks(pages), root = host.shadowRoot, held = root.activeElement;
  root.innerHTML = `
    <style>
      #wall { position: absolute; inset: 0 0 62px; overflow: hidden; cursor: pointer; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
      canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
      #wall a { position: absolute; left: 0; top: 0; width: 100%; }
      nav { position: absolute; inset: auto 0 0; height: 62px; box-sizing: border-box; padding: 0 max(16px, 1.8vw); display: flex; justify-content: space-between; align-items: center; gap: 20px; background: #000; font: 900 clamp(18px, 1.5vw, 24px)/1.2 'Zosia Narrow', 'Arial Black', sans-serif; }
      nav a { color: #fff; text-decoration: none; }
      nav a:hover { color: #ffd900; }
      a:focus-visible { outline: 3px solid #ff3400; outline-offset: -3px; }
      nav a:focus-visible { outline-offset: 4px; }
      @media print { :host { display: none; } }
    </style>
    <div id="wall"><canvas aria-hidden="true"></canvas><a></a></div>
    <nav aria-label="Zosia Pages"><a href="/pages">All ${pages.length} pages</a><a href="/">Zosia</a></nav>`;

  const path = location.pathname.replace(/\/(index\.html)?$/, '');
  const rows = pages.map(p => ({ title: plain(p.title), url: '/pages/' + p.slug, ink: ink[p.cat] }));
  const wall = new Wall(root.querySelector('#wall'), rows);
  const next = (rows.findIndex(x => x.url === path) + 1) % rows.length;
  wall.lens = next;
  wall.aim(next);
  if (held) wall.link.focus({ preventScroll: true });
  await loadRows(rows, () => wall.layout(true));
  onResize(() => wall.layout());
  root.querySelector('#wall').addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); wall.aim(wall.at + step); }
  });
}
