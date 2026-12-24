import type { Action, Middleware } from '@reduxjs/toolkit';

interface SharedSlice {
  /** The slice name; its actions start with it. */
  name: string;
  read: () => string | null;
  /** The action that takes over a stored record, or null when the record is unusable. */
  takeOver: (stored: string) => Action | null;
  /** Stores the slice and may throw when the browser refuses. */
  write: (state: unknown) => void;
  /** Actions too frequent to store each time. */
  skip?: (type: string) => boolean;
}

function readSafely(read: SharedSlice['read']): string | null {
  try {
    return read();
  } catch {
    return null;
  }
}

function typeOf(action: unknown): string {
  const type = (action as { type?: unknown }).type;
  return typeof type === 'string' ? type : '';
}

/**
 * Stores a slice that all tabs share as one localStorage record (#480).
 *
 * Each action is applied to what is stored now, not to what this tab once loaded, so a list keeps the entries of the other tab. Reading, applying and writing happen in one step without waiting.
 */
export const createSharedSlicePersistence =
  ({
    name,
    read,
    takeOver,
    write,
    skip = () => false,
  }: SharedSlice): Middleware<unknown, unknown> =>
  (storeAPI) => {
    let known: string | null = null;
    // Actions the browser refused to store; they are applied again on top of a newer record.
    let unsaved: unknown[] = [];

    const refresh = (next: (action: unknown) => unknown): void => {
      const stored = readSafely(read);
      if (stored === null || stored === known) return;
      try {
        const newer = takeOver(stored);
        if (!newer) return;
        next(newer);
        for (const action of unsaved) next(action);
      } catch {
        // A record the slice cannot use is replaced by the write that follows.
      }
    };

    const store = (action: unknown): void => {
      try {
        write(storeAPI.getState());
        unsaved = [];
      } catch {
        // localStorage can be blocked or full; the change then lives in this tab only.
        unsaved.push(action);
      }
      known = readSafely(read);
    };

    return (next) => (action) => {
      const type = typeOf(action);
      if (!type.startsWith(`${name}/`) || skip(type)) return next(action);
      refresh(next);
      const result = next(action);
      store(action);
      return result;
    };
  };

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const kindOf = (value: unknown): string => (Array.isArray(value) ? 'array' : typeof value);

/** Drops entries of another kind than in `template`; unknown ones stay, a newer version may need them. */
export function keepMatching(
  record: Record<string, unknown>,
  template: object,
): Record<string, unknown> {
  const expected = template as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(record).filter(
      ([key, value]) => !(key in expected) || kindOf(value) === kindOf(expected[key]),
    ),
  );
}

export function parseRecord(stored: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(stored);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
