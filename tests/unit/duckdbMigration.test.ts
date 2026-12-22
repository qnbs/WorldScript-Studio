import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../services/duckdb/duckdbClient', () => ({
  duckdbClient: {
    query: vi.fn(),
    exec: vi.fn(),
    init: vi.fn(),
    shutdown: vi.fn(),
    terminate: vi.fn(),
  },
}));

vi.mock('../../services/duckdb/duckdbAnalytics', () => ({
  duckdbDualWrite: vi.fn(),
}));

vi.mock('../../services/logger', () => ({
  logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { duckdbDualWrite } from '../../services/duckdb/duckdbAnalytics';
import { duckdbClient } from '../../services/duckdb/duckdbClient';
import {
  isMigrated,
  runIfNeeded,
  runMigrationWithRollback,
} from '../../services/duckdb/duckdbMigration';
import { logger } from '../../services/logger';

const mockQuery = vi.mocked(duckdbClient.query);
const mockExec = vi.mocked(duckdbClient.exec);
const mockDualWrite = vi.mocked(duckdbDualWrite);

const sampleProject = {
  id: 'proj-1',
  title: 'Test Novel',
  logline: 'A great story',
  projectGoals: { totalWordCount: 50000, targetDate: '2026-12-31' },
  writingHistory: [{ date: '2026-05-20', words: 500 }],
  manuscript: [{ id: 's1', title: 'Chapter 1', content: 'Hello world', status: 'draft' }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mockExec.mockResolvedValue({ messageId: 'm', ok: true });
  mockDualWrite.mockResolvedValue(true);
});

describe('isMigrated', () => {
  it('returns true when _meta row exists', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    expect(await isMigrated()).toBe(true);
  });

  it('returns false when no _meta row', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    expect(await isMigrated()).toBe(false);
  });

  it('returns false when query fails', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: false });
    expect(await isMigrated()).toBe(false);
  });
});

describe('runIfNeeded', () => {
  it('skips migration if marker already present', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    await runIfNeeded(sampleProject);
    expect(mockDualWrite).not.toHaveBeenCalled();
  });

  it('runs duckdbDualWrite when marker absent', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    await runIfNeeded(sampleProject);
    expect(mockDualWrite).toHaveBeenCalledOnce();
  });

  // QNBS-v3: SEC — analytics opt-out aborts the seed write WITHOUT marking done (retries on opt-in).
  it('skips the write and the marker when shouldPersist() returns false', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] }); // marker absent
    await runIfNeeded(sampleProject, () => false);
    expect(mockDualWrite).not.toHaveBeenCalled();
    const markerCall = mockExec.mock.calls.find(([sql]) =>
      (sql as string).includes('INSERT INTO _meta'),
    );
    expect(markerCall).toBeUndefined();
  });

  // QNBS-v3 (#1438): the gate is re-checked at each statement, so a mid-seed opt-out leaves the seed unmarked.
  it('passes shouldPersist to the writes and writes no marker when they stop at a closed gate', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockDualWrite.mockResolvedValueOnce(false);
    const shouldPersist = () => true;
    await expect(runIfNeeded(sampleProject, shouldPersist)).resolves.toEqual({ aborted: true });
    expect(mockDualWrite.mock.calls[0]?.[8]).toBe(shouldPersist);
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('writes _meta marker with the live shouldPersist gate after successful migration', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    const shouldPersist = () => true;
    await runIfNeeded(sampleProject, shouldPersist);
    const markerCall = mockExec.mock.calls.find(([sql]) =>
      (sql as string).includes('INSERT INTO _meta'),
    );
    expect(markerCall).toBeDefined();
    expect(markerCall?.[3]).toBe(shouldPersist);
  });

  it('reports aborted when shouldPersist closes before the _meta marker dispatch', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, denied: true });
    await expect(runIfNeeded(sampleProject, () => true)).resolves.toEqual({ aborted: true });
  });

  it('throws when writing the _meta marker fails', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, error: 'write failed' });
    await expect(runIfNeeded(sampleProject)).rejects.toThrow('write failed');
  });

  it('does NOT write marker when duckdbDualWrite throws', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockDualWrite.mockRejectedValueOnce(new Error('IDB error'));
    await expect(runIfNeeded(sampleProject)).rejects.toThrow('IDB error');
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('counts words from section content', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    const project = {
      ...sampleProject,
      manuscript: [{ id: 's1', title: 'Ch1', content: 'one two three four five' }],
    };
    await runIfNeeded(project);
    const callArgs = mockDualWrite.mock.calls[0]!;
    // 4th arg is totalWordCount, 7th is sections array
    const sections = callArgs[7] as { wordCount: number }[];
    expect(sections[0]!.wordCount).toBe(5);
  });
});

