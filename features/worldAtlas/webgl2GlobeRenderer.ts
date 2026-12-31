/**
 * Draws the atlas globe (#1562): a sphere with a plain grid and the lines of the route. It knows no
 * coastlines, because a world is not the Earth. Places are buttons above the canvas, not pixels.
 */
import {
  createProgram,
  createWebgl2Renderer,
  parseCssColor,
  type Rgb,
  type Webgl2CanvasOptions,
  type Webgl2Renderer,
} from '../webgl/webgl2Canvas';
import {
  GLOBE_RADIUS,
  type GlobeRouteLine,
  type GlobeView,
  RIBBON_FLOATS,
  routeRibbon,
  viewRotation,
} from './globeGeometry';

export interface GlobeRenderRequest {
  readonly view: GlobeView;
  readonly lines: readonly GlobeRouteLine[];
}

const SPHERE_VERT = `#version 300 es
layout(location = 0) in vec2 aCorner;
uniform float uScale;
out vec2 vOnSphere;
void main() {
  vOnSphere = aCorner / uScale;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}`;

// Lines every 30 degrees: sin(6 * angle) is zero exactly there and has no seam at 180 degrees.
const SPHERE_FRAG = `#version 300 es
precision highp float;
in vec2 vOnSphere;
uniform mat3 uView;
uniform vec3 uBackground;
uniform vec3 uSurface;
uniform vec3 uGrid;
out vec4 outColor;
float line(float value) {
  return 1.0 - smoothstep(0.6, 1.6, abs(value) / max(fwidth(value), 1e-6));
}
void main() {
  float r = length(vOnSphere);
  float edge = fwidth(r);
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 p = transpose(uView) * vec3(vOnSphere, z);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lng = atan(p.x, p.z);
  float meridians = line(sin(6.0 * lng)) * smoothstep(0.12, 0.3, cos(lat));
  float grid = max(meridians, line(sin(6.0 * lat)) * step(0.05, cos(lat)));
  vec3 color = mix(mix(uBackground, uSurface, 0.35 + 0.65 * z), uGrid, grid * 0.55 * smoothstep(0.0, 0.35, z));
  color = mix(color, uGrid, smoothstep(1.0 - 2.5 * edge, 1.0 - edge, r));
  outColor = vec4(mix(color, uBackground, smoothstep(1.0 - edge, 1.0, r)), 1.0);
}`;

