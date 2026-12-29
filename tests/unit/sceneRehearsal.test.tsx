import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { ManuscriptView } from '../../components/ManuscriptView';
import { SceneRehearsalModal } from '../../components/manuscript/SceneRehearsalModal';
import { ToastProvider } from '../../components/ui/Toast';
import { projectActions } from '../../features/project/projectSlice';
import {
  addStageProp,
  centerStageItem,
  computeCameraPose,
  computeRotatedHalfExtents,
  createInitialStageState,
  MAX_STAGE_ITEMS,
  moveStageItem,
  ROOM_HALF_D,
  ROOM_HALF_W,
  removeStageProp,
  resetStage,
  resolveStagePlaceLabel,
  rotateStageItem,
  selectStageItem,
  undoStage,
} from '../../features/sceneRehearsal/stageModel';
import type { Character, StorySection, World } from '../../types';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en', dir: 'ltr' }),
}));

function makeSection(overrides: Partial<StorySection> = {}): StorySection {
  return {
    id: 'sec-1',
    title: 'Negotiation at North Gate',
    content: 'Mira looked across the oak table toward Rowan.',
    act: 1,
    status: 'draft',
    ...overrides,
  };
}

function makeCharacter(id: string, name: string): Character {
  return {
    id,
    name,
    backstory: '',
    motivation: '',
    appearance: '',
    personalityTraits: '',
    flaws: '',
    notes: '',
    characterArc: '',
    relationships: '',
  };
}

function makeWorld(id: string, name: string, locId: string, locName: string): World {
  return {
    id,
    name,
    description: '',
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [],
    locations: [{ id: locId, name: locName, description: '', type: 'other' }],
  };
}

describe('stageModel', () => {
  it('projects linked cast plus table, supports move/rotate/add/remove/undo/reset, and clamps bounds', () => {
    const mira = makeCharacter('c-1', 'Mira');
    const rowan = makeCharacter('c-2', 'Rowan');
    const section = makeSection({ povCharacterId: 'c-1', characterIds: ['c-2'] });

    let state = createInitialStageState({
      projectIdentity: 'p1',
      section,
      characters: [mira, rowan],
      fallbackActorLabels: ['Actor 1', 'Actor 2'],
      defaultTableLabel: 'Table',
    });

    expect(state.items.map((item) => item.label)).toEqual(['Table', 'Mira', 'Rowan']);
    expect(state.items.find((item) => item.id === 'char:c-1')?.rotationDeg).toBe(270);
    expect(state.items.find((item) => item.id === 'char:c-2')?.rotationDeg).toBe(90);
    expect(state.isDirty).toBe(false);

    state = moveStageItem({ state, id: 'char:c-1' }, { dx: 50, dz: -50 });
    const moved = state.items.find((item) => item.id === 'char:c-1');
    expect(moved).toBeDefined();
    if (moved) {
      const extents = computeRotatedHalfExtents(moved, moved.rotationDeg);
      expect(moved.x + extents.halfW).toBeLessThanOrEqual(ROOM_HALF_W);
      expect(moved.z - extents.halfD).toBeGreaterThanOrEqual(-ROOM_HALF_D);
    }
    expect(state.isDirty).toBe(true);

    // Rotating a rectangular table near a wall re-clamps it inside the room bounds
    state = moveStageItem({ state, id: 'prop:table-0' }, { dx: 0, dz: 50 });
    state = rotateStageItem({ state, id: 'prop:table-0' }, 90);
    const rotatedTable = state.items.find((item) => item.id === 'prop:table-0');
    expect(rotatedTable).toBeDefined();
    if (rotatedTable) {
      const extents = computeRotatedHalfExtents(rotatedTable, rotatedTable.rotationDeg);
      expect(rotatedTable.z + extents.halfD).toBeLessThanOrEqual(ROOM_HALF_D);
    }

    state = rotateStageItem({ state, id: 'char:c-1' }, -400);
    expect(state.items.find((item) => item.id === 'char:c-1')?.rotationDeg).toBeGreaterThanOrEqual(
      0,
    );

    state = centerStageItem({ state, id: 'char:c-1' });
    expect(state.items.find((item) => item.id === 'char:c-1')?.x).toBe(0);

    state = selectStageItem(state, 'prop:table-0');
    expect(state.selectedId).toBe('prop:table-0');

    state = addStageProp(state, { propType: 'chair', label: 'Chair' });
    const chairId = state.selectedId ?? '';
    expect(state.items.some((item) => item.id === chairId)).toBe(true);

    state = removeStageProp({ state, id: chairId });
    expect(state.items.some((item) => item.id === chairId)).toBe(false);

    state = resetStage(state);
    expect(state.items).toEqual(state.initialItems);
    expect(state.isDirty).toBe(false);

    state = undoStage(state);
    expect(state.isDirty).toBe(true);
  });

  it('falls back to two temporary actors when cast is empty and caps total props', () => {
    let state = createInitialStageState({
      projectIdentity: null,
      section: makeSection(),
      characters: [],
      fallbackActorLabels: ['Actor 1', 'Actor 2'],
      defaultTableLabel: 'Table',
    });
    expect(state.items.map((i) => i.label)).toEqual(['Table', 'Actor 1', 'Actor 2']);

    for (let i = 0; i < MAX_STAGE_ITEMS + 5; i += 1) {
      state = addStageProp(state, { propType: 'pillar', label: 'Pillar' });
    }
    expect(state.items.length).toBe(MAX_STAGE_ITEMS);
  });

  it('resolves unique place label without fabricating missing or ambiguous places and frames cameras', () => {
    const world = makeWorld('w-1', 'Northlands', 'loc-1', 'North Gate');
    const location = world.locations?.[0];
    expect(location).toBeDefined();
    if (!location) return;
    expect(
      resolveStagePlaceLabel({
        resolution: { status: 'unique', match: { world, location, occurrenceKey: 'k' } },
        fallbackRoomLabel: 'Neutral room',
        untitledLocationLabel: 'Untitled',
      }),
    ).toBe('North Gate · Northlands');
    expect(
      resolveStagePlaceLabel({
        resolution: { status: 'unassigned' },
        fallbackRoomLabel: 'Neutral room',
        untitledLocationLabel: 'Untitled',
      }),
    ).toBe('Neutral room');

    const state = createInitialStageState({
      projectIdentity: 'p1',
      section: makeSection(),
      characters: [],
      fallbackActorLabels: ['A', 'B'],
      defaultTableLabel: 'Table',
    });
    for (const preset of ['perspective', 'overhead', 'front', 'corner'] as const) {
      const pose = computeCameraPose({ preset, items: state.items, orbitYawDeg: 30 });
      expect(pose.eye).toHaveLength(3);
      expect(pose.target).toHaveLength(3);
    }
  });
});

