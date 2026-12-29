import type { FC, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../../contexts/LiveRegionContext';
import type { StageCameraPreset, StageItem } from '../../features/sceneRehearsal/stageModel';
import type {
  StageRenderRequest,
  Webgl2StageRenderer,
} from '../../features/sceneRehearsal/webgl2StageRenderer';
import { useTranslation } from '../../hooks/useTranslation';
import { createLogger } from '../../services/logger';
import { Button } from '../ui/Button';

export type Webgl2RendererModule =
  typeof import('../../features/sceneRehearsal/webgl2StageRenderer');

export interface Stage3dViewportProps {
  readonly items: readonly StageItem[];
  readonly selectedId: string | null;
  readonly preset: StageCameraPreset;
  readonly orbitYawDeg: number;
  readonly onOrbitDelta: (deltaDeg: number) => void;
  readonly onPresetChange: (preset: StageCameraPreset) => void;
  readonly onFrameAll: () => void;
  readonly onFallbackTo2d: () => void;
  readonly loadRendererModule?: () => Promise<Webgl2RendererModule>;
}

type ViewportStatus = 'loading' | 'ready' | 'no-webgl' | 'context-lost' | 'chunk-error';
type FailedViewportStatus = Exclude<ViewportStatus, 'ready' | 'loading'>;

const logger = createLogger('sceneRehearsal3d');

const CAMERA_PRESETS: ReadonlyArray<{ readonly id: StageCameraPreset; readonly key: string }> = [
  { id: 'perspective', key: 'manuscript.rehearsal.cameraPerspective' },
  { id: 'overhead', key: 'manuscript.rehearsal.cameraOverhead' },
  { id: 'front', key: 'manuscript.rehearsal.cameraFront' },
  { id: 'corner', key: 'manuscript.rehearsal.cameraCorner' },
];

const ORBIT_STEP_DEG = 15;
const ORBIT_DRAG_DEG_PER_PX = 0.5;

const defaultLoadRendererModule = (): Promise<Webgl2RendererModule> =>
  import('../../features/sceneRehearsal/webgl2StageRenderer');

function statusMessageKey(status: FailedViewportStatus): string {
  if (status === 'no-webgl') return 'manuscript.rehearsal.errorNoWebgl';
  if (status === 'context-lost') return 'manuscript.rehearsal.errorContextLost';
  return 'manuscript.rehearsal.errorChunkLoad';
}

function isFailedStatus(status: ViewportStatus): status is FailedViewportStatus {
  return status === 'no-webgl' || status === 'context-lost' || status === 'chunk-error';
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
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    observer?.disconnect();
  };
}

