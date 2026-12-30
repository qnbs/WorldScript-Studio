/**
 * What a map can show at once (#1562): the places of one world. Two worlds share no coordinates, so
 * a map must not put them next to each other or draw a line between them.
 */
import {
  type AtlasPlace,
  type AtlasProjection,
  changesWorld,
  type RouteSegment,
  touchesWorld,
} from './atlasRouteModel';

export interface WorldMap {
  readonly worldId: string;
  readonly worldName: string;
  readonly places: readonly AtlasPlace[];
  readonly segments: readonly RouteSegment[];
  /** Steps of the route that leave or enter this world; they have no line. */
  readonly worldChanges: number;
}

export interface MapWorldOption {
  readonly id: string;
  readonly name: string;
}

/** Leaving the world and coming back are two steps, also when nothing between has a position. */
const countWorldChanges = (segment: RouteSegment): number => {
  if (!changesWorld(segment)) return 0;
  return segment.fromStop.worldId === segment.toStop.worldId ? 2 : 1;
};

export function listMapWorlds(projection: AtlasProjection): readonly MapWorldOption[] {
  const names = new Map(projection.placedPlaces.map((place) => [place.worldId, place.worldName]));
  return [...names].map(([id, name]) => ({ id, name }));
}

/** The wanted world, or the first one with a placed place; null when no place has a position. */
export function buildWorldMap(
  projection: AtlasProjection,
  wantedWorldId: string | null,
): WorldMap | null {
  const options = listMapWorlds(projection);
  const world = options.find((option) => option.id === wantedWorldId) ?? options[0];
  if (!world) return null;
  const touching = projection.routeSegments.filter((segment) => touchesWorld(segment, world.id));
  return {
    worldId: world.id,
    worldName: world.name,
    places: projection.placedPlaces.filter((place) => place.worldId === world.id),
    segments: touching.filter((segment) => !changesWorld(segment)),
    worldChanges: touching.reduce((sum, segment) => sum + countWorldChanges(segment), 0),
  };
}
