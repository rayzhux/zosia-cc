import { $, loadType, onResize } from './kit.js';
import { Crowd } from './crowd.js';
import { initFilm } from './film.js';
import { initSpeech } from './speech.js';
import { initBands } from './bands.js';
import { initMess } from './mess.js';
import { initGels } from './gels.js';
import { initUnum } from './unum.js';

const small = innerWidth * innerHeight < 5e5;
const [T] = await Promise.all([loadType(), document.fonts.load('900 40px "Zosia Gothic"')]);
const crowd = new Crowd($('#crowd'), T, Math.round(Math.min(12500, Math.max(6000, (innerWidth * innerHeight) / 108))), small ? 2048 : 4096);
const film = initFilm(crowd);
const parts = [film, initSpeech(), initBands(), initMess(T), initGels(), initUnum(crowd)];
onResize(() => { for (const p of parts) p.relayout?.(); });
window.__film = film; window.__crowd = crowd; window.__ready = true;
