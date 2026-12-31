/**
 * Geometry of the atlas globe (#1562): pure functions, no DOM and no WebGL.
 *
 * Axes of the unit sphere: x points to 90° east, y to the north pole, z to latitude 0, longitude 0.
 * Points are in degrees (`GeoPoint`), angles in radians unless the name ends in `Deg`.
 */
import {
  type AtlasPlace,
  changesWorld,
  type GeoPoint,
  type PlaceCluster,
  type RouteSegment,
} from './atlasRouteModel';

export type Vec3 = readonly [number, number, number];

export interface GlobeView {
  /** The place that faces the viewer. */
  readonly center: GeoPoint;
  readonly zoom: number;
}

export const GLOBE_HOME: GlobeView = { center: { lat: 0, lng: 0 }, zoom: 1 };
/** Radius at zoom 1 as a share of half the view, so the outline and edge markers have room. */
export const GLOBE_RADIUS = 0.9;
export const GLOBE_MIN_ZOOM = 1;
export const GLOBE_MAX_ZOOM = 8;

const DEG = Math.PI / 180;
/** Below this angle two stops are the same point; a line between them would have no direction. */
export const SAME_POINT_RAD = 1e-9;
/** Closer than this to opposite, rounding alone would decide which way round the line goes. */
export const ANTIPODE_MARGIN_RAD = 1e-3;
const ARC_STEP_RAD = 3 * DEG;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Vec3): Vec3 => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function toUnitVector({ lat, lng }: GeoPoint): Vec3 {
  const cosLat = Math.cos(lat * DEG);
  return [cosLat * Math.sin(lng * DEG), Math.sin(lat * DEG), cosLat * Math.cos(lng * DEG)];
}

/** atan2 keeps its precision for tiny and for nearly opposite angles, unlike acos. */
export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));
}

export type GlobeArc =
  | { readonly kind: 'arc'; readonly points: readonly Vec3[] }
  | { readonly kind: 'same-point' }
  | { readonly kind: 'opposite' };

/** The shorter way over the globe. Opposite points have no single shortest way, so none is drawn. */
export function greatCircleArc(from: GeoPoint, to: GeoPoint): GlobeArc {
  const start = toUnitVector(from);
  const end = toUnitVector(to);
  const angle = angleBetween(start, end);
  if (angle < SAME_POINT_RAD) return { kind: 'same-point' };
  if (Math.PI - angle < ANTIPODE_MARGIN_RAD) return { kind: 'opposite' };

  const sideways = unit(cross(cross(start, end), start));
  const steps = Math.max(1, Math.ceil(angle / ARC_STEP_RAD));
  const points: Vec3[] = [start];
  for (let step = 1; step < steps; step += 1) {
    const at = (angle * step) / steps;
    const c = Math.cos(at);
    const s = Math.sin(at);
    points.push([
      start[0] * c + sideways[0] * s,
      start[1] * c + sideways[1] * s,
      start[2] * c + sideways[2] * s,
    ]);
  }
  points.push(end);
  return { kind: 'arc', points };
}

export type RouteLinkKind = 'direct' | 'gap';

export interface GlobeRouteLine {
  readonly id: string;
  readonly kind: RouteLinkKind;
  readonly points: readonly Vec3[];
}

export interface GlobeRoute {
  readonly lines: readonly GlobeRouteLine[];
  /** Links between opposite places: the list names them, the globe draws no invented way. */
  readonly oppositeIds: readonly string[];
  /** Links between two worlds: they share no coordinates, so there is no way to draw. */
  readonly worldChangeIds: readonly string[];
}

export function buildGlobeRoute(segments: readonly RouteSegment[]): GlobeRoute {
  const lines: GlobeRouteLine[] = [];
  const oppositeIds: string[] = [];
  const worldChangeIds: string[] = [];
  for (const segment of segments) {
    const { id, fromStop, toStop, hasGapBefore } = segment;
    if (!fromStop.point || !toStop.point) continue;
    if (changesWorld(segment)) {
      worldChangeIds.push(id);
      continue;
    }
    const arc = greatCircleArc(fromStop.point, toStop.point);
    if (arc.kind === 'opposite') oppositeIds.push(id);
    if (arc.kind === 'arc') {
      lines.push({ id, kind: hasGapBefore ? 'gap' : 'direct', points: arc.points });
    }
  }
  return { lines, oppositeIds, worldChangeIds };
}

/** Position, side of the line, way along the line, and 1 for a line over a gap. */
export const RIBBON_FLOATS = 8;

