import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { importProjectThunk, projectActions } from '../../features/project/projectSlice';
import {
  type CoordinateDraft,
  findCoordinateTarget,
  openCoordinateDraft,
  readCoordinateEdit,
  withCoordinatesAt,
} from '../../features/worldAtlas/locationCoordinates';
import { useCoordinateWriter } from '../../hooks/useCoordinateWriter';
import { LOCALE_CODES } from '../../i18n/locales';
import enCommon from '../../locales/en/common.json';
import enManuscript from '../../locales/en/manuscript.json';
import enWorlds from '../../locales/en/worlds.json';
import { overlayProjectOntoCanonicalRaw } from '../../services/projectCanonicalEgress';
import { admitCanonicalProjectDocument } from '../../services/projectDocument';
import { importedProjectJsonSchema } from '../../services/projectImportSchema';
import type { StoryProject, World, WorldLocation } from '../../types';

const enBundle: Record<string, string> = { ...enCommon, ...enManuscript, ...enWorlds };

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const template = enBundle[key] ?? key;
      if (!params) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => params[k] ?? `{{${k}}}`);
    },
    language: 'de',
    dir: 'ltr',
  }),
}));

function makeWorld(locations: World['locations']): World {
  return {
    id: 'w-1',
    name: 'Aethel',
    description: 'Archipelago',
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [],
    locations,
  };
}

function buildRoundTripFixture() {
  return {
    schemaVersion: 1,
    id: 'proj-coords',
    title: 'Coord Atlas',
    logline: '',
    characters: [],
    worlds: [
      makeWorld([
        {
          id: 'l-zero',
          name: 'Origin',
          description: '',
          type: 'city',
          coordinates: { lat: 0, lng: 0 },
        },
        {
          id: 'l-pole',
          name: 'Pole',
          description: '',
          type: 'other',
          coordinates: { lat: 90, lng: -180 },
        },
        {
          id: 'l-clear',
          name: 'Cleared',
          description: '',
          type: 'village',
          coordinates: { lat: -90, lng: 180 },
        },
      ]),
    ],
    outline: [],
    manuscript: [{ id: 's1', title: 'Ch 1', content: '' }],
    writingHistory: [],
    projectGoals: { totalWordCount: 50000, targetDate: null },
    unknownLegacyFlag: 'keep-me',
  };
}

async function openLocationsTab(locations: World['locations']) {
  const user = userEvent.setup();
  const store = setupStore();
  store.dispatch(projectActions.addWorld(makeWorld(locations)));
  render(
    <Provider store={store}>
      <ToastProvider>
        <WorldView />
      </ToastProvider>
    </Provider>,
  );
  await user.click(screen.getByRole('button', { name: /Aethel/i }));
  await user.click(screen.getByRole('tab', { name: /Locations/i }));
  return { user, store };
}

const EMPTY: CoordinateDraft = { lat: '', lng: '' };
const typed = (lat: string, lng: string) =>
  readCoordinateEdit(undefined, { opened: EMPTY, draft: { lat, lng } });

