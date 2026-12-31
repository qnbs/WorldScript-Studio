import type { FC, PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppSelector } from '../../app/hooks';
import { selectAllCharacters } from '../../features/project/projectSelectors';
import {
  resolveSceneLocation,
  selectSceneLocationIndex,
} from '../../features/project/sceneLocationResolver';
import {
  addStageProp,
  buildStageScopeKey,
  centerStageItem,
  createInitialStageState,
  MAX_STAGE_ITEMS,
  MOVE_STEP_M,
  moveStageItem,
  ROOM_DEPTH,
  ROOM_HALF_D,
  ROOM_HALF_W,
  ROOM_WIDTH,
  ROTATE_STEP_DEG,
  removeStageProp,
  resetStage,
  resolveStagePlaceLabel,
  rotateStageItem,
  type StageCameraPreset,
  type StageDelta,
  type StageItem,
  type StagePoint,
  type StagePropType,
  type StageState,
  selectStageItem,
  setStageItemPosition,
  undoStage,
} from '../../features/sceneRehearsal/stageModel';
import { useTranslation } from '../../hooks/useTranslation';
import type { StorySection } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Stage3dViewport, type Webgl2RendererModule } from './Stage3dViewport';

export interface SceneRehearsalModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly section: StorySection;
  readonly projectIdentity: string | null;
  readonly loadRendererModule?: () => Promise<Webgl2RendererModule>;
}

const PROP_TYPES: readonly StagePropType[] = ['table', 'chair', 'door', 'pillar'];
const GRID_X_METERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const GRID_Z_METERS = [1, 2, 3, 4, 5, 6, 7] as const;

function markerStyleClass(item: StageItem, isSelected: boolean): string {
  if (isSelected) {
    return 'z-10 border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] text-[var(--sc-warning-fg)]';
  }
  if (item.kind === 'character') {
    return 'border-[var(--sc-accent)] bg-[var(--sc-accent-subtle)] text-[var(--sc-text-primary)]';
  }
  return 'border-[var(--sc-border-subtle)] bg-[var(--sc-surface-overlay)] text-[var(--sc-text-secondary)]';
}

function pointerToStagePoint(
  board: HTMLElement | null,
  clientX: number,
  clientY: number,
): StagePoint | null {
  const rect = board?.getBoundingClientRect();
  if (!rect) return null;
  if (rect.width === 0) return null;
  if (rect.height === 0) return null;
  return {
    x: ((clientX - rect.left) / rect.width) * ROOM_WIDTH - ROOM_HALF_W,
    z: ((clientY - rect.top) / rect.height) * ROOM_DEPTH - ROOM_HALF_D,
  };
}

