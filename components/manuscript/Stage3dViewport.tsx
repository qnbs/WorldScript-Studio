import type { FC, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { StageCameraPreset, StageItem } from '../../features/sceneRehearsal/stageModel';
import type { Webgl2StageRenderer } from '../../features/sceneRehearsal/webgl2StageRenderer';
import { useTranslation } from '../../hooks/useTranslation';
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

function statusMessageKey(status: Exclude<ViewportStatus, 'ready' | 'loading'>): string {
  if (status === 'no-webgl') return 'manuscript.rehearsal.errorNoWebgl';
  if (status === 'context-lost') return 'manuscript.rehearsal.errorContextLost';
  return 'manuscript.rehearsal.errorChunkLoad';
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
  status: Exclude<ViewportStatus, 'ready' | 'loading'>;
  onFallbackTo2d: () => void;
}> = ({ status, onFallbackTo2d }) => {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex aspect-[5/4] w-full flex-col items-center justify-center gap-3 rounded-sc-md border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] p-4 text-center text-sm text-[var(--sc-warning-fg)]"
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
  const rendererRef = useRef<Webgl2StageRenderer | null>(null);
  const latestRequestRef = useRef({ items, selectedId, preset, orbitYawDeg });
  const dragLastXRef = useRef<number | null>(null);
  const [status, setStatus] = useState<ViewportStatus>('loading');

  useEffect(() => {
    latestRequestRef.current = { items, selectedId, preset, orbitYawDeg };
    if (status === 'ready') {
      rendererRef.current?.render(latestRequestRef.current);
    }
  }, [status, items, selectedId, preset, orbitYawDeg]);

  // QNBS-v3: load optional 3D WebGL2 chunk on demand and cancel/dispose deterministically on unmount or view switch.
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let observer: ResizeObserver | null = null;
    const handleVisibility = () => {
      if (!document.hidden) rendererRef.current?.render(latestRequestRef.current);
    };

    loadRendererModule()
      .then((mod) => {
        if (cancelled) return;
        const instance = mod.createWebgl2StageRenderer({
          canvas,
          onContextLost: () => {
            if (!cancelled) setStatus('context-lost');
          },
          onContextRestored: () => {
            if (cancelled) return;
            setStatus('ready');
            rendererRef.current?.render(latestRequestRef.current);
          },
        });
        if (!instance) {
          setStatus('no-webgl');
          return;
        }
        rendererRef.current = instance;
        setStatus('ready');
        instance.render(latestRequestRef.current);
        if (typeof ResizeObserver !== 'undefined') {
          observer = new ResizeObserver(() => {
            rendererRef.current?.render(latestRequestRef.current);
          });
          observer.observe(canvas);
        }
        document.addEventListener('visibilitychange', handleVisibility);
      })
      .catch(() => {
        if (!cancelled) setStatus('chunk-error');
      });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, [loadRendererModule]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    dragLastXRef.current = event.clientX;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const prevX = dragLastXRef.current;
    if (prevX === null) return;
    const dx = event.clientX - prevX;
    dragLastXRef.current = event.clientX;
    if (dx !== 0) onOrbitDelta(dx * ORBIT_DRAG_DEG_PER_PX);
  };

  const endOrbitDrag = () => {
    dragLastXRef.current = null;
  };

  const isFailed = status === 'no-webgl' || status === 'context-lost' || status === 'chunk-error';

  return (
    <div className="space-y-2">
      <CameraControlBar
        preset={preset}
        onPresetChange={onPresetChange}
        onFrameAll={onFrameAll}
        onOrbitDelta={onOrbitDelta}
      />

      {isFailed ? (
        <FallbackNotice status={status} onFallbackTo2d={onFallbackTo2d} />
      ) : (
        <div className="relative aspect-[5/4] w-full overflow-hidden rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)]">
          <canvas
            ref={canvasRef}
            aria-label={t('manuscript.rehearsal.view3dLabel')}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endOrbitDrag}
            onPointerCancel={endOrbitDrag}
            className="h-full w-full touch-none select-none"
          />
          {status === 'loading' && (
            <div
              role="status"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[var(--sc-surface-base)] text-sm text-[var(--sc-text-secondary)]"
            >
              {t('manuscript.rehearsal.loading3d')}
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-[var(--sc-text-muted)]">{t('manuscript.rehearsal.scaleLabel')}</p>
    </div>
  );
};
