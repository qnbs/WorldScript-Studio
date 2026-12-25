import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '../../../app/store';
import {
  noteHydratedState,
  noteProjectStored,
  resetStoredStateForTests,
} from '../../../app/storedStateTracker';
import { viewShowsSaving } from '../../../components/Header';
import { SaveNotice, SaveWord } from '../../../components/manuscript/SaveState';
import { noteLoadedProject, noteOutdatedProject } from '../../../services/browserProjectBaseline';

const mocks = vi.hoisted(() => ({
  persist: vi.fn(),
  downloadText: vi.fn(),
  state: undefined as unknown,
}));

vi.mock('../../../services/projectAutosavePersistence', () => ({
  persistProjectAutosaveSnapshot: mocks.persist,
}));
vi.mock('../../../app/settingsSave', () => ({ saveSettingsOfThisTab: vi.fn(async () => {}) }));
vi.mock('../../../services/unsavedCopy', () => ({ downloadManuscriptText: mocks.downloadText }));
vi.mock('../../../app/hooks', () => ({
  useAppSelector: (selector: (state: unknown) => unknown) => selector(mocks.state),
}));
vi.mock('../../../app/storeRef', () => ({
  appStoreRef: { current: { getState: () => mocks.state } },
}));
vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({ t: (key: string) => key }),
}));

const stateWith = (content: string) =>
  ({
    project: {
      present: { data: { id: 'p1', manuscript: [{ id: 'm1', content }] }, generation: 0 },
    },
    versionControl: { branches: [], snapshots: [], currentBranchId: 'main' },
    settings: {},
  }) as unknown as RootState;

const stored = stateWith('stored');
const edited = { ...stored, project: stateWith('edited').project } as RootState;

const view = () => (
  <>
    <SaveWord />
    <SaveNotice />
  </>
);

function show(state: RootState) {
  mocks.state = state;
  return render(view());
}

const word = () => screen.getByTestId('save-word');

/** An edit, then an attempt to save it through the same path as autosave and flush. */
async function failToSave() {
  mocks.persist.mockRejectedValueOnce(new Error('disk full'));
  await userEvent.click(screen.getByRole('button', { name: 'manuscript.save.again' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.persist.mockResolvedValue(undefined);
  resetStoredStateForTests();
  noteLoadedProject(null);
});
afterEach(() => noteLoadedProject(null));

describe('the note in the header', () => {
  const withChapters = (count: number) =>
    ({
      project: { present: { data: { manuscript: Array.from({ length: count }, () => ({})) } } },
    }) as unknown as RootState;

  it.each([
    ['manuscript', 1, true],
    ['manuscript', 0, false],
    ['dashboard', 1, false],
  ] as const)('gives way in %s with %i chapters: %s', (view, chapters, expected) => {
    expect(viewShowsSaving(withChapters(chapters), view)).toBe(expected);
  });
});

describe('state of saving in the manuscript view', () => {
  it('claims nothing while no stored state is known', () => {
    show(edited);
    expect(screen.queryByTestId('save-word')).toBeNull();
  });

  it('says "saving" from the first edit on, and "saved" only once that edit is stored', () => {
    noteHydratedState(stored);
    const { rerender } = show(stored);
    expect(word()).toHaveTextContent('manuscript.save.saved');

    mocks.state = edited;
    rerender(view());
    expect(word()).toHaveTextContent('manuscript.save.saving');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    act(() => noteProjectStored(edited));
    expect(word()).toHaveTextContent('manuscript.save.saved');
    expect(screen.getByRole('status')).toHaveTextContent('manuscript.save.saved');
  });

  it('keeps saying "not saved" after a failure until a save succeeds, and offers the text', async () => {
    const { flushPersistedState } = await import('../../../app/persistedStateFlush');
    noteHydratedState(stored);
    const { rerender } = show(edited);
    mocks.persist.mockRejectedValueOnce(new Error('disk full'));
    await act(() => flushPersistedState(edited).catch(() => undefined));
    expect(word()).toHaveTextContent('manuscript.save.failed');
    expect(screen.getByRole('alert')).toHaveTextContent('manuscript.save.failedHint');

    // Typing on does not hide the failure.
    mocks.state = { ...stored, project: stateWith('edited more').project };
    rerender(view());
    expect(word()).toHaveTextContent('manuscript.save.failed');

    await userEvent.click(screen.getByRole('button', { name: 'pwa.unstored.downloadText' }));
    expect(mocks.downloadText).toHaveBeenCalledWith(mocks.state);

    await failToSave();
    expect(screen.getByText('pwa.unstored.stillFailing')).toBeInTheDocument();
    expect(word()).toHaveTextContent('manuscript.save.failed');

    await userEvent.click(screen.getByRole('button', { name: 'manuscript.save.again' }));
    expect(word()).toHaveTextContent('manuscript.save.saved');
    expect(screen.queryByTestId('save-failed')).toBeNull();
  });

  it('says "not saved" in an outdated tab and leaves the explanation to its own notice', () => {
    noteHydratedState(stored);
    show(stored);
    act(() => noteOutdatedProject());
    expect(word()).toHaveTextContent('manuscript.save.failed');
    expect(screen.queryByTestId('save-failed')).toBeNull();
  });
});
