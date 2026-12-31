import { describe, expect, it } from 'vitest';
import type {
  AtlasPlace,
  GeoPoint,
  RouteSegment,
  RouteStop,
} from '../../features/worldAtlas/atlasRouteModel';
import {
  ANTIPODE_MARGIN_RAD,
  angleBetween,
  buildGlobeMarkers,
  buildGlobeRoute,
  GLOBE_HOME,
  GLOBE_MAX_ZOOM,
  greatCircleArc,
  projectToGlobe,
  RIBBON_FLOATS,
  routeRibbon,
  toUnitVector,
  turnGlobe,
  type Vec3,
  viewBetween,
  wrapLongitude,
  zoomGlobe,
} from '../../features/worldAtlas/globeGeometry';

const DEG = Math.PI / 180;
const at = (lat: number, lng: number): GeoPoint => ({ lat, lng });

function arcPoints(from: GeoPoint, to: GeoPoint): readonly Vec3[] {
  const arc = greatCircleArc(from, to);
  if (arc.kind !== 'arc') throw new Error(`expected an arc, got ${arc.kind}`);
  return arc.points;
}
const lengthOf = (points: readonly Vec3[]): number =>
  points.slice(1).reduce((sum, point, i) => sum + angleBetween(points[i] ?? point, point), 0);
const expectClose = (actual: Vec3 | undefined, expected: Vec3) =>
  expected.forEach((value, i) => {
    expect(actual?.[i]).toBeCloseTo(value, 10);
  });

function stop(order: number, point: GeoPoint | null, worldId = 'w1'): RouteStop {
  return {
    sectionId: `s${order}`,
    title: '',
    order,
    storyTime: null,
    status: point ? 'placed' : 'unplaced',
    locationId: `l${order}`,
    occurrenceKey: `k${order}`,
    worldId,
    worldName: worldId,
    locationName: '',
    point,
    candidateCount: 1,
  };
}
const link = (fromStop: RouteStop, toStop: RouteStop, hasGapBefore = false): RouteSegment => ({
  id: `${fromStop.order}->${toStop.order}`,
  fromStop,
  toStop,
  hasGapBefore,
  passesOtherWorld: false,
  crossesAntimeridian: false,
  parts: [],
});
const place = (key: string, point: GeoPoint, scenes: string[] = []): AtlasPlace => ({
  occurrenceKey: key,
  worldId: 'w1',
  worldName: 'w1',
  location: { id: key, name: key, description: '', type: 'city' },
  status: 'placed',
  point,
  timelineEvents: [],
  definiteScenes: scenes.map((id, i) => ({ id, title: id, order: i + 1 })),
  ambiguousScenes: [],
});

describe('axes of the globe', () => {
  it('puts 0/0 in front, 90 east to the right and the pole on top', () => {
    expectClose(toUnitVector(at(0, 0)), [0, 0, 1]);
    expectClose(toUnitVector(at(0, 90)), [1, 0, 0]);
    expectClose(toUnitVector(at(90, 0)), [0, 1, 0]);
  });

  it('treats a pole as one point, whatever its longitude', () => {
    expect(greatCircleArc(at(90, 10), at(90, -170)).kind).toBe('same-point');
    expect(greatCircleArc(at(-90, 0), at(-90, 55)).kind).toBe('same-point');
  });
});

describe('greatCircleArc', () => {
  it('goes the short way over the date line', () => {
    const points = arcPoints(at(0, 179.8), at(0, -179.8));
    expect(lengthOf(points) / DEG).toBeCloseTo(0.4, 6);
    expectClose(points[0], toUnitVector(at(0, 179.8)));
    expectClose(points.at(-1), toUnitVector(at(0, -179.8)));
  });

  it('stays on the globe and is as long as the angle between its ends', () => {
    const [from, to] = [at(52.52, 13.405), at(-33.87, 151.21)];
    const points = arcPoints(from, to);
    for (const point of points) expect(Math.hypot(...point)).toBeCloseTo(1, 10);
    expect(lengthOf(points)).toBeCloseTo(angleBetween(toUnitVector(from), toUnitVector(to)), 8);
  });

  it('draws nothing between identical points', () => {
    expect(greatCircleArc(at(12, 34), at(12, 34)).kind).toBe('same-point');
    expect(greatCircleArc(at(0, 180), at(0, -180)).kind).toBe('same-point');
  });

  it('draws no invented way between opposite points', () => {
    expect(greatCircleArc(at(0, 0), at(0, 180)).kind).toBe('opposite');
    expect(greatCircleArc(at(90, 0), at(-90, 0)).kind).toBe('opposite');
    expect(greatCircleArc(at(40, 20), at(-40, -160)).kind).toBe('opposite');
  });

  it('is stable on both sides of the limit for opposite points', () => {
    const margin = ANTIPODE_MARGIN_RAD / DEG;
    expect(greatCircleArc(at(0, 0), at(0, 180 - margin * 0.9)).kind).toBe('opposite');
    for (const point of arcPoints(at(0, 0), at(0, 180 - margin * 1.1))) {
      expect(point.every(Number.isFinite)).toBe(true);
      expect(Math.hypot(...point)).toBeCloseTo(1, 10);
    }
  });

  it('gives finite points for very close places', () => {
    const points = arcPoints(at(10, 10), at(10.000001, 10));
    expect(points.flat().every(Number.isFinite)).toBe(true);
  });
});

