/**
 * Keeps the film smooth on whatever is drawing it. The sea is allowed to get
 * softer; it is not allowed to stutter.
 */
export class Governor {
  constructor(stage, { onGiveUp = () => {}, floor = 0.26 } = {}) {
    Object.assign(this, { stage, onGiveUp, floor, sum: 0, n: 0, best: 1, wait: 0, bad: 0, stalls: 0 });
  }

  tick(dt) {
    if (dt <= 0) return;
    // One long frame says nothing about the graphics card. Ten in a row do.
    if (dt >= 0.1 && ++this.stalls < 10) return;
    if (dt < 0.1) this.stalls = 0;
    this.sum += dt;
    if (++this.n < (this.stalls ? 8 : 24)) return;
    const ms = (this.sum / this.n) * 1000, { stage } = this;
    this.sum = this.n = 0;
    if (ms > 21 && stage.scale > this.floor) {
      stage.scale = Math.max(this.floor, stage.scale * (ms > 34 ? 0.62 : 0.8));
      this.best = stage.scale * 1.12; // do not climb straight back to where it hurt
      this.wait = 20;
      this.#apply();
    } else if (ms > 24 && stage.q.domeTiles < 128) {
      stage.q.domeTiles *= 2; // as small as it gets and still slow: let the clouds take their time
    } else if (ms < 14.5 && stage.scale < Math.min(1, this.best) && --this.wait < 0) {
      stage.scale = Math.min(1, this.best, stage.scale * 1.12);
      this.wait = 12;
      this.#apply();
    }
    // Even small, it is a slideshow: better to show good photographs.
    this.bad = ms > 85 && stage.scale <= this.floor ? this.bad + 1 : 0;
    if (this.bad > 2) this.onGiveUp();
  }

  #apply() { const { stage } = this; stage.resize(...stage.asked); }
}
