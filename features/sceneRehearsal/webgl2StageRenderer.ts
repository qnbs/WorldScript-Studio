import {
  computeCameraPose,
  MAX_STAGE_ITEMS,
  ROOM_HALF_D,
  ROOM_HALF_W,
  type StageCameraPreset,
  type StageItem,
} from './stageModel';

type Vec3 = readonly [number, number, number];
type Rgb = readonly [number, number, number];

interface BoxTransform {
  readonly position: Vec3;
  readonly rotYRad: number;
  readonly scale: Vec3;
}

interface GeometryVao {
  readonly vao: WebGLVertexArrayObject;
  readonly vbo: WebGLBuffer;
  readonly count: number;
}

interface UniformHandles {
  readonly uMvp: WebGLUniformLocation | null;
  readonly uModel: WebGLUniformLocation | null;
  readonly uColor: WebGLUniformLocation | null;
  readonly uShaded: WebGLUniformLocation | null;
}

interface GpuResources {
  readonly program: WebGLProgram;
  readonly cube: GeometryVao;
  readonly grid: GeometryVao;
  readonly uniforms: UniformHandles;
}

export interface StagePalette {
  readonly background: Rgb;
  readonly floor: Rgb;
  readonly grid: Rgb;
  readonly actor: Rgb;
  readonly prop: Rgb;
  readonly selected: Rgb;
  readonly facing: Rgb;
}

export interface StageRenderRequest {
  readonly items: readonly StageItem[];
  readonly selectedId: string | null;
  readonly preset: StageCameraPreset;
  readonly orbitYawDeg: number;
}

export interface Webgl2StageRenderer {
  readonly render: (request: StageRenderRequest) => void;
  readonly resize: () => void;
  readonly dispose: () => void;
}

export interface CreateWebgl2StageRendererOptions {
  readonly canvas: HTMLCanvasElement;
  readonly onContextLost: () => void;
  readonly onContextRestored?: () => void;
}

const MAX_CANVAS_W = 1280;
const MAX_CANVAS_H = 720;

const VERT_SRC = `#version 300 es
precision mediump float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
uniform mat4 uMvp;
uniform mat4 uModel;
out vec3 vNorm;
void main() {
  vNorm = mat3(uModel) * aNorm;
  gl_Position = uMvp * vec4(aPos, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec3 vNorm;
uniform vec3 uColor;
uniform float uShaded;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNorm);
  vec3 lightDir = normalize(vec3(0.45, 0.85, 0.35));
  float diff = max(dot(n, lightDir), 0.0);
  float lit = mix(1.0, 0.42 + 0.58 * diff, uShaded);
  outColor = vec4(uColor * lit, 1.0);
}`;

// Unit cube (pos xyz + normal xyz, 36 vertices) for shaded neutral stage primitives.
const CUBE_VERTS = new Float32Array([
  -0.5, 0.5, -0.5, 0, 1, 0, -0.5, 0.5, 0.5, 0, 1, 0, 0.5, 0.5, 0.5, 0, 1, 0, -0.5, 0.5, -0.5, 0, 1,
  0, 0.5, 0.5, 0.5, 0, 1, 0, 0.5, 0.5, -0.5, 0, 1, 0, -0.5, -0.5, -0.5, 0, -1, 0, 0.5, -0.5, 0.5, 0,
  -1, 0, -0.5, -0.5, 0.5, 0, -1, 0, -0.5, -0.5, -0.5, 0, -1, 0, 0.5, -0.5, -0.5, 0, -1, 0, 0.5,
  -0.5, 0.5, 0, -1, 0, -0.5, -0.5, 0.5, 0, 0, 1, 0.5, -0.5, 0.5, 0, 0, 1, 0.5, 0.5, 0.5, 0, 0, 1,
  -0.5, -0.5, 0.5, 0, 0, 1, 0.5, 0.5, 0.5, 0, 0, 1, -0.5, 0.5, 0.5, 0, 0, 1, -0.5, -0.5, -0.5, 0, 0,
  -1, 0.5, 0.5, -0.5, 0, 0, -1, 0.5, -0.5, -0.5, 0, 0, -1, -0.5, -0.5, -0.5, 0, 0, -1, -0.5, 0.5,
  -0.5, 0, 0, -1, 0.5, 0.5, -0.5, 0, 0, -1, 0.5, -0.5, -0.5, 1, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0, 0.5,
  -0.5, 0.5, 1, 0, 0, 0.5, -0.5, -0.5, 1, 0, 0, 0.5, 0.5, -0.5, 1, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0,
  -0.5, -0.5, -0.5, -1, 0, 0, -0.5, -0.5, 0.5, -1, 0, 0, -0.5, 0.5, 0.5, -1, 0, 0, -0.5, -0.5, -0.5,
  -1, 0, 0, -0.5, 0.5, 0.5, -1, 0, 0, -0.5, 0.5, -0.5, -1, 0, 0,
]);

