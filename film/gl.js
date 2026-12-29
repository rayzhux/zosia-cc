/**
 * gl.js — the few WebGL2 helpers everything else is built on. No libraries.
 */

export const TRI = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;

/** Create a WebGL2 context that can render to float buffers, or null. */
export function open(canvas, attrs = {}) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', {
      antialias: false, alpha: false, depth: false, stencil: false,
      powerPreference: 'high-performance', ...attrs,
    });
  } catch { /* fall through */ }
  return gl && equip(gl) ? gl : null;
}

/** What it has to be asked for before it can draw light. One that was taken away and given back has to be asked again. */
export function equip(gl) {
  const full = gl.getExtension('EXT_color_buffer_float');
  if (!full && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  gl.packed = !!full; gl.programs = [];
  gl.getExtension('OES_texture_float_linear');
  // Interference colours fall outside sRGB. Screens that can show more, get more.
  gl.space = 'srgb';
  try {
    if ('drawingBufferColorSpace' in gl && matchMedia('(color-gamut: p3)').matches) {
      gl.drawingBufferColorSpace = 'display-p3';
      gl.space = gl.drawingBufferColorSpace;
    }
  } catch { /* keep sRGB */ }
  return true;
}

/**
 * Compile a program without waiting for it. Drivers can work on several at once, but only
 * if nobody asks how the first one went, so the asking is put off until it is first used.
 */
export function program(gl, frag, vert = TRI) {
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram(), v = compile(gl.VERTEX_SHADER, vert), f = compile(gl.FRAGMENT_SHADER, frag);
  gl.attachShader(p, v); gl.attachShader(p, f);
  gl.linkProgram(p);
  const khr = gl.getExtension('KHR_parallel_shader_compile');
  let u = null;
  const made = {
    p,
    /** True once using it would not hold up the page. */
    get ready() { return !!u || !khr || gl.isContextLost() || gl.getProgramParameter(p, khr.COMPLETION_STATUS_KHR); },
    get u() {
      if (u) return u;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const log = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(p)].filter(Boolean).join('\n');
        throw new Error('shader: ' + log);
      }
      gl.deleteShader(v); gl.deleteShader(f);
      u = {};
      for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name);
      }
      return u;
    },
  };
  gl.programs.push(made);
  return made;
}

/** Call then() once everything asked for so far has compiled, or fail() if this graphics driver would not have it or has gone away. */
export function whenCompiled(gl, then, fail = () => {}) {
  if (gl.isContextLost()) { fail(); return; }
  if (!gl.programs.every(p => p.ready)) { setTimeout(whenCompiled, 24, gl, then, fail); return; }
  try { gl.programs.forEach(p => p.u); then(); } catch (e) { console.error(e); fail(); }
}

const FORMATS = gl => ({
  r: [gl.R16F, gl.RED, gl.HALF_FLOAT],
  rg: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
  rgba: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
  rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
  // light with no alpha in half the memory, where the driver can draw into it
  light: gl.packed ? [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT] : [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
});

export function texture(gl, w, h, kind = 'rgba', { filter = gl.LINEAR, wrapS = gl.CLAMP_TO_EDGE, wrapT = gl.CLAMP_TO_EDGE, data = null, type } = {}) {
  const [internal, format, baseType] = FORMATS(gl)[kind];
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type || baseType, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
  return t;
}

/** A texture you can draw into. */
export function target(gl, w, h, kind = 'rgba', opts) {
  const tex = texture(gl, w, h, kind, opts);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fbo, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
}

/** Two targets that swap roles, for simulations that read their own last frame. */
export function pair(gl, w, h, kind, opts) {
  let a = target(gl, w, h, kind, opts), b = target(gl, w, h, kind, opts);
  return {
    w, h,
    get read() { return a; },
    get write() { return b; },
    swap() { [a, b] = [b, a]; },
    free() { a.free(); b.free(); },
  };
}

export function bind(gl, unit, tex, loc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (loc) gl.uniform1i(loc, unit);
}

/**
 * Run the current program over a whole target. A phone draws in tiles and first fetches back what was in each one,
 * unless it is told that nobody needs it: hence the clear. Pass `over` to add to what is there.
 */
export function draw(gl, dst, w, h, over = false) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fbo : null);
  gl.viewport(0, 0, dst ? dst.w : w, dst ? dst.h : h);
  if (dst && !over) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** For what changes slowly: redraw this share of a target, a band at a time, round and round. The rest stays as it was. */
export function drawSome(gl, dst, share) {
  if (share >= 1) { dst.row = 0; draw(gl, dst); return; }
  const from = dst.row || 0, to = Math.min(dst.h, from + Math.ceil(dst.h * share));
  if (to <= from) return;
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, from, dst.w, to - from);
  draw(gl, dst, 0, 0, true);
  gl.disable(gl.SCISSOR_TEST);
  dst.row = to < dst.h ? to : 0;
}
