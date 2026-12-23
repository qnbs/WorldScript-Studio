import { isFactoryResetInProgress } from '../services/factoryResetService';
import { logger } from '../services/logger';
import { flushPersistedState } from './persistedStateFlush';
import {
  projectPersistenceCoordinator,
  settingsPersistenceCoordinator,
} from './persistenceCoordinator';
import type { RootState } from './store';
import { samePersistedState, storedVerdict, subscribeStoredState } from './storedStateTracker';
import { appStoreRef } from './storeRef';

/**
 * Reloads the page after an app update, but never on its own while an edit is not stored (#518).
 *
 * The new service worker has already deleted the old version's caches when this runs, so nothing
 * here, nor the notice shown for `blocked`, may depend on code that is loaded on demand.
 */
export type UpdateReloadStatus = 'idle' | 'blocked' | 'saving';

const MAX_SAVE_ATTEMPTS = 5;
// QNBS-v3: bounds one save — it can queue behind another tab's exclusive Web Lock forever.
const SAVE_TIMEOUT_MS = 8000;
// QNBS-v3: some editors hand their text to the store with a short delay, so a pause in typing must pass before the store can be trusted to hold the last keystroke.
const QUIET_INPUT_MS = 1500;

let status: UpdateReloadStatus = 'idle';
let activeAttempt: Promise<void> | null = null;
let stopWaitingForSave: (() => void) | null = null;
let lastInputAt = Number.NEGATIVE_INFINITY;
const listeners = new Set<() => void>();

export const getUpdateReloadStatus = (): UpdateReloadStatus => status;

export function subscribeUpdateReload(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setStatus(next: UpdateReloadStatus): void {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

/** Capture phase, so an editor that stops propagation is still noticed. */
export function watchTyping(): void {
  document.addEventListener(
    'input',
    () => {
      lastInputAt = performance.now();
    },
    { capture: true, passive: true },
  );
}

const remainingQuietMs = (): number => lastInputAt + QUIET_INPUT_MS - performance.now();

async function waitForTypingPause(): Promise<void> {
  for (let rest = remainingQuietMs(); rest > 0; rest = remainingQuietMs())
    await new Promise((resolve) => setTimeout(resolve, rest));
}

async function withTimeout(work: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Saving before the update timed out after ${SAVE_TIMEOUT_MS}ms`)),
      SAVE_TIMEOUT_MS,
    );
  });
  try {
    await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

const currentState = (): RootState | null => appStoreRef.current?.getState() ?? null;

const nothingChangedSince = (before: RootState, after: RootState): boolean =>
  samePersistedState(before, after) && remainingQuietMs() <= 0;

// QNBS-v3: a queued save may still write an older state (an undo during the save), so "stored" only counts once the queues are empty.
async function waitForPauseAndQueuedSaves(): Promise<void> {
  // Typing during the wait may not have reached the store yet, so the pause has to hold afterwards too.
  do {
    await waitForTypingPause();
    await withTimeout(
      Promise.all([
        settingsPersistenceCoordinator.idle(),
        projectPersistenceCoordinator.idle(),
      ]).then(() => undefined),
    );
  } while (remainingQuietMs() > 0);
}

/** Saves until the state that was saved is still the current one; false when edits keep coming. */
async function saveCurrentState(): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
    await waitForPauseAndQueuedSaves();
    const before = currentState();
    if (!before || storedVerdict(before) === 'stored') return true;
    await withTimeout(flushPersistedState(before));
    const after = currentState();
    if (after && nothingChangedSince(before, after)) return storedVerdict(after) !== 'unstored';
  }
  return false;
}

// QNBS-v3: a returning tab only waits for the save that hiding it started; writing its own copy unasked could overwrite a newer one from another tab.
async function confirmStoredWithoutSaving(): Promise<boolean> {
  await waitForPauseAndQueuedSaves();
  const state = currentState();
  return !state || storedVerdict(state) !== 'unstored';
}

function blockReload(): void {
  setStatus('blocked');
  // QNBS-v3: a later autosave may succeed on its own; then nothing is at risk any more and the notice would be wrong.
  stopWaitingForSave ??= subscribeStoredState(() => {
    const state = currentState();
    if (state && storedVerdict(state) === 'stored') void reloadForUpdate('confirm');
  });
}

/**
 * `save`: store pending edits first. `confirm`: only reload when nothing is pending.
 */
export function reloadForUpdate(mode: 'save' | 'confirm'): Promise<void> {
  activeAttempt ??= attemptReload(mode).finally(() => {
    activeAttempt = null;
  });
  return activeAttempt;
}

async function attemptReload(mode: 'save' | 'confirm'): Promise<void> {
  try {
    const stored = await (mode === 'save' ? saveCurrentState() : confirmStoredWithoutSaving());
    // QNBS-v3: a factory reset deletes the data on purpose and reloads by itself.
    if (isFactoryResetInProgress()) return;
    if (stored) {
      window.location.reload();
      return;
    }
    logger.warn('[SW] Update waits: this tab holds edits that are not stored yet.');
  } catch (error) {
    logger.error('[SW] Update waits: saving before the reload failed:', error);
  }
  blockReload();
}

/** The user asked to try again, so this tab's state is saved even if it had been hidden. */
export async function retryUpdateReload(): Promise<void> {
  setStatus('saving');
  // An automatic check may be running; it does not save, so the request must not end with it.
  await activeAttempt;
  setStatus('saving');
  await reloadForUpdate('save');
}

export function resetUpdateReloadForTests(): void {
  status = 'idle';
  activeAttempt = null;
  stopWaitingForSave?.();
  stopWaitingForSave = null;
  lastInputAt = Number.NEGATIVE_INFINITY;
  listeners.clear();
}
