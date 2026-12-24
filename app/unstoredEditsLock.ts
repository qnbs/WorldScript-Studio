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
/** While this tab asks the others, its own edits do not count: it stores them again before it reloads. */
let asking = false;
let holdIfNeeded: (() => void) | null = null;

function hold(): void {
  if (letGo || asking) return;
  const waiting = new AbortController();
  let end: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    end = resolve;
  });
  const mine = () => {
    end();
    // Leaves the queue if the lock was not granted yet, so nobody waits for edits that are stored.
    waiting.abort();
  };
  letGo = mine;
  navigator.locks
    .request(LOCK_NAME, { mode: 'shared', signal: waiting.signal }, () => held)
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
  holdIfNeeded = update;
  update();
  return () => {
    holdIfNeeded = null;
    document.removeEventListener('input', onInput, { capture: true });
    clearTimeout(typingTimer);
    for (const stop of stops) stop();
    release();
  };
}

/** True when a tab got new edits after this one had asked, so its request still waits in the queue. */
async function anotherTabIsQueued(): Promise<boolean> {
  try {
    const { pending = [] } = await navigator.locks.query();
    return pending.some(({ name, mode }) => name === LOCK_NAME && mode === 'shared');
  } catch {
    return false;
  }
}

async function startWhenAlone(work: () => Promise<void>, patienceMs: number): Promise<boolean> {
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), patienceMs);
  let started = false;
  const startUnlessQueued = async () => {
    if (await anotherTabIsQueued()) return;
    started = true;
    clearTimeout(timer);
    await work();
  };
  const options = { mode: 'exclusive', signal: patience.signal } as const;
  try {
    // Asking again puts this tab behind the queued one.
    while (!started) await navigator.locks.request(LOCK_NAME, options, startUnlessQueued);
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

/**
 * Runs `work` once no other tab has unstored edits, and keeps new ones out of the way until it is done. Returns false when another tab did not finish in time.
 *
 * Without Web Locks nothing can be asked: `work` runs, and each tab still stores or keeps its own edits before it reloads.
 */
export async function whenNoOtherTabHasUnstoredEdits(
  work: () => Promise<void>,
  patienceMs: number,
): Promise<boolean> {
  if (!locksAvailable()) {
    await work();
    return true;
  }
  asking = true;
  release();
  try {
    return await startWhenAlone(work, patienceMs);
  } finally {
    asking = false;
    holdIfNeeded?.();
  }
}
