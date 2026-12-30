import { describe, expect, it } from 'vitest';
import {
  buildAtlasProjection,
  DEFAULT_ATLAS_FILTER,
} from '../../features/worldAtlas/atlasRouteModel';
import { buildWorldMap, listMapWorlds } from '../../features/worldAtlas/worldMap';
import type { StorySection, World } from '../../types';

const world = (id: string, places: Record<string, [lat: number, lng: number]>): World => ({
  id,
  name: `World ${id}`,
  description: '',
  geography: '',
  magicSystem: '',
  culture: '',
  notes: '',
  timeline: [],
  locations: Object.entries(places).map(([name, [lat, lng]]) => ({
    id: name,
    name,
    description: '',
    type: 'city',
    coordinates: { lat, lng },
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

  it('falls back to a world with places, and to nothing when no place has a position', () => {
    expect(buildWorldMap(projection, 'deleted')?.worldId).toBe('a');
    expect(buildWorldMap({ ...projection, placedPlaces: [] }, 'a')).toBeNull();
  });
});
