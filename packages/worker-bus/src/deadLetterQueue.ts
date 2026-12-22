// QNBS-v3: In-memory dead-letter queue with best-effort IDB persistence.
//          Stores failed tasks for operator inspection. Not a retry queue.

import { createLogger } from '../../../services/logger';
import {
  beginIdbOpenAdmission,
  isIdbOpenStillValid,
  registerIdbConnectionCloser,
} from '../../../services/storage/idbResetGate';
import { DEAD_LETTER_CAPACITY } from './constants';
import type { TaskResult, WorkerTask } from './types';

const log = createLogger('worker-bus:dlq');
const IDB_DB_NAME = 'worldscript-dead-letter-db';
const IDB_STORE = 'dead_letters';

export interface DeadLetterEntry {
  readonly task: WorkerTask;
  readonly result: TaskResult;
  readonly retryCount: number;
  readonly deadAt: number;
}

// QNBS-v3 (#721): strip payloads, results, transferables and error texts so plaintext IndexedDB never stores manuscript text, prompts, or credentials. An error text can quote its input (JSON.parse does), so only the code stays.
function sanitizeDeadLetterEntry(entry: DeadLetterEntry): DeadLetterEntry {
  const { payload: _payload, transferables: _transferables, ...safeTask } = entry.task;
  const { result: _result, error, ...safeResult } = entry.result;
  return {
    task: { ...safeTask, payload: undefined },
    result: error ? { ...safeResult, error: { ...error, message: error.code } } : safeResult,
    retryCount: entry.retryCount,
    deadAt: entry.deadAt,
  };
}

const ENTRY_FIELDS: ReadonlySet<string> = new Set(['task', 'result', 'retryCount', 'deadAt']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isErrorInfo = (value: unknown): boolean =>
  value === undefined ||
  (isRecord(value) && typeof value['code'] === 'string' && typeof value['message'] === 'string');

/** Whether a stored record has exactly the shape this queue writes; any other field may be evidence of a newer version. */
function isDeadLetterEntry(value: unknown): value is DeadLetterEntry {
  if (!isRecord(value) || !Object.keys(value).every((key) => ENTRY_FIELDS.has(key))) return false;
  const { task, result, retryCount, deadAt } = value;
  return (
    isRecord(task) &&
    typeof task['taskId'] === 'string' &&
    isRecord(result) &&
    isErrorInfo(result['error']) &&
    typeof retryCount === 'number' &&
    typeof deadAt === 'number'
  );
}

function holdsContent({ task, result }: DeadLetterEntry): boolean {
  return (
    task.payload !== undefined ||
    task.transferables !== undefined ||
    result.result !== undefined ||
    (result.error !== undefined && result.error.message !== result.error.code)
  );
}

export class DeadLetterQueue {
  private entries: DeadLetterEntry[] = [];
  private mutationVersion = 0;
  private persistDirty = false;
  /** The running write loop; null when every change has been written or has failed. */
  private flushing: Promise<void> | null = null;
  private clearsRequested = 0;
  private clearsStored = 0;

  constructor(private readonly capacity = DEAD_LETTER_CAPACITY) {}

  add(entry: DeadLetterEntry): void {
    if (this.entries.length >= this.capacity) {
      this.entries.shift(); // FIFO eviction
    }
    this.entries.push(sanitizeDeadLetterEntry(entry));
    this.mutationVersion++;
    this.schedulePersist();
  }

  list(): readonly DeadLetterEntry[] {
    return this.entries;
  }

  count(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries = [];
    this.mutationVersion++;
    this.clearsRequested++;
    // QNBS-v3 (#721): persist empty state so cleared dead-letter records cannot resurrect from IndexedDB on reload.
    this.schedulePersist();
  }

  private schedulePersist(): void {
    this.persistDirty = true;
    // QNBS-v3 (#721): coalesce burst mutations into one serialized flush loop so an older add() never overwrites a newer add() or clear().
    this.flushing ??= Promise.resolve().then(() => this.flushPersistLoop());
  }

  private async flushPersistLoop(): Promise<void> {
    while (this.persistDirty) {
      this.persistDirty = false;
      await this.persistSnapshot([...this.entries], this.clearsRequested);
    }
    this.flushing = null;
  }

  /** Replaces the stored entries. Records of an unknown shape survive an ordinary write; only clear() removes them. */
  private async persistSnapshot(
    snapshot: readonly DeadLetterEntry[],
    clears: number,
  ): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await openDlqDb();
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const done = waitForTransaction(tx);
      if (clears > this.clearsStored) {
        await storeClear(store);
      } else {
        await forEachRecord(store, (cursor) => {
          if (isDeadLetterEntry(cursor.value)) cursor.delete();
        });
      }
      for (const e of snapshot) {
        store.add(e);
      }
      await done;
      this.clearsStored = clears;
    } catch (err) {
      log.warn('DLQ persist failed', err);
    }
  }

  async load(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    // Own changes are stored first; otherwise this could read the records a clear() is about to remove.
    await this.flushing;
    if (this.clearsStored < this.clearsRequested) return;
    const versionAtStart = this.mutationVersion;
    try {
      const db = await openDlqDb();
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const all = await storeGetAll(store);
      if (this.mutationVersion !== versionAtStart) return;
      // Sort by deadAt descending, keep newest up to capacity
      const sorted = all
        .filter(isDeadLetterEntry)
        .map(sanitizeDeadLetterEntry)
        .sort((a, b) => b.deadAt - a.deadAt);
      this.entries = sorted.slice(0, this.capacity);
    } catch (err) {
      log.warn('DLQ load failed', err);
    }
  }
}

