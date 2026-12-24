// QNBS-v3 (#480, #485): an app update must not start while any tab still has edits that are not stored.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '../../app/store';
import {
  noteHydratedState,
  noteProjectStored,
  resetStoredStateForTests,
} from '../../app/storedStateTracker';
import { watchUnstoredEdits, whenNoTabHasUnstoredEdits } from '../../app/unstoredEditsLock';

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
    await expect(whenNoTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('lets an update wait for a save that finishes in time', async () => {
    tab.edit('edited');
    const work = vi.fn(async () => undefined);
    const result = whenNoTabHasUnstoredEdits(work, 6000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(work).not.toHaveBeenCalled();
    tab.store();
    await expect(result).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('never starts an update while an edit stays unstored', async () => {
    tab.edit('edited');
    const work = vi.fn(async () => undefined);
    const result = whenNoTabHasUnstoredEdits(work, 6000);
    await vi.advanceTimersByTimeAsync(6000);
    await expect(result).resolves.toBe(false);
    tab.store();
    await vi.advanceTimersByTimeAsync(0);
    expect(work).not.toHaveBeenCalled();
  });

  it('starts the update when the browser has no Web Locks', async () => {
    tab.edit('edited');
    vi.stubGlobal('navigator', {});
    const work = vi.fn(async () => undefined);
    await expect(whenNoTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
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
    await expect(whenNoTabHasUnstoredEdits(work, 6000)).resolves.toBe(true);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
