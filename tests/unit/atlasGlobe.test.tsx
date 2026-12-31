import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AtlasGlobe } from '../../components/world/AtlasGlobe';
import { AtlasPins } from '../../components/world/AtlasPins';
import type { Webgl2CanvasOptions } from '../../features/webgl/webgl2Canvas';
import {
  type AtlasProjection,
  buildAtlasProjection,
  DEFAULT_ATLAS_FILTER,
} from '../../features/worldAtlas/atlasRouteModel';
import type { GlobeRenderRequest } from '../../features/worldAtlas/webgl2GlobeRenderer';
import { buildWorldMap } from '../../features/worldAtlas/worldMap';
import enManuscript from '../../locales/en/manuscript.json';
import enWorlds from '../../locales/en/worlds.json';
import type { StorySection, World } from '../../types';

const TEXTS: Record<string, string> = { ...enManuscript, ...enWorlds };
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params: Record<string, string> = {}) =>
      (TEXTS[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => params[name] ?? ''),
    language: 'en',
  }),
}));

const renderer = vi.hoisted(() => ({
  create: vi.fn(),
  render: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('../../features/worldAtlas/webgl2GlobeRenderer', () => ({
  createWebgl2GlobeRenderer: renderer.create,
}));

const place = (id: string, lat: number, lng: number) => ({
  id,
  name: id,
  description: '',
  type: 'city' as const,
  coordinates: { lat, lng },
});
const world = (id: string, locations: World['locations']): World => ({
  id,
  name: id,
  description: '',
  geography: '',
  magicSystem: '',
  culture: '',
  notes: '',
  timeline: [],
  locations,
});
const scene = (id: string, sceneLocationId: string): StorySection => ({
  id,
  title: `Title ${id}`,
  content: '',
  sceneLocationId,
});

// Two worlds; Harbor and Reef face the reader at the start, Far lies on the other side.
const projection: AtlasProjection = buildAtlasProjection({
  projectIdentity: 'p',
  worlds: [
    world('Aethel', [place('Harbor', 0, 0), place('Reef', 10, 40), place('Far', 0, 170)]),
    world('Boreal', [place('Gate', 45, 90)]),
  ],
  manuscript: [scene('1', 'Harbor'), scene('2', 'Far'), scene('3', 'Gate'), scene('4', 'Harbor')],
  filter: DEFAULT_ATLAS_FILTER,
});

const showList = vi.fn();

function Atlas() {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const select = (key: string | null) => setSelectedKey(key);
  const selectedWorld = selectedKey ? projection.placesByKey.get(selectedKey)?.worldId : null;
  const map = buildWorldMap(projection, selectedWorld ?? null);
  if (!map) throw new Error('the fixture has placed places');
  return (
    <>
      <output data-testid="selected">{selectedKey ?? 'none'}</output>
      <button type="button" onClick={() => select(keyOf('Far'))}>
        choose Far in the list
      </button>
      <AtlasGlobe
        map={map}
        stops={projection.routeStops}
        selectedKey={selectedKey}
        onSelectPlace={select}
        onSelectCluster={(cluster) => select(cluster.places[0]?.occurrenceKey ?? null)}
        onShowList={showList}
      />
    </>
  );
}
const keyOf = (id: string): string =>
  projection.placedPlaces.find((candidate) => candidate.location.id === id)?.occurrenceKey ?? '';
const canvas = () => screen.getByTestId('atlas-globe-canvas');
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const lastRequest = () => renderer.render.mock.calls.at(-1)?.[0] as GlobeRenderRequest;
const ready = () =>
  waitFor(() => {
    expect(canvas()).toHaveAttribute('data-status', 'ready');
    expect(renderer.render).toHaveBeenCalled();
  });

beforeEach(() => {
  vi.clearAllMocks();
  document.body.className = 'worldscript-reduced-motion';
  renderer.create.mockImplementation(() => ({
    render: renderer.render,
    resize: vi.fn(),
    dispose: renderer.dispose,
  }));
});
afterEach(() => {
  document.body.className = '';
});

it('keeps the keyboard on the chosen place when a shared marker splits', async () => {
  const user = userEvent.setup();
  const pin = (...ids: string[]) => {
    const places = projection.placedPlaces.filter((place) => ids.includes(place.location.id));
    return { cluster: { id: ids.join('|'), places } as never, leftPct: 0, topPct: 0 };
  };
  const pins = (selectedKey: string | null, ...shown: ReturnType<typeof pin>[]) => (
    <AtlasPins pins={shown} selectedKey={selectedKey} onSelectCluster={() => undefined} />
  );
  const { rerender } = render(pins(null, pin('Harbor', 'Reef')));
  await user.tab();
  rerender(pins(keyOf('Harbor'), pin('Harbor'), pin('Reef')));
  expect(button(/^Harbor/)).toHaveFocus();
});

describe('AtlasGlobe (#1562)', () => {
  it('shows only the places on the front and says how many are not in view', async () => {
    render(<Atlas />);
    await ready();
    expect(screen.getByRole('region', { name: 'Globe of Aethel' })).toBeVisible();
    expect(button('Harbor (Aethel)')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Far (Aethel)' })).toBeNull();
    expect(screen.getByText(/Places not in view: 1/)).toBeVisible();
    expect(lastRequest().lines.map((line) => line.kind)).toEqual(['direct']);
  });

  it('turns to a place chosen in the list', async () => {
    const user = userEvent.setup();
    render(<Atlas />);
    await ready();
    await user.click(button('choose Far in the list'));
    expect(canvas()).toHaveAttribute('data-center', '0.0,170.0');
    expect(button('Far (Aethel)')).toHaveAttribute('aria-pressed', 'true');
    expect(lastRequest().view.center).toEqual({ lat: 0, lng: 170 });
  });

  it('turns, zooms and goes home with buttons alone', async () => {
    const user = userEvent.setup();
    render(<Atlas />);
    await ready();
    button('Turn east').focus();
    await user.keyboard('{Enter}');
    expect(canvas()).toHaveAttribute('data-center', '0.0,30.0');
    await user.click(button('Zoom in'));
    await user.click(button('Turn north'));
    // Half the step at double size, so the globe moves by the same distance on the screen.
    expect(canvas()).toHaveAttribute('data-center', '15.0,30.0');
    await user.click(button('Zoom in'));
    await user.click(button('Zoom in'));
    expect(button('Zoom in')).toBeDisabled();
    await user.click(button('Reset view'));
    expect(lastRequest().view).toEqual({ center: { lat: 0, lng: 0 }, zoom: 1 });
    // Harbor lies where the globe starts, and choosing it still turns there.
    await user.click(button('Turn east'));
    await user.click(button('Harbor (Aethel)'));
    expect(canvas()).toHaveAttribute('data-center', '0.0,0.0');
    await user.click(button('Zoom to selection'));
    expect(lastRequest().view.zoom).toBe(3);
    await user.click(button('Zoom out'));
    expect(lastRequest().view.zoom).toBe(1.5);
  });

  it('counts quick clicks from where the movement will end', async () => {
    document.body.className = '';
    render(<Atlas />);
    await ready();
    for (const name of ['Zoom in', 'Zoom in', 'Turn east', 'Turn east']) {
      fireEvent.click(button(name));
    }
    const end = { center: { lat: 0, lng: 15 }, zoom: 4 };
    await waitFor(() => expect(lastRequest().view).toEqual(end), { timeout: 3000 });
  });

  it('names stops opposite each other, and needs no route', async () => {
    const show = (manuscript: StorySection[]) => {
      const worlds = [world('Aethel', [place('Harbor', 0, 0), place('Far', 0, 180)])];
      const filter = DEFAULT_ATLAS_FILTER;
      const own = buildAtlasProjection({ projectIdentity: 'p', worlds, manuscript, filter });
      const map = buildWorldMap(own, null);
      if (!map) throw new Error('the fixture has placed places');
      const ignore = () => undefined;
      const props = { onSelectPlace: ignore, onSelectCluster: ignore, onShowList: ignore };
      return <AtlasGlobe map={map} stops={own.routeStops} selectedKey={null} {...props} />;
    };
    const { rerender } = render(show([scene('1', 'Harbor'), scene('2', 'Far')]));
    expect(screen.getByText(/exactly opposite each other .*: 1/)).toBeVisible();
    rerender(show([]));
    expect(screen.queryByRole('button', { name: 'Next stop' })).toBeNull();
    await ready();
    expect(canvas()).toHaveAttribute('data-center', '0.0,0.0');
  });

  it('turns with the mouse in every direction, with a finger only sideways', async () => {
    render(<Atlas />);
    await ready();
    const drag = (pointerType: string) => {
      fireEvent.pointerDown(canvas(), { clientX: 0, clientY: 0, pointerId: 1, pointerType });
      fireEvent.pointerMove(canvas(), { clientX: -0.1, clientY: 0.1, pointerId: 1, pointerType });
      fireEvent.pointerUp(canvas(), { pointerId: 1, pointerType });
    };
    drag('touch');
    const { center } = lastRequest().view;
    expect(center.lng).toBeGreaterThan(0);
    expect(center.lat).toBe(0);
    drag('mouse');
    expect(lastRequest().view.center.lat).toBeGreaterThan(0);
    const turned = canvas().getAttribute('data-center');
    fireEvent.pointerMove(canvas(), { clientX: -50, clientY: 0, pointerId: 1 });
    expect(canvas()).toHaveAttribute('data-center', turned);
    // Far from the equator the same way on the screen is more degrees: 12.7 / cos 45°.
    for (let stop = 1; stop <= 3; stop += 1) fireEvent.click(button('Next stop'));
    expect(canvas()).toHaveAttribute('data-center', '45.0,90.0');
    drag('touch');
    expect(canvas()).toHaveAttribute('data-center', '45.0,108.0');
  });

  it('does not jump when a second finger comes down to zoom the page', async () => {
    render(<Atlas />);
    await ready();
    fireEvent.pointerDown(canvas(), { clientX: 0, pointerId: 1, pointerType: 'touch' });
    const before = canvas().getAttribute('data-center');
    fireEvent.pointerDown(canvas(), { clientX: 200, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerMove(canvas(), { clientX: 190, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerUp(canvas(), { pointerId: 2, pointerType: 'touch' });
    expect(canvas()).toHaveAttribute('data-center', before);
    fireEvent.pointerMove(canvas(), { clientX: -0.1, pointerId: 1, pointerType: 'touch' });
    expect(canvas()).not.toHaveAttribute('data-center', before);
  });

  it('walks the route in manuscript order and follows it into another world', async () => {
    const user = userEvent.setup();
    render(<Atlas />);
    await ready();
    expect(button('Previous stop')).toBeDisabled();
    await user.click(button('Next stop'));
    expect(screen.getByText('Stop 1 of 4: Scene 1 · Title 1')).toBeVisible();
    await user.click(button('Next stop'));
    await user.click(button('Next stop'));
    expect(screen.getByRole('region', { name: 'Globe of Boreal' })).toBeVisible();
    await user.click(button('Next stop'));
    // Harbor again, but as the fourth stop of the route and not as the first.
    expect(screen.getByText('Stop 4 of 4: Scene 4 · Title 4')).toBeVisible();
    expect(button('Next stop')).toBeDisabled();
    await user.click(button('Previous stop'));
    expect(screen.getByText('Stop 3 of 4: Scene 3 · Title 3')).toBeVisible();
    expect(renderer.create).toHaveBeenCalledTimes(1);
  });

  it('keeps the selection when the globe fails, and starts again on request', async () => {
    const user = userEvent.setup();
    renderer.create.mockImplementationOnce(() => null);
    render(<Atlas />);
    expect(await screen.findByText(/The globe needs WebGL2/)).toBeVisible();
    await user.click(button('choose Far in the list'));
    await user.click(button('Place list & route'));
    expect(showList).toHaveBeenCalledTimes(1);
    await user.click(button('Try again'));
    await ready();
    expect(screen.getByTestId('selected')).toHaveTextContent(keyOf('Far'));
    expect(button('Far (Aethel)')).toBeVisible();

    const options = renderer.create.mock.calls.at(-1)?.[0] as Webgl2CanvasOptions;
    act(() => options.onContextLost());
    expect(screen.getByText(/The drawing of the globe was interrupted/)).toBeVisible();
    expect(canvas()).toHaveAttribute('aria-hidden', 'true');
    act(() => options.onContextRestored?.());
    await ready();
  });

  it('draws again when the theme or the accent changes, and rests otherwise', async () => {
    render(<Atlas />);
    await ready();
    const drawn = renderer.render.mock.calls.length;
    await act(async () => {
      document.body.classList.add('light-theme');
    });
    await waitFor(() => expect(renderer.render.mock.calls.length).toBe(drawn + 1));
    await act(async () => {
      document.body.style.setProperty('--sc-accent', 'rgb(1, 2, 3)');
    });
    await waitFor(() => expect(renderer.render.mock.calls.length).toBe(drawn + 2));
    await act(async () => {
      // The scroll lock of a dialog says nothing about colors.
      document.body.style.overflow = 'hidden';
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(renderer.render.mock.calls.length).toBe(drawn + 2);
    document.body.removeAttribute('style');
  });

  it('releases the graphics context each time in a long session', async () => {
    for (let round = 1; round <= 20; round += 1) {
      const { unmount } = render(<Atlas />);
      await ready();
      unmount();
      expect(renderer.dispose).toHaveBeenCalledTimes(round);
    }
    expect(renderer.create).toHaveBeenCalledTimes(20);
  });

  it('moves in steps to the target unless less motion is wanted', async () => {
    document.body.className = '';
    const user = userEvent.setup();
    render(<Atlas />);
    await ready();
    await user.click(button('choose Far in the list'));
    await waitFor(() => expect(canvas()).toHaveAttribute('data-center', '0.0,170.0'));
    const seen = renderer.render.mock.calls.map(
      ([request]) => (request as GlobeRenderRequest).view.center.lng,
    );
    expect(seen.some((lng) => lng > 0 && lng < 170)).toBe(true);
  });
});
