import { beforeEach, describe, expect, it, vi } from 'vitest';

// QNBS-v3 (#1350): real duckdbClient and duckdbAnalytics, mocked WorkerBus only — proves the gate holds at dispatch.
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

const { duckdbRagReplace } = await import('../../services/duckdb/duckdbAnalytics');
const { duckdbClient } = await import('../../services/duckdb/duckdbClient');

const bus = { enqueue: mockEnqueue, terminatePool: vi.fn() };
const chunk = { id: 'c1', sectionId: 's1', chunkIndex: 0, embedding: [0.1, 0.2] };

function handle(result: Promise<unknown>) {
  return { taskId: 't', result, progress: (async function* () {})(), cancel: vi.fn() };
}

/** Pool admission that waits until the test releases it, like a cold worker spawn. */
function holdPoolAdmission(): () => void {
  let release!: () => void;
  const admitted = new Promise<typeof bus>((resolve) => {
    release = () => resolve(bus);
  });
  mockEnsureDuckDbPool.mockReturnValueOnce(admitted);
  return release;
}

const enqueuedSql = () =>
  mockEnqueue.mock.calls.map((call) => (call[1] as { sql?: string }).sql ?? call[0]);

beforeEach(() => {
  vi.clearAllMocks();
  mockEnsureDuckDbPool.mockResolvedValue(bus);
  mockEnqueue.mockImplementation(() => handle(Promise.resolve(undefined)));
});

describe('RAG mirror writes re-read the gate at dispatch (#1350)', () => {
  it.each([
    ['the empty replacement DELETE', [] as (typeof chunk)[]],
    ['the first INSERT', [chunk]],
  ])(
    'enqueues nothing when the gate closes while %s waits for pool admission',
    async (_, chunks) => {
      let open = true;
      const release = holdPoolAdmission();
      const outcome = duckdbRagReplace('p1', chunks, () => open);
      await vi.waitFor(() => expect(mockEnsureDuckDbPool).toHaveBeenCalledOnce());
      open = false;
      release();
      await expect(outcome).resolves.toBe('denied');
      expect(mockEnqueue).not.toHaveBeenCalled();
    },
  );

  it('control: with the gate open, the same waiting replacement dispatches its INSERT and DELETE', async () => {
    const release = holdPoolAdmission();
    const outcome = duckdbRagReplace('p1', [chunk], () => true);
    await vi.waitFor(() => expect(mockEnsureDuckDbPool).toHaveBeenCalledOnce());
    release();
    await expect(outcome).resolves.toBe('replaced');
    expect(enqueuedSql()).toEqual([
      expect.stringContaining('INSERT INTO rag_chunks'),
      expect.stringContaining('DELETE FROM rag_chunks'),
    ]);
  });
});

describe('duckdbClient.exec admit gate on the reinit retry (#1350)', () => {
  it('neither re-inits nor re-dispatches once the gate closed while the first attempt ran', async () => {
    let open = true;
    mockEnqueue.mockImplementationOnce(() => {
      open = false;
      return handle(Promise.reject(new Error('DuckDB not initialized')));
    });
    const res = await duckdbClient.exec('DELETE FROM rag_chunks', undefined, undefined, () => open);
    expect(res).toMatchObject({ ok: false, denied: true });
    expect(mockEnqueue).toHaveBeenCalledOnce();
  });

  it('control: with the gate open, it re-inits and re-dispatches the statement', async () => {
    mockEnqueue.mockImplementationOnce(() =>
      handle(Promise.reject(new Error('DuckDB not initialized'))),
    );
    const res = await duckdbClient.exec('DELETE FROM rag_chunks', undefined, undefined, () => true);
    expect(res.ok).toBe(true);
    expect(mockEnqueue.mock.calls.map((call) => call[0])).toEqual([
      'db.duckdb.exec',
      'db.duckdb.init',
      'db.duckdb.exec',
    ]);
  });

  it('runs ungated calls unchanged', async () => {
    await expect(duckdbClient.exec('SELECT 1')).resolves.toMatchObject({ ok: true });
    expect(mockEnqueue).toHaveBeenCalledOnce();
  });
});
