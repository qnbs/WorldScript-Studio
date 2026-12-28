import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPersistedState } from '../../app/persistedStateFlush';
import { type RootState, setupStore } from '../../app/store';
import { useTransientUiStore } from '../../app/transientUiStore';
import { InspectorPanel } from '../../components/manuscript/InspectorPanel';
import { ReferencePanelView } from '../../components/manuscript/ReferencePanelView';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { getProjectTargetIdentity } from '../../features/project/projectIdentity';
import { projectActions } from '../../features/project/projectSlice';
import {
  buildLocationOccurrenceKey,
  buildLocationScenesIndex,
  buildSceneLocationIndex,
  canCommitSceneJump,
  resolveSceneLocation,
  selectLocationScenesIndex,
  selectSceneLocationIndex,
} from '../../features/project/sceneLocationResolver';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { useManuscriptView } from '../../hooks/useManuscriptView';
import type { StorySection, World } from '../../types';

vi.mock('../../app/persistedStateFlush', () => ({
  flushPersistedState: vi.fn().mockResolvedValue(undefined),
}));

const mockManuscriptContext: {
  t: (k: string) => string;
  language: string;
  detailsTab: 'chapter' | 'ai' | 'project';
  setDetailsTab: ReturnType<typeof vi.fn>;
  project: RootState['project']['present']['data'] | null;
  manuscript: StorySection[];
  activeSectionId: string | null;
  activeSection: StorySection | undefined;
  activeSectionStats: { wordCount: number; charCount: number; readTime: number };
} = {
  t: (k: string) => k,
  language: 'en',
  detailsTab: 'chapter',
  setDetailsTab: vi.fn(),
  project: null,
  manuscript: [],
  activeSectionId: null,
  activeSection: undefined,
  activeSectionStats: { wordCount: 6, charCount: 31, readTime: 1 },
};

