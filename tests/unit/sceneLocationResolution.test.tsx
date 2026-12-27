import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { InspectorPanel } from '../../components/manuscript/InspectorPanel';
import { ReferencePanelView } from '../../components/manuscript/ReferencePanelView';
import { projectActions } from '../../features/project/projectSlice';
import {
  buildSceneLocationIndex,
  resolveSceneLocation,
  selectSceneLocationIndex,
} from '../../features/project/sceneLocationResolver';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import type { StorySection, World } from '../../types';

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
