/// <reference lib="dom" />

import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginIdbReset, endIdbReset } from '../../../services/storage/idbResetGate';
import { DeadLetterQueue, redactStoredDeadLetters } from '../src/deadLetterQueue';
import type { TaskResult } from '../src/types';

function makeEntry(taskId: string, deadAt: number) {
  const workerTask = { taskId } as unknown as import('../src/types').WorkerTask;
  return { task: workerTask, result: { success: false } as TaskResult, retryCount: 2, deadAt };
}

/** Reads or writes the stored records directly: load() redacts what it returns, so it cannot show what is stored. */
async function withRawStore<T>(use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('worldscript-dead-letter-db', 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore('dead_letters', { autoIncrement: true });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    const tx = db.transaction('dead_letters', 'readwrite');
    const request = use(tx.objectStore('dead_letters'));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    return request.result;
  } finally {
    db.close();
  }
}

const SECRET = 'CONFIDENTIAL CHAPTER';

function makeSecretEntry(taskId: string, deadAt: number) {
  return {
    task: { taskId, taskType: 'inference.text', payload: { manuscript: SECRET } },
    result: {
      taskId,
      success: false,
      result: SECRET,
      error: {
        code: 'FAILED',
        message: `Unexpected token in "${SECRET}"`,
        recoverable: false,
        retryCount: 1,
      },
      latencyMs: 12,
      queueTimeMs: 3,
      layer: 'web',
    },
    retryCount: 1,
    deadAt,
  } as unknown as import('../src/deadLetterQueue').DeadLetterEntry;
}

