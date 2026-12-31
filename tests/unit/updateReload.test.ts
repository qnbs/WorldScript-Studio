// QNBS-v3 (#518): an app update may never reload this page on its own while an edit is not stored.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { flush, resetting } = vi.hoisted(() => ({ flush: vi.fn(), resetting: vi.fn(() => false) }));
vi.mock('../../app/persistedStateFlush', () => ({ flushPersistedState: flush }));
vi.mock('../../services/factoryResetService', () => ({ isFactoryResetInProgress: resetting }));
const { askTabs } = vi.hoisted(() => ({ askTabs: vi.fn() }));
vi.mock('../../app/unstoredEditsLock', () => ({ whenNoOtherTabHasUnstoredEdits: askTabs }));

import { projectPersistenceCoordinator } from '../../app/persistenceCoordinator';
import type { RootState } from '../../app/store';
import {
  noteHydratedState,
  noteProjectStored,
  noteSettingsStored,
  resetStoredStateForTests,
  storedVerdict,
} from '../../app/storedStateTracker';
import { appStoreRef } from '../../app/storeRef';
import {
  getUpdateReloadStatus,
  reloadForUpdate,
  resetUpdateReloadForTests,
  retryUpdateReload,
  updateWhenStored,
  watchTyping,
} from '../../app/updateReload';

const versionControl = { branches: [], snapshots: [], currentBranchId: 'main' };
const makeState = (text: string, settings: object = {}): RootState =>
  ({ project: { present: { text } }, versionControl, settings }) as unknown as RootState;

const settings = {};
let state: RootState;
let reload: ReturnType<typeof vi.fn>;
const saves = async (saved: RootState) => {
  noteSettingsStored(saved.settings);
  noteProjectStored(saved);
};

beforeEach(() => {
  vi.useFakeTimers();
  resetUpdateReloadForTests();
  resetStoredStateForTests();
  flush.mockReset();
  resetting.mockReturnValue(false);
  reload = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload },
    writable: true,
    configurable: true,
  });
  state = makeState('stored', settings);
  noteHydratedState(state);
  appStoreRef.current = { getState: () => state, dispatch: vi.fn() as never };
});
afterEach(() => {
  appStoreRef.current = null;
  vi.useRealTimers();
});

const edit = (text: string) => {
  state = makeState(text, settings);
};

describe('storedVerdict', () => {
  it('claims nothing before any state was recorded', () => {
    resetStoredStateForTests();
    expect(storedVerdict(state)).toBe('unknown');
  });

  it('needs both the project and the settings of this very state', () => {
    edit('new');
    expect(storedVerdict(state)).toBe('unstored');
    noteProjectStored(state);
    expect(storedVerdict(state)).toBe('stored');
    state = { ...state, settings: { theme: 'x' } } as unknown as RootState;
    expect(storedVerdict(state)).toBe('unstored');
    noteSettingsStored(state.settings);
    expect(storedVerdict(state)).toBe('stored');
  });

  it('ignores the open state of the version panel', () => {
    state = { ...state, versionControl: { ...state.versionControl, isPanelOpen: true } };
    expect(storedVerdict(state)).toBe('stored');
  });
});

