import { beforeEach, describe, expect, it, vi } from 'vitest';

// QNBS-v3 (#1438): real duckdbClient and duckdbAnalytics, mocked WorkerBus only — counts the statements that reach a worker.
vi.mock('../../services/duckdb/duckdbAvailability', () => ({
  DUCKDB_ANALYTICS_AVAILABLE: true,
  DUCKDB_UNAVAILABLE_REASON: 'unavailable',
}));

const { mockEnqueue, mockEnsureDuckDbPool } = vi.hoisted(() => ({
  mockEnqueue: vi.fn(),
  mockEnsureDuckDbPool: vi.fn(),
}));

vi.mock('../../services/workerBusManager', () => ({
  ensureDuckDbPool: mockEnsureDuckDbPool,
  getWorkerBus: () => ({ enqueue: mockEnqueue, terminatePool: vi.fn() }),
}));

const { duckdbDualWrite, sectionUpsertStatements, SECTION_UPSERT_BATCH_SIZE } = await import(
  '../../services/duckdb/duckdbAnalytics'
);

type Section = Parameters<typeof sectionUpsertStatements>[1][number];

const bus = { enqueue: mockEnqueue, terminatePool: vi.fn() };
const NOW = '2026-12-17T08:00:00.000Z';

function handle(result: Promise<unknown>) {
  return { taskId: 't', result, progress: (async function* () {})(), cancel: vi.fn() };
}

function sections(count: number): Section[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    title: `Scene ${i}`,
    wordCount: i,
    position: i,
  }));
}

const enqueuedSql = () =>
  mockEnqueue.mock.calls.map((call) => (call[1] as { sql?: string }).sql ?? '');