vi.mock('../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => mockManuscriptContext,
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

vi.mock('../../components/manuscript/CommentsPanel', () => ({
  CommentsPanel: () => <div data-testid="comments-panel" />,
}));

vi.mock('../../components/manuscript/SceneRevisionPanel', () => ({
  SceneRevisionPanel: () => <div data-testid="revisions-panel" />,
}));

function makeWorld(
  id: string,
  name: string,
  locations: World['locations'] = [],
  description = '',
): World {
  return {
    id,
    name,
    description,
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [],
    locations,
  };
}

function makeSection(overrides: Partial<StorySection> = {}): StorySection {
  return {
    id: 'sec-1',
    title: 'At the North Gate',
    content: 'The wind rattled the iron bars.',
    act: 1,
    status: 'draft',
    ...overrides,
  };
}

function getState(store: ReturnType<typeof setupStore>): RootState {
  return store.getState() as RootState;
}

function renderReferencePanel(store: ReturnType<typeof setupStore>, section: StorySection) {
  return render(
    <Provider store={store}>
      <ReferencePanelView section={section} />
    </Provider>,
  );
}

function renderInspectorChapterTab(store: ReturnType<typeof setupStore>, section: StorySection) {
  const state = getState(store);
  mockManuscriptContext.detailsTab = 'chapter';
  mockManuscriptContext.project = state.project.present.data;
  mockManuscriptContext.manuscript = state.project.present.data.manuscript;
  mockManuscriptContext.activeSectionId = section.id;
  mockManuscriptContext.activeSection = section;
  return render(
    <Provider store={store}>
      <InspectorPanel />
    </Provider>,
  );
}

describe('Scene location resolution (#1560)', () => {
  it('resolves a unique sceneLocationId to its location and owning world without worldIds', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const longDescription =
      'Heavy oak doors reinforced with forged northern iron bars, standing watch over the narrow frozen pass beyond the outer wall of the fortress.';
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: longDescription, type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-1' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('Nordtor')).toBeInTheDocument();
    expect(screen.getByText('Nordreich')).toBeInTheDocument();
    expect(screen.getByText(`${longDescription.slice(0, 120)}…`)).toBeInTheDocument();
    expect(screen.queryByText('reference.world.empty')).not.toBeInTheDocument();
  });

  it('shows the resolved scene location inside the live manuscript InspectorPanel', () => {
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: 'Iron portcullis.', type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-1' });
    store.dispatch(projectActions.setManuscript([section]));

    renderInspectorChapterTab(store, section);

    expect(screen.getByText('sceneboard.timeline.locationLabel')).toBeInTheDocument();
    expect(screen.getByText('Nordtor')).toBeInTheDocument();
    expect(screen.getByText('Nordreich')).toBeInTheDocument();
  });

  it('labels world-only scenes with linked worlds heading instead of primary location in InspectorPanel', () => {
    const store = setupStore();
    store.dispatch(projectActions.addWorld(makeWorld('world-3', 'Schattenwelt', [], '')));
    const section = makeSection({ worldIds: ['world-3'] });
    store.dispatch(projectActions.setManuscript([section]));

    renderInspectorChapterTab(store, section);

    expect(screen.getByText('manuscript.location.linkedWorlds')).toBeInTheDocument();
    expect(screen.queryByText('sceneboard.timeline.locationLabel')).not.toBeInTheDocument();
    expect(screen.getByText('Schattenwelt')).toBeInTheDocument();
  });

  it('keeps InspectorPanel quiet when a scene has no location and no linked worlds', () => {
    const store = setupStore();
    const section = makeSection();
    store.dispatch(projectActions.setManuscript([section]));

    renderInspectorChapterTab(store, section);

    expect(screen.queryByText('sceneboard.timeline.locationLabel')).not.toBeInTheDocument();
    expect(screen.queryByText('manuscript.location.linkedWorlds')).not.toBeInTheDocument();
  });

  it('falls back to untitled location label and world description when location fields are blank', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld(
          'world-1',
          'Nordreich',
          [{ id: 'loc-unnamed', name: '', description: '', type: 'other' }],
          'Frozen northern borderlands.',
        ),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-unnamed' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('manuscript.location.untitled')).toBeInTheDocument();
    expect(screen.getByText('Nordreich')).toBeInTheDocument();
    expect(screen.getByText('Frozen northern borderlands.')).toBeInTheDocument();
  });

  it('never matches an unrelated world whose world.id collides with sceneLocationId', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(projectActions.addWorld(makeWorld('loc-1', 'Colliding World', [])));
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-real', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-1' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('Nordtor')).toBeInTheDocument();
    expect(screen.getByText('Nordreich')).toBeInTheDocument();
    expect(screen.queryByText('Colliding World')).not.toBeInTheDocument();
  });

  it('reports missing instead of selecting an unrelated world whose world.id equals sceneLocationId', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(projectActions.addWorld(makeWorld('loc-only-world-id', 'Colliding World', [])));
    const section = makeSection({ sceneLocationId: 'loc-only-world-id' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('manuscript.location.missing')).toBeInTheDocument();
    expect(screen.queryByText('Colliding World')).not.toBeInTheDocument();
  });

  it('matches whitespace-padded location IDs verbatim without normalizing onto a trimmed ID', () => {
    const index = buildSceneLocationIndex(
      [
        makeWorld('world-trimmed', 'Trimmed Realm', [
          { id: 'loc-1', name: 'Trimmed Gate', description: '', type: 'castle' },
        ]),
        makeWorld('world-padded', 'Padded Realm', [
          { id: ' loc-1 ', name: 'Padded Gate', description: '', type: 'castle' },
        ]),
      ],
      'id:proj:gen:0',
    );

    const paddedMatch = resolveSceneLocation(index, ' loc-1 ');
    expect(paddedMatch.status).toBe('unique');
    if (paddedMatch.status === 'unique') {
      expect(paddedMatch.match.location.name).toBe('Padded Gate');
      expect(paddedMatch.match.world.id).toBe('world-padded');
    }

    const indexWithoutPadded = buildSceneLocationIndex(
      [
        makeWorld('world-trimmed', 'Trimmed Realm', [
          { id: 'loc-1', name: 'Trimmed Gate', description: '', type: 'castle' },
        ]),
      ],
      'id:proj:gen:0',
    );
    expect(resolveSceneLocation(indexWithoutPadded, ' loc-1 ')).toEqual({
      status: 'missing',
      locationId: ' loc-1 ',
    });
  });

  it('distinguishes identically named locations in different worlds by location ID', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: 'North realm gate', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-2', 'Südreich', [
          { id: 'loc-2', name: 'Nordtor', description: 'South realm gate', type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-1' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('Nordreich')).toBeInTheDocument();
    expect(screen.getByText('North realm gate')).toBeInTheDocument();
    expect(screen.queryByText('Südreich')).not.toBeInTheDocument();
    expect(screen.queryByText('South realm gate')).not.toBeInTheDocument();
  });

  it('surfaces ambiguity when two worlds contain the same location ID and does not let worldIds auto-pick', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-dup', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-2', 'Südreich', [
          { id: 'loc-dup', name: '', description: '', type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-dup', worldIds: ['world-1'] });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('manuscript.location.ambiguous')).toBeInTheDocument();
    expect(screen.getByText('Nordtor')).toBeInTheDocument();
    expect(screen.getByText('manuscript.location.untitled')).toBeInTheDocument();
    expect(screen.getByText('manuscript.location.linkedWorlds')).toBeInTheDocument();
    expect(getState(store).project.present.data.manuscript[0]?.sceneLocationId).toBe('loc-dup');
  });

  it('surfaces ambiguity when a single world contains duplicate location IDs', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-dup', name: 'Inneres Tor', description: '', type: 'castle' },
          { id: 'loc-dup', name: 'Äußeres Tor', description: '', type: 'castle' },
        ]),
      ),
    );
    const section = makeSection({ sceneLocationId: 'loc-dup' });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('manuscript.location.ambiguous')).toBeInTheDocument();
    expect(screen.getByText('Inneres Tor')).toBeInTheDocument();
    expect(screen.getByText('Äußeres Tor')).toBeInTheDocument();
  });

  it('preserves independent direct worldIds alongside a resolved sceneLocationId', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.addWorld(makeWorld('world-3', 'Schattenwelt', [], 'Independent world link.')),
    );
    const section = makeSection({
      sceneLocationId: 'loc-1',
      worldIds: ['world-3', 'world-3', 'world-missing'],
    });
    store.dispatch(projectActions.setManuscript([section]));

    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('Nordtor')).toBeInTheDocument();
    expect(screen.getByText('Nordreich')).toBeInTheDocument();
    expect(screen.getByText('manuscript.location.linkedWorlds')).toBeInTheDocument();
    expect(screen.getAllByText('Schattenwelt')).toHaveLength(1);
    expect(screen.getByText('Independent world link.')).toBeInTheDocument();
  });

  it('handles missing location without mutating state or creating undo history, and does not rescan on text edits', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const section = makeSection({ sceneLocationId: 'loc-deleted' });
    store.dispatch(projectActions.setManuscript([section]));
    store.dispatch(ActionCreators.clearHistory());

    const indexBeforeEdit = selectSceneLocationIndex(getState(store));
    renderReferencePanel(store, section);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));

    expect(screen.getByText('manuscript.location.missing')).toBeInTheDocument();
    expect(getState(store).project.past).toHaveLength(0);
    expect(getState(store).project.present.data.manuscript[0]?.sceneLocationId).toBe('loc-deleted');

    store.dispatch(
      projectActions.updateManuscriptSection({
        id: 'sec-1',
        changes: { content: 'A very long revised chapter body.' },
      }),
    );
    expect(selectSceneLocationIndex(getState(store))).toBe(indexBeforeEdit);
  });

  it('isolates reused section and location IDs across a project switch', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-a', 'Projekt A Welt', [
          { id: 'loc-1', name: 'Nordtor A', description: '', type: 'castle' },
        ]),
      ),
    );
    const sectionA = makeSection({ id: 'sec-1', sceneLocationId: 'loc-1' });
    store.dispatch(projectActions.setManuscript([sectionA]));

    const { rerender } = renderReferencePanel(store, sectionA);
    await user.click(screen.getByRole('tab', { name: 'reference.tabs.world' }));
    expect(screen.getByText('Nordtor A')).toBeInTheDocument();

    const importedProject = {
      ...getState(store).project.present.data,
      id: 'project-b',
      title: 'Project B',
      worlds: {
        ids: ['world-b'],
        entities: {
          'world-b': makeWorld('world-b', 'Projekt B Welt', [
            { id: 'loc-1', name: 'Südtor B', description: '', type: 'castle' },
          ]),
        },
      },
      manuscript: [makeSection({ id: 'sec-1', sceneLocationId: 'loc-1' })],
    };
    const importFile = new File(['{}'], 'project-b.json', { type: 'application/json' });
    store.dispatch(
      importProjectThunk.fulfilled(importedProject, 'req-b', importFile, {
        replacementCarrier: null,
      }),
    );

    const sectionB = getState(store).project.present.data.manuscript[0] as StorySection;
    rerender(
      <Provider store={store}>
        <ReferencePanelView section={sectionB} />
      </Provider>,
    );

    expect(screen.getByText('Südtor B')).toBeInTheDocument();
    expect(screen.getByText('Projekt B Welt')).toBeInTheDocument();
    expect(screen.queryByText('Nordtor A')).not.toBeInTheDocument();
    expect(screen.queryByText('Projekt A Welt')).not.toBeInTheDocument();
  });

  it('handles prototype-named location IDs, blank IDs, and missing locations array safely', () => {
    const legacyWorldWithoutLocations: World = {
      ...makeWorld('world-legacy', 'Legacy Realm', []),
      locations: undefined as unknown as World['locations'],
    };
    const index = buildSceneLocationIndex(
      [
        legacyWorldWithoutLocations,
        makeWorld('world-1', 'Edge Realm', [
          { id: '', name: 'Blank ID', description: '', type: 'other' },
          { id: '__proto__', name: 'Proto Gate', description: '', type: 'other' },
        ]),
      ],
      'id:proj:gen:0',
    );
    expect(resolveSceneLocation(index, '   ')).toEqual({ status: 'unassigned' });
    const resolution = resolveSceneLocation(index, '__proto__');
    expect(resolution.status).toBe('unique');
    if (resolution.status === 'unique') {
      expect(resolution.match.location.name).toBe('Proto Gate');
    }
    expect(resolveSceneLocation(index, 'constructor')).toEqual({
      status: 'missing',
      locationId: 'constructor',
    });
  });
});

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('World location reverse scenes and guarded navigation (#1560)', () => {
  afterEach(() => {
    vi.mocked(flushPersistedState).mockReset().mockResolvedValue(undefined);
    useTransientUiStore.getState().setPendingManuscriptTarget(null);
  });

  it('indexes definite vs ambiguous scenes in manuscript order without copying content', () => {
    const worlds: World[] = [
      makeWorld('world-1', 'Nordreich', [
        { id: 'loc-1', name: 'Nordtor', description: '', type: 'castle' },
        { id: 'loc-same-name', name: 'Marktplatz', description: '', type: 'city' },
        { id: 'loc-dup-within', name: 'Turm Ost', description: '', type: 'castle' },
        { id: 'loc-dup-within', name: 'Turm West', description: '', type: 'castle' },
        { id: 'loc-dup-across', name: 'Hafen Nord', description: '', type: 'city' },
        { id: '__proto__', name: 'Proto Gate', description: '', type: 'other' },
      ]),
      makeWorld('world-2', 'Südreich', [
        { id: 'loc-other-id', name: 'Marktplatz', description: '', type: 'city' },
        { id: 'loc-dup-across', name: 'Hafen Süd', description: '', type: 'city' },
      ]),
    ];
    const locationIndex = buildSceneLocationIndex(worlds, 'id:p1:gen:0');
    const manuscript: StorySection[] = [
      makeSection({
        id: 'sec-1',
        title: 'Opening',
        content: 'Long chapter 1',
        sceneLocationId: 'loc-1',
      }),
      makeSection({ id: 'sec-2', title: 'Unassigned', content: 'No place' }),
      makeSection({
        id: 'sec-3',
        title: 'Return',
        content: 'Long chapter 3',
        sceneLocationId: 'loc-1',
      }),
      makeSection({
        id: 'sec-4',
        title: 'Market A',
        content: 'A',
        sceneLocationId: 'loc-same-name',
      }),
      makeSection({
        id: 'sec-5',
        title: 'Within Dup',
        content: 'W',
        sceneLocationId: 'loc-dup-within',
      }),
      makeSection({
        id: 'sec-6',
        title: 'Across Dup',
        content: 'X',
        sceneLocationId: 'loc-dup-across',
      }),
      makeSection({ id: 'sec-7', title: 'Missing', content: 'M', sceneLocationId: 'loc-missing' }),
      makeSection({ id: 'sec-8', title: 'Proto', content: 'P', sceneLocationId: '__proto__' }),
    ];

    const index = buildLocationScenesIndex(manuscript, locationIndex);
    const loc1 = index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', 'loc-1', 0));
    expect(loc1?.definite).toEqual([
      { id: 'sec-1', title: 'Opening', order: 1 },
      { id: 'sec-3', title: 'Return', order: 3 },
    ]);
    expect(loc1?.ambiguous).toEqual([]);
    expect(loc1?.definite[0] && 'content' in loc1.definite[0]).toBe(false);

    // Identical name with distinct ID only matches the exact ID.
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', 'loc-same-name', 1))
        ?.definite,
    ).toEqual([{ id: 'sec-4', title: 'Market A', order: 4 }]);
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-2', 'loc-other-id', 0)),
    ).toBeUndefined();

    // Duplicate ID within one world and across two worlds stay ambiguous, never definite.
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', 'loc-dup-within', 2)),
    ).toEqual({
      definite: [],
      ambiguous: [{ id: 'sec-5', title: 'Within Dup', order: 5 }],
    });
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', 'loc-dup-within', 3)),
    ).toEqual({
      definite: [],
      ambiguous: [{ id: 'sec-5', title: 'Within Dup', order: 5 }],
    });
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', 'loc-dup-across', 4)),
    ).toEqual({
      definite: [],
      ambiguous: [{ id: 'sec-6', title: 'Across Dup', order: 6 }],
    });
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-2', 'loc-dup-across', 1)),
    ).toEqual({
      definite: [],
      ambiguous: [{ id: 'sec-6', title: 'Across Dup', order: 6 }],
    });
    expect(
      index.byOccurrenceKey.get(buildLocationOccurrenceKey('world-1', '__proto__', 5))?.definite,
    ).toEqual([{ id: 'sec-8', title: 'Proto', order: 8 }]);
  });

  it('lists scenes in manuscript order, flushes pre-debounce edits, locks fields during flush, and ignores double-activation', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const onNavigate = vi.fn();
    const deferredFlush = createDeferred();
    vi.mocked(flushPersistedState).mockReturnValueOnce(deferredFlush.promise);

    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: 'Iron gate', type: 'castle' },
          { id: 'loc-2', name: 'Eishafen', description: 'Frozen port', type: 'city' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'First Watch', sceneLocationId: 'loc-1' }),
        makeSection({ id: 'sec-2', title: 'Road South' }),
        makeSection({ id: 'sec-3', title: 'Final Stand', sceneLocationId: 'loc-1' }),
      ]),
    );

    const reverseIndex = selectLocationScenesIndex(getState(store));
    expect(
      reverseIndex.byOccurrenceKey
        .get(buildLocationOccurrenceKey('world-1', 'loc-1', 0))
        ?.definite.map((s) => s.id),
    ).toEqual(['sec-1', 'sec-3']);

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={onNavigate} />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    const nameInput = screen.getByLabelText('worlds.edit.name');
    await user.clear(nameInput);
    // Exercise IME composition before the 750ms debounce fires.
    fireEvent.compositionStart(nameInput);
    fireEvent.change(nameInput, { target: { value: 'Nordreich 東京' } });
    fireEvent.compositionEnd(nameInput, { data: 'Nordreich 東京' });

    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    expect(screen.getByText('worlds.locations.scenesEmpty')).toBeInTheDocument();

    const sceneButtons = screen.getAllByRole('button', { name: /worlds\.locations\.openScene/ });
    expect(sceneButtons).toHaveLength(2);
    expect(sceneButtons[0]).toHaveTextContent('1.First Watch');
    expect(sceneButtons[1]).toHaveTextContent('3.Final Stand');

    // Trigger via keyboard Enter before 750ms debounce fires; double-press must not double-flush.
    sceneButtons[1]?.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');

    expect(flushPersistedState).toHaveBeenCalledTimes(1);
    expect(nameInput).toHaveAttribute('readonly');
    const flushedState = vi.mocked(flushPersistedState).mock.calls[0]?.[0];
    expect(flushedState?.project.present.data.worlds.entities['world-1']?.name).toBe(
      'Nordreich 東京',
    );
    expect(onNavigate).not.toHaveBeenCalled();

    deferredFlush.resolve();
    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('manuscript');
    });
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toEqual({
      sectionId: 'sec-3',
      projectIdentity: getProjectTargetIdentity(getState(store).project.present),
    });
  });

  it('surfaces ambiguous reverse scene matches with a note in WorldAtlas without mutating stored references', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-dup', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-2', 'Südreich', [
          { id: 'loc-dup', name: 'Südtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'Border Clash', sceneLocationId: 'loc-dup' }),
      ]),
    );

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={vi.fn()} />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    expect(screen.getByRole('note')).toHaveTextContent('manuscript.location.ambiguous');
    expect(screen.getByRole('button', { name: /Border Clash/ })).toBeInTheDocument();
    expect(getState(store).project.present.data.manuscript[0]?.sceneLocationId).toBe('loc-dup');
  });

  it('cancels jump A on atlas dismiss and prevents late A settlement from interfering with jump B', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const onNavigate = vi.fn();
    const flushA = createDeferred();
    const flushB = createDeferred();
    const flushAFail = createDeferred();
    vi.mocked(flushPersistedState)
      .mockReturnValueOnce(flushA.promise)
      .mockReturnValueOnce(flushB.promise)
      .mockReturnValueOnce(flushAFail.promise);

    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-a', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-2', 'Südreich', [
          { id: 'loc-b', name: 'Südtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-a', title: 'Scene A', sceneLocationId: 'loc-a' }),
        makeSection({ id: 'sec-b', title: 'Scene B', sceneLocationId: 'loc-b' }),
      ]),
    );

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={onNavigate} />
        </ToastProvider>
      </Provider>,
    );

    // Start jump A in Nordreich, then dismiss with Escape before A resolves.
    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    await user.click(screen.getByRole('button', { name: /Scene A/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    // Open Südreich and start jump B while A is still pending.
    await user.click(screen.getByRole('button', { name: /Südreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    await user.click(screen.getByRole('button', { name: /Scene B/ }));

    // A resolves late: must not navigate, close B's dialog, or clear B's busy state.
    await act(async () => {
      flushA.resolve();
      await Promise.resolve();
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scene B/ })).toHaveAttribute('aria-busy', 'true');

    // Now B resolves cleanly and navigates to Scene B.
    flushB.resolve();
    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('manuscript');
    });
    expect(useTransientUiStore.getState().pendingManuscriptTarget?.sectionId).toBe('sec-b');

    // Late rejection from a dismissed jump must not show a spurious error toast.
    onNavigate.mockClear();
    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    await user.click(screen.getByRole('button', { name: /Scene A/ }));
    await user.keyboard('{Escape}');
    await act(async () => {
      flushAFail.reject(new Error('stale failure'));
      await Promise.resolve();
    });
    expect(screen.queryByText('worlds.locations.openSceneFailed')).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('keeps WorldAtlas open with edits and focus intact when saving fails before navigation', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const onNavigate = vi.fn();
    vi.mocked(flushPersistedState).mockRejectedValueOnce(new Error('disk full'));

    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: 'Original note', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'Opening', sceneLocationId: 'loc-1' }),
      ]),
    );

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={onNavigate} />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));

    const descBox = screen.getByPlaceholderText('worlds.edit.locationDescPlaceholder');
    await user.type(descBox, ' + unsaved edit');

    const sceneBtn = screen.getByRole('button', { name: /Opening/ });
    await user.click(sceneBtn);

    await waitFor(() => {
      expect(screen.getByText('worlds.locations.openSceneFailed')).toBeInTheDocument();
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(descBox).toHaveValue('Original note + unsaved edit');
    expect(descBox).not.toHaveAttribute('readonly');
    expect(document.activeElement).toBe(sceneBtn);
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
  });

  it('aborts scene jump if the project switches, the scene is unlinked, or the scene is deleted while flushing', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const onNavigate = vi.fn();

    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'Opening', sceneLocationId: 'loc-1' }),
        makeSection({ id: 'sec-2', title: 'Vanishing Scene', sceneLocationId: 'loc-1' }),
        makeSection({ id: 'sec-3', title: 'Unlinked Scene', sceneLocationId: 'loc-1' }),
      ]),
    );

    // Case 1: target scene deleted during async flush.
    vi.mocked(flushPersistedState).mockImplementationOnce(async () => {
      store.dispatch(projectActions.deleteManuscriptSection('sec-2'));
    });

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={onNavigate} />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    await user.click(screen.getByRole('button', { name: /Vanishing Scene/ }));

    await waitFor(() => {
      expect(flushPersistedState).toHaveBeenCalledTimes(1);
    });
    expect(onNavigate).not.toHaveBeenCalled();

    // Case 2: scene unlinked from location during async flush.
    vi.mocked(flushPersistedState).mockImplementationOnce(async () => {
      store.dispatch(
        projectActions.updateManuscriptSection({
          id: 'sec-3',
          changes: { sceneLocationId: undefined },
        }),
      );
    });
    await user.click(screen.getByRole('button', { name: /Unlinked Scene/ }));
    await waitFor(() => {
      expect(flushPersistedState).toHaveBeenCalledTimes(2);
    });
    expect(onNavigate).not.toHaveBeenCalled();

    // Case 3: active project switches during async flush.
    vi.mocked(flushPersistedState).mockImplementationOnce(async () => {
      const otherProject = {
        ...getState(store).project.present.data,
        id: 'project-other',
        title: 'Other Project',
        manuscript: [makeSection({ id: 'sec-1', title: 'Other Project Scene' })],
      };
      const file = new File(['{}'], 'other.json', { type: 'application/json' });
      store.dispatch(
        importProjectThunk.fulfilled(otherProject, 'req-other', file, {
          replacementCarrier: null,
        }),
      );
    });

    await user.click(screen.getByRole('button', { name: /Opening/ }));
    await waitFor(() => {
      expect(flushPersistedState).toHaveBeenCalledTimes(3);
    });
    expect(onNavigate).not.toHaveBeenCalled();
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
  });

  it('renders read-only scene list entries cleanly when WorldView has no onNavigate handler', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-1', name: 'Nordtor', description: '', type: 'castle' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: '', sceneLocationId: 'loc-1' }),
      ]),
    );

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));
    expect(screen.getByText('manuscript.location.untitled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /worlds\.locations\.openScene/ })).toBeNull();
  });

  it('opens the exact pending manuscript target, focuses the editor, and preserves focus against App landmark focus', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-1', title: 'Chapter 1', content: '' }),
        makeSection({ id: 'sec-2', title: 'Chapter 2', content: '' }),
      ]),
    );
    const liveIdentity = getProjectTargetIdentity(getState(store).project.present);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <ToastProvider>{children}</ToastProvider>
      </Provider>
    );

    // Mount a <main> landmark + textarea to verify editor focus survives App's landmark focus check.
    const main = document.createElement('main');
    main.tabIndex = -1;
    const editor = document.createElement('textarea');
    main.appendChild(editor);
    document.body.appendChild(main);

    try {
      useTransientUiStore
        .getState()
        .setPendingManuscriptTarget({ sectionId: 'sec-2', projectIdentity: liveIdentity });

      const { result, unmount } = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), {
        wrapper,
      });
      result.current.editorRef.current = editor;
      act(() => {
        useTransientUiStore
          .getState()
          .setPendingManuscriptTarget({ sectionId: 'sec-2', projectIdentity: liveIdentity });
      });

      expect(result.current.activeSection?.id).toBe('sec-2');
      expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
      expect(document.activeElement).toBe(editor);

      // Simulate App.tsx's rAF landmark focus guard: activeElement is inside <main>, so focus stays in editor.
      if (
        !(document.activeElement instanceof HTMLElement && main.contains(document.activeElement))
      ) {
        main.focus();
      }
      expect(document.activeElement).toBe(editor);
      await user.keyboard('A');
      expect(editor.value).toBe('A');
      unmount();

      // Stale project identity is rejected and falls back to Chapter 1.
      act(() => {
        useTransientUiStore
          .getState()
          .setPendingManuscriptTarget({ sectionId: 'sec-2', projectIdentity: 'id:other:gen:99' });
      });
      const staleHook = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });
      expect(staleHook.result.current.activeSection?.id).toBe('sec-1');
      expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
      staleHook.unmount();
    } finally {
      main.remove();
    }
  });

  it('rejects a scene that became ambiguous before the lazy manuscript view mounted', () => {
    const store = setupStore();
    const first = makeSection({ id: 'sec-1', title: 'Chapter 1', content: '' });
    const target = makeSection({ id: 'sec-2', title: 'Chapter 2', content: '' });
    store.dispatch(projectActions.setManuscript([first, target]));
    const projectIdentity = getProjectTargetIdentity(getState(store).project.present);
    useTransientUiStore.getState().setPendingManuscriptTarget({
      sectionId: target.id,
      projectIdentity,
    });

    store.dispatch(
      projectActions.setManuscript([first, target, { ...target, title: 'Duplicate chapter' }]),
    );

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>
        <ToastProvider>{children}</ToastProvider>
      </Provider>
    );
    const { result } = renderHook(() => useManuscriptView({ onNavigate: vi.fn() }), { wrapper });

    expect(result.current.activeSection?.id).toBe(first.id);
    expect(useTransientUiStore.getState().pendingManuscriptTarget).toBeNull();
  });

  it('isolates colon-containing world and location IDs in reverse scene lookup', () => {
    const worlds: World[] = [
      makeWorld('a:b', 'World AB', [{ id: 'c', name: 'Place C', description: '', type: 'city' }]),
      makeWorld('a', 'World A', [{ id: 'b:c', name: 'Place BC', description: '', type: 'city' }]),
    ];
    const index = buildSceneLocationIndex(worlds, 'id:p1:gen:0');
    const manuscript: StorySection[] = [
      makeSection({ id: 'sec-1', title: 'Scene 1', sceneLocationId: 'c' }),
      makeSection({ id: 'sec-2', title: 'Scene 2', sceneLocationId: 'b:c' }),
    ];

    const reverse = buildLocationScenesIndex(manuscript, index);
    const key1 = buildLocationOccurrenceKey('a:b', 'c', 0);
    const key2 = buildLocationOccurrenceKey('a', 'b:c', 0);
    expect(key1).not.toBe(key2);
    expect(reverse.byOccurrenceKey.get(key1)?.definite.map((s) => s.id)).toEqual(['sec-1']);
    expect(reverse.byOccurrenceKey.get(key2)?.definite.map((s) => s.id)).toEqual(['sec-2']);
  });

  it('refuses scene jumps when duplicate manuscript section IDs exist', () => {
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-a', name: 'A', description: '', type: 'city' },
          { id: 'loc-b', name: 'B', description: '', type: 'city' },
        ]),
      ),
    );
    store.dispatch(
      projectActions.setManuscript([
        makeSection({ id: 'sec-dup', title: 'Scene A', sceneLocationId: 'loc-a' }),
        makeSection({ id: 'sec-dup', title: 'Scene B', sceneLocationId: 'loc-b' }),
      ]),
    );

    const state = getState(store);
    const identity = getProjectTargetIdentity(state.project.present);
    expect(identity).not.toBeNull();
    if (!identity) throw new Error('expected project identity');
    expect(
      canCommitSceneJump(state, identity, {
        sectionId: 'sec-dup',
        worldId: 'world-1',
        locationId: 'loc-a',
      }),
    ).toBe(false);
    expect(
      canCommitSceneJump(state, identity, {
        sectionId: 'sec-dup',
        worldId: 'world-1',
        locationId: 'loc-b',
      }),
    ).toBe(false);
  });

  it('keeps later location name inputs mounted when an earlier location is deleted', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.addWorld(
        makeWorld('world-1', 'Nordreich', [
          { id: 'loc-a', name: 'Alpha', description: '', type: 'city' },
          { id: 'loc-b', name: 'Beta', description: '', type: 'city' },
        ]),
      ),
    );

    render(
      <Provider store={store}>
        <ToastProvider>
          <WorldView onNavigate={vi.fn()} />
        </ToastProvider>
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: /Nordreich/ }));
    await user.click(screen.getByRole('tab', { name: 'worlds.tabs.locations' }));

    const betaInputBefore = screen.getByDisplayValue('Beta');
    const alphaHeaderRow = screen.getByDisplayValue('Alpha').closest('.justify-between');
    const deleteAlphaBtn = alphaHeaderRow?.querySelector('button');
    expect(deleteAlphaBtn).not.toBeNull();
    await user.click(deleteAlphaBtn as HTMLButtonElement);

    const betaInputAfter = screen.getByDisplayValue('Beta');
    expect(betaInputAfter).toBe(betaInputBefore);
  });
});
