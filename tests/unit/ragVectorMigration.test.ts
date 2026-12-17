import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/duckdb/duckdbClient', () => ({
  duckdbClient: {
    query: vi.fn(),
    exec: vi.fn(),
  },
}));

vi.mock('../../services/localRagService', () => ({
  rebuildHybridRagIndexWithMirror: vi.fn(),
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
import {
  type RagMirrorOutcome,
  rebuildHybridRagIndexWithMirror,
} from '../../services/localRagService';
import type { StorySection } from '../../types';

const mockQuery = vi.mocked(duckdbClient.query);
const mockExec = vi.mocked(duckdbClient.exec);
const mockRebuild = vi.mocked(rebuildHybridRagIndexWithMirror);
const owned = () => true;
const rebuildEnds = (chunkCount: number, outcome: RagMirrorOutcome | Promise<RagMirrorOutcome>) =>
  mockRebuild.mockResolvedValueOnce({
    chunkCount,
    mirror: Promise.resolve(outcome),
    ownsIndex: owned,
  });

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue({ messageId: 'm', ok: true });
  mockRebuild.mockResolvedValue({
    chunkCount: 0,
    mirror: Promise.resolve('replaced'),
    ownsIndex: owned,
  });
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
  const manuscript: StorySection[] = [{ id: 's1', title: 'Ch1', content: 'Text.' }];
  const readOpen = () => manuscript;
  const notDone = () => mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
  const markerWritten = () =>
    mockExec.mock.calls.some(([sql]) => String(sql).includes('rag_vectors_v2_migrated'));

  it('returns { migrated: 0 } when migration already done', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    const result = await runRagVectorMigration('proj-1', readOpen);
    expect(result).toEqual({ migrated: 0, aborted: false });
    expect(mockRebuild).not.toHaveBeenCalled();
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('rebuilds with the live gate and marks done once its own mirror replacement succeeded', async () => {
    notDone();
    rebuildEnds(3, 'replaced');
    let allowed = true;
    const result = await runRagVectorMigration('proj-1', readOpen, () => allowed);
    const [projectId, passed, gate] = mockRebuild.mock.calls[0] ?? [];
    expect([projectId, passed]).toEqual(['proj-1', manuscript]);
    allowed = false;
    expect((gate as () => boolean)()).toBe(false);
    expect(result).toEqual({ migrated: 3, aborted: false });
    expect(markerWritten()).toBe(true);
  });

  // QNBS-v3 (#1350): an edit made while the migration waited must reach its rebuild, not the snapshot it started with.
  it('reads the manuscript after its last await, when the rebuild starts', async () => {
    let current: StorySection[] = [{ id: 's1', title: 'Ch1', content: 'Old.' }];
    const edited: StorySection[] = [{ id: 's1', title: 'Ch1', content: 'Edited.' }];
    mockQuery.mockImplementationOnce(async () => {
      current = edited;
      return { messageId: 'm', ok: true, rows: [] };
    });
    await runRagVectorMigration('proj-1', () => current);
    expect(mockRebuild.mock.calls[0]?.[1]).toBe(edited);
  });

  it('aborts without rebuilding when another project is open by then', async () => {
    notDone();
    const result = await runRagVectorMigration('proj-1', () => null);
    expect(result).toEqual({ migrated: 0, aborted: true });
    expect(mockRebuild).not.toHaveBeenCalled();
    expect(markerWritten()).toBe(false);
  });

  it('waits for its own mirror replacement before the marker', async () => {
    notDone();
    let settle: (outcome: RagMirrorOutcome) => void = () => {};
    mockRebuild.mockResolvedValueOnce({
      chunkCount: 1,
      mirror: new Promise((res) => (settle = res)),
      ownsIndex: owned,
    });
    const run = runRagVectorMigration('proj-1', readOpen);
    await vi.waitFor(() => expect(mockRebuild).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(markerWritten()).toBe(false);
    settle('replaced');
    await run;
    expect(markerWritten()).toBe(true);
  });

  it.each(['incomplete', 'denied', 'superseded'] as const)(
    'stays retryable without a marker when its mirror replacement was %s',
    async (outcome) => {
      notDone();
      rebuildEnds(2, outcome);
      await expect(runRagVectorMigration('proj-1', readOpen)).resolves.toEqual({
        migrated: 2,
        aborted: true,
      });
      expect(markerWritten()).toBe(false);
    },
  );

  it('rejects without a marker when its mirror replacement failed', async () => {
    notDone();
    rebuildEnds(2, 'failed');
    await expect(runRagVectorMigration('proj-1', readOpen)).rejects.toThrow(
      'mirror could not be replaced',
    );
    expect(markerWritten()).toBe(false);
  });

  it('stays retryable without a marker when a newer rebuild took over the index first', async () => {
    notDone();
    mockRebuild.mockResolvedValueOnce({
      chunkCount: 2,
      mirror: Promise.resolve('replaced'),
      ownsIndex: () => false,
    });
    await expect(runRagVectorMigration('proj-1', readOpen)).resolves.toEqual({
      migrated: 2,
      aborted: true,
    });
    expect(markerWritten()).toBe(false);
  });

  it('carries ownership and opt-out to the marker dispatch, and stays retryable when it is refused', async () => {
    notDone();
    let owns = true;
    mockRebuild.mockResolvedValueOnce({
      chunkCount: 2,
      mirror: Promise.resolve('replaced'),
      ownsIndex: () => owns,
    });
    // Like the real client: without a gate the marker is sent; with one, it is re-read at dispatch.
    mockExec.mockImplementationOnce(async (_sql, _params, _signal, admit) => {
      owns = false;
      return !admit || admit()
        ? { messageId: 'm', ok: true }
        : { messageId: 'm', ok: false, denied: true };
    });
    await expect(runRagVectorMigration('proj-1', readOpen)).resolves.toEqual({
      migrated: 2,
      aborted: true,
    });
  });

  it('rejects when the marker write itself fails', async () => {
    notDone();
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, error: 'read-only' });
    await expect(runRagVectorMigration('proj-1', readOpen)).rejects.toThrow(
      'completion marker was not written (read-only)',
    );
  });

  // QNBS-v3: SEC — opt-out aborts the migration WITHOUT writing the done-marker (so it retries on opt-in).
  it('aborts before rebuilding and without marking done when the gate is already closed', async () => {
    notDone();
    const result = await runRagVectorMigration('proj-1', readOpen, () => false);
    expect(result).toEqual({ migrated: 0, aborted: true });
    expect(mockRebuild).not.toHaveBeenCalled();
    expect(markerWritten()).toBe(false);
  });

  // QNBS-v3: SEC — an opt-out landing after the replacement must NOT let the done-marker be written.
  it('does NOT write the done-marker when the gate closes after the replacement', async () => {
    notDone();
    let allowed = true;
    mockRebuild.mockImplementationOnce(async () => {
      allowed = false;
      return { chunkCount: 2, mirror: Promise.resolve('replaced'), ownsIndex: owned };
    });
    const result = await runRagVectorMigration('proj-1', readOpen, () => allowed);
    expect(result).toEqual({ migrated: 2, aborted: true });
    expect(markerWritten()).toBe(false);
  });
});