const IDENTITY_MAT4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

function buildGridVertices(): Float32Array {
  const out: number[] = [];
  const pushLine = (x1: number, z1: number, x2: number, z2: number) => {
    out.push(x1, 0.01, z1, 0, 1, 0, x2, 0.01, z2, 0, 1, 0);
  };
  for (let x = -ROOM_HALF_W; x <= ROOM_HALF_W; x += 1) pushLine(x, -ROOM_HALF_D, x, ROOM_HALF_D);
  for (let z = -ROOM_HALF_D; z <= ROOM_HALF_D; z += 1) pushLine(-ROOM_HALF_W, z, ROOM_HALF_W, z);
  return new Float32Array(out);
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] =
        (a[row] ?? 0) * (b[col * 4] ?? 0) +
        (a[4 + row] ?? 0) * (b[col * 4 + 1] ?? 0) +
        (a[8 + row] ?? 0) * (b[col * 4 + 2] ?? 0) +
        (a[12 + row] ?? 0) * (b[col * 4 + 3] ?? 0);
    }
  }
  return out;
}

function mat4Perspective(fovDeg: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 180 / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}

function mat4LookAt(eye: Vec3, target: Vec3): Float32Array {
  const zAxis = normalize3([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const upHint: Vec3 = Math.abs(zAxis[1]) > 0.98 ? [0, 0, -1] : [0, 1, 0];
  const xAxis = normalize3(cross3(upHint, zAxis));
  const yAxis = cross3(zAxis, xAxis);
  return new Float32Array([
    xAxis[0],
    yAxis[0],
    zAxis[0],
    0,
    xAxis[1],
    yAxis[1],
    zAxis[1],
    0,
    xAxis[2],
    yAxis[2],
    zAxis[2],
    0,
    -dot3(xAxis, eye),
    -dot3(yAxis, eye),
    -dot3(zAxis, eye),
    1,
  ]);
}

function mat4Transform(transform: BoxTransform): Float32Array {
  const { position, rotYRad, scale } = transform;
  const c = Math.cos(rotYRad);
  const s = Math.sin(rotYRad);
  return new Float32Array([
    c * scale[0],
    0,
    -s * scale[0],
    0,
    0,
    scale[1],
    0,
    0,
    s * scale[2],
    0,
    c * scale[2],
    0,
    position[0],
    position[1],
    position[2],
    1,
  ]);
}

function parseCssColor(raw: string, fallback: Rgb): Rgb {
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

function readStagePalette(canvas: HTMLCanvasElement): StagePalette {
  const style = window.getComputedStyle(canvas);
  const read = (token: string, fallback: Rgb) =>
    parseCssColor(style.getPropertyValue(token), fallback);
  return {
    background: read('--sc-surface-base', [0.06, 0.09, 0.16]),
    floor: read('--sc-surface-raised', [0.12, 0.16, 0.24]),
    grid: read('--sc-border-subtle', [0.35, 0.42, 0.52]),
    actor: read('--sc-accent', [0.39, 0.4, 0.95]),
    prop: read('--sc-text-muted', [0.55, 0.62, 0.72]),
    selected: read('--sc-warning-fg', [0.95, 0.72, 0.2]),
    facing: read('--sc-text-primary', [0.95, 0.97, 1.0]),
  };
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

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  let fs: WebGLShader;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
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

function createGeometryVao(gl: WebGL2RenderingContext, data: Float32Array): GeometryVao {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  if (!vao || !vbo) {
    if (vao) gl.deleteVertexArray(vao);
    if (vbo) gl.deleteBuffer(vbo);
    throw new Error('Failed to allocate WebGL2 buffers');
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  return { vao, vbo, count: data.length / 6 };
}

function deleteGeometryVao(gl: WebGL2RenderingContext, geo: GeometryVao | null): void {
  if (!geo) return;
  gl.deleteBuffer(geo.vbo);
  gl.deleteVertexArray(geo.vao);
}

function deleteGpuResources(gl: WebGL2RenderingContext, gpu: GpuResources | null): void {
  if (!gpu) return;
  deleteGeometryVao(gl, gpu.cube);
  deleteGeometryVao(gl, gpu.grid);
  gl.deleteProgram(gpu.program);
}

function allocateGpuResources(gl: WebGL2RenderingContext): GpuResources {
  let program: WebGLProgram | null = null;
  let cube: GeometryVao | null = null;
  let grid: GeometryVao | null = null;
  try {
    program = createProgram(gl);
    cube = createGeometryVao(gl, CUBE_VERTS);
    grid = createGeometryVao(gl, buildGridVertices());
    return {
      program,
      cube,
      grid,
      uniforms: {
        uMvp: gl.getUniformLocation(program, 'uMvp'),
        uModel: gl.getUniformLocation(program, 'uModel'),
        uColor: gl.getUniformLocation(program, 'uColor'),
        uShaded: gl.getUniformLocation(program, 'uShaded'),
      },
    };
  } catch (error) {
    deleteGeometryVao(gl, grid);
    deleteGeometryVao(gl, cube);
    if (program) gl.deleteProgram(program);
    throw error;
  }
}

function drawShadedBox(
  gl: WebGL2RenderingContext,
  uniforms: UniformHandles,
  cubeCount: number,
  params: {
    readonly vp: Float32Array;
    readonly model: Float32Array;
    readonly color: Rgb;
    readonly shaded: number;
  },
): void {
  gl.uniformMatrix4fv(uniforms.uModel, false, params.model);
  gl.uniformMatrix4fv(uniforms.uMvp, false, mat4Multiply(params.vp, params.model));
  gl.uniform3f(uniforms.uColor, params.color[0], params.color[1], params.color[2]);
  gl.uniform1f(uniforms.uShaded, params.shaded);
  gl.drawArrays(gl.TRIANGLES, 0, cubeCount);
}

function resolveItemColor(item: StageItem, isSelected: boolean, palette: StagePalette): Rgb {
  if (isSelected) return palette.selected;
  return item.kind === 'character' ? palette.actor : palette.prop;
}

function drawStageItem(
  gl: WebGL2RenderingContext,
  uniforms: UniformHandles,
  cubeCount: number,
  params: {
    readonly vp: Float32Array;
    readonly item: StageItem;
    readonly isSelected: boolean;
    readonly palette: StagePalette;
  },
): void {
  const { vp, item, isSelected, palette } = params;
  // QNBS-v3: negate clockwise 2D rotationDeg so 3D facing (+sin, +cos) matches the 2D plan arrow direction.
  const yaw = -(item.rotationDeg * Math.PI) / 180;
  const color = resolveItemColor(item, isSelected, palette);
  if (item.kind === 'character') {
    drawShadedBox(gl, uniforms, cubeCount, {
      vp,
      model: mat4Transform({
        position: [item.x, 0.65, item.z],
        rotYRad: yaw,
        scale: [0.48, 1.3, 0.36],
      }),
      color,
      shaded: 1,
    });
    drawShadedBox(gl, uniforms, cubeCount, {
      vp,
      model: mat4Transform({
        position: [item.x, 1.5, item.z],
        rotYRad: yaw,
        scale: [0.32, 0.32, 0.32],
      }),
      color,
      shaded: 1,
    });
    const noseX = item.x + Math.sin(yaw) * 0.42;
    const noseZ = item.z + Math.cos(yaw) * 0.42;
    drawShadedBox(gl, uniforms, cubeCount, {
      vp,
      model: mat4Transform({
        position: [noseX, 1.15, noseZ],
        rotYRad: yaw,
        scale: [0.14, 0.14, 0.36],
      }),
      color: palette.facing,
      shaded: 0,
    });
    return;
  }
  drawShadedBox(gl, uniforms, cubeCount, {
    vp,
    model: mat4Transform({
      position: [item.x, item.height / 2, item.z],
      rotYRad: yaw,
      scale: [item.width, item.height, item.depth],
    }),
    color,
    shaded: 1,
  });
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

function drawSceneFrame(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
  gpu: GpuResources,
  request: StageRenderRequest,
): void {
  const activateProgram = gl.useProgram.bind(gl);
  const palette = readStagePalette(canvas);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(palette.background[0], palette.background[1], palette.background[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  activateProgram(gpu.program);

  const bounded = request.items.slice(0, MAX_STAGE_ITEMS);
  const pose = computeCameraPose({
    preset: request.preset,
    items: bounded,
    orbitYawDeg: request.orbitYawDeg,
  });
  const aspect = canvas.width / Math.max(1, canvas.height);
  const vp = mat4Multiply(
    mat4Perspective(pose.fovDeg, aspect, 0.1, 60),
    mat4LookAt(pose.eye, pose.target),
  );

  gl.bindVertexArray(gpu.cube.vao);
  drawShadedBox(gl, gpu.uniforms, gpu.cube.count, {
    vp,
    model: mat4Transform({
      position: [0, -0.05, 0],
      rotYRad: 0,
      scale: [ROOM_HALF_W * 2, 0.1, ROOM_HALF_D * 2],
    }),
    color: palette.floor,
    shaded: 0,
  });
  for (const item of bounded) {
    drawStageItem(gl, gpu.uniforms, gpu.cube.count, {
      vp,
      item,
      isSelected: item.id === request.selectedId,
      palette,
    });
  }

  gl.bindVertexArray(gpu.grid.vao);
  gl.uniformMatrix4fv(gpu.uniforms.uModel, false, IDENTITY_MAT4);
  gl.uniformMatrix4fv(gpu.uniforms.uMvp, false, vp);
  gl.uniform3f(gpu.uniforms.uColor, palette.grid[0], palette.grid[1], palette.grid[2]);
  gl.uniform1f(gpu.uniforms.uShaded, 0);
  gl.drawArrays(gl.LINES, 0, gpu.grid.count);
  gl.bindVertexArray(null);
}

export function createWebgl2StageRenderer(
  options: CreateWebgl2StageRendererOptions,
): Webgl2StageRenderer | null {
  const { canvas, onContextLost, onContextRestored } = options;
  const gl = acquireWebgl2Context(canvas);
  if (!gl) return null;

  let disposed = false;
  let contextLost = false;
  let gpu: GpuResources | null = null;
  try {
    gpu = allocateGpuResources(gl);
  } catch (error) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    throw error;
  }

  const onLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    gpu = null;
    onContextLost();
  };
  const onRestored = () => {
    if (disposed) return;
    try {
      gpu = allocateGpuResources(gl);
      contextLost = false;
      onContextRestored?.();
    } catch {
      gpu = null;
      contextLost = true;
      onContextLost();
    }
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const isUnavailable = () => disposed || contextLost;

  const resize = () => {
    if (isUnavailable()) return;
    resizeCanvasViewport(canvas, gl);
  };

  const render = (request: StageRenderRequest) => {
    if (isUnavailable()) return;
    if (!gpu) return;
    if (document.hidden) return;
    resizeCanvasViewport(canvas, gl);
    drawSceneFrame(gl, canvas, gpu, request);
  };

  // QNBS-v3: deterministically release GPU resources and context on close so repeated open/exit never leaks contexts.
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    deleteGpuResources(gl, gpu);
    gpu = null;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };

  resize();
  return { render, resize, dispose };
}
