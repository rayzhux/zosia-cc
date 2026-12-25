// The gallery page: search, categories, order, and two ways to look at it.

import { $, $$, calm, onResize } from './kit.js';
import { Wall, inks, loadRows, over, plain } from './rows.js';

/* global pages, catLabels -- written into the page by pages/build.js */

const day = d => new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const ago = d => {
  const n = Math.floor((Date.now() - new Date(d + 'T00:00:00')) / 864e5);
  return n < 1 ? 'today' : n === 1 ? 'yesterday' : n + 'd ago';
};
const since = p => (p.updated && p.updated !== p.created ? 'updated ' + ago(p.updated) : ago(p.created));
const label = p => catLabels[p.cat] || p.cat;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const paint = (e, ink) => { e.style.setProperty('--c', ink); e.style.setProperty('--on', over(ink)); };
const facts = p => [el('b', '', label(p)), el('span', '', day(p.created)), el('span', '', since(p)), ...p.tags.map(t => el('i', '', t))];

const search = $('#search'), sort = $('#sortSelect'), chips = $('#filters'), list = $('#list'), now = $('#now'), views = $$('.view-btn'), empty = $('.empty');
const ink = inks(pages);
const rows = pages.map((p, i) => ({ p, i, title: plain(p.title), desc: plain(p.desc), url: '/pages/' + p.slug, ink: ink[p.cat] }));
let view = 'wall', cat = 'all';

const wall = new Wall($('#wall'), rows, {
  slide: true,
  light(r) {
    now.hidden = !r;
    if (!r) return;
    now.href = r.url;
    $('.desc', now).textContent = r.desc;
    $('.meta', now).replaceChildren(...facts(r.p));
    paint(now, r.ink);
  },
});

// The list is always in the page as real links. In the wall view it is only
// there for keyboards and screen readers: focusing one opens it on the wall.
for (const r of rows) {
  const li = (r.li = el('li')), a = el('a'), meta = el('span', 'meta');
  a.href = r.url;
  paint(li, r.ink);
  meta.append(...facts(r.p));
  a.append(el('strong', '', r.title), el('span', 'desc', r.desc), meta);
  a.addEventListener('focus', () => { if (view === 'wall' && a.matches(':focus-visible')) wall.aim(wall.shown.indexOf(r)); });
  li.append(a);
  r.text = [r.title, r.desc, r.p.slug, ...r.p.tags, label(r.p)].join('\n').toLowerCase();
}

const ORDER = {
  newest: (a, b) => b.p.created.localeCompare(a.p.created) || a.i - b.i,
  updated: (a, b) => (b.p.updated || b.p.created).localeCompare(a.p.updated || a.p.created) || a.i - b.i,
  oldest: (a, b) => a.p.created.localeCompare(b.p.created) || b.i - a.i,
  alpha: (a, b) => a.title.localeCompare(b.title),
};

function choose() {
  const q = search.value.toLowerCase().trim(), words = q.split(/\s+/).filter(Boolean);
  // a word at the start of a title counts most, then a title, then anywhere
  const score = r => { const t = r.title.toLowerCase(); return !q || t.startsWith(q) ? 3 : t.includes(' ' + q) ? 2 : t.includes(q) ? 1 : 0; };
  for (const r of rows) r.on = (cat === 'all' || r.p.cat === cat) && words.every(w => r.text.includes(w));
  rows.sort((a, b) => score(b) - score(a) || ORDER[sort.value](a, b));
  wall.arrange(rows);
  const n = wall.shown.length;
  list.replaceChildren(...wall.shown.map(r => r.li));
  $('#resultCount').textContent = n === 1 ? '1 page. Out of many, one.' : n + ' pages';
  empty.hidden = n > 0;
  empty.textContent = q ? `No pages match “${search.value.trim()}”.` : 'No pages here.';
}

search.addEventListener('input', choose);
sort.addEventListener('change', choose);
function pick(name) {
  cat = name;
  for (const c of $$('.chip', chips)) { c.classList.toggle('active', c.dataset.cat === cat); c.setAttribute('aria-pressed', c.dataset.cat === cat); }
}
for (const c of $$('.chip', chips)) {
  if (ink[c.dataset.cat]) paint(c, ink[c.dataset.cat]);
  c.addEventListener('click', () => { pick(c.dataset.cat); choose(); });
}

function show(v) {
  view = document.documentElement.dataset.view = v;
  for (const b of views) { b.classList.toggle('active', b.dataset.view === v); b.setAttribute('aria-pressed', b.dataset.view === v); }
  if (v === 'wall') wall.layout();
}
for (const b of views) b.addEventListener('click', () => {
  show(b.dataset.view);
  try { localStorage.setItem('view', view); } catch { /* private window */ }
});

// "/" searches, arrows walk the wall, Enter opens, Escape starts over.
addEventListener('keydown', e => {
  const typing = document.activeElement === search;
  if (e.key === '/' && !typing) { e.preventDefault(); search.focus(); search.select(); }
  if (e.key === 'Escape') { search.value = ''; search.blur(); choose(); }
  if (view !== 'wall' || e.ctrlKey || e.metaKey || e.altKey || document.activeElement === sort) return;
  const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
  if (step) {
    e.preventDefault();
    wall.aim(wall.at + step);
    if (list.contains(document.activeElement)) $('a', wall.hot.li).focus({ preventScroll: true }); // Enter opens what you see
  }
  if (e.key === 'Enter' && wall.hot && (typing || document.activeElement === document.body)) location.href = wall.hot.url;
});

// Leaving for a page, the row you picked folds up into that page's I. Going
// back, the I opens into the row again.
const fold = on => Object.assign(wall.link.style, on ? { viewTransitionName: 'zosia-i', background: '#000' } : { viewTransitionName: '', background: '' });
addEventListener('pageswap', e => { if (e.viewTransition && view === 'wall') fold(true); });
addEventListener('pageshow', () => fold(false));
addEventListener('pagereveal', e => {
  if (!e.viewTransition || view !== 'wall' || !wall.prints) return;
  fold(true);
  e.viewTransition.finished.catch(() => {}).then(() => fold(false));
});

// A page's I brings you to that page on the wall. The browser's back button
// finds the whole wall as you left it.
let from = '';
try { from = new URL(document.referrer).pathname; } catch { /* no referrer */ }
try {
  addEventListener('pagehide', () => sessionStorage.setItem('zosia-wall', JSON.stringify([wall.hot?.url, search.value, sort.value, cat])));
  if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') [from, search.value, sort.value, cat] = JSON.parse(sessionStorage.getItem('zosia-wall')) || [from, '', 'newest', 'all'];
} catch { /* no storage in here */ }

pick(cat);
choose();
show(document.documentElement.dataset.view);
let opened = false;
loadRows(rows, () => {
  wall.layout(true);
  if (opened) return;
  opened = true;
  const back = wall.shown.findIndex(r => r.url === from);
  if (back >= 0) wall.aim(back);
  else if (view === 'wall' && !calm.matches && !search.value) wall.tour();
});
onResize(() => { if (view === 'wall') wall.layout(); });
