import { type FC, useMemo, useRef, useState } from 'react';
import type { PlaceCluster, RouteStop } from '../../features/worldAtlas/atlasRouteModel';
import {
  buildGlobeMarkers,
  buildGlobeRoute,
  GLOBE_MAX_ZOOM,
  GLOBE_MIN_ZOOM,
  GLOBE_RADIUS,
  type GlobeView,
} from '../../features/worldAtlas/globeGeometry';
import type { GlobeRenderRequest } from '../../features/worldAtlas/webgl2GlobeRenderer';
import type { WorldMap } from '../../features/worldAtlas/worldMap';
import { useGlobeView } from '../../hooks/useGlobeView';
import { useTranslation } from '../../hooks/useTranslation';
import {
  type FailedViewportStatus,
  isFailedStatus,
  type LoadWebgl2View,
  useWebgl2Viewport,
} from '../../hooks/useWebgl2Viewport';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { AtlasPins } from './AtlasPins';

export interface AtlasGlobeProps {
  readonly map: WorldMap;
  readonly stops: readonly RouteStop[];
  readonly selectedKey: string | null;
  readonly onSelectPlace: (occurrenceKey: string) => void;
  readonly onSelectCluster: (cluster: PlaceCluster) => void;
  readonly onShowList: () => void;
}

const TURN_STEP_DEG = 30;
const SELECTION_ZOOM = 3;
/** Distance below which places share a marker, as a share of the globe's radius: one marker (44 px) also on the smallest globe, 252 px in a phone held sideways. */
const MARKER_RADIUS = 0.4;

const TURNS: ReadonlyArray<{ icon: IconName; key: string; east: number; north: number }> = [
  { icon: 'chevron-left', key: 'worlds.explorer.turnWest', east: -1, north: 0 },
  { icon: 'chevron-right', key: 'worlds.explorer.turnEast', east: 1, north: 0 },
  { icon: 'chevron-up', key: 'worlds.explorer.turnNorth', east: 0, north: 1 },
  { icon: 'chevron-down', key: 'worlds.explorer.turnSouth', east: 0, north: -1 },
];

const FAILURE_KEYS: Record<FailedViewportStatus, string> = {
  'no-webgl': 'worlds.explorer.globeNoWebgl',
  'context-lost': 'worlds.explorer.globeInterrupted',
  'chunk-error': 'worlds.explorer.globeNotLoaded',
};

// The only place that names the renderer: its code is requested when a globe is shown, not before.
const loadGlobeRenderer: LoadWebgl2View<GlobeRenderRequest> = () =>
  import('../../features/worldAtlas/webgl2GlobeRenderer').then(
    (globe) => globe.createWebgl2GlobeRenderer,
  );

const GlobeFailure: FC<{
  status: FailedViewportStatus;
  onRetry: () => void;
  onShowList: () => void;
}> = ({ status, onRetry, onShowList }) => {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 rounded-sc-md border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] p-4 text-center text-sm text-[var(--sc-warning-fg)]"
    >
      <p className="max-w-md">{t(FAILURE_KEYS[status])}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="secondary" className="min-h-touch" onClick={onRetry}>
          {t('worlds.explorer.globeRetry')}
        </Button>
        <Button size="sm" variant="secondary" className="min-h-touch" onClick={onShowList}>
          {t('worlds.explorer.modeList')}
        </Button>
      </div>
    </div>
  );
};

/** One canvas and its places. A new attempt mounts it again, because a lost canvas stays lost. */
const GlobeStage: FC<
  Pick<AtlasGlobeProps, 'map' | 'selectedKey' | 'onSelectCluster' | 'onShowList'> & {
    view: GlobeView;
    dragHandlers: ReturnType<typeof useGlobeView>['dragHandlers'];
    lines: GlobeRenderRequest['lines'];
    onRetry: () => void;
  }
> = ({ map, selectedKey, view, dragHandlers, lines, onSelectCluster, onShowList, onRetry }) => {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const request = useMemo<GlobeRenderRequest>(() => ({ view, lines }), [view, lines]);
  const status = useWebgl2Viewport(canvasRef, request, loadGlobeRenderer);
  const failed = isFailedStatus(status);
  const markers = useMemo(
    () => buildGlobeMarkers(map.places, view, MARKER_RADIUS),
    [map.places, view],
  );
  const pins = markers.map((cluster) => ({
    cluster,
    leftPct: 50 + cluster.screen.x * GLOBE_RADIUS * 50,
    topPct: 50 - cluster.screen.y * GLOBE_RADIUS * 50,
  }));
  const shown = markers.reduce((sum, marker) => sum + marker.places.length, 0);
  const hidden = map.places.length - shown;

  return (
    <>
      <section
        aria-label={t('worlds.explorer.globeRegion', { world: map.worldName })}
        aria-busy={status === 'loading'}
        className="relative mx-auto aspect-square w-full max-w-[min(32rem,70dvh)] overflow-hidden rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)]"
      >
        <canvas
          ref={canvasRef}
          aria-label={t('worlds.explorer.modeGlobe')}
          aria-hidden={failed}
          data-testid="atlas-globe-canvas"
          data-status={status}
          data-center={`${view.center.lat.toFixed(1)},${view.center.lng.toFixed(1)}`}
          {...dragHandlers}
          className={`h-full w-full cursor-grab select-none [touch-action:pan-y_pinch-zoom] ${failed ? 'invisible' : ''}`}
        />
        {status === 'loading' && (
          <p
            role="status"
            className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-[var(--sc-text-secondary)]"
          >
            {t('worlds.explorer.globeLoading')}
          </p>
        )}
        {status === 'ready' && (
          <AtlasPins pins={pins} selectedKey={selectedKey} onSelectCluster={onSelectCluster} />
        )}
        {failed && <GlobeFailure status={status} onRetry={onRetry} onShowList={onShowList} />}
      </section>
      {status === 'ready' && hidden > 0 && (
        <p className="text-xs text-[var(--sc-text-secondary)]">
          {t('worlds.explorer.globeHidden', { count: String(hidden) })}
        </p>
      )}
    </>
  );
};