describe('buildGlobeRoute', () => {
  it('keeps the gap between two stops visible', () => {
    const a = stop(1, at(0, 0));
    const b = stop(2, at(10, 10));
    const c = stop(4, at(20, 0));
    const { lines } = buildGlobeRoute([link(a, b), link(b, c, true)]);
    expect(lines.map((line) => line.kind)).toEqual(['direct', 'gap']);
  });

  it('draws no line between two worlds or between opposite places', () => {
    const route = buildGlobeRoute([
      link(stop(1, at(0, 0), 'w1'), stop(2, at(10, 10), 'w2')),
      link(stop(3, at(0, 0)), stop(4, at(0, 180))),
      { ...link(stop(5, at(0, 0)), stop(7, at(5, 5))), passesOtherWorld: true },
    ]);
    expect(route).toEqual({ lines: [], worldChangeIds: ['1->2', '5->7'], oppositeIds: ['3->4'] });
  });

  it('draws nothing when two scenes share a place or a scene has none', () => {
    const last = stop(2, at(5, 5));
    const route = buildGlobeRoute([link(stop(1, at(5, 5)), last), link(last, stop(3, null))]);
    expect(route).toEqual({ lines: [], worldChangeIds: [], oppositeIds: [] });
  });
});

describe('view of the globe', () => {
  it('turns any place to the middle with north up', () => {
    for (const center of [at(0, 0), at(52, 13), at(-40, -175), at(90, 30)]) {
      const middle = projectToGlobe(center, { center, zoom: 1 });
      expect(middle.x).toBeCloseTo(0, 10);
      expect(middle.y).toBeCloseTo(0, 10);
      expect(middle.depth).toBeCloseTo(1, 10);
    }
    expect(projectToGlobe(at(60, 13), { center: at(52, 13), zoom: 1 }).y).toBeGreaterThan(0);
    expect(projectToGlobe(at(52, 20), { center: at(52, 13), zoom: 1 }).x).toBeGreaterThan(0);
  });

  it('turns over the date line, stops at the poles and limits the zoom', () => {
    expect(turnGlobe({ center: at(0, 170), zoom: 1 }, 20, 0).center.lng).toBe(-170);
    expect(turnGlobe({ center: at(80, 0), zoom: 1 }, 0, 30).center.lat).toBe(90);
    expect(wrapLongitude(540)).toBe(-180);
    expect(zoomGlobe(GLOBE_HOME, 100).zoom).toBe(GLOBE_MAX_ZOOM);
    expect(zoomGlobe(GLOBE_HOME, 0.1).zoom).toBe(1);
  });
});

describe('buildGlobeMarkers', () => {
  it('leaves out places on the back and at the edge', () => {
    const markers = buildGlobeMarkers(
      [
        place('front', at(0, 0)),
        place('edge', at(0, 90)),
        place('back', at(0, 180)),
        { ...place('unplaced', at(0, 0)), point: null },
      ],
      GLOBE_HOME,
      0.1,
    );
    expect(markers.map((marker) => marker.id)).toEqual(['front']);
  });

  it('never groups a place on the back with one in front of it', () => {
    const markers = buildGlobeMarkers(
      [place('back', at(0, 179)), place('front', at(0, 1))],
      GLOBE_HOME,
      0.5,
    );
    expect(markers.flatMap((marker) => marker.places.map((p) => p.occurrenceKey))).toEqual([
      'front',
    ]);
  });

  it('groups close places and takes them apart when zoomed in', () => {
    const places = [place('a', at(0, 0), ['s1', 's2']), place('b', at(0, 4), ['s2'])];
    const far = buildGlobeMarkers(places, GLOBE_HOME, 0.1);
    expect(far).toHaveLength(1);
    expect(far[0]?.sceneCount).toBe(2);
    expect(buildGlobeMarkers(places, { ...GLOBE_HOME, zoom: 4 }, 0.1)).toHaveLength(2);
  });
});

describe('drawing data and turning (#1562)', () => {
  it('gives every step of a line two triangles, and marks a line over a gap', () => {
    const { lines } = buildGlobeRoute([
      link(stop(1, at(0, 0)), stop(2, at(0, 2))),
      link(stop(2, at(0, 2)), stop(3, at(0, 4)), true),
    ]);
    const data = routeRibbon(lines);
    expect(data).toHaveLength(2 * 6 * RIBBON_FLOATS);
    const vertex = (index: number) => data.slice(index * RIBBON_FLOATS).slice(0, RIBBON_FLOATS);
    // Along the equator the sides of the line are north and south.
    expect(Math.abs(vertex(0)[4] ?? 0)).toBeCloseTo(1, 6);
    expect(vertex(0)[4]).toBeCloseTo(-(vertex(1)[4] ?? 0), 6);
    expect(vertex(2)[6]).toBeCloseTo(2 * DEG, 6);
    expect([vertex(0)[7], vertex(6)[7]]).toEqual([0, 1]);
    expect(routeRibbon([])).toHaveLength(0);
  });

  it('turns the shorter way across the seam and ends exactly at the target', () => {
    const from = { center: at(0, 170), zoom: 1 };
    const to = { center: at(20, -170), zoom: 3 };
    expect(viewBetween(from, to, 0.5)).toEqual({ center: at(10, -180), zoom: 2 });
    expect(viewBetween(from, to, 1)).toBe(to);
  });
});
