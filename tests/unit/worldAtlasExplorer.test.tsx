import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { importProjectThunk, projectActions } from '../../features/project/projectSlice';
import {
  buildAtlasProjection,
  classifyLocationCoordinates,
  clusterPlacedLocations,
  computePlanarLineGeometry,
  DEFAULT_ATLAS_FILTER,
  edgeAnchorPct,
  projectEquirectangular,
  splitAntimeridianSegment,
} from '../../features/worldAtlas/atlasRouteModel';
import enManuscript from '../../locales/en/manuscript.json';
import enWorlds from '../../locales/en/worlds.json';
import type { StorySection, World } from '../../types';

const enBundle: Record<string, string> = { ...enManuscript, ...enWorlds };

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const template = enBundle[key] ?? key;
      if (!params) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => params[k] ?? `{{${k}}}`);
    },
    language: 'en',
    dir: 'ltr',
  }),
}));

vi.mock('../../app/persistedStateFlush', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../app/persistedStateFlush')>()),
  flushPersistedState: vi.fn().mockResolvedValue(true),
}));

/** The window is loaded on demand, which takes a while on a busy machine. */
const LAZY = { timeout: 15_000 };

function makeWorld(partial: Partial<World> & { id: string; name: string }): World {
  return {
    description: '',
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [],
    locations: [],
    ...partial,
  };
}

function makeSection(partial: Partial<StorySection> & { id: string; title: string }): StorySection {
  return { content: '', ...partial };
}

function buildEdgeCaseFixture(): { worlds: World[]; manuscript: StorySection[] } {
  const worlds: World[] = [
    makeWorld({
      id: 'w1',
      name: 'Aethel',
      timeline: [
        {
          id: 'ev1',
          era: 'First Age',
          title: 'Founding of Null Isle',
          description: 'Built at 0,0',
          locationId: 'loc-zero',
        },
        { id: 'ev2', era: 'Second Age', title: 'Unlinked Treaty', description: 'Global event' },
      ],
      locations: [
        {
          id: 'loc-zero',
          name: 'Null Isle',
          description: 'Origin reef',
          type: 'village',
          coordinates: { lat: 0, lng: 0 },
        },
        {
          id: 'loc-overlap',
          name: 'Sunken Shrine',
          description: 'Beneath Null Isle',
          type: 'temple',
          coordinates: { lat: 0, lng: 0 },
        },
        {
          id: 'loc-north',
          name: 'North Gate',
          description: 'Polar watch',
          type: 'castle',
          coordinates: { lat: 90, lng: 175 },
        },
        {
          id: 'loc-west',
          name: 'Date Harbor',
          description: 'Across the seam',
          type: 'city',
          coordinates: { lat: 10, lng: -175 },
        },
        { id: 'loc-unplaced', name: 'Dream Spire', description: 'No coordinates', type: 'other' },
        {
          id: 'loc-invalid',
          name: 'Broken Beacon',
          description: 'Bad legacy coords',
          type: 'other',
          coordinates: { lat: 120, lng: Number.NaN },
        },
        {
          id: 'loc-dup',
          name: 'North Gate',
          description: 'Duplicate ID in w1',
          type: 'castle',
          coordinates: { lat: -90, lng: -180 },
        },
      ],
    }),
    makeWorld({
      id: 'w2',
      name: 'Boreal',
      locations: [
        {
          id: 'loc-dup',
          name: 'North Gate',
          description: 'Duplicate ID in w2',
          type: 'castle',
          coordinates: { lat: 45, lng: 180 },
        },
      ],
    }),
  ];
  const manuscript: StorySection[] = [
    makeSection({
      id: 's1',
      title: 'East Edge',
      sceneLocationId: 'loc-north',
      sceneStart: 'Year 1 · Frost',
      povCharacterId: 'c1',
    }),
    makeSection({
      id: 's2',
      title: 'West Edge',
      sceneLocationId: 'loc-west',
      sceneStart: 'Year 1 · Frost',
      characterIds: ['c1'],
    }),
    makeSection({
      id: 's3',
      title: 'Missing Target',
      sceneLocationId: 'loc-deleted',
      characterIds: ['c1'],
    }),
    makeSection({
      id: 's4',
      title: 'Back to Origin',
      sceneLocationId: 'loc-zero',
      sceneStart: 'Flashback: Day -3',
      characterIds: ['c1', 'c2'],
    }),
    makeSection({
      id: 's5',
      title: 'Ambiguous Gate',
      sceneLocationId: 'loc-dup',
      characterIds: ['c2'],
    }),
    makeSection({
      id: 's6',
      title: 'Unplaced Stop',
      sceneLocationId: 'loc-unplaced',
      characterIds: ['c2'],
    }),
  ];
  return { worlds, manuscript };
}

