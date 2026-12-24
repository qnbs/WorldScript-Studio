import { isTauriRuntime } from '../services/tauriRuntime';

/**
 * QNBS-v3 (#480): the first open tab holds this lock for as long as it lives and every later one waits for it. The browser passes the lock on when a tab is closed or crashes, so nothing has to be polled or timed out.
 */
const LOCK_NAME = 'worldscript-first-tab';
/** A reload can overlap with the page it replaces, which must not look like a second tab. */
export const SETTLE_MS = 1500;

let openElsewhere = false;
const listeners = new Set<() => void>();

function setOpenElsewhere(next: boolean): void {
  if (openElsewhere === next) return;
  openElsewhere = next;
  for (const listener of listeners) listener();
}

/** True while an earlier tab of this browser has the app open and the user was not told yet. */
export const isOpenElsewhere = (): boolean => openElsewhere;

/** The user has read it; this page does not say it again. */
export const dismissOpenElsewhere = (): void => setOpenElsewhere(false);

export function subscribeOpenElsewhere(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Call once per page. The returned function gives the place in the queue back. */
export function watchOtherTab(): () => void {
  if (isTauriRuntime() || typeof navigator.locks?.request !== 'function') return () => undefined;
  const leaving = new AbortController();
  const timer = setTimeout(() => setOpenElsewhere(true), SETTLE_MS);
  const settle = () => {
    clearTimeout(timer);
    setOpenElsewhere(false);
  };
  let leave: () => void = () => undefined;
  const open = new Promise<void>((resolve) => {
    leave = resolve;
  });
  navigator.locks
    .request(LOCK_NAME, { mode: 'exclusive', signal: leaving.signal }, () => {
      settle();
      return open;
    })
    // Refused or given back: nothing is known about other tabs, so nothing is claimed.
    .catch(settle);
  return () => {
    leave();
    leaving.abort();
  };
}