describe('runMigrationWithRollback', () => {
  it('no-ops when already migrated', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [{ value: '1' }] });
    await runMigrationWithRollback(sampleProject);
    expect(mockDualWrite).not.toHaveBeenCalled();
  });

  it('succeeds when migration succeeds — no rollback SQL issued', async () => {
    // runMigrationWithRollback calls isMigrated, then runIfNeeded calls isMigrated again
    mockQuery
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] })
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    await runMigrationWithRollback(sampleProject);
    expect(mockDualWrite).toHaveBeenCalledOnce();
    const deleteCalls = mockExec.mock.calls.filter(([sql]) =>
      (sql as string).trimStart().startsWith('DELETE'),
    );
    expect(deleteCalls).toHaveLength(0);
  });

  it('executes FK-safe rollback DELETE statements against real tables with escaped project_id when migration fails', async () => {
    // runMigrationWithRollback checks isMigrated, then runIfNeeded checks it again
    mockQuery
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] })
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockDualWrite.mockRejectedValueOnce(new Error('disk full'));

    const trickyProject = { ...sampleProject, id: "proj'1" };
    await expect(runMigrationWithRollback(trickyProject)).rejects.toThrow('disk full');

    const execSqls = mockExec.mock.calls.map(([sql]) => sql as string);
    const rollbackCall = execSqls.find((sql) => sql.includes('DELETE FROM sections'));
    expect(rollbackCall).toBeDefined();
    expect(rollbackCall).toContain("DELETE FROM sections WHERE project_id = 'proj''1'");
    expect(rollbackCall).toContain("DELETE FROM writing_history WHERE project_id = 'proj''1'");
    expect(rollbackCall).toContain("DELETE FROM projects WHERE project_id = 'proj''1'");
    expect(rollbackCall).not.toContain('scene_metrics');
    expect(rollbackCall).not.toContain('WHERE id =');
    // sections references projects(project_id), so child delete must precede parent delete.
    expect(rollbackCall!.indexOf('DELETE FROM sections')).toBeLessThan(
      rollbackCall!.indexOf('DELETE FROM projects'),
    );
  });

  it('reports a rollback the client answers with ok: false, and keeps the original error', async () => {
    mockQuery
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] })
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockDualWrite.mockRejectedValueOnce(new Error('original'));
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, error: 'constraint' });

    await expect(runMigrationWithRollback(sampleProject)).rejects.toThrow('original');
    expect(vi.mocked(logger.warn)).toHaveBeenCalledWith(
      expect.stringContaining('Rollback failed'),
      expect.objectContaining({ message: 'constraint' }),
    );
  });

  it('re-throws original error even when rollback exec also fails', async () => {
    mockQuery
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] })
      .mockResolvedValueOnce({ messageId: 'm', ok: true, rows: [] });
    mockDualWrite.mockRejectedValueOnce(new Error('original'));
    mockExec.mockRejectedValueOnce(new Error('rollback also failed'));

    await expect(runMigrationWithRollback(sampleProject)).rejects.toThrow('original');
  });
});
