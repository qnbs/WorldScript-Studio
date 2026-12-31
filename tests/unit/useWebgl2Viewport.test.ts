import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Webgl2CanvasOptions, Webgl2Renderer } from '../../features/webgl/webgl2Canvas';
import {
  isFailedStatus,
  type LoadWebgl2View,
  useWebgl2Viewport,
} from '../../hooks/useWebgl2Viewport';

function setup() {
  const view = { render: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
  const create = vi.fn((_options: Webgl2CanvasOptions): Webgl2Renderer<string> | null => view);
  const load = vi.fn<LoadWebgl2View<string>>(async () => create);
  const canvasRef: { current: HTMLCanvasElement | null } = {
    current: document.createElement('canvas'),
  };
  const mount = () =>
    renderHook(({ request }) => useWebgl2Viewport(canvasRef, request, load), {
      initialProps: { request: 'first' },
    });
  return { view, create, load, canvasRef, mount };
}

const setHidden = (hidden: boolean) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
  document.dispatchEvent(new Event('visibilitychange'));
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useWebgl2Viewport', () => {
  it('draws a new request, and the latest one again when the page or the size comes back', async () => {
    let onResize = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const { view, mount } = setup();
    const { result, rerender, unmount } = mount();
    expect(result.current).toBe('loading');
    await waitFor(() => expect(result.current).toBe('ready'));
    rerender({ request: 'second' });
    expect(view.render.mock.calls).toEqual([['first'], ['second']]);

    setHidden(true);
    expect(view.render).toHaveBeenCalledTimes(2);
    setHidden(false);
    onResize();
    expect(view.render.mock.calls.slice(2)).toEqual([['second'], ['second']]);

    unmount();
    setHidden(false);
    expect(view.render).toHaveBeenCalledTimes(4);
    expect(view.dispose).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('works without a ResizeObserver', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const { view, mount } = setup();
    const { result } = mount();
    await waitFor(() => expect(result.current).toBe('ready'));
    expect(view.render).toHaveBeenCalledWith('first');
  });

  it.each([new Error('offline'), 'offline'])('names a failed download (%s)', async (reason) => {
    const { load, mount } = setup();
    load.mockRejectedValue(reason);
    const { result } = mount();
    await waitFor(() => expect(result.current).toBe('chunk-error'));
    expect(isFailedStatus(result.current)).toBe(true);
  });

  it('names a missing WebGL2, also when the view fails to start', async () => {
    const { create, mount } = setup();
    create.mockReturnValueOnce(null);
    const missing = mount();
    await waitFor(() => expect(missing.result.current).toBe('no-webgl'));
    create.mockImplementationOnce(() => {
      throw new Error('no shader');
    });
    const broken = mount();
    await waitFor(() => expect(broken.result.current).toBe('no-webgl'));
  });

  it('follows the loss and the return of the context, but not after closing', async () => {
    const { create, view, mount } = setup();
    const { result, unmount } = mount();
    await waitFor(() => expect(result.current).toBe('ready'));
    const options = create.mock.calls[0]?.[0];
    act(() => options?.onContextLost());
    expect(result.current).toBe('context-lost');
    act(() => options?.onContextRestored?.());
    expect(result.current).toBe('ready');
    expect(view.render).toHaveBeenCalledTimes(2);
    unmount();
    act(() => options?.onContextLost());
    expect(result.current).toBe('ready');
  });

  it('takes no graphics context for a view that was closed while loading', async () => {
    const { create, load, mount } = setup();
    let arrive = () => {};
    load.mockReturnValue(
      new Promise((resolve) => {
        arrive = () => resolve(create);
      }),
    );
    mount().unmount();
    await act(async () => arrive());
    expect(create).not.toHaveBeenCalled();
  });

  it('waits when there is no canvas', () => {
    const { canvasRef, load, mount } = setup();
    canvasRef.current = null;
    expect(mount().result.current).toBe('loading');
    expect(load).not.toHaveBeenCalled();
  });
});