describe('reloadForUpdate', () => {
  it('reloads without writing when nothing changed, so a stale tab overwrites nothing', async () => {
    await reloadForUpdate('save');
    expect(flush).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stores a pending edit first', async () => {
    edit('new');
    flush.mockImplementation(saves);
    await reloadForUpdate('save');
    expect(flush).toHaveBeenCalledWith(state);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stays open when the save fails', async () => {
    edit('new');
    flush.mockRejectedValue(new Error('no space'));
    await reloadForUpdate('save');
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('stays open when the save hangs', async () => {
    edit('new');
    flush.mockReturnValue(new Promise(() => {}));
    const done = reloadForUpdate('save');
    await vi.advanceTimersByTimeAsync(8000);
    await done;
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('stays open when the save reports success but skipped the project', async () => {
    edit('new');
    flush.mockImplementation(async (saved: RootState) => noteSettingsStored(saved.settings));
    await reloadForUpdate('save');
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('saves again when an edit lands during the save', async () => {
    edit('first');
    flush.mockImplementationOnce(async (saved: RootState) => {
      await saves(saved);
      edit('second');
    });
    flush.mockImplementation(saves);
    await reloadForUpdate('save');
    expect(flush).toHaveBeenCalledTimes(2);
    expect(flush).toHaveBeenLastCalledWith(state);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits for a running save, so an undo during that save is stored as well', async () => {
    const original = state;
    edit('newer');
    const newer = state;
    let finish: () => void = () => {};
    void projectPersistenceCoordinator.enqueue(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      noteProjectStored(newer);
    });
    state = original;
    flush.mockImplementation(saves);
    const done = reloadForUpdate('save');
    await vi.advanceTimersByTimeAsync(100);
    expect(reload).not.toHaveBeenCalled();
    finish();
    await done;
    expect(flush).toHaveBeenCalledWith(original);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits for a pause in typing before it trusts the store', async () => {
    watchTyping();
    document.body.dispatchEvent(new Event('input', { bubbles: true }));
    const done = reloadForUpdate('save');
    await vi.advanceTimersByTimeAsync(1000);
    document.body.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(1400);
    expect(reload).not.toHaveBeenCalled();
    edit('typed last');
    flush.mockImplementation(saves);
    await vi.advanceTimersByTimeAsync(200);
    await done;
    expect(flush).toHaveBeenCalledWith(state);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never writes in confirm mode and stays open with a pending edit', async () => {
    edit('new');
    await reloadForUpdate('confirm');
    expect(flush).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('waits in confirm mode for a save that is still running', async () => {
    edit('new');
    let finish: () => void = () => {};
    void projectPersistenceCoordinator.enqueue(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      noteProjectStored(state);
    });
    const done = reloadForUpdate('confirm');
    await vi.advanceTimersByTimeAsync(100);
    expect(reload).not.toHaveBeenCalled();
    finish();
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stays open in confirm mode when typing starts while a save is still running', async () => {
    watchTyping();
    let finish: () => void = () => {};
    void projectPersistenceCoordinator.enqueue(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const done = reloadForUpdate('confirm');
    await vi.advanceTimersByTimeAsync(100);
    document.body.dispatchEvent(new Event('input', { bubbles: true }));
    finish();
    await vi.advanceTimersByTimeAsync(500);
    expect(reload).not.toHaveBeenCalled();
    edit('typed during the wait');
    await vi.advanceTimersByTimeAsync(1500);
    await done;
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('leaves the page to a running factory reset', async () => {
    resetting.mockReturnValue(true);
    await reloadForUpdate('save');
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('idle');
  });
});

describe('after a blocked reload', () => {
  beforeEach(async () => {
    edit('new');
    flush.mockRejectedValue(new Error('no space'));
    await reloadForUpdate('save');
  });

  it('retries on request and reloads once the save works', async () => {
    await retryUpdateReload();
    expect(getUpdateReloadStatus()).toBe('blocked');
    flush.mockImplementation(saves);
    await retryUpdateReload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('still saves when the request arrives during an automatic check', async () => {
    watchTyping();
    document.body.dispatchEvent(new Event('input', { bubbles: true }));
    noteSettingsStored(state.settings);
    noteProjectStored(state);
    edit('typed after the autosave');
    flush.mockImplementation(saves);
    const done = retryUpdateReload();
    expect(getUpdateReloadStatus()).toBe('saving');
    await vi.advanceTimersByTimeAsync(3000);
    await done;
    expect(flush).toHaveBeenLastCalledWith(state);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads by itself only when a later autosave stored everything', async () => {
    noteSettingsStored(state.settings);
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).not.toHaveBeenCalled();
    noteProjectStored(state);
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('updateWhenStored (#485)', () => {
  const start = vi.fn(async () => true);
  const allTabsStored = async (work: () => Promise<void>) => {
    await work();
    return true;
  };

  beforeEach(() => {
    start.mockReset();
    start.mockResolvedValue(true);
    askTabs.mockReset();
    askTabs.mockImplementation(allTabsStored);
  });

  it('stores this tab first, then starts the new version, which triggers the reload', async () => {
    edit('new');
    flush.mockImplementation(saves);
    const done = updateWhenStored(start);
    expect(getUpdateReloadStatus()).toBe('updating');
    await done;
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
      start.mock.invocationCallOrder[0] as number,
    );
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('updating');

    await reloadForUpdate('save');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not start the new version while this tab cannot store its edits', async () => {
    edit('new');
    flush.mockRejectedValue(new Error('no space'));
    await updateWhenStored(start);
    expect(askTabs).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');

    flush.mockImplementation(saves);
    await retryUpdateReload();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('says so when another tab still has unstored edits, and can be asked again', async () => {
    askTabs.mockResolvedValueOnce(false);
    await updateWhenStored(start);
    expect(start).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('otherTab');

    await updateWhenStored(start);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('does not retry by itself on a later autosave after another tab refused', async () => {
    edit('new');
    flush.mockRejectedValue(new Error('no space'));
    await updateWhenStored(start);
    askTabs.mockResolvedValue(false);
    noteProjectStored(state);
    await vi.advanceTimersByTimeAsync(0);
    expect(getUpdateReloadStatus()).toBe('otherTab');
    expect(askTabs).toHaveBeenCalledTimes(1);

    edit('newer');
    noteProjectStored(state);
    await vi.advanceTimersByTimeAsync(0);
    expect(askTabs).toHaveBeenCalledTimes(1);
  });

  it('stores text typed during the start before it reloads', async () => {
    flush.mockImplementation(saves);
    start.mockImplementation(async () => {
      edit('typed meanwhile');
      void reloadForUpdate('save');
      return true;
    });
    await updateWhenStored(start);
    expect(flush).toHaveBeenCalledWith(state);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not start the new version during a factory reset', async () => {
    resetting.mockReturnValue(true);
    await updateWhenStored(start);
    expect(start).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once when the new version does not start while the page is open (#478)', async () => {
    start.mockReturnValue(new Promise(() => {}));
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('asks the other tabs again before that reload, because it starts the new version for them too', async () => {
    start.mockReturnValue(new Promise(() => {}));
    askTabs.mockImplementationOnce(allTabsStored).mockResolvedValueOnce(false);
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
    expect(askTabs).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('otherTab');
  });

  it('reloads anyway when the new version takes over while it asks them', async () => {
    start.mockReturnValue(new Promise(() => {}));
    askTabs.mockImplementationOnce(allTabsStored).mockImplementationOnce(async () => {
      void reloadForUpdate('save');
      return false;
    });
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(5_000);
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload for a new version that was discarded', async () => {
    start.mockResolvedValue(false);
    await updateWhenStored(start);
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('idle');
  });

  it('stores what was typed while the new version did not start, and stays open when that fails', async () => {
    start.mockReturnValue(new Promise(() => {}));
    flush.mockRejectedValue(new Error('disk full'));
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(1_000);
    edit('typed meanwhile');
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(flush).toHaveBeenCalledWith(state);
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('stays open when what was typed meanwhile is still not stored after saving', async () => {
    start.mockReturnValue(new Promise(() => {}));
    flush.mockResolvedValue(undefined);
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(1_000);
    edit('typed meanwhile');
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(flush).toHaveBeenCalledWith(state);
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('blocked');
  });

  it('leaves the page to a factory reset that began while the new version did not start', async () => {
    start.mockReturnValue(new Promise(() => {}));
    const done = updateWhenStored(start);
    await vi.advanceTimersByTimeAsync(1_000);
    resetting.mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(reload).not.toHaveBeenCalled();
  });

  it('leaves the page open when it does not start and another tab still has unstored edits', async () => {
    askTabs.mockResolvedValue(false);
    await updateWhenStored(start);
    expect(reload).not.toHaveBeenCalled();
    expect(getUpdateReloadStatus()).toBe('otherTab');
  });
});