describe('reading the two fields (#1562)', () => {
  it.each(LOCALE_CODES)('%s: what opens can be read again without a change', (language) => {
    for (const lat of [0, 1e-7, -13.405, 52.5200001, 90, -90]) {
      for (const lng of [0, -0.25, 179.999999, -180, 180]) {
        const opened = openCoordinateDraft({ lat, lng }, language);
        expect(typed(opened.lat, opened.lng)).toEqual({ kind: 'changed', point: { lat, lng } });
        expect(readCoordinateEdit({ lat, lng }, { opened, draft: opened }).kind).toBe('unchanged');
      }
    }
  });

  it.each([
    ['point', '52.52', '-13.405'],
    ['comma', '52,52', '-13,405'],
    ['Unicode minus', '52,52', '\u221213,405'],
    [
      'Persian digits and marks',
      '\u06f5\u06f2\u066b\u06f5\u06f2',
      '\u200e\u2212\u06f1\u06f3\u066b\u06f4\u06f0\u06f5',
    ],
    [
      'Arabic digits',
      '\u0665\u0662\u066b\u0665\u0662',
      '\u061c-\u0661\u0663\u066b\u0664\u0660\u0665',
    ],
    ['degree signs and spaces', ' +52.52\u00b0 ', '-13.405 \u00b0'],
  ])('reads %s', (_name, lat, lng) => {
    expect(typed(lat, lng)).toEqual({ kind: 'changed', point: { lat: 52.52, lng: -13.405 } });
  });

  it.each(['1.234,5', '1,234.5', '1 2', '5-', '--5', '1e1', 'abc', '.', '90.0000001', 'Infinity'])(
    'refuses %s instead of guessing',
    (lat) => {
      expect(typed(lat, '10')).toEqual({ kind: 'invalid', fields: { lat: true, lng: false } });
    },
  );

  it('keeps the stored number of a field nobody touched', () => {
    const stored = { lat: 0.1 + 0.2, lng: 10 };
    const opened = openCoordinateDraft(stored, 'de');
    const edit = readCoordinateEdit(stored, { opened, draft: { ...opened, lng: '11,5' } });
    expect(edit).toEqual({ kind: 'changed', point: { lat: 0.1 + 0.2, lng: 11.5 } });
  });

  it('never takes empty fields as a wish to remove the position', () => {
    const stored = { lat: 1, lng: 2 };
    const opened = openCoordinateDraft(stored, 'en');
    expect(readCoordinateEdit(stored, { opened, draft: EMPTY }).kind).toBe('invalid');
    const broken = { lat: 120, lng: 10 };
    const blank = openCoordinateDraft(broken, 'en');
    expect(blank).toEqual(EMPTY);
    expect(readCoordinateEdit(broken, { opened: blank, draft: blank }).kind).toBe('unchanged');
  });

  it('writes nothing when the same number is only typed in another way', () => {
    const stored = { lat: 10, lng: -2.5 };
    const opened = openCoordinateDraft(stored, 'de');
    const draft = { lat: '+10,0°', lng: '-2.50' };
    expect(readCoordinateEdit(stored, { opened, draft })).toEqual({ kind: 'unchanged' });
  });
});

describe('finding the place again before writing', () => {
  const gate = (id: string, name: string): WorldLocation => ({
    id,
    name,
    description: '',
    type: 'castle',
  });

  it('follows a place that moved to another row', () => {
    const [a, b] = [gate('a', 'A'), gate('b', 'B')];
    expect(findCoordinateTarget([b, a], a, false)).toEqual({ status: 'found', index: 1 });
  });

  it('accepts a new name but not a new position', () => {
    const edited = { ...gate('a', 'A'), coordinates: { lat: 1, lng: 1 } };
    const renamed = { ...edited, name: 'A2' };
    const moved = { ...edited, coordinates: { lat: 2, lng: 1 } };
    expect(findCoordinateTarget([renamed], edited, false)).toEqual({ status: 'found', index: 0 });
    expect(findCoordinateTarget([moved], edited, false)).toEqual({
      status: 'changed',
      current: moved,
    });
  });

  it('never picks a neighbor when an id repeats or is gone', () => {
    const [first, second] = [gate('dup', 'Gate'), gate('dup', 'Gate')];
    expect(findCoordinateTarget([first, second], second, false)).toEqual({
      status: 'found',
      index: 1,
    });
    expect(findCoordinateTarget([{ ...first }, { ...second }], second, false).status).toBe('gone');
    expect(findCoordinateTarget([first], gate('other', 'Gate'), false).status).toBe('gone');
    // Only the neighbor is left, and nothing in the list shows that the id was repeated before.
    expect(findCoordinateTarget([first], second, true).status).toBe('gone');
  });

  it('changes one row, keeps unknown fields and removes the key on delete', () => {
    const unknown = { ...gate('a', 'A'), mood: 'dark' };
    const rows = withCoordinatesAt([unknown, gate('b', 'B')], 0, { lat: 0, lng: 0 });
    expect(rows).toStrictEqual([{ ...unknown, coordinates: { lat: 0, lng: 0 } }, gate('b', 'B')]);
    expect(withCoordinatesAt(rows, 0, null)).toStrictEqual([unknown, gate('b', 'B')]);
  });
});

