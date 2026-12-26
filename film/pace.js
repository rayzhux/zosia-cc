/**
 * pace.js — how sharp to draw, and how often.
 *
 * Pace keeps an animation smooth by drawing it smaller when frames run long. Feed it the length
 * of every frame. When tick() returns true, draw at .scale from now on, or stop altogether if it
 * has become .hopeless.
 *
 * Rest keeps it from wearing out a battery when nobody is touching it.
 */

export class Pace {
  constructor(low = 0.42, scale = 1) {
    this.scale = scale; this.low = low; this.hopeless = false;
    this.times = []; this.sum = 0; this.wait = 0.6;       // the first moments are the page loading, not the drawing
    this.was = null; this.capped = false; this.good = 0; this.raised = 0; this.bad = 0; this.gaps = 0;
  }

  tick(seconds) {
    if (seconds > 1) return (this.hopeless = ++this.gaps > 4);                   // one is a tab coming back; five in a row is no graphics card
    this.gaps = 0;
    if ((this.wait -= seconds) > 0) return false;
    this.times.push(seconds); this.sum += seconds;
    if (this.times.length < 45 && this.sum < 0.8) return false;
    const ms = this.times.sort((a, b) => a - b)[this.times.length >> 1] * 1000;  // the usual frame, not the odd hiccup
    const now = this.scale, was = this.was;
    this.times = []; this.sum = 0; this.was = null;

    if (ms > 21 && !(this.capped && ms < 42)) {
      this.good = 0;
      if (was?.raised) { this.scale = was.scale; this.raised = 3; }
      else if (was && ms > was.ms * 0.92 && ms < 42) { this.scale = was.scale; this.capped = true; }   // smaller made no difference: a phone saving power runs at 30 on purpose
      else if (now > this.low) { this.was = { ms, scale: now }; this.scale = Math.max(this.low, now * Math.min(0.85, Math.max(0.5, Math.sqrt(15 / ms)))); }
      else if (ms > 90 && ++this.bad > 2) this.hopeless = true;
    } else if (now < 1 && this.raised < 3 && ++this.good > 5) {
      this.good = 0; this.raised++;
      this.was = { raised: true, scale: now };
      this.scale = Math.min(1, now * 1.2);
    }
    return this.scale !== now || this.hopeless;
  }
}

/**
 * While something is being moved, every frame the screen can show. A moment later, sixty a second are plenty,
 * also on a screen that can show more. Behind another window, thirty.
 */
export class Rest {
  constructor() {
    this.at = performance.now();
    for (const t of ['pointermove', 'pointerdown', 'scroll', 'keydown', 'input']) addEventListener(t, () => { this.at = performance.now(); }, { passive: true, capture: true });
  }

  /** Seconds since anyone touched the page. */
  get idle() { return (performance.now() - this.at) / 1000; }
  /** The shortest gap between two frames that is worth having now, in milliseconds. */
  get gap() { return this.idle < 1.5 ? 0 : this.idle > 3 && !document.hasFocus() ? 30 : 10.5; }
}