const ROUTE_VERT = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aSide;
layout(location = 2) in float aAlong;
layout(location = 3) in float aGap;
uniform mat3 uView;
uniform float uScale;
uniform float uHalfWidth;
out float vDepth;
out float vAlong;
out float vGap;
void main() {
  vec3 center = uView * aPosition;
  vec2 side = (uView * aSide).xy;
  float sideLength = max(length(side), 1e-4);
  gl_Position = vec4(center.xy * uScale + side / sideLength * uHalfWidth, 0.0, 1.0);
  vDepth = center.z;
  vAlong = aAlong * uScale;
  vGap = aGap;
}`;

const ROUTE_FRAG = `#version 300 es
precision highp float;
in float vDepth;
in float vAlong;
in float vGap;
uniform vec3 uDirect;
uniform vec3 uGapColor;
out vec4 outColor;
void main() {
  if (vDepth < 0.0) discard;
  if (vGap > 0.5 && fract(vAlong * 16.0) > 0.55) discard;
  outColor = vec4(vGap > 0.5 ? uGapColor : uDirect, 1.0);
}`;

const CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
const LINE_HALF_WIDTH_CSS_PX = 1.5;

interface Mesh {
  readonly vao: WebGLVertexArrayObject;
  readonly vbo: WebGLBuffer;
}

interface GlobeResources {
  readonly sphere: WebGLProgram;
  readonly route: WebGLProgram;
  readonly corners: Mesh;
  readonly ribbon: Mesh;
  /** The lines whose vertices are in the buffer; they change far less often than the view. */
  uploaded: { lines: readonly GlobeRouteLine[]; count: number } | null;
}

function createMesh(
  gl: WebGL2RenderingContext,
  attributes: readonly number[],
  data: Float32Array | null,
): Mesh {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  if (!vao || !vbo) {
    if (vao) gl.deleteVertexArray(vao);
    if (vbo) gl.deleteBuffer(vbo);
    throw new Error('Failed to allocate WebGL2 buffers');
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = attributes.reduce((sum, size) => sum + size, 0) * 4;
  let offset = 0;
  attributes.forEach((size, index) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
    offset += size * 4;
  });
  gl.bindVertexArray(null);
  return { vao, vbo };
}

function deleteMesh(gl: WebGL2RenderingContext, mesh: Mesh): void {
  gl.deleteBuffer(mesh.vbo);
  gl.deleteVertexArray(mesh.vao);
}

/** Creates everything or, when one step fails, releases what the earlier steps created. */
function allocate(gl: WebGL2RenderingContext): GlobeResources {
  const undo: (() => void)[] = [];
  const keep = <T>(created: T, release: (item: T) => void): T => {
    undo.push(() => release(created));
    return created;
  };
  const deleteProgram = (program: WebGLProgram) => gl.deleteProgram(program);
  const releaseMesh = (mesh: Mesh) => deleteMesh(gl, mesh);
  try {
    return {
      sphere: keep(createProgram(gl, SPHERE_VERT, SPHERE_FRAG), deleteProgram),
      route: keep(createProgram(gl, ROUTE_VERT, ROUTE_FRAG), deleteProgram),
      corners: keep(createMesh(gl, [2], CORNERS), releaseMesh),
      ribbon: keep(createMesh(gl, [3, 3, 1, 1], null), releaseMesh),
      uploaded: null,
    };
  } catch (error) {
    for (const release of undo) release();
    throw error;
  }
}

function release(gl: WebGL2RenderingContext, resources: GlobeResources): void {
  deleteMesh(gl, resources.corners);
  deleteMesh(gl, resources.ribbon);
  gl.deleteProgram(resources.sphere);
  gl.deleteProgram(resources.route);
}

/** Colors come from the active theme at every draw, so a new theme or accent needs no reload. */
function readPalette(canvas: HTMLCanvasElement) {
  const style = window.getComputedStyle(canvas);
  const read = (token: string, fallback: Rgb) =>
    parseCssColor(style.getPropertyValue(token), fallback);
  return {
    background: read('--sc-surface-base', [0.07, 0.07, 0.13]),
    surface: read('--sc-surface-raised', [0.1, 0.11, 0.2]),
    grid: read('--sc-text-muted', [0.6, 0.62, 0.72]),
    direct: read('--sc-accent', [0.6, 0.6, 0.95]),
    gap: read('--sc-warning-fg', [0.95, 0.72, 0.2]),
  };
}

function uploadRoute(
  gl: WebGL2RenderingContext,
  resources: GlobeResources,
  lines: readonly GlobeRouteLine[],
): number {
  if (resources.uploaded?.lines === lines) return resources.uploaded.count;
  const data = routeRibbon(lines);
  gl.bindBuffer(gl.ARRAY_BUFFER, resources.ribbon.vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const count = data.length / RIBBON_FLOATS;
  resources.uploaded = { lines, count };
  return count;
}

function draw(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
  resources: GlobeResources,
  { view, lines }: GlobeRenderRequest,
): void {
  const activateProgram = gl.useProgram.bind(gl);
  const palette = readPalette(canvas);
  const scale = GLOBE_RADIUS * view.zoom;
  // Row by row in memory, so WebGL needs it transposed.
  const rotation = new Float32Array(viewRotation(view.center).flat());
  const uniform = (program: WebGLProgram, name: string) => gl.getUniformLocation(program, name);

  gl.disable(gl.DEPTH_TEST);
  activateProgram(resources.sphere);
  gl.uniformMatrix3fv(uniform(resources.sphere, 'uView'), true, rotation);
  gl.uniform1f(uniform(resources.sphere, 'uScale'), scale);
  gl.uniform3f(uniform(resources.sphere, 'uBackground'), ...palette.background);
  gl.uniform3f(uniform(resources.sphere, 'uSurface'), ...palette.surface);
  gl.uniform3f(uniform(resources.sphere, 'uGrid'), ...palette.grid);
  gl.bindVertexArray(resources.corners.vao);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  const count = uploadRoute(gl, resources, lines);
  if (count > 0) {
    const cssWidth = Math.max(1, canvas.getBoundingClientRect().width);
    activateProgram(resources.route);
    gl.uniformMatrix3fv(uniform(resources.route, 'uView'), true, rotation);
    gl.uniform1f(uniform(resources.route, 'uScale'), scale);
    gl.uniform1f(uniform(resources.route, 'uHalfWidth'), (LINE_HALF_WIDTH_CSS_PX * 2) / cssWidth);
    gl.uniform3f(uniform(resources.route, 'uDirect'), ...palette.direct);
    gl.uniform3f(uniform(resources.route, 'uGapColor'), ...palette.gap);
    gl.bindVertexArray(resources.ribbon.vao);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }
  gl.bindVertexArray(null);
}

export function createWebgl2GlobeRenderer(
  options: Webgl2CanvasOptions,
): Webgl2Renderer<GlobeRenderRequest> | null {
  return createWebgl2Renderer(options, { allocate, release, draw });
}