const ORIGIN = { id: 'l-zero', name: 'Origin', description: '', type: 'city' };
const POLE = { id: 'l-pole', name: 'Pole', description: '', type: 'other' };
const CLEARED = { id: 'l-clear', name: 'Cleared', description: '', type: 'village' };
const PLACED = [
  { ...ORIGIN, coordinates: { lat: 0, lng: 0 } },
  { ...POLE, coordinates: { lat: 90, lng: -180 } },
];

describe('coordinate persistence round trips (Zod, autosave bridge, portable backup)', () => {
  it('round-trips zero, poles, +-180, explicit clear, and preserves legacy opaque fields', () => {
    const baseRawObj = buildRoundTripFixture();
    const parsedImport = importedProjectJsonSchema.parse(baseRawObj);
    expect(Array.isArray(parsedImport.worlds)).toBe(true);
    const importedWorlds = Array.isArray(parsedImport.worlds) ? parsedImport.worlds : [];
    expect(importedWorlds[0]?.locations).toEqual([
      ...PLACED,
      { ...CLEARED, coordinates: { lat: -90, lng: 180 } },
    ]);

    const rawText = JSON.stringify(baseRawObj);
    expect(admitCanonicalProjectDocument(rawText, importedProjectJsonSchema).status).toBe(
      'CURRENT',
    );

    const baseLocations = baseRawObj.worlds[0]?.locations ?? [];
    const clearedWorld = makeWorld(withCoordinatesAt(baseLocations, 2, null));
    const editedProject: StoryProject = {
      title: baseRawObj.title,
      logline: baseRawObj.logline,
      characters: [],
      worlds: [clearedWorld],
      outline: [],
      manuscript: baseRawObj.manuscript,
      writingHistory: [],
      projectGoals: baseRawObj.projectGoals,
    };
    const portable = overlayProjectOntoCanonicalRaw(editedProject, rawText);
    const reloaded = JSON.parse(portable) as { unknownLegacyFlag: string; worlds: World[] };

    expect(reloaded.unknownLegacyFlag).toBe('keep-me');
    // toStrictEqual: the third place is still there, and its key is gone instead of null or undefined.
    expect(reloaded.worlds[0]?.locations).toStrictEqual([...PLACED, CLEARED]);
  });
});

const openEditor = async (user: ReturnType<typeof userEvent.setup>, name = 'Harbor') => {
  await user.click(screen.getByRole('button', { name: `Coordinates: ${name}` }));
  return { lat: screen.getByLabelText('Latitude'), lng: screen.getByLabelText('Longitude') };
};
const HARBOR: WorldLocation = { id: 'l-1', name: 'Harbor', description: 'Bay', type: 'city' };