function createInitialRenderer(
  mod: Webgl2RendererModule,
  canvas: HTMLCanvasElement,
  callbacks: {
    readonly onContextLost: () => void;
    readonly onContextRestored: () => void;
  },
): Webgl2StageRenderer | null {
  try {
    return mod.createWebgl2StageRenderer({
      canvas,
      onContextLost: callbacks.onContextLost,
      onContextRestored: callbacks.onContextRestored,
    });
  } catch (error) {
    logger.warn('Failed to initialize WebGL2 stage renderer', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function loadRendererModuleSafe(
  loadRendererModule: () => Promise<Webgl2RendererModule>,
): Promise<Webgl2RendererModule | null> {
  try {
    return await loadRendererModule();
  } catch (error) {
    logger.warn('Failed to load optional 3D scene rehearsal chunk', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

interface MountStageParams {
  readonly canvas: HTMLCanvasElement;
  readonly loadRendererModule: () => Promise<Webgl2RendererModule>;
  readonly isCancelled: () => boolean;
  readonly redraw: () => void;
  readonly onStatus: (next: ViewportStatus) => void;
  readonly onReady: (instance: Webgl2StageRenderer, detachObservers: () => void) => void;
}

async function mountStageRenderer(params: MountStageParams): Promise<void> {
  const mod = await loadRendererModuleSafe(params.loadRendererModule);
  if (params.isCancelled()) return;
  if (!mod) {
    params.onStatus('chunk-error');
    return;
  }

  const instance = createInitialRenderer(mod, params.canvas, {
    onContextLost: () => {
      if (!params.isCancelled()) params.onStatus('context-lost');
    },
    onContextRestored: () => {
      if (params.isCancelled()) return;
      params.onStatus('ready');
      params.redraw();
    },
  });
  if (!instance) {
    params.onStatus('no-webgl');
    return;
  }

  params.onReady(instance, attachViewportObservers(params.canvas, params.redraw));
}

function useWebgl2Viewport(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  request: StageRenderRequest,
  loadRendererModule: () => Promise<Webgl2RendererModule>,
): ViewportStatus {
  const rendererRef = useRef<Webgl2StageRenderer | null>(null);
  const latestRequestRef = useRef<StageRenderRequest>(request);
  const [status, setStatus] = useState<ViewportStatus>('loading');

  const { items, selectedId, preset, orbitYawDeg } = request;
  useEffect(() => {
    const nextRequest: StageRenderRequest = { items, selectedId, preset, orbitYawDeg };
    latestRequestRef.current = nextRequest;
    if (status === 'ready') rendererRef.current?.render(nextRequest);
  }, [status, items, selectedId, preset, orbitYawDeg]);

  // QNBS-v3: load optional 3D WebGL2 chunk on demand and cancel/dispose deterministically on unmount or view switch.
  useEffect(() => {
    let cancelled = false;
    let detachObservers: (() => void) | null = null;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const redraw = () => rendererRef.current?.render(latestRequestRef.current);

    void mountStageRenderer({
      canvas,
      loadRendererModule,
      isCancelled: () => cancelled,
      redraw,
      onStatus: setStatus,
      onReady: (instance, detach) => {
        rendererRef.current = instance;
        detachObservers = detach;
        setStatus('ready');
      },
    });

    return () => {
      cancelled = true;
      detachObservers?.();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [canvasRef, loadRendererModule]);

  return status;
}

function useOrbitDrag(onOrbitDelta: (deltaDeg: number) => void) {
  const dragLastXRef = useRef<number | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    dragLastXRef.current = event.clientX;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const prevX = dragLastXRef.current;
    if (prevX === null) return;
    const dx = event.clientX - prevX;
    dragLastXRef.current = event.clientX;
    if (dx !== 0) onOrbitDelta(dx * ORBIT_DRAG_DEG_PER_PX);
  };

  const onPointerEnd = () => {
    dragLastXRef.current = null;
  };

  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
}

function useAnnounceViewportStatus(status: ViewportStatus): void {
  const { t } = useTranslation();
  const announce = useAnnounce();
  const announceRef = useRef(announce);
  const prevStatusRef = useRef<ViewportStatus>('loading');

  useEffect(() => {
    announceRef.current = announce;
  }, [announce]);

  useEffect(() => {
    if (prevStatusRef.current === status) return;
    prevStatusRef.current = status;
    if (status === 'ready') {
      announceRef.current(t('manuscript.rehearsal.view3dLabel'), 'polite');
    } else if (isFailedStatus(status)) {
      announceRef.current(t(statusMessageKey(status)), 'assertive');
    }
  }, [status, t]);
}

const CameraControlBar: FC<{
  preset: StageCameraPreset;
  onPresetChange: (preset: StageCameraPreset) => void;
  onFrameAll: () => void;
  onOrbitDelta: (deltaDeg: number) => void;
}> = ({ preset, onPresetChange, onFrameAll, onOrbitDelta }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {CAMERA_PRESETS.map((entry) => (
        <Button
          key={entry.id}
          size="sm"
          variant={preset === entry.id ? 'primary' : 'secondary'}
          aria-pressed={preset === entry.id}
          className="min-h-touch"
          onClick={() => onPresetChange(entry.id)}
        >
          {t(entry.key)}
        </Button>
      ))}
      <Button size="sm" variant="ghost" className="min-h-touch" onClick={onFrameAll}>
        {t('manuscript.rehearsal.frameAll')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-touch"
        onClick={() => onOrbitDelta(-ORBIT_STEP_DEG)}
      >
        {t('manuscript.rehearsal.orbitLeft')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-touch"
        onClick={() => onOrbitDelta(ORBIT_STEP_DEG)}
      >
        {t('manuscript.rehearsal.orbitRight')}
      </Button>
    </div>
  );
};

const FallbackNotice: FC<{
  status: FailedViewportStatus;
  onFallbackTo2d: () => void;
}> = ({ status, onFallbackTo2d }) => {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-sc-md border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] p-4 text-center text-sm text-[var(--sc-warning-fg)]"
    >
      <p className="max-w-md">{t(statusMessageKey(status))}</p>
      <Button size="sm" variant="secondary" className="min-h-touch" onClick={onFallbackTo2d}>
        {t('manuscript.rehearsal.view2d')}
      </Button>
    </div>
  );
};

export const Stage3dViewport: FC<Stage3dViewportProps> = ({
  items,
  selectedId,
  preset,
  orbitYawDeg,
  onOrbitDelta,
  onPresetChange,
  onFrameAll,
  onFallbackTo2d,
  loadRendererModule = defaultLoadRendererModule,
}) => {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const status = useWebgl2Viewport(
    canvasRef,
    { items, selectedId, preset, orbitYawDeg },
    loadRendererModule,
  );
  const orbitHandlers = useOrbitDrag(onOrbitDelta);
  useAnnounceViewportStatus(status);
  const failed = isFailedStatus(status);

  return (
    <div className="space-y-2" aria-busy={status === 'loading'}>
      <CameraControlBar
        preset={preset}
        onPresetChange={onPresetChange}
        onFrameAll={onFrameAll}
        onOrbitDelta={onOrbitDelta}
      />

      {/* QNBS-v3: keep canvas mounted behind overlays so webglcontextrestored fires on the live canvas and redraws cleanly. */}
      <div className="relative aspect-[5/4] w-full overflow-hidden rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)]">
        <canvas
          ref={canvasRef}
          aria-label={t('manuscript.rehearsal.view3dLabel')}
          aria-hidden={failed}
          data-orbit-yaw={String(Math.round(orbitYawDeg))}
          {...orbitHandlers}
          className={failed ? 'invisible h-full w-full' : 'h-full w-full touch-none select-none'}
        />
        {status === 'loading' && (
          <div
            role="status"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--sc-surface-base)] text-sm text-[var(--sc-text-secondary)]"
          >
            {t('manuscript.rehearsal.loading3d')}
          </div>
        )}
        {failed && <FallbackNotice status={status} onFallbackTo2d={onFallbackTo2d} />}
      </div>

      <p className="text-xs text-[var(--sc-text-muted)]">{t('manuscript.rehearsal.scaleLabel')}</p>
    </div>
  );
};
