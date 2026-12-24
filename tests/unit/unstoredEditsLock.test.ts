// QNBS-v3 (#480, #485): an app update must not start while any tab still has edits that are not stored.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '../../app/store';
import {
  noteHydratedState,
  noteProjectStored,
  resetStoredStateForTests,
} from '../../app/storedStateTracker';
import { watchUnstoredEdits, whenNoOtherTabHasUnstoredEdits } from '../../app/unstoredEditsLock';

type Work = () => Promise<void>;
interface Waiting {
  mode: 'shared' | 'exclusive';
  run: () => void;
}

/** The part of the Web Locks API used here, for one lock name: first come, first served. */
class FakeLocks {
  held: string[] = [];
  private queue: Waiting[] = [];

  request(
    _name: string,
    options: { mode: 'shared' | 'exclusive'; signal?: AbortSignal },
    work: Work,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const entry: Waiting = {
        mode: options.mode,
        run: () => {
          this.held.push(options.mode);
          work()
            .then(resolve, reject)
            .finally(() => {
              this.held.splice(this.held.indexOf(options.mode), 1);
              this.next();
            });
        },
      };
      this.queue.push(entry);
      options.signal?.addEventListener('abort', () => {
        const position = this.queue.indexOf(entry);
        if (position < 0) return;
        this.queue.splice(position, 1);
        reject(new DOMException('aborted', 'AbortError'));
        this.next();
      });
      this.next();
    });
  }

  query() {
    return Promise.resolve({
      pending: this.queue.map(({ mode }) => ({ name: 'worldscript-unstored-edits', mode })),
    });
  }

  /** Another tab with unstored edits. Returns what happens when it stores them. */
  otherTab(): () => void {
    let store = (): void => undefined;
    const unstored = new Promise<void>((resolve) => {
      store = resolve;
    });
    void this.request('', { mode: 'shared' }, () => unstored);
    return () => store();
  }

  private next(): void {
    const first = this.queue[0];
    if (!first) return;
    const free = first.mode === 'shared' ? !this.held.includes('exclusive') : !this.held.length;
    if (!free) return;
    this.queue.shift();
    first.run();
    this.next();
  }
}

const versionControl = { branches: [], snapshots: [], currentBranchId: 'main' };
const settings = {};
const makeState = (text: string): RootState =>
  ({ project: { present: { text } }, versionControl, settings }) as unknown as RootState;

function openTab() {
  let state = makeState('stored');
  noteHydratedState(state);
  const listeners = new Set<() => void>();
  const stop = watchUnstoredEdits({
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  return {
    stop,
    edit: (text: string) => {
      state = makeState(text);
      for (const listener of listeners) listener();
    },
    store: () => noteProjectStored(state),
  };
}

let locks: FakeLocks;
let tab: ReturnType<typeof openTab>;

beforeEach(() => {
  vi.useFakeTimers();
  resetStoredStateForTests();
  locks = new FakeLocks();
  vi.stubGlobal('navigator', { locks });
  tab = openTab();
});
afterEach(() => {
  tab.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('unstored edits lock', () => {
  it('is held from an edit until that edit is stored', async () => {
    expect(locks.held).toEqual([]);
    tab.edit('edited');
    tab.edit('edited more');
    expect(locks.held).toEqual(['shared']);
    tab.store();
    await vi.advanceTimersByTimeAsync(0);
    expect(locks.held).toEqual([]);
  });

  it('already counts typing that has not reached the store', async () => {
    document.dispatchEvent(new Event('input'));
    expect(locks.held).toEqual(['shared']);
    await vi.advanceTimersByTimeAsync(1600);
    expect(locks.held).toEqual([]);
  });

  it('lets an update start at once when nothing is unstored', async () => {
    const work = vi.fn(async () => undefined);
    await expect(whenNoOtherTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('lets an update wait for a save in another tab that finishes in time', async () => {
    const store = locks.otherTab();
    const work = vi.fn(async () => undefined);
    const result = whenNoOtherTabHasUnstoredEdits(work, 6000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(work).not.toHaveBeenCalled();
    store();
    await expect(result).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('also waits for a tab that got new edits after the question', async () => {
    const storeFirst = locks.otherTab();
    const work = vi.fn(async () => undefined);
    const result = whenNoOtherTabHasUnstoredEdits(work, 6000);
    const storeSecond = locks.otherTab();
    storeFirst();
    await vi.advanceTimersByTimeAsync(1000);
    expect(work).not.toHaveBeenCalled();
    storeSecond();
    await expect(result).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('is not held up by typing in this tab, which holds the lock again afterwards', async () => {
    tab.edit('edited');
    let finish = (): void => undefined;
    const work = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const result = whenNoOtherTabHasUnstoredEdits(work, 6000);
    await vi.advanceTimersByTimeAsync(0);
    expect(work).toHaveBeenCalledTimes(1);
    tab.edit('edited more');
    expect(locks.held).toEqual(['exclusive']);
    finish();
    await expect(result).resolves.toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(locks.held).toEqual(['shared']);
  });

  it('leaves the queue when its edits are stored before the lock was granted', async () => {
    let finish = (): void => undefined;
    void locks.request(
      '',
      { mode: 'exclusive' },
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    tab.edit('edited');
    expect((await locks.query()).pending).toHaveLength(1);
    tab.store();
    expect((await locks.query()).pending).toEqual([]);
    finish();
  });

  it('never starts an update while an edit in another tab stays unstored', async () => {
    const store = locks.otherTab();
    const work = vi.fn(async () => undefined);
    const result = whenNoOtherTabHasUnstoredEdits(work, 6000);
    await vi.advanceTimersByTimeAsync(6000);
    await expect(result).resolves.toBe(false);
    store();
    await vi.advanceTimersByTimeAsync(0);
    expect(work).not.toHaveBeenCalled();
  });

  it('starts the update when the browser has no Web Locks', async () => {
    tab.edit('edited');
    vi.stubGlobal('navigator', {});
    const work = vi.fn(async () => undefined);
    await expect(whenNoOtherTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('asks for the lock again at the next edit when the browser refused it', async () => {
    const request = vi.spyOn(locks, 'request').mockRejectedValueOnce(new Error('refused'));
    tab.edit('edited');
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(locks.held).toEqual([]);

    tab.edit('edited more');
    expect(locks.held).toEqual(['shared']);
  });

  it('starts the update when the browser refuses the lock', async () => {
    vi.stubGlobal('navigator', {
      locks: { request: vi.fn().mockRejectedValue(new DOMException('no', 'SecurityError')) },
    });
    const work = vi.fn(async () => undefined);
    await expect(whenNoOtherTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
