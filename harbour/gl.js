/**
 * A very small WebGL2 layer: programs, textures, render targets.
 * Nothing here knows about the harbour.
 */

export function createContext(canvas, { allowSoftware = false } = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: !allowSoftware,
  });
  if (!gl) return null;

  const ext = {
    float: gl.getExtension('EXT_color_buffer_float'),
    half: gl.getExtension('EXT_color_buffer_half_float'),
    floatLinear: gl.getExtension('OES_texture_float_linear'),
    aniso: gl.getExtension('EXT_texture_filter_anisotropic'),
    parallel: gl.getExtension('KHR_parallel_shader_compile'),
    timer: gl.getExtension('EXT_disjoint_timer_query_webgl2'),
  };
  // Everything is rendered in HDR. Without a half-float target there is no film.
  if (!ext.float && !ext.half) return null;

  gl.ext = ext;
  gl.maxAniso = ext.aniso ? gl.getParameter(ext.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  gl.emptyVAO = gl.createVertexArray();
  return gl;
}

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
precision highp sampler2DShadow;
`;

/** Vertex shader for a triangle that covers the screen, drawn with no buffers. */
export const SCREEN_VS = `
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

export class Program {
  constructor(gl, name, vs, fs, defines = {}) {
    this.gl = gl;
    this.name = name;
    const d = Object.entries(defines).map(([k, v]) => `#define ${k} ${v}\n`).join('');
    this.vs = this.#shader(gl.VERTEX_SHADER, HEADER + d + vs);
    this.fs = this.#shader(gl.FRAGMENT_SHADER, HEADER + d + fs);
    this.handle = gl.createProgram();
    gl.attachShader(this.handle, this.vs);
    gl.attachShader(this.handle, this.fs);
    gl.linkProgram(this.handle);
    this.linked = false;
  }

  #shader(type, src) {
    const { gl } = this;
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  /** True once the driver has finished, without stalling to find out. */
  get compiled() {
    const { gl } = this;
    const p = gl.ext.parallel;
    return !p || gl.getProgramParameter(this.handle, p.COMPLETION_STATUS_KHR);
  }

  finish() {
    if (this.linked) return this;
    const { gl, handle } = this;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const log = [this.vs, this.fs].map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(handle);
      throw new Error(`Shader "${this.name}" failed: ${log.slice(0, 1800)}`);
    }
    this.uniforms = {};
    let unit = 0;
    const n = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS);
    gl.useProgram(handle);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(handle, i);
      const key = info.name.replace(/\[0\]$/, '');
      const loc = gl.getUniformLocation(handle, info.name);
      const u = { loc, type: info.type, size: info.size };
      if (SAMPLERS(gl).has(info.type)) {
        u.unit = unit++;
        gl.uniform1i(loc, u.unit);
      }
      this.uniforms[key] = u;
    }
    this.linked = true;
    return this;
  }

  use(values) {
    this.finish();
    this.gl.useProgram(this.handle);
    if (values) this.set(values);
    return this;
  }

  set(values) {
    const { gl, uniforms } = this;
    for (const key in values) {
      const u = uniforms[key];
      if (!u) continue;
      const v = values[key];
      if (v === undefined || v === null) continue;
      if (u.unit !== undefined) {
        gl.activeTexture(gl.TEXTURE0 + u.unit);
        gl.bindTexture(v.target, v.handle);
        continue;
      }
      switch (u.type) {
        case gl.FLOAT: v.length ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
        case gl.INT_VEC2: gl.uniform2iv(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
        default: throw new Error(`Unhandled uniform type for ${key}`);
      }
    }
    return this;
  }
}

let samplerSet;
function SAMPLERS(gl) {
  return (samplerSet ??= new Set([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE]));
}

const FORMATS = (gl) => ({
  rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
  rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
  rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT],
  r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT],
  r11g11b10f: [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT],
  rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
  srgb8: [gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE],
  r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE],
  depth24: [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT],
});