/**
 * Rewrites the records an earlier version stored with their payloads. Runs in one transaction, so a concurrent write
 * of the queue comes either before or after it. Nothing else reads the stored records, so without this they would keep
 * their text until the next failed task. A record of an unknown shape stays as it is.
 */
export async function redactStoredDeadLetters(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDlqDb();
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const done = waitForTransaction(tx);
    let unknownRecords = 0;
    await forEachRecord(tx.objectStore(IDB_STORE), (cursor) => {
      const stored: unknown = cursor.value;
      if (!isDeadLetterEntry(stored)) unknownRecords++;
      else if (holdsContent(stored)) cursor.update(sanitizeDeadLetterEntry(stored));
    });
    await done;
    if (unknownRecords > 0)
      log.warn(`DLQ redaction left ${unknownRecords} unknown records unchanged`);
  } catch (err) {
    log.warn('DLQ redaction failed', err);
  }
}

let database: IDBDatabase | null = null;
let openPromise: Promise<IDBDatabase> | null = null;

// QNBS-v3: each call previously opened its own never-closed connection — now cached single-flight so a factory reset has exactly one connection to close instead of none it can reference.
registerIdbConnectionCloser(() => {
  database?.close();
  database = null;
  // QNBS-v3: without this, a reset-time closer leaves openPromise pointing at the pending (about-to-be-invalidated) flight, so the first post-reset caller reuses it and waits on its eventual generation-mismatch rejection instead of starting a fresh open immediately.
  openPromise = null;
});

function openDlqDb(): Promise<IDBDatabase> {
  if (database) return Promise.resolve(database);
  if (openPromise) return openPromise;
  // QNBS-v3: rejects immediately if a reset is currently draining — the generation check alone can't catch an open that STARTS mid-reset, since it would capture the reset's own already-bumped generation.
  const openGeneration = beginIdbOpenAdmission();
  if (openGeneration === null) {
    return Promise.reject(new Error('IndexedDB reset in progress'));
  }
  const thisOpen: Promise<IDBDatabase> = new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { autoIncrement: true });
        }
      };
      req.onsuccess = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!isIdbOpenStillValid(openGeneration)) {
          db.close();
          reject(new Error('IndexedDB reset in progress'));
          return;
        }
        // QNBS-v3: another tab's factory reset (or any other deleteDatabase caller) fires versionchange here — close and invalidate so the next call re-opens fresh instead of blocking that deletion.
        db.onversionchange = () => {
          db.close();
          database = null;
        };
        database = db;
        resolve(db);
      };
      req.onerror = (e) => {
        reject((e.target as IDBOpenDBRequest).error);
      };
    } catch (error) {
      // QNBS-v3: indexedDB.open() itself can throw synchronously (private/restricted mode) — the .finally() below is what actually clears openPromise; clearing it here would just be overwritten by the unconditional assignment two lines down.
      reject(error);
    }
  });
  openPromise = thisOpen;
  // QNBS-v3: single ownership-checked cleanup for every settlement (success, async onerror, reset-invalidation reject, AND a synchronous open throw) — .finally()'s callback always runs as a later microtask, so this always sees openPromise already set to thisOpen, even when the promise settled synchronously above. The trailing .catch(() => {}) is only to prevent an unhandled-rejection warning on this DISCARDED derived chain — thisOpen itself is returned separately and its rejection is handled by the actual caller.
  thisOpen
    .finally(() => {
      if (openPromise === thisOpen) openPromise = null;
    })
    .catch(() => {});
  return thisOpen;
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
  // A request can fail first, and its caller then never awaits this promise; the caller reports that failure.
  done.catch(() => {});
  return done;
}

function forEachRecord(
  store: IDBObjectStore,
  visit: (cursor: IDBCursorWithValue) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve();
      visit(cursor);
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

function storeClear(store: IDBObjectStore): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function storeGetAll(store: IDBObjectStore): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
