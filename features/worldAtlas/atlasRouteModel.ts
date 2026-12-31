/**
 * Pure fictional atlas & scene-route projection (#1562).
 * Reuses #1560 location resolution without inventing coordinates, rewriting legacy values,
 * assuming Earth geography, or inferring travel speed / story chronology.
 */
import type { StorySection, World, WorldLocation, WorldTimelineEvent } from '../../types';
import {
  buildLocationOccurrenceKey,
  buildLocationScenesIndex,
  buildSceneLocationIndex,
  type ResolvedWorldLocation,
  resolveSceneLocation,
  type SceneAtLocation,
  type SceneLocationResolution,
} from '../project/sceneLocationResolver';

export type CoordinateStatus = 'placed' | 'unplaced' | 'invalid';
export type RouteStopStatus =
  | 'placed'
  | 'unplaced'
  | 'invalid'
  | 'missing'
  | 'ambiguous'
  | 'unassigned';

export interface GeoPoint {
  readonly lat: number;
  readonly lng: number;
}

export interface AtlasPlace {
  readonly occurrenceKey: string;
  readonly worldId: string;
  readonly worldName: string;
  readonly location: WorldLocation;
  readonly status: CoordinateStatus;
  readonly point: GeoPoint | null;
  readonly timelineEvents: readonly WorldTimelineEvent[];
  readonly definiteScenes: readonly SceneAtLocation[];
  readonly ambiguousScenes: readonly SceneAtLocation[];
}

export interface RouteStop {
  readonly sectionId: string;
  readonly title: string;
  readonly order: number;
  readonly storyTime: string | null;
  readonly status: RouteStopStatus;
  readonly locationId: string | null;
  readonly occurrenceKey: string | null;
  readonly worldId: string | null;
  readonly worldName: string | null;
  readonly locationName: string | null;
  readonly point: GeoPoint | null;
  readonly candidateCount: number;
}

export interface PlanarSegment {
  readonly from: GeoPoint;
  readonly to: GeoPoint;
}

export interface RouteSegment {
  readonly id: string;
  readonly fromStop: RouteStop;
  readonly toStop: RouteStop;
  readonly hasGapBefore: boolean;
  /** A scene in another world lies between the two stops, although it has no position itself. */
  readonly passesOtherWorld: boolean;
  readonly crossesAntimeridian: boolean;
  readonly parts: readonly PlanarSegment[];
}

export interface PlaceCluster {
  readonly id: string;
  readonly center: GeoPoint;
  readonly places: readonly AtlasPlace[];
  readonly sceneCount: number;
}

export interface AtlasFilter {
  readonly worldId: string;
  readonly characterId: string;
  readonly minOrder: number | null;
  readonly maxOrder: number | null;
}

export interface AtlasProjectionInput {
  readonly projectIdentity: string | null;
  readonly worlds: readonly World[];
  readonly manuscript: readonly StorySection[];
  readonly filter: AtlasFilter;
}

export interface AtlasProjection {
  readonly projectIdentity: string | null;
  readonly placedPlaces: readonly AtlasPlace[];
  readonly unplacedPlaces: readonly AtlasPlace[];
  readonly invalidPlaces: readonly AtlasPlace[];
  readonly placesByKey: ReadonlyMap<string, AtlasPlace>;
  readonly routeStops: readonly RouteStop[];
  readonly routeSegments: readonly RouteSegment[];
  /** Steps of the route that leave or enter a world, by its id. */
  readonly worldChanges: ReadonlyMap<string, number>;
  readonly totalManuscriptScenes: number;
}

export interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
}

export const DEFAULT_ATLAS_FILTER: AtlasFilter = {
  worldId: 'all',
  characterId: 'all',
  minOrder: null,
  maxOrder: null,
};

