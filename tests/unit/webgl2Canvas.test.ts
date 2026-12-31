import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createProgram,
  createWebgl2Renderer,
  parseCssColor,
} from '../../features/webgl/webgl2Canvas';

/** Only what the shared part itself calls. */
function fakeGl() {
  const loseContext = vi.fn();
  const gl = {
    VERTEX_SHADER: 'vertex',
    FRAGMENT_SHADER: 'fragment',
    createShader: vi.fn((type: string): { type: string } | null => ({ type })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn((_shader: { type: string }) => true),
    getShaderInfoLog: vi.fn((): string | null => 'line 3: no such name'),
    deleteShader: vi.fn(),
    createProgram: vi.fn((): object | null => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn((): string | null => 'varyings differ'),
    deleteProgram: vi.fn(),
    viewport: vi.fn(),
    getExtension: vi.fn((): { loseContext: () => void } | null => ({ loseContext })),
  };
  return { gl, context: gl as unknown as WebGL2RenderingContext, loseContext };
}

function setup() {
  const { gl, context, loseContext } = fakeGl();
  const canvas = document.createElement('canvas');
  const getContext = vi
    .spyOn(canvas, 'getContext')
    .mockImplementation((() => context) as unknown as typeof canvas.getContext);
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
    width: 400,
    height: 200,
  } as DOMRect);
  const drawing = { allocate: vi.fn(() => 'buffers'), release: vi.fn(), draw: vi.fn() };
  const onContextLost = vi.fn();
  const onContextRestored = vi.fn();
  const start = () =>
    createWebgl2Renderer<string, string>({ canvas, onContextLost, onContextRestored }, drawing);
  const send = (name: string) => canvas.dispatchEvent(new Event(name, { cancelable: true }));
  return {
    gl,
    loseContext,
    canvas,
    getContext,
    drawing,
    onContextLost,
    onContextRestored,
    start,
    send,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('parseCssColor', () => {
  it('reads the notations a theme uses and falls back for the rest', () => {
    const fallback = [0.1, 0.2, 0.3] as const;
    expect(parseCssColor(' #FF0080 ', fallback)).toEqual([1, 0, 128 / 255]);
    expect(parseCssColor('rgb(255, 0, 51)', fallback)).toEqual([1, 0, 0.2]);
    expect(parseCssColor('rgb(0 255 51 / 40%)', fallback)).toEqual([0, 1, 0.2]);
    expect(parseCssColor('', fallback)).toBe(fallback);
    expect(parseCssColor('papayawhip', fallback)).toBe(fallback);
  });
});

describe('createProgram', () => {
  it('leaves nothing behind but the program', () => {
    const { gl, context } = fakeGl();
    createProgram(context, 'v', 'f');
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
    expect(gl.deleteProgram).not.toHaveBeenCalled();
  });

  it('names a shader that cannot be created', () => {
    const { gl, context } = fakeGl();
    gl.createShader.mockReturnValue(null);
    expect(() => createProgram(context, 'v', 'f')).toThrow('Failed to allocate WebGL2 shader');
  });

  it.each([
    ['line 3: no such name', 'line 3: no such name'],
    [null, 'compile error'],
  ])('releases both shaders when the second one does not compile (%s)', (log, message) => {
    const { gl, context } = fakeGl();
    gl.getShaderParameter.mockImplementation((shader) => shader.type !== 'fragment');
    gl.getShaderInfoLog.mockReturnValue(log);
    expect(() => createProgram(context, 'v', 'f')).toThrow(message);
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
    expect(gl.createProgram).not.toHaveBeenCalled();
  });

  it('releases both shaders when there is no program', () => {
    const { gl, context } = fakeGl();
    gl.createProgram.mockReturnValue(null);
    expect(() => createProgram(context, 'v', 'f')).toThrow('Failed to allocate WebGL2 program');
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['varyings differ', 'varyings differ'],
    [null, 'link error'],
  ])('releases the program when it does not link (%s)', (log, message) => {
    const { gl, context } = fakeGl();
    gl.getProgramParameter.mockReturnValue(false);
    gl.getProgramInfoLog.mockReturnValue(log);
    expect(() => createProgram(context, 'v', 'f')).toThrow(message);
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
  });
});

describe('createWebgl2Renderer', () => {
  it('answers null when the browser has no WebGL2 or refuses it', () => {
    const { getContext, drawing, start } = setup();
    getContext.mockReturnValue(null);
    expect(start()).toBeNull();
    getContext.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(start()).toBeNull();
    expect(drawing.allocate).not.toHaveBeenCalled();
  });

  it('limits the pixels and keeps the proportions', () => {
    const { canvas, gl, start } = setup();
    vi.stubGlobal('devicePixelRatio', 0);
    const renderer = start();
    expect([canvas.width, canvas.height]).toEqual([400, 200]);
    vi.stubGlobal('devicePixelRatio', 3);
    renderer?.resize();
    expect([canvas.width, canvas.height]).toEqual([800, 400]);
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      width: 1000,
      height: 1000,
    } as DOMRect);
    renderer?.render('frame');
    expect([canvas.width, canvas.height]).toEqual([720, 720]);
    expect(gl.viewport).toHaveBeenLastCalledWith(0, 0, 720, 720);
  });

  it('gives the context back when the view cannot set up', () => {
    const { drawing, loseContext, gl, start } = setup();
    drawing.allocate.mockImplementation(() => {
      throw new Error('no memory');
    });
    expect(start).toThrow('no memory');
    expect(loseContext).toHaveBeenCalledTimes(1);
    gl.getExtension.mockReturnValue(null);
    expect(start).toThrow('no memory');
  });

  it('rests while the context is lost and draws with new buffers afterwards', () => {
    const { gl, drawing, onContextLost, onContextRestored, start, send } = setup();
    const renderer = start();
    // Without preventDefault the browser never restores the context.
    expect(send('webglcontextlost')).toBe(false);
    expect(onContextLost).toHaveBeenCalledTimes(1);
    gl.viewport.mockClear();
    renderer?.render('frame');
    renderer?.resize();
    expect(drawing.draw).not.toHaveBeenCalled();
    expect(gl.viewport).not.toHaveBeenCalled();

    drawing.allocate.mockReturnValue('new buffers');
    send('webglcontextrestored');
    expect(onContextRestored).toHaveBeenCalledTimes(1);
    renderer?.render('frame');
    expect(drawing.draw.mock.calls).toEqual([
      [expect.anything(), expect.anything(), 'new buffers', 'frame'],
    ]);
  });

  it('stays lost when the view cannot be set up again', () => {
    const { drawing, onContextLost, onContextRestored, start, send } = setup();
    const renderer = start();
    send('webglcontextlost');
    drawing.allocate.mockImplementation(() => {
      throw new Error('no memory');
    });
    send('webglcontextrestored');
    expect(onContextLost).toHaveBeenCalledTimes(2);
    expect(onContextRestored).not.toHaveBeenCalled();
    renderer?.render('frame');
    expect(drawing.draw).not.toHaveBeenCalled();
  });

  it('releases once, not at all what a lost context already took, and hears nothing afterwards', () => {
    const { drawing, loseContext, onContextLost, start, send } = setup();
    const first = start();
    first?.dispose();
    first?.dispose();
    expect(drawing.release).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
    send('webglcontextlost');
    expect(onContextLost).not.toHaveBeenCalled();

    const second = start();
    send('webglcontextlost');
    second?.dispose();
    expect(drawing.release).toHaveBeenCalledTimes(1);
  });
});