export function texture(gl, {
  w, h, depth = 0, layers = 0, format = 'rgba8', data = null, image = null,
  filter = 'linear', mips = false, wrap = 'clamp', wrapT, aniso = 1, compare = false, flipY = false,
}) {
  const [internal, fmt, type] = FORMATS(gl)[format];
  const target = depth ? gl.TEXTURE_3D : layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  const handle = gl.createTexture();
  gl.bindTexture(target, handle);
  const levels = mips ? Math.floor(Math.log2(Math.max(w, h, depth || 1))) + 1 : 1;
  if (target === gl.TEXTURE_2D) {
    gl.texStorage2D(target, levels, internal, w, h);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
    if (image) gl.texSubImage2D(target, 0, 0, 0, fmt, type, image);
    else if (data) gl.texSubImage2D(target, 0, 0, 0, w, h, fmt, type, data);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  } else {
    gl.texStorage3D(target, levels, internal, w, h, depth || layers);
    if (data) gl.texSubImage3D(target, 0, 0, 0, 0, w, h, depth || layers, fmt, type, data);
  }
  const W = { clamp: gl.CLAMP_TO_EDGE, repeat: gl.REPEAT, mirror: gl.MIRRORED_REPEAT };
  const lin = filter === 'linear';
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, mips ? (lin ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST) : lin ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, W[wrap]);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, W[wrapT || wrap]);
  if (depth) gl.texParameteri(target, gl.TEXTURE_WRAP_R, W[wrap]);
  if (aniso > 1 && gl.ext.aniso) {
    gl.texParameterf(target, gl.ext.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.maxAniso));
  }
  if (compare) {
    gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(target, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  const tex = { target, handle, w, h, depth, layers, format, levels, data: { fmt, type } };
  if (mips && (data || image)) gl.generateMipmap(target);
  return tex;
}

export function mipmap(gl, tex) {
  gl.bindTexture(tex.target, tex.handle);
  gl.generateMipmap(tex.target);
}

/**
 * A framebuffer over one or more colour attachments. Each attachment is a
 * texture, or [texture, layer], or [texture, layer, level].
 */
export function framebuffer(gl, attachments, depth) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const bufs = [];
  attachments.forEach((a, i) => {
    const [tex, layer = 0, level = 0] = Array.isArray(a) ? a : [a];
    const point = gl.COLOR_ATTACHMENT0 + i;
    if (tex.renderbuffer) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, tex.renderbuffer);
    else if (tex.target === gl.TEXTURE_2D) gl.framebufferTexture2D(gl.FRAMEBUFFER, point, tex.target, tex.handle, level);
    else gl.framebufferTextureLayer(gl.FRAMEBUFFER, point, tex.handle, level, layer);
    bufs.push(point);
  });
  if (depth) {
    if (depth.renderbuffer) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth.renderbuffer);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, depth.target, depth.handle, 0);
  }
  gl.drawBuffers(bufs.length ? bufs : [gl.NONE]);
  const first = attachments[0] && (Array.isArray(attachments[0]) ? attachments[0] : [attachments[0], 0, 0]);
  const size = first ? first[0] : depth;
  const level = first ? first[2] || 0 : 0;
  return { fbo, w: Math.max(1, size.w >> level), h: Math.max(1, size.h >> level) };
}

export function renderbuffer(gl, w, h, internal, samples = 0) {
  const rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
  if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, w, h);
  else gl.renderbufferStorage(gl.RENDERBUFFER, internal, w, h);
  return { renderbuffer: rb, w, h };
}

export function bind(gl, target, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
  gl.viewport(0, 0, target ? target.w : w, target ? target.h : h);
}

export function drawScreen(gl) {
  gl.bindVertexArray(gl.emptyVAO);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** Interleaved or separate attribute buffers to a VAO. */
export function vertexArray(gl, attributes, index) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const a of attributes) {
    const buf = a.buffer || gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (a.data) gl.bufferData(gl.ARRAY_BUFFER, a.data, a.usage || gl.STATIC_DRAW);
    a.buffer = buf;
    for (const v of a.views || [a]) {
      gl.enableVertexAttribArray(v.loc);
      gl.vertexAttribPointer(v.loc, v.size, v.type || gl.FLOAT, !!v.norm, a.stride || 0, v.offset || 0);
      if (a.divisor) gl.vertexAttribDivisor(v.loc, a.divisor);
    }
  }
  if (index) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return vao;
}
