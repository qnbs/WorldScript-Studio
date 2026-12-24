import { createLogger } from './logger';
import { isTauriRuntime } from './tauriRuntime';

/** `unsupported`: the browser cannot answer, or the desktop app keeps real files. */
export type StorageProtection = 'protected' | 'atRisk' | 'unsupported';

const log = createLogger('persistent-storage');
let askedInThisPage = false;
const listeners = new Set<(protection: StorageProtection) => void>();

const storageManager = (): StorageManager | null =>
  !isTauriRuntime() &&
  typeof navigator !== 'undefined' &&
  typeof navigator.storage?.persist === 'function' &&
  typeof navigator.storage.persisted === 'function'
    ? navigator.storage
    : null;

async function answer(
  ask: (storage: StorageManager) => Promise<boolean>,
): Promise<StorageProtection> {
  const storage = storageManager();
  if (!storage) return 'unsupported';
  try {
    return (await ask(storage)) ? 'protected' : 'atRisk';
  } catch (error) {
    log.debug('the browser gave no answer', { error: String(error) });
    return 'unsupported';
  }
}

export const getStorageProtection = (): Promise<StorageProtection> =>
  answer((storage) => storage.persisted());

export const requestStorageProtection = (): Promise<StorageProtection> =>
  answer((storage) => storage.persist());

/**
 * Asks once per page, after text was stored. Firefox answers with a question to the user, which must not
 * appear while someone is typing; there the button on the dashboard asks.
 */
export function protectStorageQuietly(): void {
  if (askedInThisPage || !storageManager()) return;
  askedInThisPage = true;
  if (/\bFirefox\//.test(navigator.userAgent)) return;
  void getStorageProtection()
    .then((protection) => (protection === 'atRisk' ? requestStorageProtection() : protection))
    .then((protection) => {
      for (const listener of listeners) listener(protection);
    });
}

/** Reports the answer to the quiet request, which can come while the dashboard is already open. */
export function subscribeStorageProtection(
  listener: (protection: StorageProtection) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function _resetForTest(): void {
  askedInThisPage = false;
}
