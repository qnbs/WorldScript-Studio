import type { FC, PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useAnnounce } from '../../contexts/LiveRegionContext';
import type { StageCameraPreset, StageItem } from '../../features/sceneRehearsal/stageModel';
import type { StageRenderRequest } from '../../features/sceneRehearsal/webgl2StageRenderer';
import { useTranslation } from '../../hooks/useTranslation';
import {
  type FailedViewportStatus,
  isFailedStatus,
  useWebgl2Viewport,
  type ViewportStatus,
} from '../../hooks/useWebgl2Viewport';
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
  const request = useMemo<StageRenderRequest>(
    () => ({ items, selectedId, preset, orbitYawDeg }),
    [items, selectedId, preset, orbitYawDeg],
  );
  const load = useCallback(
    () => loadRendererModule().then((stage) => stage.createWebgl2StageRenderer),
    [loadRendererModule],
  );
  const status = useWebgl2Viewport(canvasRef, request, load);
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