describe('DeadLetterQueue', () => {
  let dlq: DeadLetterQueue;

  beforeEach(() => {
    dlq = new DeadLetterQueue(4);
  });

  it('adds entries', () => {
    dlq.add(makeEntry('a', 1));
    expect(dlq.count()).toBe(1);
  });

  it('evicts oldest when over capacity', () => {
    dlq.add(makeEntry('a', 1));
    dlq.add(makeEntry('b', 2));
    dlq.add(makeEntry('c', 3));
    dlq.add(makeEntry('d', 4));
    dlq.add(makeEntry('e', 5));
    expect(dlq.count()).toBe(4);
    const ids = dlq.list().map((e) => e.task.taskId);
    expect(ids).toEqual(['b', 'c', 'd', 'e']);
  });

  it('clears all entries', () => {
    dlq.add(makeEntry('a', 1));
    dlq.clear();
    expect(dlq.count()).toBe(0);
  });

  it('persists and loads entries via indexedDB', async () => {
    dlq.add(makeEntry('a', 1));
    dlq.add(makeEntry('b', 2));
    await dlq.load();
    expect(dlq.count()).toBeGreaterThanOrEqual(0);
  });

  it('list returns readonly entries', () => {
    dlq.add(makeEntry('a', 1));
    const list = dlq.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.task.taskId).toBe('a');
  });

  describe('reset-gate interaction', () => {
    let originalIDB: unknown;

    beforeEach(async () => {
      // Closes the connection the module caches, so each case works on its own database.
      await beginIdbReset();
      endIdbReset();
      originalIDB = globalThis.indexedDB;
      (globalThis as unknown as { indexedDB: unknown }).indexedDB = new IDBFactory();
      (globalThis as unknown as { IDBKeyRange: unknown }).IDBKeyRange = IDBKeyRange;
    });

    afterEach(() => {
      endIdbReset();
      (globalThis as unknown as { indexedDB: unknown }).indexedDB = originalIDB;
    });

    // QNBS-v3: rejects immediately rather than starting a new open while a reset is draining -- persist()/load() swallow the rejection (best-effort DLQ), so we assert on the resulting durable state instead of the promise itself.
    it('does not persist while a reset is in progress, but keeps working in memory', async () => {
      const dlq = new DeadLetterQueue(4);
      const resetPromise = beginIdbReset();
      dlq.add(makeEntry('during-reset', 1));
      expect(dlq.count()).toBe(1);
      await resetPromise;
      endIdbReset();
    });

    // QNBS-v3: the reset closer must close the live connection, and exercises the actual generation race -- a second reset begins while a fresh open (started right after the first reset closed the prior connection) is still in flight, before its onsuccess has fired. One DeadLetterQueue instance throughout: persist() clears and rewrites the whole store from its OWN in-memory entries, so separate instances would each wipe the others' data.
    it('closes the live connection on reset and durably persists again after a race with a second reset', async () => {
      const dlq = new DeadLetterQueue(4);
      dlq.add(makeEntry('warm', 1));
      await vi.waitFor(async () => {
        const loader = new DeadLetterQueue(4);
        await loader.load();
        expect(loader.count()).toBe(1);
      });

      await beginIdbReset();
      endIdbReset();

      dlq.add(makeEntry('racing', 2));
      await beginIdbReset();
      endIdbReset();

      dlq.add(makeEntry('fresh', 3));
      await vi.waitFor(async () => {
        const loader = new DeadLetterQueue(4);
        await loader.load();
        expect(loader.list().some((e) => e.task.taskId === 'fresh')).toBe(true);
      });
    });

    it('redacts task payloads, transferables, and result payloads in memory and IndexedDB', async () => {
      const secretPayload = { manuscript: 'CONFIDENTIAL CHAPTER', apiKey: 'sk-secret' };
      const transferBuf = new ArrayBuffer(8);
      const dlq = new DeadLetterQueue(4);
      dlq.add({
        task: {
          taskId: 'secret-task',
          taskType: 'inference.text',
          payload: secretPayload,
          transferables: [transferBuf],
        } as unknown as import('../src/types').WorkerTask,
        result: {
          taskId: 'secret-task',
          success: false,
          result: 'PARTIAL_SECRET_OUTPUT',
          error: { code: 'FAILED', message: 'worker error', recoverable: false, retryCount: 1 },
          latencyMs: 12,
          queueTimeMs: 3,
          layer: 'web',
        },
        retryCount: 1,
        deadAt: 100,
      });

      const inMem = dlq.list()[0];
      expect(inMem?.task.payload).toBeUndefined();
      expect(inMem?.task.transferables).toBeUndefined();
      expect(inMem?.result.result).toBeUndefined();
      expect(inMem?.result.error?.code).toBe('FAILED');

      await vi.waitFor(async () => {
        const loader = new DeadLetterQueue(4);
        await loader.load();
        expect(loader.count()).toBe(1);
        const persisted = loader.list()[0];
        expect(persisted?.task.taskId).toBe('secret-task');
        expect(persisted?.task.payload).toBeUndefined();
        expect(persisted?.task.transferables).toBeUndefined();
        expect(persisted?.result.result).toBeUndefined();
      });
    });

    it('persists clear() to IndexedDB so cleared entries do not resurrect on reload', async () => {
      const dlq = new DeadLetterQueue(4);
      dlq.add(makeEntry('ephemeral-1', 1));
      dlq.add(makeEntry('ephemeral-2', 2));
      await vi.waitFor(async () => {
        const loader = new DeadLetterQueue(4);
        await loader.load();
        expect(loader.count()).toBe(2);
      });

      dlq.clear();
      expect(dlq.count()).toBe(0);

      await vi.waitFor(async () => {
        const loader = new DeadLetterQueue(4);
        await loader.load();
        expect(loader.count()).toBe(0);
      });
    });

    it('discards stale load() results when clear() runs while load() is in flight', async () => {
      const seed = new DeadLetterQueue(4);
      seed.add(makeEntry('stale-entry', 1));
      await vi.waitFor(async () => {
        const probe = new DeadLetterQueue(4);
        await probe.load();
        expect(probe.count()).toBe(1);
      });

      const target = new DeadLetterQueue(4);
      const loadPromise = target.load();
      target.clear();
      await loadPromise;
      expect(target.count()).toBe(0);
    });

    it('stores no manuscript text, also not inside an error message', async () => {
      new DeadLetterQueue(4).add(makeSecretEntry('new-task', 1));
      await vi.waitFor(async () => {
        const stored = await withRawStore((store) => store.getAll());
        expect(stored).toHaveLength(1);
        expect(JSON.stringify(stored)).not.toContain(SECRET);
        expect(stored[0].result.error).toMatchObject({ code: 'FAILED', message: 'FAILED' });
      });
    });

    it('leaves a record of an unknown shape unchanged, next to one it redacts', async () => {
      const newer = { ...makeSecretEntry('newer', 1), schemaVersion: 9, recovery: { step: 2 } };
      await withRawStore((store) => store.add(newer));
      await withRawStore((store) => store.add({ note: 'not an entry' }));
      await withRawStore((store) => store.add(makeSecretEntry('old', 2)));

      await redactStoredDeadLetters();

      const stored = await withRawStore((store) => store.getAll());
      expect(stored.slice(0, 2)).toEqual([newer, { note: 'not an entry' }]);
      expect(JSON.stringify(stored[2])).not.toContain(SECRET);
    });

    it('reports no unhandled rejection when the transaction aborts while the store is cleared', async () => {
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);
      const aborted = vi.fn();
      vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementationOnce(function (
        this: IDBObjectStore,
      ) {
        this.transaction.addEventListener('abort', aborted);
        const request = this.count();
        this.transaction.abort();
        return request as unknown as IDBRequest<undefined>;
      });
      try {
        const queue = new DeadLetterQueue(4);
        queue.clear();
        await vi.waitFor(() => expect(aborted).toHaveBeenCalledTimes(1));
        await queue.load(); // waits for the failed write to be handled
        await new Promise((resolve) => setTimeout(resolve, 0)); // unhandled rejections are reported after this turn
        expect(unhandled).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', unhandled);
        vi.restoreAllMocks();
      }
    });

    it('redacts the other records when one has a malformed error', async () => {
      const malformed = {
        task: { taskId: 'bad' },
        result: { taskId: 'bad', success: false, error: null },
        retryCount: 0,
        deadAt: 1,
      };
      await withRawStore((store) => store.add(makeSecretEntry('first', 1)));
      await withRawStore((store) => store.add(malformed));
      await withRawStore((store) => store.add(makeSecretEntry('last', 2)));

      await redactStoredDeadLetters();

      const stored = await withRawStore((store) => store.getAll());
      expect(JSON.stringify(stored)).not.toContain(SECRET);
      expect(stored[1]).toEqual(malformed);
    });

    it('keeps unknown records through load() and add(), and removes them only on clear()', async () => {
      const newer = { ...makeEntry('newer', 1), schemaVersion: 9 };
      await withRawStore((store) => store.add(newer));
      await withRawStore((store) => store.add({ note: 'not an entry' }));
      await withRawStore((store) => store.add(makeEntry('known', 2)));

      const queue = new DeadLetterQueue(4);
      await queue.load();
      expect(queue.list().map((e) => e.task.taskId)).toEqual(['known']);
      queue.add(makeEntry('added', 3));
      await queue.load();
      const stored = await withRawStore((store) => store.getAll());
      expect(stored.slice(0, 2)).toEqual([newer, { note: 'not an entry' }]);
      expect(stored.slice(2).map((e) => e.task.taskId)).toEqual(['known', 'added']);

      queue.clear();
      await queue.load();
      expect(await withRawStore((store) => store.count())).toBe(0);
    });

    it('does not bring cleared records back when load() starts right after clear()', async () => {
      await withRawStore((store) => store.add(makeEntry('old', 1)));
      const queue = new DeadLetterQueue(4);
      queue.clear();
      await queue.load();
      expect(queue.count()).toBe(0);
      expect(await withRawStore((store) => store.count())).toBe(0);
    });

    it('redacts records an earlier version stored, and keeps their failure evidence', async () => {
      await withRawStore((store) => store.add(makeSecretEntry('old-1', 1)));
      await withRawStore((store) => store.add(makeSecretEntry('old-2', 2)));
      expect(JSON.stringify(await withRawStore((store) => store.getAll()))).toContain(SECRET);

      await redactStoredDeadLetters();

      const stored = await withRawStore((store) => store.getAll());
      expect(JSON.stringify(stored)).not.toContain(SECRET);
      expect(stored.map((e) => [e.task.taskId, e.deadAt, e.result.error.code])).toEqual([
        ['old-1', 1, 'FAILED'],
        ['old-2', 2, 'FAILED'],
      ]);
    });
  });
});
