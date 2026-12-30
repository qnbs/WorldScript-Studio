import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { projectActions } from '../../features/project/projectSlice';
import {
  formatCoordinateForInput,
  initialCoordinateDraft,
  parseCoordinateDraft,
  parseLocaleCoordinateValue,
  updateLocationCoordinatesAtIndex,
} from '../../features/worldAtlas/locationCoordinates';
import enCommon from '../../locales/en/common.json';
import enWorlds from '../../locales/en/worlds.json';
import { overlayProjectOntoCanonicalRaw } from '../../services/projectCanonicalEgress';
import { admitCanonicalProjectDocument } from '../../services/projectDocument';
import { importedProjectJsonSchema } from '../../services/projectImportSchema';
import type { StoryProject, World } from '../../types';

const enBundle: Record<string, string> = { ...enCommon, ...enWorlds };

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

describe('locationCoordinates locale parsing and index updates (#1562)', () => {
  it('parses dot, comma, unicode minus, zero, poles, +-180 and formats locale fallbacks', () => {
    expect(parseLocaleCoordinateValue('52,52', -90, 90)).toBe(52.52);
    expect(parseLocaleCoordinateValue('\u221213,405', -180, 180)).toBe(-13.405);
    expect(parseLocaleCoordinateValue('-0', -90, 90)).toBe(0);
    expect(parseCoordinateDraft('0', '0')).toEqual({ ok: true, coordinates: { lat: 0, lng: 0 } });
    expect(parseCoordinateDraft('90', '-180')).toEqual({
      ok: true,
      coordinates: { lat: 90, lng: -180 },
    });
    expect(parseCoordinateDraft('-90', '180')).toEqual({
      ok: true,
      coordinates: { lat: -90, lng: 180 },
    });
    expect(parseCoordinateDraft('', '')).toEqual({ ok: true, coordinates: null });
    expect(parseCoordinateDraft('91', '0')).toEqual({ ok: false });
    expect(parseCoordinateDraft('10', '')).toEqual({ ok: false });
    expect(formatCoordinateForInput(52.52, 'de')).toBe('52,52');
    expect(formatCoordinateForInput(Number.NaN, 'en')).toBe('');
    expect(formatCoordinateForInput(12.5, 'invalid_locale_tag!!!')).toBe('12.5');
    expect(initialCoordinateDraft({ lat: 52.52, lng: -13.405 }, 'de')).toEqual({
      lat: '52,52',
      lng: '-13,405',
    });
    expect(initialCoordinateDraft({ lat: 120, lng: Number.NaN }, 'en')).toEqual({
      lat: '',
      lng: '',
    });
  });

  it('updates and clears by index without cross-mutating duplicate IDs or leaving undefined keys', () => {
    expect(updateLocationCoordinatesAtIndex(undefined, 0, null)).toEqual([]);
    const locations: World['locations'] = [
      { id: 'dup', name: 'Gate A', description: '', type: 'castle' },
      {
        id: 'dup',
        name: 'Gate B',
        description: '',
        type: 'castle',
        coordinates: { lat: 10, lng: 20 },
      },
    ];
    const updated = updateLocationCoordinatesAtIndex(locations, 0, { lat: 0, lng: 0 });
    expect(updated[0]?.coordinates).toEqual({ lat: 0, lng: 0 });
    expect(updated[1]?.coordinates).toEqual({ lat: 10, lng: 20 });

    const cleared = updateLocationCoordinatesAtIndex(updated, 1, null);
    expect(Object.hasOwn(cleared[1] ?? {}, 'coordinates')).toBe(false);
    expect(cleared[0]?.coordinates).toEqual({ lat: 0, lng: 0 });
  });
});

