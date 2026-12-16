import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/duckdb/duckdbClient', () => ({
  duckdbClient: {
    query: vi.fn(),
    exec: vi.fn(),
  },
}));

vi.mock('../../services/duckdb/duckdbAnalytics', () => ({
  duckdbRagWrite: vi.fn(),
  duckdbRagReplaceSettled: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/localRagService', () => ({
  rebuildHybridRagIndex: vi.fn().mockResolvedValue(0),
}));

vi.mock('../../services/storageService', () => ({
  storageService: {
    getRagVectors: vi.fn(),
  },
}));

vi.mock('../../services/logger', () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { duckdbClient } from '../../services/duckdb/duckdbClient';
import {
  isRagVectorMigrationDone,
  runRagVectorMigration,
  verifyEmbeddingColumn,
} from '../../services/duckdb/ragVectorMigration';
import { storageService } from '../../services/storageService';

const mockQuery = vi.mocked(duckdbClient.query);
const mockExec = vi.mocked(duckdbClient.exec);
const mockGetRagVectors = vi.mocked(storageService.getRagVectors);

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue({ messageId: 'm', ok: true });
});

// ---------------------------------------------------------------------------
// verifyEmbeddingColumn — CI smoke-test export (DB-1)
// ---------------------------------------------------------------------------
describe('verifyEmbeddingColumn', () => {
  it('returns true when embedding column exists in information_schema', async () => {
    mockQuery.mockResolvedValueOnce({
      messageId: 'm',
      ok: true,
      rows: [{ column_name: 'embedding' }],
    });
    expect(await verifyEmbeddingColumn()).toBe(true);
  });

  it('returns false when embedding column is absent (empty rows)', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    expect(await verifyEmbeddingColumn()).toBe(false);
  });

  it('returns false when query fails (ok: false)', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: false });
    expect(await verifyEmbeddingColumn()).toBe(false);
  });

  it('queries information_schema.columns for rag_chunks.embedding', async () => {
    mockQuery.mockResolvedValueOnce({
      messageId: 'm',
      ok: true,
      rows: [{ column_name: 'embedding' }],
    });
    await verifyEmbeddingColumn();
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining("table_name = 'rag_chunks'"));
    expect(mockQuery).toHaveBeenCalledWith(expect.stringContaining("column_name = 'embedding'"));
  });
});

// ---------------------------------------------------------------------------
// isRagVectorMigrationDone
// ---------------------------------------------------------------------------
describe('isRagVectorMigrationDone', () => {
  it('returns true when _meta row exists', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    expect(await isRagVectorMigrationDone()).toBe(true);
  });

  it('returns false when no _meta row', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    expect(await isRagVectorMigrationDone()).toBe(false);
  });

  it('returns false when query returns ok: false', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: false });
    expect(await isRagVectorMigrationDone()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// runRagVectorMigration
// ---------------------------------------------------------------------------
describe('runRagVectorMigration', () => {
  const manuscript = [{ id: 's1', title: 'Ch1', content: 'Text.' }];
  const markerWritten = () =>
    mockExec.mock.calls.some(([sql]) => String(sql).includes('rag_vectors_v2_migrated'));

  it('returns { migrated: 0 } when migration already done', async () => {
    // _meta query returns a row → migration already done
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    const result = await runRagVectorMigration('proj-1', []);
    expect(result).toEqual({ migrated: 0, aborted: false });
    expect(mockExec).not.toHaveBeenCalled();
  });

  // QNBS-v3 (#1350): the stored IDB snapshot can predate the paragraph chunks or a newer rebuild; it is never upserted.
  it('rebuilds from the current manuscript with the live gate instead of upserting stored chunks', async () => {
    const { rebuildHybridRagIndex } = await import('../../services/localRagService');
    const { duckdbRagWrite } = await import('../../services/duckdb/duckdbAnalytics');
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] }); // migration not done
    vi.mocked(rebuildHybridRagIndex).mockResolvedValueOnce(3);
    let allowed = true;
    const result = await runRagVectorMigration('proj-1', manuscript as never, () => allowed);
    const [projectId, passedManuscript, gate] =
      vi.mocked(rebuildHybridRagIndex).mock.calls[0] ?? [];
    expect(projectId).toBe('proj-1');
    expect(passedManuscript).toBe(manuscript);
    expect((gate as () => boolean)()).toBe(true);
    allowed = false;
    expect((gate as () => boolean)()).toBe(false);
    expect(result).toEqual({ migrated: 3, aborted: false });
    expect(mockGetRagVectors).not.toHaveBeenCalled();
    expect(vi.mocked(duckdbRagWrite)).not.toHaveBeenCalled();
    expect(markerWritten()).toBe(true);
  });

  it('writes the done-marker only after the queued mirror replacement has settled', async () => {
    const { duckdbRagReplaceSettled } = await import('../../services/duckdb/duckdbAnalytics');
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    let settle: () => void = () => {};
    vi.mocked(duckdbRagReplaceSettled).mockReturnValueOnce(
      new Promise<void>((res) => (settle = res)),
    );
    const run = runRagVectorMigration('proj-1', manuscript as never);
    await vi.waitFor(() => expect(vi.mocked(duckdbRagReplaceSettled)).toHaveBeenCalledOnce());
    expect(markerWritten()).toBe(false);
    settle();
    await run;
    expect(markerWritten()).toBe(true);
  });

  // QNBS-v3: SEC — opt-out aborts the migration WITHOUT writing the done-marker (so it retries on opt-in).
  it('aborts before rebuilding and without marking done when the gate is already closed', async () => {
    const { rebuildHybridRagIndex } = await import('../../services/localRagService');
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] }); // migration not done
    const result = await runRagVectorMigration('proj-1', manuscript as never, () => false);
    expect(result).toEqual({ migrated: 0, aborted: true });
    expect(vi.mocked(rebuildHybridRagIndex)).not.toHaveBeenCalled();
    expect(markerWritten()).toBe(false);
  });

  // QNBS-v3: SEC — an opt-out landing during the rebuild must NOT let the done-marker be written (else re-opt-in never reruns).
  it('does NOT write the done-marker when the gate flips off during the rebuild', async () => {
    const { rebuildHybridRagIndex } = await import('../../services/localRagService');
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    let allowed = true;
    vi.mocked(rebuildHybridRagIndex).mockImplementationOnce(async () => {
      allowed = false; // user opts out while the index is being rebuilt
      return 2;
    });
    const result = await runRagVectorMigration('proj-1', manuscript as never, () => allowed);
    expect(result).toEqual({ migrated: 2, aborted: true });
    expect(markerWritten()).toBe(false);
  });
});
