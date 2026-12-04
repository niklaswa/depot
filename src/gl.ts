/** Small helpers for the dot animations, which draw points with WebGL 2. */

export const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rgb = (hex: number): [number, number, number] => [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
export const DOT_PALETTE = [0x4a94f5, 0xf08a4b, 0x3ecf8e, 0xe0a82e, 0xe36c9c, 0x9d8ff0, 0x4ec3cf, 0xe66767].map(rgb);
export const css = (c: [number, number, number]) => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`;

/** A colour of the current theme as numbers, read from a CSS variable. */
export function themeRgb(name: string, fallback: number): [number, number, number] {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const m = getComputedStyle(probe).color.match(/[\d.]+/g);
  probe.remove();
  return m && m.length >= 3 ? [+m[0] / 255, +m[1] / 255, +m[2] / 255] : rgb(fallback);
}

/** Deterministic, so the picture is the same on every visit. */
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A context that blends premultiplied colours over the page. */
export function context(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  return gl;
}

export function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); return null; }
  return p;
}

/** Fits the drawing buffer to the element. Returns pixels per CSS pixel. */
export function fit(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, width: number, height: number): number {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  return scale;
}

/** Round, soft-edged points in the colour the vertex shader hands over. */
export const POINT_FRAGMENT = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 color;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  color = vColor * smoothstep(1.0, 0.55, d);
}`;
