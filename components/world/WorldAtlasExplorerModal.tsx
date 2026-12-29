/**
 * Fictional Atlas & Scene Route Explorer (#1562).
 * Lazy-loaded from WorldView; operates 100% offline with zero external map requests
 * and never mutates project data or legacy coordinates.
 */
import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useAppSelector } from '../../app/hooks';
import { useWorldViewContext } from '../../contexts/WorldViewContext';
import { getProjectTargetIdentity } from '../../features/project/projectIdentity';
import { selectAllCharacters, selectAllWorlds } from '../../features/project/projectSelectors';
import type {
  OpenSceneTarget,
  SceneAtLocation,
} from '../../features/project/sceneLocationResolver';
import {
  type AtlasFilter,
  type AtlasPlace,
  buildAtlasProjection,
  clusterPlacedLocations,
  computePlanarLineGeometry,
  DEFAULT_ATLAS_FILTER,
  type GeoPoint,
  type PlaceCluster,
  projectEquirectangular,
  type RouteSegment,
  type RouteStop,
} from '../../features/worldAtlas/atlasRouteModel';
import { useTranslation } from '../../hooks/useTranslation';
import type { Character, StorySection, World } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export interface WorldAtlasExplorerModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

type ExplorerMode = 'list' | 'atlas';

interface ViewportState {
  readonly zoom: number;
  readonly center: GeoPoint;
}

const DEFAULT_VIEWPORT: ViewportState = { zoom: 1, center: { lat: 0, lng: 0 } };
const MIN_ZOOM = 1;
const MAX_ZOOM = 8;
const GRID_LNG = [-120, -60, 0, 60, 120] as const;
const GRID_LAT = [-60, -30, 0, 30, 60] as const;
const EMPTY_MANUSCRIPT: readonly StorySection[] = [];