const StageMarkerButton: FC<{
  item: StageItem;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string, event: ReactPointerEvent<HTMLElement>) => void;
}> = ({ item, isSelected, onSelect, onStartDrag }) => {
  const leftPct = ((item.x + ROOM_HALF_W) / ROOM_WIDTH) * 100;
  const topPct = ((item.z + ROOM_HALF_D) / ROOM_DEPTH) * 100;
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(item.id)}
      onPointerDown={(e) => onStartDrag(item.id, e)}
      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
      className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center rounded-sc-md border px-2 py-1 text-xs font-medium min-h-touch min-w-touch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] ${markerStyleClass(item, isSelected)}`}
    >
      {item.kind === 'character' && (
        <span
          aria-hidden="true"
          className="mb-0.5 inline-block text-xs leading-none"
          style={{ transform: `rotate(${item.rotationDeg}deg)` }}
        >
          ↓
        </span>
      )}
      <span className="max-w-24 truncate">{item.label}</span>
    </button>
  );
};

const OverheadPlan: FC<{
  items: readonly StageItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMoveTo: (id: string, point: StagePoint) => void;
  planLabel: string;
  scaleLabel: string;
}> = ({ items, selectedId, onSelect, onMoveTo, planLabel, scaleLabel }) => {
  const boardRef = useRef<HTMLElement>(null);
  // The finger that took a figure moves it; a second one on the plan does nothing.
  const dragging = useRef<{ id: string; pointerId: number } | null>(null);

  const startDrag = (id: string, e: ReactPointerEvent<HTMLElement>) => {
    if (dragging.current) return;
    dragging.current = { id, pointerId: e.pointerId };
    onSelect(id);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragging.current;
    if (drag?.pointerId !== e.pointerId) return;
    const pos = pointerToStagePoint(boardRef.current, e.clientX, e.clientY);
    if (pos) onMoveTo(drag.id, pos);
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragging.current?.pointerId === e.pointerId) dragging.current = null;
  };

  return (
    <div className="space-y-2">
      {/* QNBS-v3: keep spatial stage geometry LTR in RTL locales so compass axes match Plot Board / Mind Map. */}
      <section
        ref={boardRef}
        aria-label={planLabel}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="rtl-keep-ltr relative aspect-[5/4] w-full overflow-hidden rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] select-none touch-none"
      >
        {GRID_X_METERS.map((meter) => (
          <span
            key={`gx-${meter}`}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 border-s border-[var(--sc-border-subtle)] opacity-45"
            style={{ left: `${(meter / ROOM_WIDTH) * 100}%` }}
          />
        ))}
        {GRID_Z_METERS.map((meter) => (
          <span
            key={`gz-${meter}`}
            aria-hidden="true"
            className="pointer-events-none absolute start-0 end-0 border-t border-[var(--sc-border-subtle)] opacity-45"
            style={{ top: `${(meter / ROOM_DEPTH) * 100}%` }}
          />
        ))}
        {items.map((item) => (
          <StageMarkerButton
            key={item.id}
            item={item}
            isSelected={item.id === selectedId}
            onSelect={onSelect}
            onStartDrag={startDrag}
          />
        ))}
      </section>
      <p className="text-xs text-[var(--sc-text-muted)]">{scaleLabel}</p>
    </div>
  );
};

const SelectedItemControls: FC<{
  item: StageItem | undefined;
  onMove: (delta: StageDelta) => void;
  onRotate: (deltaDeg: number) => void;
  onCenter: () => void;
  onRemoveProp: () => void;
}> = ({ item, onMove, onRotate, onCenter, onRemoveProp }) => {
  const { t } = useTranslation();
  if (!item) return null;
  return (
    <div className="space-y-3 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--sc-text-primary)] truncate">{item.label}</p>
        <span className="text-xs tabular-nums text-[var(--sc-text-secondary)]">
          {t('manuscript.rehearsal.positionReadout', {
            x: item.x.toFixed(1),
            z: item.z.toFixed(1),
            angle: String(Math.round(item.rotationDeg)),
          })}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <span />
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          onClick={() => onMove({ dx: 0, dz: -MOVE_STEP_M })}
        >
          {t('manuscript.rehearsal.moveNorth')}
        </Button>
        <span />
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          onClick={() => onMove({ dx: -MOVE_STEP_M, dz: 0 })}
        >
          {t('manuscript.rehearsal.moveWest')}
        </Button>
        <Button size="sm" variant="ghost" className="min-h-touch" onClick={onCenter}>
          {t('manuscript.rehearsal.center')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          onClick={() => onMove({ dx: MOVE_STEP_M, dz: 0 })}
        >
          {t('manuscript.rehearsal.moveEast')}
        </Button>
        <span />
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          onClick={() => onMove({ dx: 0, dz: MOVE_STEP_M })}
        >
          {t('manuscript.rehearsal.moveSouth')}
        </Button>
        <span />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch flex-1"
          onClick={() => onRotate(-ROTATE_STEP_DEG)}
        >
          {t('manuscript.rehearsal.turnLeft')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch flex-1"
          onClick={() => onRotate(ROTATE_STEP_DEG)}
        >
          {t('manuscript.rehearsal.turnRight')}
        </Button>
        {item.kind === 'prop' && (
          <Button size="sm" variant="ghost" className="min-h-touch" onClick={onRemoveProp}>
            {t('manuscript.rehearsal.removeProp')}
          </Button>
        )}
      </div>
    </div>
  );
};

const DiscardConfirmBar: FC<{
  onKeep: () => void;
  onDiscard: () => void;
}> = ({ onKeep, onDiscard }) => {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-sc-md border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] px-3 py-2 text-sm text-[var(--sc-warning-fg)]"
    >
      <span>{t('manuscript.rehearsal.discardPrompt')}</span>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" className="min-h-touch" onClick={onKeep}>
          {t('manuscript.rehearsal.keepEditing')}
        </Button>
        <Button size="sm" variant="primary" className="min-h-touch" onClick={onDiscard}>
          {t('manuscript.rehearsal.discardAndReturn')}
        </Button>
      </div>
    </div>
  );
};

type StageViewMode = '2d' | '3d';

const StageToolbar: FC<{
  viewMode: StageViewMode;
  onViewModeChange: (mode: StageViewMode) => void;
  canUndo: boolean;
  isDirty: boolean;
  onUndo: () => void;
  onReset: () => void;
  onExit: () => void;
}> = ({ viewMode, onViewModeChange, canUndo, isDirty, onUndo, onReset, onExit }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          variant={viewMode === '2d' ? 'primary' : 'secondary'}
          aria-pressed={viewMode === '2d'}
          className="min-h-touch"
          onClick={() => onViewModeChange('2d')}
        >
          {t('manuscript.rehearsal.view2d')}
        </Button>
        <Button
          size="sm"
          variant={viewMode === '3d' ? 'primary' : 'secondary'}
          aria-pressed={viewMode === '3d'}
          className="min-h-touch"
          onClick={() => onViewModeChange('3d')}
        >
          {t('manuscript.rehearsal.view3d')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          disabled={!canUndo}
          onClick={onUndo}
        >
          {t('common.undo')}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          className="min-h-touch"
          disabled={!isDirty}
          onClick={onReset}
        >
          {t('manuscript.rehearsal.reset')}
        </Button>
        <Button size="sm" variant="ghost" className="min-h-touch" onClick={onExit}>
          {t('manuscript.rehearsal.backToManuscript')}
        </Button>
      </div>
    </div>
  );
};

const StageSidePanel: FC<{
  stage: StageState;
  onSelect: (id: string) => void;
  onMove: (id: string, delta: StageDelta) => void;
  onRotate: (id: string, deltaDeg: number) => void;
  onCenter: (id: string) => void;
  onRemoveProp: (id: string) => void;
  onAddProp: (propType: StagePropType) => void;
}> = ({ stage, onSelect, onMove, onRotate, onCenter, onRemoveProp, onAddProp }) => {
  const { t } = useTranslation();
  const selectedItem = stage.items.find((item) => item.id === stage.selectedId);
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--sc-text-muted)]">
          {t('manuscript.rehearsal.itemsHeading')}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {stage.items.map((item) => (
            <Button
              key={item.id}
              size="sm"
              variant={item.id === stage.selectedId ? 'primary' : 'secondary'}
              aria-pressed={item.id === stage.selectedId}
              className="min-h-touch"
              onClick={() => onSelect(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      <SelectedItemControls
        item={selectedItem}
        onMove={(delta) => selectedItem && onMove(selectedItem.id, delta)}
        onRotate={(deltaDeg) => selectedItem && onRotate(selectedItem.id, deltaDeg)}
        onCenter={() => selectedItem && onCenter(selectedItem.id)}
        onRemoveProp={() => selectedItem && onRemoveProp(selectedItem.id)}
      />

      <div className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--sc-text-muted)]">
          {t('manuscript.rehearsal.addPropHeading')}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {PROP_TYPES.map((propType) => (
            <Button
              key={propType}
              size="sm"
              variant="ghost"
              className="min-h-touch"
              disabled={stage.items.length >= MAX_STAGE_ITEMS}
              onClick={() => onAddProp(propType)}
            >
              + {t(`manuscript.rehearsal.prop.${propType}`)}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
};

function useCaptureEscape(isOpen: boolean, onEscape: () => void): void {
  // QNBS-v3: capture Escape before a host Drawer's bubble listener so dirty rehearsals confirm instead of unmounting.
  useEffect(() => {
    if (!isOpen) return;
    const handleEscapeCapture = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onEscape();
    };
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => window.removeEventListener('keydown', handleEscapeCapture, true);
  }, [isOpen, onEscape]);
}

const StageViewport: FC<{
  viewMode: StageViewMode;
  stage: StageState;
  cameraPreset: StageCameraPreset;
  orbitYawDeg: number;
  onSelect: (id: string) => void;
  onMoveTo: (id: string, point: StagePoint) => void;
  onOrbitDelta: (delta: number) => void;
  onPresetChange: (preset: StageCameraPreset) => void;
  onFrameAll: () => void;
  onFallbackTo2d: () => void;
  loadRendererModule?: () => Promise<Webgl2RendererModule>;
}> = ({
  viewMode,
  stage,
  cameraPreset,
  orbitYawDeg,
  onSelect,
  onMoveTo,
  onOrbitDelta,
  onPresetChange,
  onFrameAll,
  onFallbackTo2d,
  loadRendererModule,
}) => {
  const { t } = useTranslation();
  if (viewMode === '3d') {
    return (
      <Stage3dViewport
        items={stage.items}
        selectedId={stage.selectedId}
        preset={cameraPreset}
        orbitYawDeg={orbitYawDeg}
        onOrbitDelta={onOrbitDelta}
        onPresetChange={onPresetChange}
        onFrameAll={onFrameAll}
        onFallbackTo2d={onFallbackTo2d}
        {...(loadRendererModule ? { loadRendererModule } : {})}
      />
    );
  }
  return (
    <OverheadPlan
      items={stage.items}
      selectedId={stage.selectedId}
      onSelect={onSelect}
      onMoveTo={onMoveTo}
      planLabel={t('manuscript.rehearsal.plan2dLabel')}
      scaleLabel={t('manuscript.rehearsal.scaleLabel')}
    />
  );
};

const StageNoticeBanner: FC<{
  sectionTitle: string;
  placeLabel: string;
  notice: string;
}> = ({ sectionTitle, placeLabel, notice }) => (
  <div
    role="note"
    className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] px-3 py-2 text-xs text-[var(--sc-text-secondary)]"
  >
    <span className="font-semibold text-[var(--sc-text-primary)]">{sectionTitle}</span>
    {' · '}
    <span>{placeLabel}</span>
    {' — '}
    <span>{notice}</span>
  </div>
);

function useStageSession(section: StorySection, projectIdentity: string | null) {
  const { t } = useTranslation();
  const characters = useAppSelector(selectAllCharacters);
  const locationIndex = useAppSelector(selectSceneLocationIndex);
  const scopeKey = buildStageScopeKey({ projectIdentity, sectionId: section.id });

  const buildFresh = useCallback(
    () =>
      createInitialStageState({
        projectIdentity,
        section,
        characters,
        fallbackActorLabels: [t('manuscript.rehearsal.actor1'), t('manuscript.rehearsal.actor2')],
        defaultTableLabel: t('manuscript.rehearsal.prop.table'),
      }),
    [projectIdentity, section, characters, t],
  );

  const [stage, setStage] = useState<StageState>(buildFresh);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [viewMode, setViewMode] = useState<StageViewMode>('2d');
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('perspective');
  const [orbitYawDeg, setOrbitYawDeg] = useState(0);

  // QNBS-v3: isolate temporary rehearsal state per project incarnation and chapter so switching never leaks layout.
  useEffect(() => {
    if (stage.scopeKey !== scopeKey) {
      setStage(buildFresh());
      setConfirmDiscard(false);
      setCameraPreset('perspective');
      setOrbitYawDeg(0);
    }
  }, [scopeKey, stage.scopeKey, buildFresh]);

  const placeLabel = useMemo(
    () =>
      resolveStagePlaceLabel({
        resolution: resolveSceneLocation(locationIndex, section.sceneLocationId),
        fallbackRoomLabel: t('manuscript.rehearsal.neutralRoom'),
        untitledLocationLabel: t('manuscript.location.untitled'),
      }),
    [locationIndex, section.sceneLocationId, t],
  );

  return {
    stage,
    setStage,
    confirmDiscard,
    setConfirmDiscard,
    viewMode,
    setViewMode,
    cameraPreset,
    setCameraPreset,
    orbitYawDeg,
    setOrbitYawDeg,
    placeLabel,
  };
}

export const SceneRehearsalModal: FC<SceneRehearsalModalProps> = ({
  isOpen,
  onClose,
  section,
  projectIdentity,
  loadRendererModule,
}) => {
  const { t } = useTranslation();
  const {
    stage,
    setStage,
    confirmDiscard,
    setConfirmDiscard,
    viewMode,
    setViewMode,
    cameraPreset,
    setCameraPreset,
    orbitYawDeg,
    setOrbitYawDeg,
    placeLabel,
  } = useStageSession(section, projectIdentity);

  const handleRequestClose = useCallback(() => {
    if (stage.isDirty) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [stage.isDirty, setConfirmDiscard, onClose]);

  useCaptureEscape(isOpen, handleRequestClose);

  const modalContent = (
    <Modal
      isOpen={isOpen}
      onClose={handleRequestClose}
      title={t('manuscript.rehearsal.title')}
      size="xl"
      elevated
    >
      <div className="space-y-4">
        <StageNoticeBanner
          sectionTitle={section.title}
          placeLabel={placeLabel}
          notice={t('manuscript.rehearsal.temporaryNotice')}
        />

        {confirmDiscard && (
          <DiscardConfirmBar
            onKeep={() => setConfirmDiscard(false)}
            onDiscard={() => {
              setConfirmDiscard(false);
              onClose();
            }}
          />
        )}

        <StageToolbar
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          canUndo={stage.undoStack.length > 0}
          isDirty={stage.isDirty}
          onUndo={() => setStage((s) => undoStage(s))}
          onReset={() => setStage((s) => resetStage(s))}
          onExit={handleRequestClose}
        />

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <StageViewport
            viewMode={viewMode}
            stage={stage}
            cameraPreset={cameraPreset}
            orbitYawDeg={orbitYawDeg}
            onSelect={(id) => setStage((s) => selectStageItem(s, id))}
            onMoveTo={(id, point) => setStage((s) => setStageItemPosition({ state: s, id }, point))}
            onOrbitDelta={(delta) => setOrbitYawDeg((deg) => (deg + delta + 360) % 360)}
            onPresetChange={setCameraPreset}
            onFrameAll={() => setOrbitYawDeg(0)}
            onFallbackTo2d={() => setViewMode('2d')}
            {...(loadRendererModule ? { loadRendererModule } : {})}
          />

          <StageSidePanel
            stage={stage}
            onSelect={(id) => setStage((s) => selectStageItem(s, id))}
            onMove={(id, delta) => setStage((s) => moveStageItem({ state: s, id }, delta))}
            onRotate={(id, deltaDeg) =>
              setStage((s) => rotateStageItem({ state: s, id }, deltaDeg))
            }
            onCenter={(id) => setStage((s) => centerStageItem({ state: s, id }))}
            onRemoveProp={(id) => setStage((s) => removeStageProp({ state: s, id }))}
            onAddProp={(propType) =>
              setStage((s) =>
                addStageProp(s, {
                  propType,
                  label: t(`manuscript.rehearsal.prop.${propType}`),
                }),
              )
            }
          />
        </div>
      </div>
    </Modal>
  );

  // QNBS-v3: portal to document.body so container-type: inline-size on DetailsColumn and Drawer transforms on mobile never trap the full-screen modal.
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
