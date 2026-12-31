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
import { whenNoOtherTabHasUnstoredEdits } from './unstoredEditsLock';

/**
 * Starts an app update and reloads the page after it, but never while an edit is not stored (#518, #485).
 *
 * The new service worker may already have deleted the old version's caches when this runs, so nothing
 * here, nor the notice shown for `blocked`, may depend on code that is loaded on demand.
 *
 * `updating`: the user asked for the update, it is on its way. `otherTab`: another tab prevents it.
 */
export type UpdateReloadStatus = 'idle' | 'updating' | 'otherTab' | 'blocked' | 'saving';

const MAX_SAVE_ATTEMPTS = 5;
// QNBS-v3: bounds one save — it can queue behind another tab's exclusive Web Lock forever.
const SAVE_TIMEOUT_MS = 8000;
// QNBS-v3: some editors hand their text to the store with a short delay, so a pause in typing must pass before the store can be trusted to hold the last keystroke.
const QUIET_INPUT_MS = 1500;
// Longer than a normal autosave in another tab takes.
const OTHER_TABS_MS = 6000;
// QNBS-v3 (#478): it normally starts within a second. Chromium sometimes restarts the old worker right after the request and then keeps both as they are for as long as this page is open, whatever the page asks; loading the page again lets go of the old one.
const START_MS = 5_000;

let status: UpdateReloadStatus = 'idle';
let activeAttempt: Promise<void> | null = null;
/** Asks the waiting version to start: true once it runs, false when it was discarded instead. */
export type StartNewVersion = () => Promise<boolean>;

/** Null when the new version has already taken over, so only the reload is left. */
let startNewVersion: StartNewVersion | null = null;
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

function stopWaitingForStoredEdits(): void {
  stopWaitingForSave?.();
  stopWaitingForSave = null;
}

function blockReload(): void {
  setStatus('blocked');
  // QNBS-v3: a later autosave may succeed on its own; then nothing is at risk any more and the notice would be wrong.
  stopWaitingForSave ??= subscribeStoredState(() => {
    const state = currentState();
    if (state && storedVerdict(state) === 'stored') void attempt('confirm');
  });
}

/**
 * `save`: store pending edits first. `confirm`: only reload when nothing is pending.
 */
export function reloadForUpdate(mode: 'save' | 'confirm'): Promise<void> {
  startNewVersion = null;
  return attempt(mode);
}

/**
 * Stores this tab's edits, waits until no other tab has unstored ones, and starts the new version. The page then reloads through `reloadForUpdate`, like every other tab.
 */
export function updateWhenStored(start: StartNewVersion): Promise<void> {
  if (status === 'updating') return activeAttempt ?? Promise.resolve();
  startNewVersion = start;
  setStatus('updating');
  return attempt('save');
}

function attempt(mode: 'save' | 'confirm'): Promise<void> {
  activeAttempt ??= attemptReload(mode).finally(() => {
    activeAttempt = null;
  });
  return activeAttempt;
}

/**
 * True when this page is to reload by itself: the new version has already taken over, or it does not
 * start while the page is open. A version that starts now reports it, and that reloads the page.
 */
async function pageHasToReload(start: StartNewVersion): Promise<boolean> {
  const answer: { result: StartResult } = { result: 'late' };
  const allTabsStored = await whenNoOtherTabHasUnstoredEdits(async () => {
    answer.result = await startsInTime(start);
  }, OTHER_TABS_MS);
  // The takeover may have been reported while this attempt was still active.
  if (!startNewVersion) return true;
  if (!allTabsStored) setStatus('otherTab');
  // Loading the page again would not bring back a version that was discarded.
  else if (answer.result === 'discarded') setStatus('idle');
  return allTabsStored && answer.result === 'late';
}

type StartResult = 'started' | 'discarded' | 'late';

/** Ends after a while in any case, so no tab waits for the new version for ever. */
async function startsInTime(start: StartNewVersion): Promise<StartResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<StartResult>((resolve) => {
    timer = setTimeout(() => resolve('late'), START_MS);
  });
  const asked = start().then((runs): StartResult => (runs ? 'started' : 'discarded'));
  const result = await Promise.race([asked, limit]);
  clearTimeout(timer);
  return result;
}

async function attemptReload(mode: 'save' | 'confirm'): Promise<void> {
  try {
    let stored = await (mode === 'save' ? saveCurrentState() : confirmStoredWithoutSaving());
    if (stored && startNewVersion && !isFactoryResetInProgress()) {
      stopWaitingForStoredEdits();
      if (!(await pageHasToReload(startNewVersion))) return;
      // The user may have typed while the new version started.
      stored = await saveCurrentState();
    }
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
  await attempt('save');
}

export function resetUpdateReloadForTests(): void {
  status = 'idle';
  activeAttempt = null;
  startNewVersion = null;
  stopWaitingForStoredEdits();
  lastInputAt = Number.NEGATIVE_INFINITY;
  listeners.clear();
}