function parseOptionalOrder(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

function toViewportPercent(point: GeoPoint, viewport: ViewportState): { x: number; y: number } {
  const base = projectEquirectangular(point, 100, 100);
  const center = projectEquirectangular(viewport.center, 100, 100);
  return {
    x: 50 + (base.x - center.x) * viewport.zoom,
    y: 50 + (base.y - center.y) * viewport.zoom,
  };
}

function formatStopStatus(
  stop: RouteStop,
  t: (key: string, params?: Record<string, string>) => string,
): string | null {
  if (stop.status === 'placed') return null;
  if (stop.status === 'unplaced') return t('worlds.explorer.statusUnplaced');
  if (stop.status === 'invalid') return t('worlds.explorer.statusInvalid');
  if (stop.status === 'missing') return t('worlds.explorer.statusMissing');
  if (stop.status === 'ambiguous') {
    return t('worlds.explorer.statusAmbiguous', { count: String(stop.candidateCount) });
  }
  return t('worlds.explorer.statusUnassigned');
}

const ExplorerFilterBar: FC<{
  worlds: readonly World[];
  characters: readonly Character[];
  filter: AtlasFilter;
  totalScenes: number;
  onFilterChange: (next: AtlasFilter) => void;
}> = ({ worlds, characters, filter, totalScenes, onFilterChange }) => {
  const { t } = useTranslation();
  const fieldClass =
    'min-h-touch rounded-sc-sm border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] px-2 text-sm text-[var(--sc-text-primary)]';
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3">
      <label className="flex flex-col gap-1 text-xs text-[var(--sc-text-secondary)]">
        <span>{t('worlds.explorer.filterWorld')}</span>
        <select
          aria-label={t('worlds.explorer.filterWorld')}
          value={filter.worldId}
          onChange={(e) => onFilterChange({ ...filter, worldId: e.target.value })}
          className={fieldClass}
        >
          <option value="all">{t('worlds.explorer.filterAllWorlds')}</option>
          {worlds.map((world) => (
            <option key={world.id} value={world.id}>
              {world.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--sc-text-secondary)]">
        <span>{t('worlds.explorer.filterCharacter')}</span>
        <select
          aria-label={t('worlds.explorer.filterCharacter')}
          value={filter.characterId}
          onChange={(e) => onFilterChange({ ...filter, characterId: e.target.value })}
          className={fieldClass}
        >
          <option value="all">{t('worlds.explorer.filterAllCharacters')}</option>
          {characters.map((char) => (
            <option key={char.id} value={char.id}>
              {char.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--sc-text-secondary)]">
        <span>{t('worlds.explorer.filterFromScene')}</span>
        <input
          type="number"
          min={1}
          max={Math.max(1, totalScenes)}
          value={filter.minOrder ?? ''}
          placeholder="1"
          onChange={(e) =>
            onFilterChange({ ...filter, minOrder: parseOptionalOrder(e.target.value) })
          }
          className={fieldClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--sc-text-secondary)]">
        <span>{t('worlds.explorer.filterToScene')}</span>
        <input
          type="number"
          min={1}
          max={Math.max(1, totalScenes)}
          value={filter.maxOrder ?? ''}
          placeholder={String(Math.max(1, totalScenes))}
          onChange={(e) =>
            onFilterChange({ ...filter, maxOrder: parseOptionalOrder(e.target.value) })
          }
          className={fieldClass}
        />
      </label>
    </div>
  );
};

const ATLAS_ASPECT_RATIO = 2;

const RouteLineOverlay: FC<{
  segments: readonly RouteSegment[];
  viewport: ViewportState;
}> = ({ segments, viewport }) => (
  <>
    {segments.flatMap((segment) =>
      segment.parts.map((part) => {
        const start = toViewportPercent(part.from, viewport);
        const end = toViewportPercent(part.to, viewport);
        const geom = computePlanarLineGeometry(start, end, ATLAS_ASPECT_RATIO);
        if (!geom) return null;
        return (
          <span
            key={`${segment.id}:${part.from.lat},${part.from.lng}->${part.to.lat},${part.to.lng}`}
            aria-hidden="true"
            className={`pointer-events-none absolute origin-left border-t-2 ${
              segment.hasGapBefore
                ? 'border-dashed border-[var(--sc-warning-fg)]'
                : 'border-solid border-[var(--sc-accent)]'
            }`}
            style={{
              left: `${start.x}%`,
              top: `${start.y}%`,
              width: `${geom.lengthPct}%`,
              transform: `rotate(${geom.angleDeg}deg)`,
            }}
          />
        );
      }),
    )}
  </>
);

const AtlasZoomToolbar: FC<{
  zoom: number;
  canZoomToSelection: boolean;
  onZoomChange: (nextZoom: number) => void;
  onZoomToSelection: () => void;
  onResetViewport: () => void;
}> = ({ zoom, canZoomToSelection, onZoomChange, onZoomToSelection, onResetViewport }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={zoom >= MAX_ZOOM}
        onClick={() => onZoomChange(Math.min(MAX_ZOOM, zoom * 2))}
      >
        {t('worlds.explorer.zoomIn')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={zoom <= MIN_ZOOM}
        onClick={() => onZoomChange(Math.max(MIN_ZOOM, zoom / 2))}
      >
        {t('worlds.explorer.zoomOut')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={!canZoomToSelection}
        onClick={onZoomToSelection}
      >
        {t('worlds.explorer.zoomSelection')}
      </Button>
      <Button size="sm" variant="ghost" className="min-h-touch" onClick={onResetViewport}>
        {t('worlds.explorer.zoomReset')}
      </Button>
    </div>
  );
};

const AtlasClusterPins: FC<{
  clusters: readonly PlaceCluster[];
  viewport: ViewportState;
  selectedKey: string | null;
  onSelectCluster: (cluster: PlaceCluster) => void;
}> = ({ clusters, viewport, selectedKey, onSelectCluster }) => {
  const { t } = useTranslation();
  return (
    <>
      {clusters.map((cluster) => {
        const pos = toViewportPercent(cluster.center, viewport);
        const isSelected = cluster.places.some((p) => p.occurrenceKey === selectedKey);
        const first = cluster.places[0];
        const label =
          cluster.places.length === 1 && first
            ? `${first.location.name || t('manuscript.location.untitled')} (${first.worldName})`
            : t('worlds.explorer.clusterLabel', { count: String(cluster.places.length) });
        const pinText =
          cluster.places.length > 1
            ? String(cluster.places.length)
            : first?.location.name.slice(0, 12) || '?';
        return (
          <button
            key={cluster.id}
            type="button"
            aria-label={label}
            aria-pressed={isSelected}
            onClick={() => onSelectCluster(cluster)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 min-h-touch min-w-touch flex items-center justify-center rounded-full px-2 text-xs font-semibold border shadow-sm ${
              isSelected
                ? 'border-[var(--sc-accent)] bg-[var(--sc-accent)] text-[var(--sc-text-on-accent)] z-20'
                : 'border-[var(--sc-border-strong)] bg-[var(--sc-surface-raised)] text-[var(--sc-text-primary)] z-10'
            }`}
            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          >
            {pinText}
          </button>
        );
      })}
    </>
  );
};

const FlatAtlasCanvas: FC<{
  clusters: readonly PlaceCluster[];
  segments: readonly RouteSegment[];
  viewport: ViewportState;
  selectedKey: string | null;
  onSelectCluster: (cluster: PlaceCluster) => void;
  onZoomChange: (nextZoom: number) => void;
  onZoomToSelection: () => void;
  onResetViewport: () => void;
  canZoomToSelection: boolean;
}> = ({
  clusters,
  segments,
  viewport,
  selectedKey,
  onSelectCluster,
  onZoomChange,
  onZoomToSelection,
  onResetViewport,
  canZoomToSelection,
}) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <AtlasZoomToolbar
        zoom={viewport.zoom}
        canZoomToSelection={canZoomToSelection}
        onZoomChange={onZoomChange}
        onZoomToSelection={onZoomToSelection}
        onResetViewport={onResetViewport}
      />
      <section
        aria-label={t('worlds.explorer.atlasRegion')}
        className="relative aspect-[2/1] w-full overflow-hidden rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)]"
      >
        {GRID_LNG.map((lng) => (
          <span
            key={`lng-${lng}`}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 border-s border-[var(--sc-border-subtle)] opacity-45"
            style={{ left: `${toViewportPercent({ lat: 0, lng }, viewport).x}%` }}
          />
        ))}
        {GRID_LAT.map((lat) => (
          <span
            key={`lat-${lat}`}
            aria-hidden="true"
            className="pointer-events-none absolute start-0 end-0 border-t border-[var(--sc-border-subtle)] opacity-45"
            style={{ top: `${toViewportPercent({ lat, lng: 0 }, viewport).y}%` }}
          />
        ))}
        <RouteLineOverlay segments={segments} viewport={viewport} />
        <AtlasClusterPins
          clusters={clusters}
          viewport={viewport}
          selectedKey={selectedKey}
          onSelectCluster={onSelectCluster}
        />
      </section>
      <div className="rounded-sc-sm border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-2 text-xs text-[var(--sc-text-secondary)] space-y-1">
        <p className="font-semibold text-[var(--sc-text-primary)]">
          {t('worlds.explorer.legendHeading')}
        </p>
        <p>{t('worlds.explorer.legendDirect')}</p>
        <p>{t('worlds.explorer.legendGap')}</p>
        <p>{t('worlds.explorer.legendCluster')}</p>
      </div>
    </div>
  );
};

const PlaceGroupList: FC<{
  heading: string;
  note?: string;
  places: readonly AtlasPlace[];
  selectedKey: string | null;
  onSelectPlace: (occurrenceKey: string) => void;
}> = ({ heading, note, places, selectedKey, onSelectPlace }) => {
  const { t } = useTranslation();
  if (places.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--sc-text-secondary)]">
        {heading}
      </h3>
      {note && <p className="text-xs text-[var(--sc-warning-fg)]">{note}</p>}
      <ul className="space-y-1">
        {places.map((place) => {
          const isSelected = place.occurrenceKey === selectedKey;
          const sceneTotal = place.definiteScenes.length + place.ambiguousScenes.length;
          return (
            <li key={place.occurrenceKey}>
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectPlace(place.occurrenceKey)}
                className={`w-full min-h-touch flex items-center justify-between gap-2 rounded-sc-sm border px-3 py-1.5 text-left text-sm ${
                  isSelected
                    ? 'border-[var(--sc-accent)] bg-[var(--sc-surface-overlay)] text-[var(--sc-text-primary)]'
                    : 'border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]'
                }`}
              >
                <span className="truncate font-medium">
                  {place.location.name || t('manuscript.location.untitled')}{' '}
                  <span className="text-xs text-[var(--sc-text-muted)]">· {place.worldName}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-[var(--sc-text-muted)]">
                  {sceneTotal}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const RouteStopLocationBadges: FC<{
  stop: RouteStop;
  incoming: RouteSegment | undefined;
  onSelectPlace: (occurrenceKey: string) => void;
}> = ({ stop, incoming, onSelectPlace }) => {
  const { t } = useTranslation();
  const badge = formatStopStatus(stop, t);
  const { occurrenceKey } = stop;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {occurrenceKey && (
        <button
          type="button"
          onClick={() => onSelectPlace(occurrenceKey)}
          className="min-h-touch inline-flex items-center underline text-[var(--sc-accent)]"
        >
          {stop.locationName || t('manuscript.location.untitled')} ({stop.worldName})
        </button>
      )}
      {badge && <span className="text-[var(--sc-warning-fg)]">{badge}</span>}
      {incoming?.hasGapBefore && (
        <span className="text-[var(--sc-warning-fg)]">· {t('worlds.explorer.gapBadge')}</span>
      )}
      {incoming?.crossesAntimeridian && (
        <span className="text-[var(--sc-text-muted)]">· {t('worlds.explorer.dateLineBadge')}</span>
      )}
    </div>
  );
};

const RouteStopRow: FC<{
  stop: RouteStop;
  incoming: RouteSegment | undefined;
  isSelected: boolean;
  canJump: boolean;
  onSelectPlace: (occurrenceKey: string) => void;
  onJump: (target: OpenSceneTarget) => void;
}> = ({ stop, incoming, isSelected, canJump, onSelectPlace, onJump }) => {
  const { t } = useTranslation();
  const { worldId, locationId } = stop;
  const rowTone = isSelected
    ? 'border-[var(--sc-accent)] bg-[var(--sc-surface-overlay)]'
    : 'border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)]';
  return (
    <li className={`rounded-sc-sm border p-2 text-xs space-y-1 ${rowTone}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--sc-text-primary)]">
          {t('worlds.explorer.sceneNumber', { order: String(stop.order) })} · {stop.title}
        </span>
        {stop.storyTime && (
          <span className="text-[var(--sc-text-muted)]">
            {t('worlds.explorer.storyTime', { time: stop.storyTime })}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RouteStopLocationBadges stop={stop} incoming={incoming} onSelectPlace={onSelectPlace} />
        {worldId && locationId && (
          <Button
            size="sm"
            variant="ghost"
            className="min-h-touch"
            disabled={!canJump}
            onClick={() => onJump({ sectionId: stop.sectionId, worldId, locationId })}
          >
            {t('worlds.locations.openScene')}
          </Button>
        )}
      </div>
    </li>
  );
};

const SceneRoutePanel: FC<{
  stops: readonly RouteStop[];
  segments: readonly RouteSegment[];
  selectedKey: string | null;
  canJump: boolean;
  onSelectPlace: (occurrenceKey: string) => void;
  onJump: (target: OpenSceneTarget) => void;
}> = ({ stops, segments, selectedKey, canJump, onSelectPlace, onJump }) => {
  const { t } = useTranslation();
  const segmentToOrder = useMemo(
    () => new Map(segments.map((seg) => [seg.toStop.order, seg])),
    [segments],
  );
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--sc-text-secondary)]">
        {t('worlds.explorer.routeHeading')}
      </h3>
      {stops.length === 0 ? (
        <p className="text-xs text-[var(--sc-text-muted)]">{t('worlds.explorer.routeEmpty')}</p>
      ) : (
        <ol className="space-y-1.5 max-h-64 overflow-y-auto pe-1">
          {stops.map((stop) => (
            <RouteStopRow
              key={`${stop.order}:${stop.sectionId}`}
              stop={stop}
              incoming={segmentToOrder.get(stop.order)}
              isSelected={Boolean(stop.occurrenceKey && stop.occurrenceKey === selectedKey)}
              canJump={canJump}
              onSelectPlace={onSelectPlace}
              onJump={onJump}
            />
          ))}
        </ol>
      )}
    </div>
  );
};

const PlaceSceneRows: FC<{
  scenes: readonly SceneAtLocation[];
  worldId: string;
  locationId: string;
  canJump: boolean;
  onJump: (target: OpenSceneTarget) => void;
}> = ({ scenes, worldId, locationId, canJump, onJump }) => {
  const { t } = useTranslation();
  return (
    <ul className="space-y-1">
      {scenes.map((scene) => (
        <li
          key={`${scene.order}:${scene.id}`}
          className="flex items-center justify-between gap-2 text-xs"
        >
          <span className="truncate text-[var(--sc-text-primary)]">
            {t('worlds.explorer.sceneNumber', { order: String(scene.order) })} · {scene.title}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="min-h-touch"
            disabled={!canJump}
            onClick={() => onJump({ sectionId: scene.id, worldId, locationId })}
          >
            {t('worlds.locations.openScene')}
          </Button>
        </li>
      ))}
    </ul>
  );
};

const PlaceScenesSection: FC<{
  place: AtlasPlace;
  canJump: boolean;
  onJump: (target: OpenSceneTarget) => void;
}> = ({ place, canJump, onJump }) => {
  const { t } = useTranslation();
  const hasDefinite = place.definiteScenes.length > 0;
  const hasAmbiguous = place.ambiguousScenes.length > 0;
  return (
    <div className="space-y-1.5 border-t border-[var(--sc-border-subtle)] pt-2">
      <p className="text-xs font-semibold text-[var(--sc-text-secondary)]">
        {t('worlds.locations.scenesHeading')}
      </p>
      {!hasDefinite && !hasAmbiguous && (
        <p className="text-xs text-[var(--sc-text-muted)]">{t('worlds.locations.scenesEmpty')}</p>
      )}
      {hasDefinite && (
        <PlaceSceneRows
          scenes={place.definiteScenes}
          worldId={place.worldId}
          locationId={place.location.id}
          canJump={canJump}
          onJump={onJump}
        />
      )}
      {hasAmbiguous && (
        <div className="space-y-1.5">
          <p role="note" className="text-xs text-[var(--sc-warning-fg)]">
            {t('manuscript.location.ambiguous')}
          </p>
          <PlaceSceneRows
            scenes={place.ambiguousScenes}
            worldId={place.worldId}
            locationId={place.location.id}
            canJump={canJump}
            onJump={onJump}
          />
        </div>
      )}
    </div>
  );
};

const ClusterMemberPicker: FC<{
  places: readonly AtlasPlace[];
  primaryKey: string;
  onSelectPlace: (occurrenceKey: string) => void;
}> = ({ places, primaryKey, onSelectPlace }) => {
  const { t } = useTranslation();
  if (places.length <= 1) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {places.map((p) => {
        const isCurrent = p.occurrenceKey === primaryKey;
        return (
          <Button
            key={p.occurrenceKey}
            size="sm"
            variant={isCurrent ? 'primary' : 'secondary'}
            aria-pressed={isCurrent}
            className="min-h-touch"
            onClick={() => onSelectPlace(p.occurrenceKey)}
          >
            {p.location.name || t('manuscript.location.untitled')} ({p.worldName})
          </Button>
        );
      })}
    </div>
  );
};

const PlaceCoordinatesLine: FC<{ place: AtlasPlace }> = ({ place }) => {
  const { t } = useTranslation();
  if (place.point) {
    return (
      <p className="text-xs tabular-nums text-[var(--sc-text-secondary)]">
        {t('worlds.explorer.coordinatesReadout', {
          lat: place.point.lat.toFixed(2),
          lng: place.point.lng.toFixed(2),
        })}
      </p>
    );
  }
  const statusKey =
    place.status === 'invalid' ? 'worlds.explorer.statusInvalid' : 'worlds.explorer.statusUnplaced';
  return <p className="text-xs text-[var(--sc-warning-fg)]">{t(statusKey)}</p>;
};

const PlaceTimelineSection: FC<{ place: AtlasPlace }> = ({ place }) => {
  const { t } = useTranslation();
  if (place.timelineEvents.length === 0) return null;
  return (
    <div className="space-y-1 border-t border-[var(--sc-border-subtle)] pt-2">
      <p className="text-xs font-semibold text-[var(--sc-text-secondary)]">
        {t('worlds.explorer.timelineHeading')}
      </p>
      <ul className="space-y-1 text-xs text-[var(--sc-text-secondary)]">
        {place.timelineEvents.map((ev) => {
          const prefix = ev.era || ev.date;
          const summary = ev.title || ev.description;
          return (
            <li key={ev.id}>
              <span className="font-medium text-[var(--sc-text-primary)]">
                {prefix ? `${prefix} · ${summary}` : summary}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const SelectedPlaceDetails: FC<{
  places: readonly AtlasPlace[];
  canJump: boolean;
  onSelectPlace: (occurrenceKey: string) => void;
  onJump: (target: OpenSceneTarget) => void;
}> = ({ places, canJump, onSelectPlace, onJump }) => {
  const { t } = useTranslation();
  const primary = places[0];
  if (!primary) {
    return (
      <div className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3 text-xs text-[var(--sc-text-muted)]">
        {t('worlds.explorer.selectPrompt')}
      </div>
    );
  }
  return (
    <div className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3 space-y-3">
      <ClusterMemberPicker
        places={places}
        primaryKey={primary.occurrenceKey}
        onSelectPlace={onSelectPlace}
      />
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[var(--sc-text-primary)]">
          {primary.location.name || t('manuscript.location.untitled')}{' '}
          <span className="text-xs font-normal text-[var(--sc-text-muted)]">
            · {primary.worldName}
          </span>
        </h3>
        <PlaceCoordinatesLine place={primary} />
        {primary.location.description && (
          <p className="text-xs text-[var(--sc-text-secondary)] whitespace-pre-wrap">
            {primary.location.description}
          </p>
        )}
      </div>
      <PlaceTimelineSection place={primary} />
      <PlaceScenesSection place={primary} canJump={canJump} onJump={onJump} />
    </div>
  );
};

function resolveSelectedPlaces(
  activeClusterIds: readonly string[],
  selectedKey: string | null,
  placesByKey: ReadonlyMap<string, AtlasPlace>,
): readonly AtlasPlace[] {
  if (activeClusterIds.length > 1) {
    const members = activeClusterIds
      .map((key) => placesByKey.get(key))
      .filter((p): p is AtlasPlace => Boolean(p));
    if (members.length > 0) return members;
  }
  const single = selectedKey ? placesByKey.get(selectedKey) : undefined;
  return single ? [single] : [];
}

function useExplorerSession() {
  const worlds = useAppSelector(selectAllWorlds);
  const characters = useAppSelector(selectAllCharacters);
  const manuscript = useAppSelector(
    (state) => state.project?.present?.data?.manuscript ?? EMPTY_MANUSCRIPT,
  );
  const projectIdentity = useAppSelector((state) =>
    getProjectTargetIdentity(state.project?.present),
  );

  const [scopedIdentity, setScopedIdentity] = useState<string | null>(projectIdentity);
  const [filter, setFilter] = useState<AtlasFilter>(DEFAULT_ATLAS_FILTER);
  const [mode, setMode] = useState<ExplorerMode>('list');
  const [viewport, setViewport] = useState<ViewportState>(DEFAULT_VIEWPORT);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [activeClusterIds, setActiveClusterIds] = useState<readonly string[]>([]);

  // QNBS-v3 (#1562): reset ephemeral selection/viewport on project identity change so reused IDs never leak state.
  useEffect(() => {
    if (scopedIdentity === projectIdentity) return;
    setScopedIdentity(projectIdentity);
    setFilter(DEFAULT_ATLAS_FILTER);
    setViewport(DEFAULT_VIEWPORT);
    setSelectedKey(null);
    setActiveClusterIds([]);
  }, [projectIdentity, scopedIdentity]);

  const projection = useMemo(
    () => buildAtlasProjection({ projectIdentity, worlds, manuscript, filter }),
    [projectIdentity, worlds, manuscript, filter],
  );
  const clusters = useMemo(
    () => clusterPlacedLocations(projection.placedPlaces, viewport.zoom),
    [projection.placedPlaces, viewport.zoom],
  );
  const selectedPlaces = useMemo(
    () => resolveSelectedPlaces(activeClusterIds, selectedKey, projection.placesByKey),
    [activeClusterIds, projection.placesByKey, selectedKey],
  );

  return {
    worlds,
    characters,
    filter,
    setFilter,
    mode,
    setMode,
    viewport,
    setViewport,
    selectedKey,
    setSelectedKey,
    setActiveClusterIds,
    projection,
    clusters,
    selectedPlaces,
  };
}

const ExplorerModeBar: FC<{
  mode: ExplorerMode;
  onModeChange: (next: ExplorerMode) => void;
}> = ({ mode, onModeChange }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={mode === 'list' ? 'primary' : 'secondary'}
        aria-pressed={mode === 'list'}
        className="min-h-touch"
        onClick={() => onModeChange('list')}
      >
        {t('worlds.explorer.modeList')}
      </Button>
      <Button
        size="sm"
        variant={mode === 'atlas' ? 'primary' : 'secondary'}
        aria-pressed={mode === 'atlas'}
        className="min-h-touch"
        onClick={() => onModeChange('atlas')}
      >
        {t('worlds.explorer.modeAtlas')}
      </Button>
    </div>
  );
};

const ExplorerLocationsColumn: FC<{
  mode: ExplorerMode;
  projection: ReturnType<typeof buildAtlasProjection>;
  clusters: readonly PlaceCluster[];
  viewport: ViewportState;
  selectedKey: string | null;
  canZoomToSelection: boolean;
  onSelectPlace: (occurrenceKey: string) => void;
  onSelectCluster: (cluster: PlaceCluster) => void;
  onZoomChange: (zoom: number) => void;
  onZoomToSelection: () => void;
  onResetViewport: () => void;
}> = ({
  mode,
  projection,
  clusters,
  viewport,
  selectedKey,
  canZoomToSelection,
  onSelectPlace,
  onSelectCluster,
  onZoomChange,
  onZoomToSelection,
  onResetViewport,
}) => {
  const { t } = useTranslation();
  const totalLocations =
    projection.placedPlaces.length +
    projection.unplacedPlaces.length +
    projection.invalidPlaces.length;

  return (
    <div className="lg:col-span-3 space-y-4">
      {mode === 'atlas' &&
        (projection.placedPlaces.length > 0 ? (
          <FlatAtlasCanvas
            clusters={clusters}
            segments={projection.routeSegments}
            viewport={viewport}
            selectedKey={selectedKey}
            onSelectCluster={onSelectCluster}
            onZoomChange={onZoomChange}
            onZoomToSelection={onZoomToSelection}
            onResetViewport={onResetViewport}
            canZoomToSelection={canZoomToSelection}
          />
        ) : (
          <p className="rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3 text-sm text-[var(--sc-text-secondary)]">
            {t('worlds.explorer.noPlacedLocations')}
          </p>
        ))}
      {totalLocations === 0 ? (
        <p className="text-sm text-[var(--sc-text-muted)]">{t('worlds.explorer.noLocations')}</p>
      ) : (
        <div className="space-y-3">
          <PlaceGroupList
            heading={t('worlds.explorer.placedHeading', {
              count: String(projection.placedPlaces.length),
            })}
            places={projection.placedPlaces}
            selectedKey={selectedKey}
            onSelectPlace={onSelectPlace}
          />
          <PlaceGroupList
            heading={t('worlds.explorer.unplacedHeading', {
              count: String(projection.unplacedPlaces.length),
            })}
            places={projection.unplacedPlaces}
            selectedKey={selectedKey}
            onSelectPlace={onSelectPlace}
          />
          <PlaceGroupList
            heading={t('worlds.explorer.invalidHeading', {
              count: String(projection.invalidPlaces.length),
            })}
            note={t('worlds.explorer.invalidNote')}
            places={projection.invalidPlaces}
            selectedKey={selectedKey}
            onSelectPlace={onSelectPlace}
          />
        </div>
      )}
    </div>
  );
};

export const WorldAtlasExplorerModal: FC<WorldAtlasExplorerModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const { canOpenScene, handleOpenScene, openingSceneId, setIsAtlasOpen } = useWorldViewContext();
  const session = useExplorerSession();
  const primarySelected = session.selectedPlaces[0];
  const canJump = canOpenScene && !openingSceneId;

  const onCloseModal = () => {
    setIsAtlasOpen(false);
    onClose();
  };
  const onSelectPlace = (occurrenceKey: string) => {
    session.setSelectedKey(occurrenceKey);
    session.setActiveClusterIds([occurrenceKey]);
  };
  const onSelectCluster = (cluster: PlaceCluster) => {
    const keys = cluster.places.map((p) => p.occurrenceKey);
    session.setSelectedKey(keys[0] ?? null);
    session.setActiveClusterIds(keys);
  };
  const onJump = (target: OpenSceneTarget) => {
    void handleOpenScene(target).then((jumped) => {
      if (jumped) onClose();
    });
  };
  const onZoomToSelection = () => {
    if (!primarySelected?.point) return;
    session.setViewport({
      zoom: Math.max(4, session.viewport.zoom),
      center: primarySelected.point,
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={onCloseModal} title={t('worlds.explorer.title')} size="xl">
      <div className="space-y-4">
        <p className="text-xs text-[var(--sc-text-secondary)]">{t('worlds.explorer.disclaimer')}</p>
        <ExplorerFilterBar
          worlds={session.worlds}
          characters={session.characters}
          filter={session.filter}
          totalScenes={session.projection.totalManuscriptScenes}
          onFilterChange={session.setFilter}
        />
        <ExplorerModeBar mode={session.mode} onModeChange={session.setMode} />
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <ExplorerLocationsColumn
            mode={session.mode}
            projection={session.projection}
            clusters={session.clusters}
            viewport={session.viewport}
            selectedKey={session.selectedKey}
            canZoomToSelection={Boolean(primarySelected?.point)}
            onSelectPlace={onSelectPlace}
            onSelectCluster={onSelectCluster}
            onZoomChange={(zoom) => session.setViewport((prev) => ({ ...prev, zoom }))}
            onZoomToSelection={onZoomToSelection}
            onResetViewport={() => session.setViewport(DEFAULT_VIEWPORT)}
          />
          <div className="lg:col-span-2 space-y-4">
            <SelectedPlaceDetails
              places={session.selectedPlaces}
              canJump={canJump}
              onSelectPlace={onSelectPlace}
              onJump={onJump}
            />
            <SceneRoutePanel
              stops={session.projection.routeStops}
              segments={session.projection.routeSegments}
              selectedKey={session.selectedKey}
              canJump={canJump}
              onSelectPlace={onSelectPlace}
              onJump={onJump}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
};
