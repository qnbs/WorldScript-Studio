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
    return (next) => (action) => {
      const type = typeOf(action);
      if (!type.startsWith(`${name}/`) || skip(type)) return next(action);

      const stored = readSafely(read);
      const refresh = stored !== null && stored !== known ? takeOver(stored) : null;
      if (refresh) next(refresh);
      const result = next(action);
      try {
        write(storeAPI.getState());
      } catch {
        // localStorage can be blocked or full; the change then lives in this tab only.
      }
      known = readSafely(read);
      return result;
    };
  };

export function parseRecord(stored: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(stored);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