function isFiniteInRange(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function classifyLocationCoordinates(coordinates: WorldLocation['coordinates']): {
  readonly status: CoordinateStatus;
  readonly point: GeoPoint | null;
} {
  if (coordinates === undefined) {
    return { status: 'unplaced', point: null };
  }
  const { lat, lng } = coordinates;
  if (!isFiniteInRange(lat, -90, 90) || !isFiniteInRange(lng, -180, 180)) {
    return { status: 'invalid', point: null };
  }
  return { status: 'placed', point: { lat, lng } };
}

const EDGE_ZONE_PCT = 15;

/** Near an edge of a flat map the marker slides inward, so that its name is not cut off. */
export function edgeAnchorPct(positionPct: number): number {
  const toEdge = Math.min(positionPct, 100 - positionPct);
  if (toEdge < 0 || toEdge >= EDGE_ZONE_PCT) return 50;
  const share = (toEdge / EDGE_ZONE_PCT) * 50;
  return positionPct < 50 ? share : 100 - share;
}

export function projectEquirectangular(
  point: GeoPoint,
  width: number,
  height: number,
): ProjectedPoint {
  const x = ((point.lng + 180) / 360) * width;
  const y = ((90 - point.lat) / 180) * height;
  return { x, y };
}

export interface PlanarLineGeometry {
  readonly lengthPct: number;
  readonly angleDeg: number;
}

// QNBS-v3 (#1562): convert y% into width-percent units using aspectRatio so CSS width% and rotate() hit exact pins on non-square canvases.
export function computePlanarLineGeometry(
  start: ProjectedPoint,
  end: ProjectedPoint,
  aspectRatio: number,
): PlanarLineGeometry | null {
  const dxW = end.x - start.x;
  const dyW = (end.y - start.y) / aspectRatio;
  const lengthPct = Math.hypot(dxW, dyW);
  if (lengthPct < 0.05) return null;
  const angleDeg = (Math.atan2(dyW, dxW) * 180) / Math.PI;
  return { lengthPct, angleDeg };
}

export function splitAntimeridianSegment(
  from: GeoPoint,
  to: GeoPoint,
): { readonly crossesAntimeridian: boolean; readonly parts: readonly PlanarSegment[] } {
  const rawDelta = to.lng - from.lng;
  if (Math.abs(rawDelta) <= 180) {
    return { crossesAntimeridian: false, parts: [{ from, to }] };
  }
  const goingWest = rawDelta > 180;
  const shortDelta = goingWest ? rawDelta - 360 : rawDelta + 360;
  const edgeFrom = goingWest ? -180 : 180;
  const edgeTo = goingWest ? 180 : -180;
  const crossLat =
    Math.abs(shortDelta) < 1e-9
      ? (from.lat + to.lat) / 2
      : from.lat + (to.lat - from.lat) * ((edgeFrom - from.lng) / shortDelta);
  return {
    crossesAntimeridian: true,
    parts: [
      { from, to: { lat: crossLat, lng: edgeFrom } },
      { from: { lat: crossLat, lng: edgeTo }, to },
    ],
  };
}

// QNBS-v3 (#1562): flat 2D atlas pins do not wrap across +-180, so planar clustering keeps opposite-edge markers distinct.
function planarDistanceDeg(a: GeoPoint, b: GeoPoint): number {
  return Math.hypot(a.lat - b.lat, a.lng - b.lng);
}

function countClusterScenes(places: readonly AtlasPlace[]): number {
  const seen = new Set<string>();
  for (const place of places) {
    for (const s of place.definiteScenes) seen.add(s.id);
    for (const s of place.ambiguousScenes) seen.add(s.id);
  }
  return seen.size;
}

export function clusterPlacedLocations(
  placedPlaces: readonly AtlasPlace[],
  zoom: number,
  baseRadiusDeg = 8,
): readonly PlaceCluster[] {
  const threshold = baseRadiusDeg / Math.max(1, zoom);
  const groups: Array<{ center: GeoPoint; places: AtlasPlace[] }> = [];

  for (const place of placedPlaces) {
    const point = place.point;
    if (!point) continue;
    const match = groups.find((group) => planarDistanceDeg(group.center, point) <= threshold);
    if (match) {
      match.places.push(place);
    } else {
      groups.push({ center: point, places: [place] });
    }
  }

  return groups.map((group) => ({
    id: group.places.map((p) => p.occurrenceKey).join('|'),
    center: group.center,
    places: group.places,
    sceneCount: countClusterScenes(group.places),
  }));
}

function matchesCharacterFilter(section: StorySection, characterId: string): boolean {
  if (characterId === 'all') return true;
  if (section.povCharacterId === characterId) return true;
  return section.characterIds?.includes(characterId) ?? false;
}

function matchesOrderFilter(order: number, filter: AtlasFilter): boolean {
  if (filter.minOrder !== null && order < filter.minOrder) return false;
  if (filter.maxOrder !== null && order > filter.maxOrder) return false;
  return true;
}

function matchesWorldFilterForStop(
  section: StorySection,
  resolution: SceneLocationResolution,
  worldId: string,
): boolean {
  if (worldId === 'all') return true;
  if (resolution.status === 'unique') return resolution.match.world.id === worldId;
  if (resolution.status === 'ambiguous') {
    return resolution.matches.some((m) => m.world.id === worldId);
  }
  return section.worldIds?.includes(worldId) ?? false;
}

function buildUniqueStop(
  section: StorySection,
  order: number,
  storyTime: string | null,
  match: ResolvedWorldLocation,
): RouteStop {
  const { status, point } = classifyLocationCoordinates(match.location.coordinates);
  return {
    sectionId: section.id,
    title: section.title,
    order,
    storyTime,
    status,
    locationId: match.location.id,
    occurrenceKey: match.occurrenceKey,
    worldId: match.world.id,
    worldName: match.world.name,
    locationName: match.location.name,
    point,
    candidateCount: 1,
  };
}

function buildRouteStop(
  section: StorySection,
  order: number,
  resolution: SceneLocationResolution,
): RouteStop {
  const storyTime = section.sceneStart?.trim() ? section.sceneStart.trim() : null;
  if (resolution.status === 'unique') {
    return buildUniqueStop(section, order, storyTime, resolution.match);
  }
  const locationId = resolution.status === 'unassigned' ? null : resolution.locationId;
  const candidateCount = resolution.status === 'ambiguous' ? resolution.matches.length : 0;
  return {
    sectionId: section.id,
    title: section.title,
    order,
    storyTime,
    status: resolution.status,
    locationId,
    occurrenceKey: null,
    worldId: null,
    worldName: null,
    locationName: null,
    point: null,
    candidateCount,
  };
}

const isInAnotherWorld = (stop: RouteStop, previous: RouteStop | null): boolean =>
  stop.worldId !== null && stop.worldId !== previous?.worldId;

function buildRouteSegments(stops: readonly RouteStop[]): readonly RouteSegment[] {
  const segments: RouteSegment[] = [];
  let prevPlaced: RouteStop | null = null;
  let sawGapSincePrev = false;
  let sawOtherWorld = false;

  for (const stop of stops) {
    if (stop.status !== 'placed' || !stop.point) {
      sawGapSincePrev = true;
      sawOtherWorld ||= isInAnotherWorld(stop, prevPlaced);
      continue;
    }
    if (prevPlaced?.point) {
      const split = splitAntimeridianSegment(prevPlaced.point, stop.point);
      segments.push({
        id: `${prevPlaced.order}:${prevPlaced.sectionId}->${stop.order}:${stop.sectionId}`,
        fromStop: prevPlaced,
        toStop: stop,
        hasGapBefore: sawGapSincePrev,
        passesOtherWorld: sawOtherWorld,
        crossesAntimeridian: split.crossesAntimeridian,
        parts: split.parts,
      });
    }
    prevPlaced = stop;
    sawGapSincePrev = false;
    sawOtherWorld = false;
  }

  return segments;
}

/** Every known world on the way counts, also when none of its visited places has a position. */
function countWorldChanges(route: readonly RouteStop[]): ReadonlyMap<string, number> {
  const visited = route.flatMap(({ worldId }) => (worldId === null ? [] : [worldId]));
  const changes = new Map<string, number>();
  visited.forEach((to, index) => {
    const from = visited[index - 1] ?? to;
    if (from === to) return;
    for (const worldId of [from, to]) changes.set(worldId, (changes.get(worldId) ?? 0) + 1);
  });
  return changes;
}

function filterScenesByOrders(
  scenes: readonly SceneAtLocation[],
  allowedOrders: ReadonlySet<number>,
): readonly SceneAtLocation[] {
  return scenes.filter((scene) => allowedOrders.has(scene.order));
}

type OccurrenceScenesMap = ReadonlyMap<
  string,
  {
    readonly definite: readonly SceneAtLocation[];
    readonly ambiguous: readonly SceneAtLocation[];
  }
>;

interface PlaceCollectionContext {
  readonly scenesByOccurrence: OccurrenceScenesMap;
  readonly allowedOrders: ReadonlySet<number>;
}

function buildAtlasPlace(
  world: World,
  location: WorldLocation,
  idx: number,
  ctx: PlaceCollectionContext,
): AtlasPlace {
  const occurrenceKey = buildLocationOccurrenceKey(world.id, location.id, idx);
  const { status, point } = classifyLocationCoordinates(location.coordinates);
  const rawMatches = ctx.scenesByOccurrence.get(occurrenceKey);
  const timeline = world.timeline ?? [];
  const timelineEvents =
    location.id.trim().length > 0 ? timeline.filter((ev) => ev.locationId === location.id) : [];
  return {
    occurrenceKey,
    worldId: world.id,
    worldName: world.name,
    location,
    status,
    point,
    // QNBS-v3 (#1562): include only timeline facts explicitly linked to this location by the project.
    timelineEvents,
    definiteScenes: rawMatches ? filterScenesByOrders(rawMatches.definite, ctx.allowedOrders) : [],
    ambiguousScenes: rawMatches
      ? filterScenesByOrders(rawMatches.ambiguous, ctx.allowedOrders)
      : [],
  };
}

function collectPlacesForWorld(world: World, ctx: PlaceCollectionContext): readonly AtlasPlace[] {
  const places: AtlasPlace[] = [];
  const locations = world.locations ?? [];
  for (let idx = 0; idx < locations.length; idx += 1) {
    const location = locations[idx];
    if (location) places.push(buildAtlasPlace(world, location, idx, ctx));
  }
  return places;
}

function collectWorldPlaces(
  worlds: readonly World[],
  worldFilter: string,
  ctx: PlaceCollectionContext,
): readonly AtlasPlace[] {
  const matching =
    worldFilter === 'all' ? worlds : worlds.filter((world) => world.id === worldFilter);
  return matching.flatMap((world) => collectPlacesForWorld(world, ctx));
}

interface FilteredRoute {
  /** The whole way of the chosen scenes and character through every world. */
  readonly route: readonly RouteStop[];
  /** The part of it in the chosen world. */
  readonly routeStops: readonly RouteStop[];
  readonly allowedOrders: ReadonlySet<number>;
}

// QNBS-v3 (#1562): the world filter only chooses what is shown. Lines are built from the whole route, otherwise leaving a world and coming back would look like one direct journey.
function collectFilteredRouteStops(
  manuscript: readonly StorySection[],
  locationIndex: ReturnType<typeof buildSceneLocationIndex>,
  filter: AtlasFilter,
): FilteredRoute {
  const route: RouteStop[] = [];
  const routeStops: RouteStop[] = [];
  const allowedOrders = new Set<number>();

  for (let idx = 0; idx < manuscript.length; idx += 1) {
    const section = manuscript[idx];
    const order = idx + 1;
    if (!section || !matchesOrderFilter(order, filter)) continue;
    if (!matchesCharacterFilter(section, filter.characterId)) continue;
    const resolution = resolveSceneLocation(locationIndex, section.sceneLocationId);
    const stop = buildRouteStop(section, order, resolution);
    route.push(stop);
    if (!matchesWorldFilterForStop(section, resolution, filter.worldId)) continue;
    allowedOrders.add(order);
    routeStops.push(stop);
  }

  return { route, routeStops, allowedOrders };
}

export const touchesWorld = ({ fromStop, toStop }: RouteSegment, worldId: string): boolean =>
  fromStop.worldId === worldId || toStop.worldId === worldId;

export const changesWorld = ({ fromStop, toStop, passesOtherWorld }: RouteSegment): boolean =>
  passesOtherWorld || fromStop.worldId !== toStop.worldId;

export function buildAtlasProjection(input: AtlasProjectionInput): AtlasProjection {
  const { projectIdentity, worlds, manuscript, filter } = input;
  const locationIndex = buildSceneLocationIndex(worlds, projectIdentity);
  const scenesIndex = buildLocationScenesIndex(manuscript, locationIndex);
  const { route, routeStops, allowedOrders } = collectFilteredRouteStops(
    manuscript,
    locationIndex,
    filter,
  );

  const allPlaces = collectWorldPlaces(worlds, filter.worldId, {
    scenesByOccurrence: scenesIndex.byOccurrenceKey,
    allowedOrders,
  });
  const placedPlaces = allPlaces.filter((p) => p.status === 'placed');
  const unplacedPlaces = allPlaces.filter((p) => p.status === 'unplaced');
  const invalidPlaces = allPlaces.filter((p) => p.status === 'invalid');
  const placesByKey = new Map<string, AtlasPlace>(allPlaces.map((p) => [p.occurrenceKey, p]));
  const routeSegments = buildRouteSegments(route).filter(
    (segment) => filter.worldId === 'all' || touchesWorld(segment, filter.worldId),
  );

  return {
    projectIdentity,
    placedPlaces,
    unplacedPlaces,
    invalidPlaces,
    placesByKey,
    routeStops,
    routeSegments,
    worldChanges: countWorldChanges(route),
    totalManuscriptScenes: manuscript.length,
  };
}