const sectionStatements = () => enqueuedSql().filter((sql) => sql.includes('INSERT INTO sections'));
/** The section ids of one sections statement's value tuples, in order. */
const rowIds = (sql: string) => [...sql.matchAll(/\('(s\d+)', 'p1'/g)].map((m) => m[1]);

beforeEach(() => {
  vi.clearAllMocks();
  mockEnsureDuckDbPool.mockResolvedValue(bus);
  mockEnqueue.mockImplementation(() => handle(Promise.resolve(undefined)));
});

describe('sections upsert batching (#1438)', () => {
  it.each([
    [1, 1],
    [SECTION_UPSERT_BATCH_SIZE - 1, 1],
    [SECTION_UPSERT_BATCH_SIZE, 1],
    [SECTION_UPSERT_BATCH_SIZE + 1, 2],
    [850, 5],
    [2000, 10],
  ])(
    'dispatches %i sections in %i statements, each section exactly once',
    async (count, statements) => {
      await expect(
        duckdbDualWrite('p1', 'T', 'L', 0, undefined, null, [], sections(count)),
      ).resolves.toBe(true);
      const sql = sectionStatements();
      expect(sql).toHaveLength(statements);
      expect(sql.every((s) => rowIds(s).length <= SECTION_UPSERT_BATCH_SIZE)).toBe(true);
      // Every expected id once, in manuscript order: a repeated or dropped section fails, not only a wrong total.
      expect(sql.flatMap(rowIds)).toEqual(Array.from({ length: count }, (_, i) => `s${i}`));
      // Projects row first, then only the section batches: no per-section round trips remain.
      expect(mockEnqueue).toHaveBeenCalledTimes(1 + statements);
    },
  );

  it('dispatches no sections statement for an empty manuscript', async () => {
    await duckdbDualWrite('p1', 'T', 'L', 0, undefined, null, [], []);
    expect(sectionStatements()).toEqual([]);
  });

  it('keeps the escaping and the scene_start NULL handling in a shared statement', () => {
    const [sql] = sectionUpsertStatements({ projectId: "p'1", now: NOW }, [
      { id: "s'0", title: "O'Brien's Scene", wordCount: 3, position: 0, status: "re'view" },
      { id: 's1', title: 'Dated', wordCount: 1, position: 1, scene_start: "2026-01-01T08:00'" },
      { id: 's2', title: 'Undated', wordCount: 1, position: 2 },
    ]);
    expect(sql).toContain(
      "('s''0', 'p''1', 'O''Brien''s Scene',\n         3, 're''view', 0,\n         NULL, ",
    );
    expect(sql).toContain("'2026-01-01T08:00'''");
    expect(sql).toContain("('s2', 'p''1', 'Undated',\n         1, 'draft', 2,\n         NULL, ");
    expect(sql).toContain('ON CONFLICT (section_id) DO UPDATE SET');
    expect(sql).toContain('title = EXCLUDED.title');
  });

  it('stops dispatching further batches and rejects when a middle batch fails', async () => {
    let sectionCalls = 0;
    mockEnqueue.mockImplementation((_type: string, payload: { sql?: string }) => {
      if (payload.sql?.includes('INSERT INTO sections')) {
        sectionCalls += 1;
        if (sectionCalls === 2) return handle(Promise.reject(new Error('worker OOM')));
      }
      return handle(Promise.resolve(undefined));
    });
    await expect(
      duckdbDualWrite(
        'p1',
        'T',
        'L',
        0,
        undefined,
        null,
        [],
        sections(SECTION_UPSERT_BATCH_SIZE * 3),
      ),
    ).rejects.toThrow('worker OOM');
    expect(sectionStatements()).toHaveLength(2);
  });

  it('keeps only the last occurrence of a repeated section id, as the per-section loop stored it', () => {
    const [sql] = sectionUpsertStatements({ projectId: 'p1', now: NOW }, [
      { id: 's1', title: 'First', wordCount: 1, position: 0 },
      { id: 's2', title: 'Other', wordCount: 1, position: 1 },
      { id: 's1', title: 'Last', wordCount: 9, position: 2 },
    ]);
    expect(sql?.match(/'s1'/g)).toHaveLength(1);
    expect(sql).toContain("('s1', 'p1', 'Last',\n         9, 'draft', 2,");
    expect(sql).not.toContain("'First'");
  });
});

describe('analytics dual-write re-reads the gate at every dispatch (#1438)', () => {
  it('stops before the next section batch once the gate closes and reports the write incomplete', async () => {
    let open = true;
    mockEnqueue.mockImplementation((_type: string, payload: { sql?: string }) => {
      if (payload.sql?.includes('INSERT INTO sections')) open = false;
      return handle(Promise.resolve(undefined));
    });
    const written = duckdbDualWrite(
      'p1',
      'T',
      'L',
      0,
      undefined,
      null,
      [{ date: '2026-12-01', words: 10 }],
      sections(SECTION_UPSERT_BATCH_SIZE * 3),
      () => open,
    );
    await expect(written).resolves.toBe(false);
    expect(sectionStatements()).toHaveLength(1);
  });

  it('dispatches nothing when the gate closes while the first statement waits for pool admission', async () => {
    let open = true;
    let release!: () => void;
    mockEnsureDuckDbPool.mockReturnValueOnce(
      new Promise((resolve) => {
        release = () => resolve(bus);
      }),
    );
    const written = duckdbDualWrite(
      'p1',
      'T',
      'L',
      0,
      undefined,
      null,
      [],
      sections(5),
      () => open,
    );
    await vi.waitFor(() => expect(mockEnsureDuckDbPool).toHaveBeenCalledOnce());
    open = false;
    release();
    await expect(written).resolves.toBe(false);
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('control: with the gate open, every batch of the same manuscript is dispatched', async () => {
    const written = duckdbDualWrite(
      'p1',
      'T',
      'L',
      0,
      undefined,
      null,
      [{ date: '2026-12-01', words: 10 }],
      sections(SECTION_UPSERT_BATCH_SIZE * 3),
      () => true,
    );
    await expect(written).resolves.toBe(true);
    expect(sectionStatements()).toHaveLength(3);
    expect(enqueuedSql().filter((sql) => sql.includes('INSERT INTO writing_history'))).toHaveLength(
      1,
    );
  });
});
