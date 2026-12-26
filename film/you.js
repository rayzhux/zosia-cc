/**
 * you.js — a soap bubble is a mirror, twice over.
 *
 * The near side bulges towards you and shows you the right way up. The far side curves around
 * you and turns you upside down. The front camera stands in for the light that comes off you:
 * each picture goes straight onto the bubble on this device, replaces the last one, and is
 * never kept or sent.
 */

import { borrow } from './breath.js';

export class You {
  constructor(gl) {
    this.gl = gl; this.on = this.wanted = false; this.level = 0;
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.reach = [1.2, 0.9];                  // how much of the view you take up, in radians each way
  }

  async start() {
    if (!await borrow(this, { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } })) return;
    const v = this.video = document.createElement('video');
    v.muted = v.playsInline = true; v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';   // iPhones only play what is on the page
    v.srcObject = this.stream; document.body.append(v);
    this.on = true; this.seen = -1;
    await v.play().catch(e => { if (this.on) throw e; });
  }

  /** Bring the bubble up to date. */
  step(dt) {
    const v = this.video, live = this.on && v.readyState > 1 && v.videoWidth > 0;
    this.level += ((live ? 1 : 0) - this.level) * (1 - Math.exp(-dt * (live ? 2.2 : 7)));
    if (this.level < 0.004 && !live) this.level = 0;
    if (!live || v.currentTime === this.seen) return;
    this.seen = v.currentTime;
    const { gl } = this, k = Math.sqrt(v.videoWidth / v.videoHeight) * 1.06;
    this.reach = [k, 1.1236 / k];
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, v);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  stop() {
    this.on = this.wanted = false;
    this.stream?.getTracks().forEach(t => t.stop());
    this.video?.remove();
  }
}
