import { logger } from '../services/logger';
import { storageService } from '../services/storageService';
import type { Settings } from '../types';
import { knownStoredSettings, noteSettingsStored } from './storedStateTracker';

/** QNBS-v3 (#480): reading and writing the record must not interleave with another tab doing the same. */
const LOCK_NAME = 'worldscript-settings-save';

const alone = <T>(work: () => Promise<T>): Promise<T> =>
  typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function'
    ? navigator.locks.request(LOCK_NAME, work)
    : work();

const sameValue = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * The stored settings with the changes this page made to `base`. Whole top-level entries are taken over, so values that belong together, such as an AI provider and its model, never come from two tabs.
 */
export function applyOwnChanges(base: Settings, mine: Settings, stored: Settings): Settings {
  const result: Record<string, unknown> = { ...stored };
  const before = base as unknown as Record<string, unknown>;
  const now = mine as unknown as Record<string, unknown>;
  for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (sameValue(before[key], now[key])) continue;
    if (key in now) result[key] = now[key];
    else delete result[key];
  }
  return result as unknown as Settings;
}

async function readStored(): Promise<Settings | null> {
  try {
    return await storageService.loadSettings();
  } catch (error) {
    // An unreadable record is replaced as a whole; a locked one makes the write below fail as well.
    logger.warn('Stored settings could not be read before saving', { error: String(error) });
    return null;
  }
}

/** One queued settings save of autosave and flush. Unchanged settings are not written over newer ones. */
export async function saveSettingsOfThisTab(mine: Settings): Promise<void> {
  await alone(async () => {
    const base = knownStoredSettings();
    const stored = await readStored();
    if (!base || !stored) await storageService.saveSettings(mine);
    else if (!sameValue(base, mine)) {
      await storageService.saveSettings(applyOwnChanges(base, mine, stored));
    }
  });
  noteSettingsStored(mine);
}
