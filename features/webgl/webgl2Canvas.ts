/**
 * What every on-demand WebGL2 view of the app shares: context, size limits, theme colors, context
 * loss and release. Drawing stays with the view, so no view loads the code of another (ADR 0023).
 */

export type Rgb = readonly [number, number, number];

export interface Webgl2CanvasOptions {
  readonly canvas: HTMLCanvasElement;
  readonly onContextLost: () => void;
  readonly onContextRestored?: () => void;
}

export interface Webgl2Renderer<Request> {
  readonly render: (request: Request) => void;
  readonly resize: () => void;
  readonly dispose: () => void;
}

/** The part a view brings along. `Resources` holds its programs and buffers. */
export interface Webgl2Drawing<Resources, Request> {
  readonly allocate: (gl: WebGL2RenderingContext) => Resources;
  readonly release: (gl: WebGL2RenderingContext, resources: Resources) => void;
  readonly draw: (
    gl: WebGL2RenderingContext,
    canvas: HTMLCanvasElement,
    resources: Resources,
    request: Request,
  ) => void;
}

const MAX_CANVAS_W = 1280;
const MAX_CANVAS_H = 720;

export function parseCssColor(raw: string, fallback: Rgb): Rgb {
  const trimmed = raw.trim();
  const hexMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch?.[1]) {
    const num = Number.parseInt(hexMatch[1], 16);
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  }
  const numMatch = /(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/.exec(trimmed);
  if (numMatch) {
    return [Number(numMatch[1]) / 255, Number(numMatch[2]) / 255, Number(numMatch[3]) / 255];
  }
  return fallback;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to allocate WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

export function createProgram(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  let fs: WebGLShader;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  } catch (error) {
    gl.deleteShader(vs);
    throw error;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    throw new Error('Failed to allocate WebGL2 program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? 'link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  return program;
}

function resizeCanvasViewport(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const rawW = Math.max(1, rect.width * dpr);
  const rawH = Math.max(1, rect.height * dpr);
  // QNBS-v3: scale both axes uniformly so high-DPI resolution capping preserves the CSS aspect ratio.
  const scale = Math.min(1, MAX_CANVAS_W / rawW, MAX_CANVAS_H / rawH);
  const width = Math.max(1, Math.round(rawW * scale));
  const height = Math.max(1, Math.round(rawH * scale));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, canvas.width, canvas.height);
}

function acquireWebgl2Context(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }
}

/** Returns null when the browser offers no WebGL2; throws when the view cannot set up its resources. */
export function createWebgl2Renderer<Resources, Request>(
  { canvas, onContextLost, onContextRestored }: Webgl2CanvasOptions,
  drawing: Webgl2Drawing<Resources, Request>,
): Webgl2Renderer<Request> | null {
  const gl = acquireWebgl2Context(canvas);
  if (!gl) return null;

  let disposed = false;
  // Empty while the context is lost, and after dispose.
  let resources: { readonly current: Resources } | null = null;
  try {
    resources = { current: drawing.allocate(gl) };
  } catch (error) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }

  const onLost = (event: Event) => {
    event.preventDefault();
    resources = null;
    onContextLost();
  };
  const onRestored = () => {
    if (disposed) return;
    try {
      resources = { current: drawing.allocate(gl) };
    } catch {
      onContextLost();
      return;
    }
    onContextRestored?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const resize = () => {
    if (resources) resizeCanvasViewport(canvas, gl);
  };

  const render = (request: Request) => {
    if (!resources || document.hidden) return;
    resizeCanvasViewport(canvas, gl);
    drawing.draw(gl, canvas, resources.current, request);
  };

  // QNBS-v3: deterministically release GPU resources and context on close so repeated open/exit never leaks contexts.
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    if (resources) drawing.release(gl, resources.current);
    resources = null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };

  resize();
  return { render, resize, dispose };
}
