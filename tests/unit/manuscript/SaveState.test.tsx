import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '../../../app/store';
import {
  noteHydratedState,
  noteProjectStored,
  resetStoredStateForTests,
} from '../../../app/storedStateTracker';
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

/** A save in the background that fails. */
async function failOnce() {
  const { flushPersistedState } = await import('../../../app/persistedStateFlush');
  mocks.persist.mockRejectedValueOnce(new Error('disk full'));
  await act(() => flushPersistedState(edited).catch(() => undefined));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.persist.mockResolvedValue(undefined);
  resetStoredStateForTests();
  noteLoadedProject(null);
});
afterEach(() => noteLoadedProject(null));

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
    noteHydratedState(stored);
    const { rerender } = show(edited);
    await failOnce();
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

  it('says so when the copy of the text cannot be made', async () => {
    noteHydratedState(stored);
    show(edited);
    await failOnce();
    mocks.downloadText.mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    await userEvent.click(screen.getByRole('button', { name: 'pwa.unstored.downloadText' }));
    expect(screen.getByText('pwa.unstored.copyFailed')).toBeInTheDocument();
  });

  it('starts only one save however often the button is pressed', async () => {
    noteHydratedState(stored);
    show(edited);
    await failOnce();
    let finish: () => void = () => {};
    mocks.persist.mockClear();
    mocks.persist.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    await userEvent.click(screen.getByRole('button', { name: 'manuscript.save.again' }));
    const busy = screen.getByRole('button', { name: 'manuscript.save.saving' });
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(busy);
    await act(async () => finish());
    expect(mocks.persist).toHaveBeenCalledTimes(1);
    expect(word()).toHaveTextContent('manuscript.save.saved');
  });

  it('says "not saved" in an outdated tab and leaves the explanation to its own notice', () => {
    noteHydratedState(stored);
    show(stored);
    act(() => noteOutdatedProject());
    expect(word()).toHaveTextContent('manuscript.save.failed');
    expect(screen.queryByTestId('save-failed')).toBeNull();
  });
});
