import { describe, expect, it } from 'vitest';
import {
  type AtlasFilter,
  buildAtlasProjection,
  DEFAULT_ATLAS_FILTER,
} from '../../features/worldAtlas/atlasRouteModel';
import { buildWorldMap, listMapWorlds } from '../../features/worldAtlas/worldMap';
import type { StorySection, World } from '../../types';

const world = (id: string, places: Record<string, [lat: number, lng: number] | null>): World => ({
  id,
  name: `World ${id}`,
  description: '',
  geography: '',
  magicSystem: '',
  culture: '',
  notes: '',
  timeline: [],
  locations: Object.entries(places).map(([name, position]) => ({
    id: name,
    name,
    description: '',
    type: 'city',
    ...(position && { coordinates: { lat: position[0], lng: position[1] } }),
  })),
});
const scene = (sceneLocationId: string, index: number): StorySection => ({
  id: `s${index}`,
  title: '',
  content: '',
  sceneLocationId,
});

// Gate lies exactly where Harbor lies, but in another world.
const projection = buildAtlasProjection({
  projectIdentity: 'p',
  worlds: [world('a', { Harbor: [0, 0], Reef: [10, 40] }), world('b', { Gate: [0, 0] })],
  manuscript: ['Harbor', 'Reef', 'Gate', 'Harbor'].map(scene),
  filter: DEFAULT_ATLAS_FILTER,
});

describe('one world per map (#1562)', () => {
  it('never mixes the places and lines of two worlds', () => {
    expect(listMapWorlds(projection)).toEqual([
      { id: 'a', name: 'World a' },
      { id: 'b', name: 'World b' },
    ]);
    const first = buildWorldMap(projection, null);
    expect(first?.places.map((place) => place.location.id)).toEqual(['Harbor', 'Reef']);
    expect(first?.segments.map(({ fromStop, toStop }) => [fromStop.order, toStop.order])).toEqual([
      [1, 2],
    ]);
    expect(first?.worldChanges).toBe(2);
    const second = buildWorldMap(projection, 'b');
    expect([second?.places.length, second?.segments.length]).toEqual([1, 0]);
  });

  describe('with the world filter', () => {
    const WORLDS = [
      world('a', { Harbor: [0, 0], Reef: [10, 40], Shared: [5, 5], Cave: null }),
      world('b', { Gate: [0, 0], Shared: [7, 7], Mist: null, Storm: [120, 0] }),
    ];
    const project = (places: string[], change: Partial<AtlasFilter>) =>
      buildAtlasProjection({
        projectIdentity: 'p',
        worlds: WORLDS,
        // Mara is in every scene but the second.
        manuscript: places.map((place, index) => ({
          ...scene(place, index),
          characterIds: index === 1 ? [] : ['mara'],
        })),
        filter: { ...DEFAULT_ATLAS_FILTER, ...change },
      });
    const mapOfA = (places: string[], worldId: string, change: Partial<AtlasFilter> = {}) =>
      buildWorldMap(project(places, { worldId, ...change }), 'a');
    const linesOf = (map: ReturnType<typeof mapOfA>) =>
      map?.segments.map(({ fromStop, toStop, hasGapBefore }) => [
        fromStop.order,
        toStop.order,
        hasGapBefore,
      ]);

    it.each([
      ['a placed scene', 'Gate'],
      ['a scene without a position', 'Mist'],
      ['a scene with an unusable position', 'Storm'],
    ])('draws no journey through another world: %s', (_name, between) => {
      for (const worldId of ['all', 'a']) {
        const map = mapOfA(['Harbor', between, 'Reef'], worldId);
        expect(linesOf(map)).toEqual([]);
        expect(map?.worldChanges).toBe(2);
      }
    });

    it.each([
      ['no place', ''],
      ['a deleted place', 'gone'],
      ['a place two worlds share', 'Shared'],
      ['a place of this world without a position', 'Cave'],
    ])('keeps the gap for %s', (_name, between) => {
      for (const worldId of ['all', 'a']) {
        const map = mapOfA(['Harbor', between, 'Reef'], worldId);
        expect(linesOf(map)).toEqual([[1, 3, true]]);
        expect(map?.worldChanges).toBe(0);
      }
    });

    it('counts the visit to a world also on its own map, when the visited place has no position', () => {
      for (const worldId of ['all', 'b']) {
        const map = buildWorldMap(project(['Harbor', 'Mist', 'Reef'], { worldId }), 'b');
        expect(map?.worldId).toBe('b');
        expect(linesOf(map)).toEqual([]);
        expect(map?.worldChanges).toBe(2);
      }
    });

    it('follows one character past a scene without them, because that is their own journey', () => {
      const map = mapOfA(['Harbor', 'Gate', 'Reef'], 'a', { characterId: 'mara' });
      expect(linesOf(map)).toEqual([[1, 3, false]]);
      expect(map?.worldChanges).toBe(0);
    });

    it('counts only the steps inside the chosen range of scenes', () => {
      const map = mapOfA(['Harbor', 'Gate', 'Reef'], 'a', { minOrder: 2 });
      expect(linesOf(map)).toEqual([]);
      expect(map?.worldChanges).toBe(1);
    });
  });

  it('falls back to a world with places, and to nothing when no place has a position', () => {
    expect(buildWorldMap(projection, 'deleted')?.worldId).toBe('a');
    expect(buildWorldMap({ ...projection, placedPlaces: [] }, 'a')).toBeNull();
  });
});
