import { type RefObject, useEffect, useRef, useState } from 'react';
import type { Webgl2CanvasOptions, Webgl2Renderer } from '../features/webgl/webgl2Canvas';
import { createLogger } from '../services/logger';

export type ViewportStatus = 'loading' | 'ready' | 'no-webgl' | 'context-lost' | 'chunk-error';
export type FailedViewportStatus = Exclude<ViewportStatus, 'ready' | 'loading'>;

/** Loads the code of a view on demand and returns the function that starts it on a canvas. */
export type LoadWebgl2View<Request> = () => Promise<
  (options: Webgl2CanvasOptions) => Webgl2Renderer<Request> | null
>;

const logger = createLogger('webgl2Viewport');

export function isFailedStatus(status: ViewportStatus): status is FailedViewportStatus {
  return status === 'no-webgl' || status === 'context-lost' || status === 'chunk-error';
}

/** Themes, presets and an own accent live on the body, beside things like a scroll lock. */
function readThemeKey(): string {
  const { className, style } = document.body;
  const colors = Array.from(style).filter((name) => name.startsWith('--'));
  return [className, ...colors.map((name) => name + style.getPropertyValue(name))].join(' ');
}

/** A view reads its colors when it draws, so a new theme needs one new drawing. */
function observeTheme(onChange: () => void): MutationObserver {
  let current = readThemeKey();
  const observer = new MutationObserver(() => {
    const next = readThemeKey();
    if (next === current) return;
    current = next;
    onChange();
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
  return observer;
}

function attachViewportObservers(canvas: HTMLCanvasElement, onRedraw: () => void): () => void {
  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(onRedraw);
    observer.observe(canvas);
  }
  const onVisibilityChange = () => {
    if (!document.hidden) onRedraw();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  const themeObserver = observeTheme(onRedraw);
  return () => {
    themeObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    observer?.disconnect();
  };
}

const warn = (message: string, error: unknown) =>
  logger.warn(message, { error: error instanceof Error ? error.message : String(error) });

/** The running view, or the reason why there is none. */
async function startView<Request>(
  options: Webgl2CanvasOptions,
  load: LoadWebgl2View<Request>,
  isCancelled: () => boolean,
): Promise<Webgl2Renderer<Request> | FailedViewportStatus> {
  let create: Awaited<ReturnType<typeof load>>;
  try {
    create = await load();
  } catch (error) {
    warn('Failed to load an optional 3D view', error);
    return 'chunk-error';
  }
  // Nobody waits any more: do not take a graphics context, and the caller drops the answer.
  if (isCancelled()) return 'no-webgl';
  try {
    return create(options) ?? 'no-webgl';
  } catch (error) {
    warn('Failed to start an optional 3D view', error);
    return 'no-webgl';
  }
}

interface ViewportMount<Request> {
  readonly canvas: HTMLCanvasElement;
  readonly load: LoadWebgl2View<Request>;
  readonly currentRequest: () => Request;
  readonly onStatus: (next: ViewportStatus) => void;
}

interface MountedView<Request> {
  readonly render: (request: Request) => void;
  readonly unmount: () => void;
}

/** Runs one view on one canvas; after `unmount` it reports nothing and holds nothing. */
function mountView<Request>(mount: ViewportMount<Request>): MountedView<Request> {
  let cancelled = false;
  let view: Webgl2Renderer<Request> | null = null;
  let detachObservers: (() => void) | null = null;

  const report = (next: ViewportStatus) => {
    if (!cancelled) mount.onStatus(next);
  };
  const options: Webgl2CanvasOptions = {
    canvas: mount.canvas,
    onContextLost: () => report('context-lost'),
    onContextRestored: () => report('ready'),
  };

  void startView(options, mount.load, () => cancelled).then((started) => {
    if (cancelled) return;
    if (typeof started === 'string') {
      report(started);
      return;
    }
    view = started;
    detachObservers = attachViewportObservers(mount.canvas, () =>
      started.render(mount.currentRequest()),
    );
    report('ready');
  });

  return {
    render: (request) => view?.render(request),
    unmount: () => {
      cancelled = true;
      detachObservers?.();
      view?.dispose();
      view = null;
    },
  };
}

/**
 * Runs an optional WebGL2 view on a canvas while the component is mounted: draws only on changes,
 * pauses while the page is hidden, and releases everything on unmount. Keep `request` and `load`
 * stable between renders; a new `request` draws once, a new `load` starts over.
 */
export function useWebgl2Viewport<Request>(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  request: Request,
  load: LoadWebgl2View<Request>,
): ViewportStatus {
  const mountedRef = useRef<MountedView<Request> | null>(null);
  const requestRef = useRef(request);
  const [status, setStatus] = useState<ViewportStatus>('loading');

  useEffect(() => {
    requestRef.current = request;
    if (status === 'ready') mountedRef.current?.render(request);
  }, [status, request]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    setStatus('loading');
    const mounted = mountView({
      canvas,
      load,
      currentRequest: () => requestRef.current,
      onStatus: setStatus,
    });
    mountedRef.current = mounted;
    return () => {
      mounted.unmount();
      mountedRef.current = null;
    };
  }, [canvasRef, load]);

  return status;
}
