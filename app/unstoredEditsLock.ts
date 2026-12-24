import type { RootState } from './store';
import { storedVerdict, subscribeStoredState } from './storedStateTracker';

/**
 * QNBS-v3 (#480, #485): every tab holds this lock in shared mode while it has edits that are not stored. An app update needs it exclusively, so it cannot start while any tab still has something to lose.
 */
const LOCK_NAME = 'worldscript-unstored-edits';
// Editors may hand their text to the store with a short delay, so typing alone already counts.
const TYPING_MS = 1500;

interface WatchedStore {
  getState: () => RootState;
  subscribe: (listener: () => void) => () => void;
}

const locksAvailable = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function';

let letGo: (() => void) | null = null;

function hold(): void {
  if (letGo) return;
  let mine: (() => void) | null = null;
  const promise = new Promise<void>((resolve) => {
    mine = resolve;
  });
  letGo = mine;
  // Released before it was granted: the promise is already settled and the lock ends at once.
  navigator.locks
    .request(LOCK_NAME, { mode: 'shared' }, () => promise)
    .catch(() => {
      // Refused: the next edit asks again instead of believing that the lock is held.
      if (letGo === mine) letGo = null;
    });
}

function release(): void {
  letGo?.();
  letGo = null;
}

/** Starts to hold the lock whenever this tab has unstored edits. Returns a function that ends it. */
export function watchUnstoredEdits(store: WatchedStore): () => void {
  if (!locksAvailable()) return () => undefined;
  let typingTimer: ReturnType<typeof setTimeout> | undefined;

  const update = () => {
    if (typingTimer !== undefined || storedVerdict(store.getState()) === 'unstored') hold();
    else release();
  };
  const onInput = () => {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
      typingTimer = undefined;
      update();
    }, TYPING_MS);
    update();
  };

  document.addEventListener('input', onInput, { capture: true, passive: true });
  const stops = [store.subscribe(update), subscribeStoredState(update)];
  update();
  return () => {
    document.removeEventListener('input', onInput, { capture: true });
    clearTimeout(typingTimer);
    for (const stop of stops) stop();
    release();
  };
}

/**
 * Runs `work` once no tab has unstored edits, and keeps new ones out of the way until it is done. Returns false when another tab did not finish in time.
 *
 * Without Web Locks nothing can be asked: `work` runs, and each tab still stores or keeps its own edits before it reloads.
 */
export async function whenNoTabHasUnstoredEdits(
  work: () => Promise<void>,
  patienceMs: number,
): Promise<boolean> {
  if (!locksAvailable()) {
    await work();
    return true;
  }
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), patienceMs);
  let started = false;
  try {
    await navigator.locks.request(
      LOCK_NAME,
      { mode: 'exclusive', signal: patience.signal },
      async () => {
        started = true;
        clearTimeout(timer);
        await work();
      },
    );
    return true;
  } catch (error) {
    if (started) throw error;
    if (patience.signal.aborted) return false;
    // The browser refused the lock itself, which is the same as not having it.
    await work();
    return true;
  } finally {
    clearTimeout(timer);
  }
}