describe('atlasRouteModel coordinates and antimeridian math', () => {
  it('accepts zero, poles, and +-180 while classifying undefined and invalid separately', () => {
    expect(classifyLocationCoordinates({ lat: 0, lng: 0 })).toEqual({
      status: 'placed',
      point: { lat: 0, lng: 0 },
    });
    expect(classifyLocationCoordinates({ lat: 90, lng: -180 }).status).toBe('placed');
    expect(classifyLocationCoordinates({ lat: -90, lng: 180 }).status).toBe('placed');
    expect(classifyLocationCoordinates(undefined)).toEqual({ status: 'unplaced', point: null });
    expect(classifyLocationCoordinates({ lat: 91, lng: 0 }).status).toBe('invalid');
    expect(classifyLocationCoordinates({ lat: 0, lng: Number.POSITIVE_INFINITY }).status).toBe(
      'invalid',
    );
    expect(projectEquirectangular({ lat: 90, lng: -180 }, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(projectEquirectangular({ lat: -90, lng: 180 }, 100, 100)).toEqual({ x: 100, y: 100 });
  });

  it('splits segments crossing +-180 in both directions and handles identical +180/-180 meridian', () => {
    const eastbound = splitAntimeridianSegment({ lat: 0, lng: 170 }, { lat: 20, lng: -170 });
    expect(eastbound.crossesAntimeridian).toBe(true);
    expect(eastbound.parts).toHaveLength(2);
    expect(eastbound.parts[0]?.to).toEqual({ lat: 10, lng: 180 });
    expect(eastbound.parts[1]?.from).toEqual({ lat: 10, lng: -180 });

    const westbound = splitAntimeridianSegment({ lat: 20, lng: -170 }, { lat: 0, lng: 170 });
    expect(westbound.crossesAntimeridian).toBe(true);
    expect(westbound.parts[0]?.to).toEqual({ lat: 10, lng: -180 });
    expect(westbound.parts[1]?.from).toEqual({ lat: 10, lng: 180 });

    const sameMeridian = splitAntimeridianSegment({ lat: 10, lng: 180 }, { lat: 30, lng: -180 });
    expect(sameMeridian.crossesAntimeridian).toBe(true);
    expect(sameMeridian.parts[0]?.to.lat).toBe(20);

    const line = computePlanarLineGeometry({ x: 0, y: 0 }, { x: 25, y: 25 }, 2);
    expect(line).not.toBeNull();
    expect(line?.lengthPct).toBeCloseTo(Math.hypot(25, 12.5), 4);
    expect(line?.angleDeg).toBeCloseTo((Math.atan2(12.5, 25) * 180) / Math.PI, 4);
  });
});

describe('buildAtlasProjection and clustering (#1562)', () => {
  it('classifies coordinate buckets without mutating legacy worlds and attaches only linked timeline facts', () => {
    const { worlds, manuscript } = buildEdgeCaseFixture();
    const snapshot = JSON.stringify(worlds);
    const proj = buildAtlasProjection({
      projectIdentity: 'proj-1',
      worlds,
      manuscript,
      filter: DEFAULT_ATLAS_FILTER,
    });

    expect(proj.placedPlaces).toHaveLength(6);
    expect(proj.unplacedPlaces.map((p) => p.location.id)).toEqual(['loc-unplaced']);
    expect(proj.invalidPlaces.map((p) => p.location.id)).toEqual(['loc-invalid']);
    expect(JSON.stringify(worlds)).toBe(snapshot);

    const nullIsle = proj.placedPlaces.find((p) => p.location.id === 'loc-zero');
    expect(nullIsle?.timelineEvents.map((e) => e.id)).toEqual(['ev1']);
  });

  it('splits date-line route, marks gaps, keeps story time separate, and clusters overlaps', () => {
    const { worlds, manuscript } = buildEdgeCaseFixture();
    const proj = buildAtlasProjection({
      projectIdentity: 'proj-1',
      worlds,
      manuscript,
      filter: DEFAULT_ATLAS_FILTER,
    });

    const [firstSeg, secondSeg] = proj.routeSegments;
    expect(proj.routeSegments).toHaveLength(2);
    expect(firstSeg?.crossesAntimeridian).toBe(true);
    expect(firstSeg?.hasGapBefore).toBe(false);
    expect(secondSeg?.hasGapBefore).toBe(true);
    expect(proj.routeStops[2]?.status).toBe('missing');
    expect(proj.routeStops[4]?.status).toBe('ambiguous');
    expect(proj.routeStops[3]?.storyTime).toBe('Flashback: Day -3');

    const clusters = clusterPlacedLocations(proj.placedPlaces, 1);
    const zeroCluster = clusters.find((c) => c.center.lat === 0 && c.center.lng === 0);
    expect(zeroCluster?.places.map((p) => p.location.id)).toEqual(['loc-zero', 'loc-overlap']);

    // Opposite-edge antimeridian points stay distinct on the flat 2D atlas even at zoom 1
    const edgeProj = buildAtlasProjection({
      projectIdentity: 'proj-edge',
      worlds: [
        makeWorld({
          id: 'w-edge',
          name: 'Edge',
          locations: [
            {
              id: 'east',
              name: 'East',
              description: '',
              type: 'other',
              coordinates: { lat: 0, lng: 179.8 },
            },
            {
              id: 'west',
              name: 'West',
              description: '',
              type: 'other',
              coordinates: { lat: 0, lng: -179.8 },
            },
          ],
        }),
      ],
      manuscript: [],
      filter: DEFAULT_ATLAS_FILTER,
    });
    expect(clusterPlacedLocations(edgeProj.placedPlaces, 1)).toHaveLength(2);
  });

  it('filters cleanly by world, character, and scene order range', () => {
    const { worlds, manuscript } = buildEdgeCaseFixture();
    const byChar = buildAtlasProjection({
      projectIdentity: 'proj-1',
      worlds,
      manuscript,
      filter: { worldId: 'all', characterId: 'c1', minOrder: 2, maxOrder: 4 },
    });
    expect(byChar.routeStops.map((s) => s.order)).toEqual([2, 3, 4]);
    const byWorld = buildAtlasProjection({
      projectIdentity: 'proj-1',
      worlds,
      manuscript,
      filter: { worldId: 'w2', characterId: 'all', minOrder: null, maxOrder: null },
    });
    expect(byWorld.placedPlaces).toHaveLength(1);
    expect(byWorld.routeStops.map((s) => s.sectionId)).toEqual(['s5']);
  });
});

function renderWorldViewWithProject(worlds: World[], manuscript: StorySection[]) {
  const store = setupStore();
  for (const world of worlds) {
    store.dispatch(projectActions.addWorld(world));
  }
  store.dispatch(projectActions.setManuscript(manuscript));
  store.dispatch(projectActions.addCharacter({ id: 'c1', name: 'Mira' }));
  const onNavigate = vi.fn();
  const utils = render(
    <Provider store={store}>
      <ToastProvider>
        <WorldView onNavigate={onNavigate} />
      </ToastProvider>
    </Provider>,
  );
  return { store, onNavigate, ...utils };
}

describe('edgeAnchorPct (#1582)', () => {
  it('slides a marker inward at the edge and centers it everywhere else', () => {
    expect([0, 7.5, 15, 50, 85, 92.5, 100].map(edgeAnchorPct)).toEqual([
      0, 25, 50, 50, 50, 75, 100,
    ]);
    // A place outside the visible section stays where it is, partly or fully out of view.
    expect([-1, 101].map(edgeAnchorPct)).toEqual([50, 50]);
  });
});

describe('WorldAtlasExplorerModal integration (#1562)', () => {
  it('supports placed flat-atlas clustering and scene jump without mutating project', async () => {
    const user = userEvent.setup();
    const { worlds, manuscript } = buildEdgeCaseFixture();
    const { store, onNavigate } = renderWorldViewWithProject(worlds, manuscript);
    const beforeProject = (store.getState() as RootState).project;

    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    const dialog = await screen.findByRole(
      'dialog',
      { name: /Fictional Atlas & Scene Routes/i },
      LAZY,
    );
    expect(dialog).toBeVisible();

    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    expect(screen.getByRole('region', { name: /Fictional planar atlas/i })).toBeVisible();

    await user.click(screen.getByRole('button', { name: /2 places at this point/i }));
    expect(screen.getByText(/Founding of Null Isle/i)).toBeVisible();
    expect(
      screen.getByRole('button', { name: /Null Isle \(Aethel\)/i, pressed: true }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Zoom to selection/i }));

    // Selecting an ambiguous duplicate place shows the explicit ambiguity warning
    await user.click(screen.getByRole('button', { name: /North Gate · Boreal/i }));
    expect(screen.getByText(/More than one location matches this saved link/i)).toBeVisible();
    // The map followed into the other world and shows none of the first one's places any more.
    const mapWorld = screen.getByRole('combobox', { name: 'World on the map' });
    expect(mapWorld).toHaveValue('w2');
    expect(screen.queryByRole('button', { name: /2 places at this point/i })).toBeNull();
    await user.selectOptions(mapWorld, 'w1');
    const second = screen.getByRole('button', { name: /Sunken Shrine · Aethel/i });
    await user.click(second);
    await user.click(screen.getByRole('button', { name: /2 places at this point/i }));
    expect(second).toHaveAttribute('aria-pressed', 'true');

    const openButtons = screen.getAllByRole('button', { name: /Open in manuscript/i });
    const firstOpen = openButtons[0];
    expect(firstOpen).toBeDefined();
    if (firstOpen) await user.click(firstOpen);
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('manuscript'));
    expect((store.getState() as RootState).project).toBe(beforeProject);
  });

  it('stays in the world of the chosen place when a filter goes away', async () => {
    const user = userEvent.setup();
    const { worlds, manuscript } = buildEdgeCaseFixture();
    renderWorldViewWithProject(worlds, manuscript);
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    const mapWorld = () => screen.getByRole('combobox', { name: 'World on the map' });
    await user.selectOptions(mapWorld(), 'w2');
    await user.selectOptions(mapWorld(), 'w1');

    // The filter leaves only the other world, and the writer chooses a place there.
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const filter = screen.getByRole('combobox', { name: enWorlds['worlds.explorer.filterWorld'] });
    await user.selectOptions(filter, 'w2');
    await user.click(screen.getByRole('button', { name: /North Gate · Boreal/i }));
    await user.selectOptions(filter, 'all');
    expect(mapWorld()).toHaveValue('w2');

    // Without WebGL2 the globe says so and leads back to the list.
    await user.click(screen.getByRole('button', { name: 'Globe' }));
    const failure = await screen.findByRole('alert', undefined, LAZY);
    await user.click(within(failure).getByRole('button', { name: /list/i }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why a step into another world has no line on the map', async () => {
    const user = userEvent.setup();
    const at = (world: string, id: string, lat: number) =>
      makeWorld({
        id: world,
        name: world,
        locations: [{ id, name: id, description: '', type: 'city', coordinates: { lat, lng: 0 } }],
      });
    renderWorldViewWithProject(
      [at('Aethel', 'Quay', 10), at('Boreal', 'Ridge', 20)],
      [
        makeSection({ id: 's1', title: 'Departure', sceneLocationId: 'Quay' }),
        makeSection({ id: 's2', title: 'Arrival', sceneLocationId: 'Ridge' }),
        makeSection({ id: 's3', title: 'Return', sceneLocationId: 'Quay' }),
      ],
    );
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    const badges = () => screen.getAllByText(/comes from another world/i);
    expect(screen.getByText(/into another world.*: 2$/i)).toBeVisible();
    expect(badges()).toHaveLength(2);

    // The filter hides the scene in the other world, not the fact that the story went there.
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const filter = screen.getByRole('combobox', { name: enWorlds['worlds.explorer.filterWorld'] });
    await user.selectOptions(filter, 'Aethel');
    expect(screen.queryByText(/Arrival/)).toBeNull();
    expect(screen.getByText(/into another world.*: 2$/i)).toBeVisible();
    expect(badges()).toHaveLength(1);
  });

  it('zooms, moves to the chosen place, and starts over in another project', async () => {
    const user = userEvent.setup();
    const single = makeWorld({
      id: 'w-one',
      name: 'Cloudreach',
      locations: [
        { id: 'l1', name: '', description: '', type: 'castle', coordinates: { lat: 45, lng: 90 } },
        { id: 'l2', name: 'Mist Citadel', description: '', type: 'castle' },
      ],
    });
    const { store } = renderWorldViewWithProject([single], []);
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    // One world needs no picker, and a story without a change of world no line about it.
    expect(screen.queryByRole('combobox', { name: 'World on the map' })).toBeNull();
    expect(screen.queryByText(/into another world/i)).toBeNull();

    const map = within(screen.getByRole('region', { name: /Fictional planar atlas/i }));
    const pin = () => map.getByRole('button', { name: /\(Cloudreach\)$/ });
    const left = () => Number.parseFloat(pin().style.left);
    const tool = (name: RegExp) => screen.getByRole('button', { name });
    expect(pin()).toHaveTextContent('?');
    expect(left()).toBe(75);
    await user.click(tool(/^Zoom in$/i));
    expect(left()).toBe(100);

    // A place without a position is chosen, but the map has nothing to move to.
    await user.click(tool(/Mist Citadel/));
    expect(tool(/Zoom to selection/i)).toBeDisabled();
    await user.click(tool(/Reset/i));
    expect(left()).toBe(75);
    await user.click(pin());
    await user.click(tool(/Zoom to selection/i));
    expect(left()).toBe(50);

    const { data } = (store.getState() as RootState).project.present;
    act(() => {
      store.dispatch(
        importProjectThunk.fulfilled({ ...data }, 'r1', new File([], 'other.json'), {
          replacementCarrier: null,
        }),
      );
    });
    await waitFor(() => expect(left()).toBe(75));
    expect(pin()).toHaveAttribute('aria-pressed', 'false');
  });

  it('starts with the whole map again when it comes back to a world', async () => {
    const user = userEvent.setup();
    const [first, second] = ['Skyreach', 'Tidefall'].map((name, index) =>
      makeWorld({
        id: `w${index}`,
        name,
        locations: [
          {
            id: `l${index}`,
            name,
            description: '',
            type: 'city',
            coordinates: { lat: 0, lng: 90 },
          },
        ],
      }),
    ) as [World, World];
    renderWorldViewWithProject([first, second], []);
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    const map = within(screen.getByRole('region', { name: /Fictional planar atlas/i }));
    const left = () => map.getByRole('button', { name: /Skyreach/ }).style.left;
    await user.click(screen.getByRole('button', { name: /^Zoom in$/i }));
    expect(left()).toBe('100%');

    const picker = screen.getByRole('combobox', { name: 'World on the map' });
    await user.selectOptions(picker, second.id);
    await user.selectOptions(picker, first.id);
    expect(left()).toBe('75%');
  });

  it('shows the map before the filters, and says when a closed filter is active', async () => {
    const user = userEvent.setup();
    const { worlds, manuscript } = buildEdgeCaseFixture();
    renderWorldViewWithProject(worlds, manuscript);
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));

    const toggle = screen.getByRole('button', { name: 'Filters' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Character' })).toBeNull();
    // On a phone everything is one column: the map, its buttons, the chosen place, then the lists.
    const order = [
      toggle,
      screen.getByRole('region', { name: 'Fictional planar atlas' }),
      screen.getByRole('button', { name: 'Zoom in' }),
      screen.getByText(enWorlds['worlds.explorer.selectPrompt']),
      screen.getByText('Legend'),
      screen.getByText(/^Placed locations/),
      screen.getByText(enWorlds['worlds.explorer.disclaimer']),
    ];
    for (const [i, element] of order.slice(1).entries()) {
      expect(order[i]?.compareDocumentPosition(element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }

    await user.click(toggle);
    await user.selectOptions(screen.getByRole('combobox', { name: 'World' }), 'w1');
    const from = screen.getByRole('spinbutton', { name: 'From scene' });
    await user.type(from, '2');
    await user.type(screen.getByRole('spinbutton', { name: 'To scene' }), '3');
    await user.click(toggle);
    expect(toggle).toHaveAccessibleName('Filters (3)');
    expect(screen.queryByRole('spinbutton')).toBeNull();
    await user.click(toggle);
    await user.clear(screen.getByRole('spinbutton', { name: 'From scene' }));
    expect(toggle).toHaveAccessibleName('Filters (2)');
  });

  it('follows one character, takes no scene before the first, and says when nothing is left', async () => {
    const user = userEvent.setup();
    renderWorldViewWithProject(
      [makeWorld({ id: 'w-empty', name: 'Nowhere', locations: [] })],
      [
        makeSection({ id: 's1', title: 'With Mira', characterIds: ['c1'] }),
        makeSection({ id: 's2', title: 'Without anybody' }),
      ],
    );
    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    const dialog = await screen.findByRole('dialog', { name: /Fictional Atlas/i }, LAZY);
    expect(within(dialog).getByText('No locations match the current filters.')).toBeVisible();

    const toggle = screen.getByRole('button', { name: 'Filters' });
    await user.click(toggle);
    await user.type(screen.getByRole('spinbutton', { name: 'From scene' }), '0');
    expect(toggle).toHaveAccessibleName('Filters');
    expect(within(dialog).getByText(/Without anybody/)).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Character' }), 'c1');
    expect(toggle).toHaveAccessibleName('Filters (1)');
    expect(within(dialog).getByText(/With Mira/)).toBeVisible();
    expect(within(dialog).queryByText(/Without anybody/)).toBeNull();
  });

  it('works cleanly when a fantasy project has zero coordinates', async () => {
    const user = userEvent.setup();
    const fantasyWorld = makeWorld({
      id: 'w-fantasy',
      name: 'Cloudreach',
      locations: [{ id: 'l1', name: 'Mist Citadel', description: 'Floating keep', type: 'castle' }],
    });
    renderWorldViewWithProject(
      [fantasyWorld],
      [makeSection({ id: 's1', title: 'Arrival', sceneLocationId: 'l1' })],
    );

    await user.click(screen.getByRole('button', { name: /Explore places & routes/i }));
    await screen.findByRole('dialog', { name: /Fictional Atlas & Scene Routes/i }, LAZY);
    expect(screen.getByText(/Unplaced locations \(1\)/i)).toBeVisible();

    await user.click(screen.getByRole('button', { name: /Flat 2D atlas/i }));
    expect(screen.getByText(/No locations have coordinates yet/i)).toBeVisible();
  });
});
