// The crowd, out loud. Phones and computers can already speak a few dozen
// languages, so the page borrows their voices: one says "we", then the next.
// Last comes the Polish one. She says "we" as well, and then she says "I".
// On an iPhone or a Mac her name happens to be Zosia.

// Languages of the crowd, in the order of `voices` in type.json.
const CODES = 'en zh pl csb fi fr de it es pt ru uk bg kk mn sv nl af is lt lv et hu tr sq eu cy ga mt sw zu ha id fil vi mi haw el ja ko ar fa ur he hi ne bn pa gu ta te kn ml si th lo km ka hy am iu'.split(' ');
// The order they speak in. Neighbours should sound nothing alike.
const TURNS = 'en zh fr hi de ar es ja ru sw it ko tr pt th el he vi nl ta fi id uk bn sv hu ur zu lt fa te cy ka km bg gu ne is ml am sq pa lv mt kn et si ga fil af kk hy eu mn lo ha mi'.split(' ');
const ENOUGH = 5;       // with fewer languages than this there is no crowd
const LONGEST = 8500;   // ms before the Polish voice takes over

// Apple ships voices that sing, whisper and burp. Not today.
const JOKES = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|princess|ralph|fred|junior|kathy|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|espeak)\b/i;

const tongue = v => { try { return new Intl.Locale(v.lang.replaceAll('_', '-')).language; } catch { return ''; } };
const called = v => `${v.name} ${v.voiceURI}`;
const rank = v => (/zosia/i.test(called(v)) ? 20 : /zofia/i.test(called(v)) ? 10 : 0)
  + (/natural/i.test(v.name) ? 3 : 0) + (v.localService ? 2 : 0) + (/premium|enhanced/i.test(called(v)) ? 1 : 0) + (/^zh.(cn|hans)/i.test(v.lang) ? 4 : 0);

export class Voices {
  constructor(words) {
    this.words = words;
    this.best = new Map();
    this.take = 0;
    addEventListener('pagehide', () => this.stop());
  }

  // Some browsers hand over their voices late, some twice, some never.
  ready(then) {
    const synth = globalThis.speechSynthesis;
    if (!synth) return;
    const look = () => {
      for (const v of synth.getVoices()) {
        const c = tongue(v), old = this.best.get(c);
        if (CODES.includes(c) && !JOKES.test(v.name) && (!old || rank(v) > rank(old))) this.best.set(c, v);
      }
      if (then && this.best.size >= ENOUGH) { then(); then = null; }
    };
    look();
    synth.addEventListener?.('voiceschanged', look);
    setTimeout(look, 1200);
  }

  #say(text, voice, rate, pitch, begun) {
    return new Promise(done => {
      const u = this.saying = new SpeechSynthesisUtterance(text); // held on to, or Chrome loses it mid-word
      let id;
      const end = () => { clearTimeout(id); done(); };
      const start = () => { clearTimeout(id); begun?.(); begun = null; id = setTimeout(() => { speechSynthesis.cancel(); end(); }, 2200); };
      Object.assign(u, { voice, lang: voice.lang, rate, pitch, onstart: start, onend: end, onerror: end });
      id = setTimeout(start, 1300); // a voice that never reports back does not stop the show
      speechSynthesis.speak(u);
    });
  }

  // we(index, count) as each language starts, quiet() when they stop, one(voice)
  // as the last voice says I, then the promise resolves. Stopping resolves it too.
  async play({ we, quiet, one }) {
    this.stop();
    const take = this.take, over = () => take !== this.take, t0 = performance.now();
    const text = c => (c === 'el' ? 'εμείς' : this.words[CODES.indexOf(c)].w.toLocaleLowerCase(c));
    // Android lists Polish even where it is not installed, and reads it in English
    const her = !/android/i.test(navigator.userAgent) && this.best.get('pl');
    let k = 0;
    for (const c of TURNS) {
      const v = this.best.get(c);
      if (!v) continue;
      if (performance.now() - t0 > LONGEST) break;
      await this.#say(text(c), v, 1 + Math.min(k, 9) * 0.06, [1, 0.86, 1.12, 0.94, 1.06][k % 5], () => { if (!over()) we(CODES.indexOf(c), k); });
      if (over()) return;
      k++;
    }
    const last = her || this.best.get('en') || [...this.best.values()][0];
    await this.#say(her ? 'my' : 'we', last, 0.9, 1, () => { if (!over()) we(CODES.indexOf(her ? 'pl' : 'en'), k); });
    if (over()) return;
    quiet();
    await new Promise(ok => setTimeout(ok, 1000));
    if (over()) return;
    await this.#say(her ? 'aj' : 'I', last, 0.8, 1, () => { if (!over()) one(last); }); // "aj" is how Polish spells the sound of I
  }

  stop() {
    this.take++;
    globalThis.speechSynthesis?.cancel();
  }
}
