import { $, clamp, loadType, onResize } from './kit.js';
import { Crowd } from './crowd.js';
import { initFilm } from './film.js';
import { initSpeech } from './speech.js';
import { initBands } from './bands.js';
import { initMess } from './mess.js';
import { initGels } from './gels.js';
import { initDoor } from './door.js';
import { initUnum } from './unum.js';

const area = innerWidth * innerHeight;
const [T] = await Promise.all([loadType(), document.fonts.load('900 40px "Zosia Gothic"')]);

// Without WebGL the opening and the ending stay as they are printed in the HTML.
let crowd = null;
try { crowd = new Crowd($('#crowd'), T, Math.round(clamp(area / 108, 6000, 12500)), area < 5e5 ? 2048 : 4096); } catch (e) { $('#film').classList.add('dull'); console.info('Zosia: no crowd today,', e.message); }

const parts = [crowd && initFilm(crowd), initSpeech(), initBands(), initMess(T), initGels(), initDoor(T), crowd && initUnum(crowd)];
onResize(() => { for (const p of parts) p?.relayout?.(); });

// The scenes make the page longer after it has loaded, so on a reload the
// browser would put you back in the wrong one. The page remembers by itself.
try {
  const again = performance.getEntriesByType('navigation')[0]?.type !== 'navigate', was = +sessionStorage.getItem('zosia-at');
  history.scrollRestoration = 'manual';
  if (again) scrollTo(0, was * innerHeight);
  addEventListener('pagehide', () => sessionStorage.setItem('zosia-at', scrollY / innerHeight));
} catch { /* no storage in here */ }