function assertRoundTrippedLocations(
  locations: readonly { coordinates?: { lat: number; lng: number } | undefined }[],
  expectClearedThird: boolean,
) {
  expect(locations[0]?.coordinates).toEqual({ lat: 0, lng: 0 });
  expect(locations[1]?.coordinates).toEqual({ lat: 90, lng: -180 });
  if (expectClearedThird) {
    const clearedLoc = locations[2] ?? {};
    expect(Object.hasOwn(clearedLoc, 'coordinates')).toBe(false);
  }
}

describe('coordinate persistence round trips (Zod, autosave bridge, portable backup)', () => {
  it('round-trips zero, poles, +-180, explicit clear, and preserves legacy opaque fields', () => {
    const baseRawObj = buildRoundTripFixture();
    const parsedImport = importedProjectJsonSchema.parse(baseRawObj);
    expect(Array.isArray(parsedImport.worlds)).toBe(true);
    const importedWorlds = Array.isArray(parsedImport.worlds) ? parsedImport.worlds : [];
    assertRoundTrippedLocations(importedWorlds[0]?.locations ?? [], false);

    const rawText = JSON.stringify(baseRawObj);
    expect(admitCanonicalProjectDocument(rawText, importedProjectJsonSchema).status).toBe(
      'CURRENT',
    );

    const baseLocations = baseRawObj.worlds[0]?.locations ?? [];
    const clearedWorld = makeWorld(updateLocationCoordinatesAtIndex(baseLocations, 2, null));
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
    assertRoundTrippedLocations(reloaded.worlds[0]?.locations ?? [], true);
  });
});

describe('LocationCoordinatesEditor UI, cancel, clear, and undo/redo (#1562)', () => {
  it('keeps legacy invalid coordinates intact on cancel and alerts on invalid save', async () => {
    const { user, store } = await openLocationsTab([
      {
        id: 'l-bad',
        name: 'Legacy',
        description: 'Old',
        type: 'other',
        coordinates: { lat: 120, lng: Number.NaN },
      },
    ]);
    const beforeProject = (store.getState() as RootState).project;

    await user.click(screen.getByRole('button', { name: /Edit coordinates/i }));
    await user.click(screen.getByRole('button', { name: /Cancel/i }));
    expect((store.getState() as RootState).project).toBe(beforeProject);

    await user.click(screen.getByRole('button', { name: /Edit coordinates/i }));
    await user.type(screen.getByLabelText(/Latitude/i), '95');
    await user.type(screen.getByLabelText(/Longitude/i), '10');
    await user.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByRole('alert')).toBeVisible();
    expect((store.getState() as RootState).project).toBe(beforeProject);
  });

  it('saves locale coordinates, clears the key, and supports Redux undo/redo', async () => {
    const { user, store } = await openLocationsTab([
      { id: 'l-1', name: 'Harbor', description: 'Bay', type: 'city' },
    ]);
    const savedLoc = () =>
      (store.getState() as RootState).project.present.data.worlds.entities['w-1']?.locations[0];

    await user.click(screen.getByRole('button', { name: /Set coordinates/i }));
    await user.type(screen.getByLabelText(/Latitude/i), '52,52');
    await user.type(screen.getByLabelText(/Longitude/i), '\u221213,405');
    await user.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(savedLoc()?.coordinates).toEqual({ lat: 52.52, lng: -13.405 });

    store.dispatch(ActionCreators.undo());
    expect(Object.hasOwn(savedLoc() ?? {}, 'coordinates')).toBe(false);
    store.dispatch(ActionCreators.redo());
    expect(savedLoc()?.coordinates).toEqual({ lat: 52.52, lng: -13.405 });

    await user.click(screen.getByRole('button', { name: /Edit coordinates/i }));
    await user.click(screen.getByRole('button', { name: /Clear coordinates/i }));
    expect(Object.hasOwn(savedLoc() ?? {}, 'coordinates')).toBe(false);
    store.dispatch(ActionCreators.undo());
    expect(savedLoc()?.coordinates).toEqual({ lat: 52.52, lng: -13.405 });
  });
});