const GlobeToolbar: FC<{
  globe: ReturnType<typeof useGlobeView>;
  home: AtlasGlobePoint;
  selected: AtlasGlobePoint | null;
}> = ({ globe, home, selected }) => {
  const { t } = useTranslation();
  const { zoom } = globe.view;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {TURNS.map(({ icon, key, east, north }) => (
        <Button
          key={key}
          size="sm"
          variant="secondary"
          className="min-h-touch min-w-touch"
          aria-label={t(key)}
          title={t(key)}
          onClick={() =>
            globe.turnBy((east * TURN_STEP_DEG) / zoom, (north * TURN_STEP_DEG) / zoom)
          }
        >
          <Icon name={icon} size="sm" aria-hidden="true" />
        </Button>
      ))}
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={zoom >= GLOBE_MAX_ZOOM}
        onClick={() => globe.zoomBy(2)}
      >
        {t('worlds.explorer.zoomIn')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={zoom <= GLOBE_MIN_ZOOM}
        onClick={() => globe.zoomBy(0.5)}
      >
        {t('worlds.explorer.zoomOut')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={!selected}
        onClick={() => selected && globe.centerOn(selected, Math.max(SELECTION_ZOOM, zoom))}
      >
        {t('worlds.explorer.zoomSelection')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-touch"
        onClick={() => globe.centerOn(home, 1)}
      >
        {t('worlds.explorer.zoomReset')}
      </Button>
    </div>
  );
};

type AtlasGlobePoint = GlobeView['center'];

/** Walks the placed scenes in manuscript order; a stop in another world switches the map to it. */
const RouteStepper: FC<Pick<AtlasGlobeProps, 'stops' | 'selectedKey' | 'onSelectPlace'>> = ({
  stops,
  selectedKey,
  onSelectPlace,
}) => {
  const { t } = useTranslation();
  const [order, setOrder] = useState<number | null>(null);
  const placed = useMemo(() => stops.filter((stop) => stop.status === 'placed'), [stops]);
  if (placed.length === 0) return null;

  // The stop reached by stepping, as long as its place is still the selected one.
  const stepped = placed.findIndex(
    (stop) => stop.order === order && stop.occurrenceKey === selectedKey,
  );
  const index =
    stepped >= 0 ? stepped : placed.findIndex((stop) => stop.occurrenceKey === selectedKey);
  const current = placed[index];
  const go = (next: RouteStop | undefined) => {
    if (!next?.occurrenceKey) return;
    setOrder(next.order);
    onSelectPlace(next.occurrenceKey);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={index <= 0}
        onClick={() => go(placed[index - 1])}
      >
        {t('worlds.explorer.previousStop')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={index >= placed.length - 1}
        onClick={() => go(placed[index + 1])}
      >
        {t('worlds.explorer.nextStop')}
      </Button>
      <p role="status" className="min-w-0 text-xs text-[var(--sc-text-secondary)]">
        {current &&
          `${t('worlds.explorer.stopPosition', {
            index: String(index + 1),
            total: String(placed.length),
          })}: ${t('worlds.explorer.sceneNumber', { order: String(current.order) })} · ${current.title}`}
      </p>
    </div>
  );
};

/** The places and the route of one world on a globe that knows no coastlines (#1562). */
export const AtlasGlobe: FC<AtlasGlobeProps> = ({
  map,
  stops,
  selectedKey,
  onSelectPlace,
  onSelectCluster,
  onShowList,
}) => {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const route = useMemo(() => buildGlobeRoute(map.segments), [map.segments]);
  const selected = map.places.find((place) => place.occurrenceKey === selectedKey)?.point ?? null;
  const home = map.segments[0]?.fromStop.point ?? map.places[0]?.point ?? { lat: 0, lng: 0 };
  const globe = useGlobeView(home, selected, selectedKey);

  return (
    <div className="space-y-2">
      <GlobeToolbar globe={globe} home={home} selected={selected} />
      <GlobeStage
        key={attempt}
        map={map}
        selectedKey={selectedKey}
        view={globe.view}
        dragHandlers={globe.dragHandlers}
        lines={route.lines}
        onSelectCluster={onSelectCluster}
        onShowList={onShowList}
        onRetry={() => setAttempt((count) => count + 1)}
      />
      <RouteStepper stops={stops} selectedKey={selectedKey} onSelectPlace={onSelectPlace} />
      {route.oppositeIds.length > 0 && (
        <p className="text-xs text-[var(--sc-text-secondary)]">
          {t('worlds.explorer.globeOpposite', { count: String(route.oppositeIds.length) })}
        </p>
      )}
    </div>
  );
};
