import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GlobeRouteLine } from '../../features/worldAtlas/globeGeometry';
import { createWebgl2GlobeRenderer } from '../../features/worldAtlas/webgl2GlobeRenderer';

/** Counts what a renderer creates and deletes, without a graphics driver. */
type Created = 'createProgram' | 'createBuffer' | 'createVertexArray';
function fakeContext(failAt: Partial<Record<Created, number>> = {}) {
  const calls: Record<string, number> = {};
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
    return calls[name];
  };
  const create = (name: Created) => () => (count(name) === failAt[name] ? null : {});
  const loseContext = vi.fn();
  const known: Record<string, unknown> = {
    createProgram: create('createProgram'),
    createBuffer: create('createBuffer'),
    createVertexArray: create('createVertexArray'),
    createShader: () => ({ id: count('createShader') }),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_program: unknown, name: string) => name,
    getExtension: () => ({ loseContext }),
  };
  const uniforms: Record<string, unknown[]> = {};
  const gl = new Proxy(known, {
    get: (target, name: string) => {
      if (name in target) return target[name];
      if (name === name.toUpperCase()) return name;
      if (name.startsWith('uniform')) {
        return (location: string, ...values: unknown[]) => {
          uniforms[location] = values;
        };
      }
      return () => {
        count(name);
      };
    },
  });
  return { gl, calls, uniforms, loseContext };
}

function start(context: ReturnType<typeof fakeContext>) {
  const canvas = document.body.appendChild(document.createElement('canvas'));
  vi.spyOn(canvas, 'getContext').mockImplementation(
    (() => context.gl) as unknown as typeof canvas.getContext,
  );
  return { canvas, renderer: createWebgl2GlobeRenderer({ canvas, onContextLost: vi.fn() }) };
}

const LINES: readonly GlobeRouteLine[] = [
  {
    id: 'a',
    kind: 'direct',
    points: [
      [0, 0, 1],
      [1, 0, 0],
    ],
  },
];
const VIEW = { center: { lat: 0, lng: 0 }, zoom: 2 };

afterEach(() => {
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
});

describe('webgl2GlobeRenderer (#1562)', () => {
  it('sends the route to the graphics card once, not at every turn of the globe', () => {
    const context = fakeContext();
    const { renderer } = start(context);
    const before = context.calls['bufferData'] ?? 0;
    renderer?.render({ view: VIEW, lines: LINES });
    renderer?.render({ view: { ...VIEW, zoom: 3 }, lines: LINES });
    expect(context.calls['bufferData']).toBe(before + 1);
    // Sphere and route in each of the two frames.
    expect(context.calls['drawArrays']).toBe(4);
    renderer?.render({ view: VIEW, lines: [] });
    expect(context.calls['drawArrays']).toBe(5);
  });

  it('reads the colors of the theme at every draw', () => {
    const context = fakeContext();
    const { renderer } = start(context);
    document.body.style.setProperty('--sc-accent', '#ff0000');
    renderer?.render({ view: VIEW, lines: LINES });
    expect(context.uniforms['uDirect']).toEqual([1, 0, 0]);
    document.body.style.setProperty('--sc-accent', '#0000ff');
    renderer?.render({ view: VIEW, lines: LINES });
    expect(context.uniforms['uDirect']).toEqual([0, 0, 1]);
  });

  it.each([
    { createProgram: 2 },
    { createBuffer: 1 },
    { createBuffer: 2 },
    { createVertexArray: 1 },
  ])('releases everything when a step of the setup fails: %o', (failAt) => {
    const context = fakeContext(failAt);
    expect(() => start(context)).toThrow(/Failed to allocate/);
    const { calls } = context;
    const failed = (name: Created) => ((failAt as Partial<Record<Created, number>>)[name] ? 1 : 0);
    expect(calls['deleteProgram'] ?? 0).toBe(
      (calls['createProgram'] ?? 0) - failed('createProgram'),
    );
    expect(calls['deleteBuffer'] ?? 0).toBe((calls['createBuffer'] ?? 0) - failed('createBuffer'));
    expect(calls['deleteVertexArray'] ?? 0).toBe(
      (calls['createVertexArray'] ?? 0) - failed('createVertexArray'),
    );
    expect(context.loseContext).toHaveBeenCalledTimes(1);
  });

  it('releases every program and buffer when the globe is closed', () => {
    const context = fakeContext();
    const { renderer } = start(context);
    renderer?.render({ view: VIEW, lines: LINES });
    renderer?.dispose();
    renderer?.dispose();
    expect(context.calls['deleteProgram']).toBe(2);
    expect(context.calls['deleteBuffer']).toBe(2);
    expect(context.calls['deleteVertexArray']).toBe(2);
    expect(context.loseContext).toHaveBeenCalledTimes(1);
  });
});