describe('LocationCoordinatesEditor (#1562)', () => {
  const locationsOf = (store: ReturnType<typeof setupStore>) =>
    (store.getState() as RootState).project.present.data.worlds.entities['w-1']?.locations;
  const save = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Save' }));

  it('saves, deletes and undoes in single steps', async () => {
    const { user, store } = await openLocationsTab([HARBOR]);
    const fields = await openEditor(user);
    await user.type(fields.lat, '52,52');
    await user.type(fields.lng, '\u221213,405{Enter}');
    const placed = { ...HARBOR, coordinates: { lat: 52.52, lng: -13.405 } };
    expect(locationsOf(store)).toStrictEqual([placed]);
    store.dispatch(ActionCreators.undo());
    expect(locationsOf(store)).toStrictEqual([HARBOR]);
    store.dispatch(ActionCreators.redo());

    await openEditor(user);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(locationsOf(store)).toStrictEqual([HARBOR]);
    store.dispatch(ActionCreators.undo());
    expect(locationsOf(store)).toStrictEqual([placed]);
  });

  it('makes no undo step when nothing changed, also for unusable old values', async () => {
    const broken = { ...HARBOR, coordinates: { lat: 120, lng: 10 } };
    const { user, store } = await openLocationsTab([broken]);
    const before = (store.getState() as RootState).project;
    await openEditor(user);
    await save(user);
    expect(screen.queryByLabelText('Latitude')).toBeNull();
    expect((store.getState() as RootState).project).toBe(before);
  });

  it.each([
    { lat: '10', lng: '195', wrong: ['lng'] as const },
    { lat: '95', lng: '195', wrong: ['lat', 'lng'] as const },
  ])('names $wrong as wrong, moves to the first one and writes nothing', async (typedIn) => {
    const { user, store } = await openLocationsTab([HARBOR]);
    const before = (store.getState() as RootState).project;
    const fields = await openEditor(user);
    await user.type(fields.lat, typedIn.lat);
    await user.type(fields.lng, typedIn.lng);
    await save(user);
    const invalid = (['lat', 'lng'] as const).filter(
      (axis) => fields[axis].getAttribute('aria-invalid') === 'true',
    );
    expect(invalid).toEqual(typedIn.wrong);
    expect(fields[typedIn.wrong[0]]).toHaveFocus();
    expect(screen.getAllByRole('alert')).toHaveLength(typedIn.wrong.length);
    expect(screen.getAllByRole('alert')[0]).toHaveTextContent('Invalid coordinates');
    expect((store.getState() as RootState).project).toBe(before);
  });

  it('keeps the keyboard inside and gives the focus back', async () => {
    const { user } = await openLocationsTab([HARBOR]);
    const trigger = screen.getByRole('button', { name: 'Coordinates: Harbor' });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Latitude')).toHaveFocus();
    await user.keyboard('5{Escape}');
    expect(screen.queryByLabelText('Latitude')).toBeNull();
    // The dialog around the editor is still open.
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(trigger).toHaveFocus();
    await user.keyboard(' ');
    expect(screen.getByLabelText('Latitude')).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(trigger).toHaveFocus();
  });

  it('shows a position changed meanwhile and asks again before replacing it', async () => {
    const { user, store } = await openLocationsTab([HARBOR]);
    const fields = await openEditor(user);
    await user.type(fields.lat, '1');
    await user.type(fields.lng, '2');
    const moved = [{ ...HARBOR, coordinates: { lat: 7, lng: 8 } }];
    act(() => {
      store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: moved } }));
    });
    await save(user);
    expect(locationsOf(store)).toStrictEqual(moved);
    expect(screen.getByRole('alert')).toHaveTextContent('7°');
    await save(user);
    expect(locationsOf(store)).toStrictEqual([{ ...HARBOR, coordinates: { lat: 1, lng: 2 } }]);
  });

  it('never brings back the old number of a field nobody touched', async () => {
    const placed = { ...HARBOR, coordinates: { lat: 1, lng: 2 } };
    const { user, store } = await openLocationsTab([placed]);
    const fields = await openEditor(user);
    await user.clear(fields.lng);
    await user.type(fields.lng, '3');
    const moved = [{ ...HARBOR, coordinates: { lat: 7, lng: 8 } }];
    act(() => {
      store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: moved } }));
    });
    await save(user);
    expect(locationsOf(store)).toStrictEqual(moved);
    expect(fields.lat).toHaveValue('7');
    expect(fields.lng).toHaveValue('3');
    await save(user);
    expect(locationsOf(store)).toStrictEqual([{ ...HARBOR, coordinates: { lat: 7, lng: 3 } }]);
  });

  it('says which place a button belongs to, also without a name', async () => {
    const { user } = await openLocationsTab([{ ...HARBOR, name: '' }]);
    const fields = await openEditor(user, enBundle['manuscript.location.untitled']);
    expect(fields.lat).toHaveFocus();
  });

  it('shows the new position when a place moved before it was to be deleted', async () => {
    const placed = { ...HARBOR, coordinates: { lat: 1, lng: 2 } };
    const { user, store } = await openLocationsTab([placed]);
    const fields = await openEditor(user);
    const moved = [{ ...HARBOR, coordinates: { lat: 7, lng: 8 } }];
    act(() => {
      store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: moved } }));
    });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(locationsOf(store)).toStrictEqual(moved);
    expect(fields.lat).toHaveValue('7');
  });

  it('writes nothing while no world is open', () => {
    const store = setupStore();
    store.dispatch(projectActions.addWorld(makeWorld([HARBOR])));
    const onWrite = vi.fn();
    const { result } = renderHook(
      () => useCoordinateWriter({ selectedWorld: null, onWrite, onWorldChange: vi.fn() }),
      { wrapper: ({ children }) => <Provider store={store}>{children}</Provider> },
    );
    const { openCoordinates, writeCoordinates } = result.current;
    expect(writeCoordinates(openCoordinates(HARBOR), { lat: 1, lng: 2 }).status).toBe('gone');
    expect(onWrite).not.toHaveBeenCalled();
    expect(locationsOf(store)).toStrictEqual([HARBOR]);
  });

  it('writes to no other place when the edited one is gone', async () => {
    const other = { ...HARBOR, id: 'l-2' };
    const { user, store } = await openLocationsTab([HARBOR]);
    const fields = await openEditor(user);
    await user.type(fields.lat, '1');
    await user.type(fields.lng, '2');
    act(() => {
      store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: [other] } }));
    });
    await save(user);
    expect(locationsOf(store)).toStrictEqual([other]);
    expect(screen.getByRole('alert')).toHaveTextContent('Missing place');
    expect(fields.lat).toHaveValue('1');
  });

  it.each(['Save', 'Delete'])(
    '%s never reaches a place that shared the id of the one that is gone',
    async (action) => {
      const placed = { ...HARBOR, coordinates: { lat: 5, lng: 6 } };
      const [north, south] = [
        { ...placed, name: 'North' },
        { ...placed, name: 'South' },
      ];
      const { user, store } = await openLocationsTab([north, south]);
      const fields = await openEditor(user, 'South');
      await user.clear(fields.lat);
      await user.type(fields.lat, '1');
      act(() => {
        store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: [north] } }));
      });
      const afterRemoval = (store.getState() as RootState).project;

      await user.click(screen.getByRole('button', { name: action }));

      // The very same state object: no change, no undo step, and nothing for the automatic save.
      expect((store.getState() as RootState).project).toBe(afterRemoval);
      expect(screen.getByRole('alert')).toHaveTextContent('Missing place');
      expect(fields.lat).toHaveValue('1');

      await user.click(screen.getByRole('button', { name: 'Coordinates: South' }));
      const chosen = await openEditor(user, 'North');
      await user.clear(chosen.lat);
      await user.type(chosen.lat, '3');
      await save(user);
      expect(locationsOf(store)).toStrictEqual([{ ...north, coordinates: { lat: 3, lng: 6 } }]);
    },
  );

  it('writes nothing into another project with the same ids', async () => {
    const { user, store } = await openLocationsTab([HARBOR]);
    const fields = await openEditor(user);
    await user.type(fields.lat, '1');
    await user.type(fields.lng, '2');
    const { data } = (store.getState() as RootState).project.present;
    act(() => {
      store.dispatch(
        importProjectThunk.fulfilled({ ...data }, 'r1', new File([], 'other.json'), {
          replacementCarrier: null,
        }),
      );
    });
    // The window belongs to the project that is gone, so it closes with the unsaved fields.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(locationsOf(store)?.[0]?.coordinates).toBeUndefined();
  });
});