describe('SceneRehearsalModal and Manuscript integration', () => {
  it('supports arranging actors/props, undo/reset, dirty discard guard, and chapter isolation without mutating project', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const sectionA = makeSection({ id: 'sec-a', title: 'Scene A' });
    const sectionB = makeSection({ id: 'sec-b', title: 'Scene B' });
    store.dispatch(projectActions.setManuscript([sectionA, sectionB]));
    const beforeProject = (store.getState() as RootState).project;

    const onClose = vi.fn();
    const { rerender } = render(
      <Provider store={store}>
        <SceneRehearsalModal isOpen onClose={onClose} section={sectionA} projectIdentity="proj-1" />
      </Provider>,
    );

    // Move, rotate, add prop, undo, and trigger dirty-exit confirmation
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.moveEast' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.turnRight' }));
    await user.click(screen.getByRole('button', { name: '+ manuscript.rehearsal.prop.chair' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.removeProp' }));
    await user.click(screen.getByRole('button', { name: 'common.undo' }));

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }));
    expect(screen.getByRole('alert')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();

    // A second Escape or close request while dirty keeps the discard bar open and blocks host drawers
    const hostDrawerEscape = vi.fn();
    window.addEventListener('keydown', hostDrawerEscape);
    try {
      await user.keyboard('{Escape}');
      expect(screen.getByRole('alert')).toBeVisible();
      expect(onClose).not.toHaveBeenCalled();
      expect(hostDrawerEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', hostDrawerEscape);
    }

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.keepEditing' }));
    expect(screen.queryByRole('alert')).toBeNull();

    // Reset returns to clean state; switching chapter resets isolated state cleanly
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.reset' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.moveNorth' }));
    rerender(
      <Provider store={store}>
        <SceneRehearsalModal isOpen onClose={onClose} section={sectionB} projectIdentity="proj-1" />
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect((store.getState() as RootState).project).toBe(beforeProject);
  });

  it('opens from Manuscript Details and restores editor focus, scroll, and selection without editing', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.setManuscript([
        makeSection({
          id: 'sec-1',
          title: 'Chapter 1',
          content: 'Line one.\nLine two.\nLine three.',
        }),
      ]),
    );
    const beforeProject = (store.getState() as RootState).project;

    // QNBS-v3: force wide desktop breakpoints in jsdom so the docked Details column mounts beside the editor.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 768px') || query.includes('min-width: 1024px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(
        <Provider store={store}>
          <ToastProvider>
            <ManuscriptView onNavigate={vi.fn()} />
          </ToastProvider>
        </Provider>,
      );

      const editor = screen.getByTestId('manuscript-editor-textarea') as HTMLTextAreaElement;
      editor.focus();
      editor.setSelectionRange(5, 9, 'backward');
      editor.scrollTop = 42;
      fireEvent.scroll(editor);

      await user.click(screen.getByRole('button', { name: 'manuscript.inspector.title' }));
      await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.openButton' }));

      await waitFor(
        () =>
          expect(screen.getByRole('heading', { name: 'manuscript.rehearsal.title' })).toBeVisible(),
        { timeout: 5000 },
      );

      await user.click(
        screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }),
      );

      await waitFor(() => expect(editor).toHaveFocus());
      expect(editor.selectionStart).toBe(5);
      expect(editor.selectionEnd).toBe(9);
      expect(editor.selectionDirection).toBe('backward');
      expect(editor.scrollTop).toBe(42);
      expect((store.getState() as RootState).project).toBe(beforeProject);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