/** Two triangles per step of every line; the renderer gives them the same width at every zoom. */
export function routeRibbon(lines: readonly GlobeRouteLine[]): Float32Array {
  const data: number[] = [];
  for (const { kind, points } of lines) {
    const gap = kind === 'gap' ? 1 : 0;
    let along = 0;
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      if (!from || !to) continue;
      const side = unit(cross(from, to));
      const next = along + angleBetween(from, to);
      const corner = (point: Vec3, sign: 1 | -1, at: number) =>
        data.push(...point, side[0] * sign, side[1] * sign, side[2] * sign, at, gap);
      corner(from, 1, along);
      corner(from, -1, along);
      corner(to, 1, next);
      corner(to, 1, next);
      corner(from, -1, along);
      corner(to, -1, next);
      along = next;
    }
  }
  return new Float32Array(data);
}

export function wrapLongitude(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  // Adding 0 turns -0 into 0.
  return wrapped + 0;
}

export function turnGlobe(view: GlobeView, eastDeg: number, northDeg: number): GlobeView {
  return {
    ...view,
    center: {
      lat: clamp(view.center.lat + northDeg, -90, 90),
      lng: wrapLongitude(view.center.lng + eastDeg),
    },
  };
}

export function zoomGlobe(view: GlobeView, factor: number): GlobeView {
  return { ...view, zoom: clamp(view.zoom * factor, GLOBE_MIN_ZOOM, GLOBE_MAX_ZOOM) };
}

/** The view on the way from one view to another, the shorter way around; `progress` runs 0 to 1. */
export function viewBetween(from: GlobeView, to: GlobeView, progress: number): GlobeView {
  if (progress >= 1) return to;
  const eastDeg = wrapLongitude(to.center.lng - from.center.lng) * progress;
  const northDeg = (to.center.lat - from.center.lat) * progress;
  return {
    center: turnGlobe(from, eastDeg, northDeg).center,
    zoom: from.zoom + (to.zoom - from.zoom) * progress,
  };
}

/** Rows of the rotation that brings the center of the view to the front (+z) with north up. */
export function viewRotation({ lat, lng }: GeoPoint): readonly [Vec3, Vec3, Vec3] {
  const cosLat = Math.cos(lat * DEG);
  const sinLat = Math.sin(lat * DEG);
  const cosLng = Math.cos(lng * DEG);
  const sinLng = Math.sin(lng * DEG);
  return [
    [cosLng, 0, -sinLng],
    [-sinLat * sinLng, cosLat, -sinLat * cosLng],
    [cosLat * sinLng, sinLat, cosLat * cosLng],
  ];
}

export interface GlobeScreenPoint {
  /** From -1 (left, bottom) to 1 (right, top) of the globe at zoom 1. */
  readonly x: number;
  readonly y: number;
  /** 1 faces the viewer, 0 is the edge, below 0 is the back. */
  readonly depth: number;
}

export function projectToGlobe(point: GeoPoint, view: GlobeView): GlobeScreenPoint {
  const [right, up, front] = viewRotation(view.center);
  const v = toUnitVector(point);
  return { x: dot(right, v) * view.zoom, y: dot(up, v) * view.zoom, depth: dot(front, v) };
}

export interface GlobeMarker extends PlaceCluster {
  readonly screen: GlobeScreenPoint;
}

/** A place this close to the edge is seen from the side; its marker would cover others. */
const EDGE_DEPTH = 0.05;

/**
 * Markers of the front side only, so a place on the back can never take a click.
 * Places closer than `radius` (same unit as `GlobeScreenPoint`) share one marker, in project order.
 */
export function buildGlobeMarkers(
  places: readonly AtlasPlace[],
  view: GlobeView,
  radius: number,
): readonly GlobeMarker[] {
  const groups: { center: GeoPoint; screen: GlobeScreenPoint; places: AtlasPlace[] }[] = [];
  for (const place of places) {
    if (!place.point) continue;
    const screen = projectToGlobe(place.point, view);
    if (screen.depth < EDGE_DEPTH) continue;
    if (Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1) continue;
    const near = groups.find(
      (group) => Math.hypot(group.screen.x - screen.x, group.screen.y - screen.y) <= radius,
    );
    if (near) near.places.push(place);
    else groups.push({ center: place.point, screen, places: [place] });
  }
  return groups.map(({ center, screen, places: members }) => ({
    id: members.map((place) => place.occurrenceKey).join('|'),
    center,
    screen,
    places: members,
    sceneCount: new Set(
      members.flatMap((place) =>
        [...place.definiteScenes, ...place.ambiguousScenes].map((scene) => scene.id),
      ),
    ).size,
  }));
}
