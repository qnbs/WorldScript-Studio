import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock duckdbClient before importing duckdbAnalytics
vi.mock('../../services/duckdb/duckdbClient', () => ({
  duckdbClient: {
    query: vi.fn(),
    exec: vi.fn(),
    init: vi.fn(),
    shutdown: vi.fn(),
    terminate: vi.fn(),
  },
}));

import {
  duckdbCodexWrite,
  duckdbCrossProjectWrite,
  duckdbDualWrite,
  duckdbRagReplace,
  duckdbRagWrite,
  queryCharacterCoOccurrence,
  queryCrossProjectSearch,
  queryDailyProgress,
  queryRagSimilarity,
  querySceneOverlaps,
  querySceneOverlapsWithTitles,
  queryStreak,
  queryWeeklyProgress,
  withDuckDbRetry,
} from '../../services/duckdb/duckdbAnalytics';
import { duckdbClient } from '../../services/duckdb/duckdbClient';

const mockQuery = vi.mocked(duckdbClient.query);
const mockExec = vi.mocked(duckdbClient.exec);

beforeEach(() => {
  vi.clearAllMocks();
  mockQuery.mockResolvedValue({ messageId: 'm1', ok: true, rows: [] });
  mockExec.mockResolvedValue({ messageId: 'm2', ok: true });
});

// ---------------------------------------------------------------------------
// queryDailyProgress
// ---------------------------------------------------------------------------
describe('queryDailyProgress', () => {
  it('calls duckdbClient.query with the project_id and returns rows', async () => {
    const rows = [{ project_id: 'p1', date: '2026-05-01', words: 500, rolling_7day_avg: 450 }];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await queryDailyProgress('p1', 30);
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("project_id = 'p1'"),
      undefined,
      undefined,
    );
  });

  it('returns empty array when DuckDB query fails', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: false, error: 'DB error' });
    const result = await queryDailyProgress('p1');
    expect(result).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// queryWeeklyProgress
// ---------------------------------------------------------------------------
describe('queryWeeklyProgress', () => {
  it('returns weekly rows on success', async () => {
    const rows = [{ project_id: 'p1', week_start: '2026-05-12', weekly_words: 3000 }];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await queryWeeklyProgress('p1', 12);
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('v_weekly_progress'),
      undefined,
      undefined,
    );
  });
});

// ---------------------------------------------------------------------------
// queryStreak
// ---------------------------------------------------------------------------
describe('queryStreak', () => {
  it('returns { current: 0, longest: 0 } when no history', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows: [] });
    const result = await queryStreak('p1');
    expect(result).toEqual({ current: 0, longest: 0 });
  });

  it('delegates streak computation to computeStreak', async () => {
    const today = new Date().toISOString().slice(0, 10);
    mockQuery.mockResolvedValueOnce({
      messageId: 'm1',
      ok: true,
      rows: [{ date: today, words: 300 }],
    });
    const result = await queryStreak('p1');
    // Today has words → current streak is at least 1
    expect(result.current).toBeGreaterThanOrEqual(1);
  });

  it('returns { current: 0, longest: 0 } on query failure', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: false });
    const result = await queryStreak('p1');
    expect(result).toEqual({ current: 0, longest: 0 });
  });
});

// ---------------------------------------------------------------------------
// querySceneOverlaps
// ---------------------------------------------------------------------------
describe('querySceneOverlaps', () => {
  it('returns overlap rows on success', async () => {
    const rows = [
      {
        section_a: 's1',
        section_b: 's2',
        project_id: 'p1',
        scene_start_a: '08:00',
        scene_start_b: '08:00',
      },
    ];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await querySceneOverlaps('p1');
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('v_scene_overlap'),
      undefined,
      undefined,
    );
  });
});

// ---------------------------------------------------------------------------
// duckdbDualWrite
// ---------------------------------------------------------------------------
describe('duckdbDualWrite', () => {
  it('calls exec for projects + writing_history + sections', async () => {
    await duckdbDualWrite(
      'p1',
      'My Novel',
      'A logline',
      5000,
      50000,
      '2026-12-31',
      [{ date: '2026-05-20', words: 500 }],
      [{ id: 's1', title: 'Chapter 1', wordCount: 2000, status: 'draft', position: 0 }],
    );

    // Should have called exec at least 3 times: projects, writing_history, section
    expect(mockExec.mock.calls.length).toBeGreaterThanOrEqual(3);
    const sqls = mockExec.mock.calls.map(([sql]) => sql as string);
    expect(sqls.some((s) => s.includes('INSERT INTO projects'))).toBe(true);
    expect(sqls.some((s) => s.includes('INSERT INTO writing_history'))).toBe(true);
    expect(sqls.some((s) => s.includes('INSERT INTO sections'))).toBe(true);
  });

  it('skips writing_history INSERT when history is empty', async () => {
    await duckdbDualWrite('p1', 'T', 'L', 0, undefined, null, [], []);
    const sqls = mockExec.mock.calls.map(([sql]) => sql as string);
    expect(sqls.some((s) => s.includes('INSERT INTO writing_history'))).toBe(false);
  });

  it('skips sections INSERT when manuscript is empty', async () => {
    await duckdbDualWrite('p1', 'T', 'L', 0, undefined, null, [], []);
    const sqls = mockExec.mock.calls.map(([sql]) => sql as string);
    expect(sqls.some((s) => s.includes('INSERT INTO sections'))).toBe(false);
  });

  it('escapes single quotes in project title', async () => {
    await duckdbDualWrite('p1', "O'Brien's Story", 'logline', 0, undefined, null, [], []);
    const projectSql = mockExec.mock.calls.find(([sql]) =>
      (sql as string).includes('INSERT INTO projects'),
    )?.[0] as string;
    expect(projectSql).toContain("O''Brien''s Story");
  });

  it('includes scene_start in sections INSERT when provided', async () => {
    await duckdbDualWrite(
      'p1',
      'T',
      'L',
      0,
      undefined,
      null,
      [],
      [{ id: 's1', title: 'Ch1', wordCount: 100, position: 0, scene_start: '2026-01-01T08:00' }],
    );
    const sectionSql = mockExec.mock.calls.find(([sql]) =>
      (sql as string).includes('INSERT INTO sections'),
    )?.[0] as string;
    expect(sectionSql).toContain('2026-01-01T08:00');
  });

  it('inserts NULL for scene_start when absent', async () => {
    await duckdbDualWrite(
      'p1',
      'T',
      'L',
      0,
      undefined,
      null,
      [],
      [{ id: 's1', title: 'Ch1', wordCount: 100, position: 0 }],
    );
    const sectionSql = mockExec.mock.calls.find(([sql]) =>
      (sql as string).includes('INSERT INTO sections'),
    )?.[0] as string;
    expect(sectionSql).toContain('NULL');
  });
});

// ---------------------------------------------------------------------------
// duckdbRagWrite (P2)
// ---------------------------------------------------------------------------
describe('duckdbRagWrite', () => {
  it('calls exec for each chunk with vector literal', async () => {
    await duckdbRagWrite('p1', [
      {
        id: 's1:0',
        sectionId: 's1',
        chunkIndex: 0,
        embedding: Array.from({ length: 384 }, (_, i) => (i + 1) * 0.001),
        vector: [0.5, 0.3, 0.1],
      },
    ]);
    const sqls = mockExec.mock.calls.map(([sql]) => sql as string);
    expect(sqls.some((s) => s.includes('INSERT INTO rag_chunks'))).toBe(true);
    expect(sqls.some((s) => s.includes("chunk_id = 's1:0'") || s.includes("'s1:0'"))).toBe(true);
  });

  it('no-ops when chunks array is empty', async () => {
    await duckdbRagWrite('p1', []);
    expect(mockExec).not.toHaveBeenCalled();
  });
});

// QNBS-v3 (#1350): a rebuild replaces the project's mirror, so vectors of removed or re-cut chunks never survive.
describe('duckdbRagReplace', () => {
  const chunk = (id: string) => ({ id, sectionId: 's1', chunkIndex: 0, embedding: [0.1, 0.2] });
  const sqls = () => mockExec.mock.calls.map(([sql]) => sql as string);

  it("upserts the new chunks first, then drops only this project's other rows", async () => {
    await duckdbRagReplace("p'1", [chunk('s1:0'), chunk('s1:1')]);
    const all = sqls();
    const lastInsert = all.map((s) => s.includes('INSERT INTO rag_chunks')).lastIndexOf(true);
    const del = all.findIndex((s) => s.startsWith('DELETE FROM rag_chunks'));
    expect(lastInsert).toBeGreaterThanOrEqual(0);
    expect(del).toBeGreaterThan(lastInsert);
    expect(all[del]).toBe(
      "DELETE FROM rag_chunks WHERE project_id = 'p''1' AND chunk_id NOT IN ('s1:0', 's1:1')",
    );
  });

  it('clears the whole project for an empty chunk set', async () => {
    await duckdbRagReplace('p1', []);
    expect(sqls()).toEqual(["DELETE FROM rag_chunks WHERE project_id = 'p1'"]);
  });

  it('runs one replacement at a time, so two rebuilds cannot interleave', async () => {
    let release: () => void = () => {};
    mockExec.mockImplementationOnce(
      () => new Promise((res) => (release = () => res({ messageId: 'm', ok: true }))),
    );
    const first = duckdbRagReplace('p1', [chunk('a:0')]);
    const second = duckdbRagReplace('p1', [chunk('b:0')]);
    await Promise.resolve();
    expect(sqls()).toHaveLength(1);
    release();
    await Promise.all([first, second]);
    const order = sqls().map((s) => (s.includes("'a:0'") ? 'a' : s.includes("'b:0'") ? 'b' : '?'));
    expect(order).toEqual(['a', 'a', 'b', 'b']);
  });

  // SEC: a privacy opt-out that lands while a replacement waits in the queue must stop it before any write.
  it('writes nothing when the gate closes while the replacement waits in the queue', async () => {
    let release: () => void = () => {};
    mockExec.mockImplementationOnce(
      () => new Promise((res) => (release = () => res({ messageId: 'm', ok: true }))),
    );
    let allowed = true;
    const first = duckdbRagReplace('p1', [chunk('a:0')]);
    const second = duckdbRagReplace('p1', [chunk('b:0')], () => allowed);
    await Promise.resolve();
    allowed = false;
    release();
    await Promise.all([first, second]);
    expect(sqls().some((s) => s.includes("'b:0'"))).toBe(false);
  });

  it('stops between inserts and skips the prune when the gate closes mid-write', async () => {
    let calls = 0;
    const allowed = () => {
      calls += 1;
      return calls <= 2;
    };
    await duckdbRagReplace('p1', [chunk('a:0'), chunk('a:1'), chunk('a:2')], allowed);
    expect(sqls().filter((s) => s.includes('INSERT INTO rag_chunks'))).toHaveLength(1);
    expect(sqls().some((s) => s.startsWith('DELETE'))).toBe(false);
  });

  it('reports denied without pruning when the client refuses the last insert at dispatch', async () => {
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, denied: true });
    await expect(duckdbRagReplace('p1', [chunk('c1')], () => true)).resolves.toBe('denied');
    expect(mockExec).toHaveBeenCalledOnce();
    expect(mockExec.mock.calls[0]?.[3]).toBeTypeOf('function');
  });

  it('reports denied when the client refuses the prune of an empty replacement at dispatch', async () => {
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, denied: true });
    await expect(duckdbRagReplace('p1', [], () => true)).resolves.toBe('denied');
    expect(mockExec.mock.calls[0]?.[0]).toContain('DELETE FROM rag_chunks');
  });

  // SEC: the opt-out can land while the last insert is in flight; the prune is a write too and must not follow.
  it('skips the prune when the gate closes during the final insert', async () => {
    let allowed = true;
    mockExec.mockImplementation(async (sql) => {
      if (String(sql).includes("'a:1'")) allowed = false;
      return { messageId: 'm', ok: true };
    });
    const outcome = await duckdbRagReplace('p1', [chunk('a:0'), chunk('a:1')], () => allowed);
    expect(outcome).toBe('denied');
    expect(sqls().filter((s) => s.includes('INSERT INTO rag_chunks'))).toHaveLength(2);
    expect(sqls().some((s) => s.startsWith('DELETE'))).toBe(false);
  });

  it('resolves replaced only after the prune ran, and denied when the gate is closed', async () => {
    await expect(duckdbRagReplace('p1', [chunk('a:0')])).resolves.toBe('replaced');
    expect(sqls().at(-1)).toMatch(/^DELETE FROM rag_chunks/);
    await expect(duckdbRagReplace('p1', [chunk('a:0')], () => false)).resolves.toBe('denied');
  });

  it('keeps the queue usable after a failed replacement', async () => {
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, error: 'disk full' });
    await expect(duckdbRagReplace('p1', [chunk('a:0')])).rejects.toThrow('disk full');
    await expect(duckdbRagReplace('p1', [])).resolves.toBe('replaced');
  });

  it('runs a queued replacement after the one before it failed', async () => {
    mockExec.mockResolvedValueOnce({ messageId: 'm', ok: false, error: 'disk full' });
    const failing = duckdbRagReplace('p1', [chunk('a:0')]);
    const queued = duckdbRagReplace('p1', [chunk('b:0')]);
    await expect(failing).rejects.toThrow('disk full');
    await expect(queued).resolves.toBe('replaced');
  });

  it('encodes vector as SQL FLOAT[] literal', async () => {
    await duckdbRagWrite('p1', [
      {
        id: 'c1',
        sectionId: 's1',
        chunkIndex: 0,
        embedding: [0.1, 0.2],
        vector: [0.25, 0.75],
      },
    ]);
    const sql = mockExec.mock.calls[0]?.[0] as string;
    expect(sql).toContain('[0.25000000,0.75000000]::FLOAT[]');
    expect(sql).toContain('embedding');
  });
});

// ---------------------------------------------------------------------------
// queryRagSimilarity (P2)
// ---------------------------------------------------------------------------
describe('queryRagSimilarity', () => {
  it('returns similarity rows on success', async () => {
    const rows = [{ chunk_id: 'c1', section_id: 's1', chunk_index: 0, score: 0.9 }];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await queryRagSimilarity('p1', new Float32Array([0.5, 0.5]), 5);
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('list_dot_product'),
      undefined,
      undefined,
    );
  });

  it('returns empty array on query failure', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: false });
    const result = await queryRagSimilarity('p1', [0.1, 0.2], 3);
    expect(result).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// querySceneOverlapsWithTitles (P3)
// ---------------------------------------------------------------------------
describe('querySceneOverlapsWithTitles', () => {
  it('returns rows with titles on success', async () => {
    const rows = [{ section_a: 's1', section_b: 's2', title_a: 'Dawn', title_b: 'River' }];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await querySceneOverlapsWithTitles('p1');
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('v_scene_overlap'),
      undefined,
      undefined,
    );
  });
});

// ---------------------------------------------------------------------------
// queryCharacterCoOccurrence (P3)
// ---------------------------------------------------------------------------
describe('queryCharacterCoOccurrence', () => {
  it('returns co-occurrence rows on success', async () => {
    const rows = [{ character_a: 'c1', character_b: 'c2', project_id: 'p1', shared_sections: 3 }];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await queryCharacterCoOccurrence('p1');
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('v_character_cooccurrence'),
      undefined,
      undefined,
    );
  });

  it('returns empty array on failure', async () => {
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: false });
    expect(await queryCharacterCoOccurrence('p1')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// queryCrossProjectSearch (P3)
// ---------------------------------------------------------------------------
describe('queryCrossProjectSearch', () => {
  it('returns ranked rows on success', async () => {
    const rows = [
      {
        project_id: 'px',
        title: 'Epic',
        logline: 'A tale',
        manuscript_word_count: 30000,
        character_names: ['Alice'],
        last_indexed: '2026-05-20',
        score: 0.88,
      },
    ];
    mockQuery.mockResolvedValueOnce({ messageId: 'm1', ok: true, rows });

    const result = await queryCrossProjectSearch(new Float32Array([0.1, 0.2]), 3);
    expect(result).toEqual(rows);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('cross_project_index'),
      undefined,
      undefined,
    );
  });
});

// ---------------------------------------------------------------------------
// duckdbCrossProjectWrite (P3)
// ---------------------------------------------------------------------------
describe('duckdbCrossProjectWrite', () => {
  it('calls exec with INSERT INTO cross_project_index', async () => {
    await duckdbCrossProjectWrite({
      projectId: 'p1',
      title: 'Novel',
      logline: 'A hero',
      manuscriptWordCount: 5000,
      characterNames: ['Alice', "O'Brien"],
    });
    const sql = mockExec.mock.calls.find(([s]) =>
      (s as string).includes('INSERT INTO cross_project_index'),
    )?.[0] as string;
    expect(sql).toBeDefined();
    expect(sql).toContain("O''Brien");
    expect(sql).toContain('NULL'); // no embedding
  });

  it('includes FLOAT[] literal when embeddingVector provided', async () => {
    await duckdbCrossProjectWrite({
      projectId: 'p1',
      title: 'T',
      logline: 'L',
      manuscriptWordCount: 0,
      characterNames: [],
      embeddingVector: [0.1, 0.2],
    });
    const sql = mockExec.mock.calls[0]?.[0] as string;
    expect(sql).toContain('::FLOAT[]');
  });
});

// ---------------------------------------------------------------------------
// duckdbCodexWrite (P3)
// ---------------------------------------------------------------------------
describe('duckdbCodexWrite', () => {
  it('no-ops when entities array is empty', async () => {
    await duckdbCodexWrite('p1', []);
    expect(mockExec).not.toHaveBeenCalled();
  });

  it('calls exec for entity + each mention', async () => {
    await duckdbCodexWrite('p1', [
      {
        id: 'e1',
        name: 'Alice',
        type: 'character',
        mentionCount: 2,
        mentions: [
          { sectionId: 's1', excerpt: 'Alice arrived.' },
          { sectionId: 's2', excerpt: 'Alice left.' },
        ],
      },
    ]);
    const sqls = mockExec.mock.calls.map(([s]) => s as string);
    expect(sqls.some((s) => s.includes('INSERT INTO codex_entities'))).toBe(true);
    expect(sqls.filter((s) => s.includes('INSERT INTO codex_mentions'))).toHaveLength(2);
  });

  it('escapes single quotes in entity name', async () => {
    await duckdbCodexWrite('p1', [
      { id: 'e1', name: "O'Brien", type: 'character', mentionCount: 1, mentions: [] },
    ]);
    const sql = mockExec.mock.calls[0]?.[0] as string;
    expect(sql).toContain("O''Brien");
  });
});

// ---------------------------------------------------------------------------
// duckdbCodexWrite — SEC-6 excerpt encryption gating.
// QNBS-v3: Deliberately does NOT mock storageEncryptionService/duckdbEncryption — exercises the
// REAL AES-256-GCM crypto path (only duckdbClient transport is mocked above) so a wiring bug
// between the write path and the encryption module can't hide behind a stubbed crypto call.
// ---------------------------------------------------------------------------
describe('duckdbCodexWrite — excerpt encryption gating (SEC-6)', () => {
  afterEach(async () => {
    const { clearIdbEncryptionKey } = await import(
      '../../services/storage/storageEncryptionService'
    );
    clearIdbEncryptionKey();
  });

  it('writes plaintext excerpt when IDB encryption is not active (default)', async () => {
    await duckdbCodexWrite('p1', [
      {
        id: 'e1',
        name: 'Alice',
        type: 'character',
        mentionCount: 1,
        mentions: [{ sectionId: 's1', excerpt: 'Alice arrived at dusk.' }],
      },
    ]);
    const mentionCall = mockExec.mock.calls.find(([s]) =>
      String(s).includes('INSERT INTO codex_mentions'),
    );
    expect(mentionCall).toBeDefined();
    const [sql, params] = mentionCall as [string, unknown[] | undefined];
    expect(sql).toContain('Alice arrived at dusk.');
    expect(sql).toMatch(/,\s*NULL\)/);
    expect(params ?? []).toHaveLength(0);
  });

  it('encrypts excerpt via the real crypto path and nulls the plaintext column when IDB encryption is active', async () => {
    const { initIdbEncryption } = await import('../../services/storage/storageEncryptionService');
    await initIdbEncryption('test-pass');

    await duckdbCodexWrite('p1', [
      {
        id: 'e1',
        name: 'Alice',
        type: 'character',
        mentionCount: 1,
        mentions: [{ sectionId: 's1', excerpt: 'secret manuscript prose' }],
      },
    ]);

    const mentionCall = mockExec.mock.calls.find(([s]) =>
      String(s).includes('INSERT INTO codex_mentions'),
    );
    expect(mentionCall).toBeDefined();
    const [sql, params] = mentionCall as [string, unknown[] | undefined];
    // No plaintext leak into the SQL string itself.
    expect(sql).not.toContain('secret manuscript prose');
    expect(sql).toContain('NULL, ?');
    expect(params).toHaveLength(1);
    const bytes = (params as unknown[])[0] as Uint8Array;
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
  });

  it('never lets an unencrypted write clobber an existing ciphertext on conflict', async () => {
    await duckdbCodexWrite('p1', [
      {
        id: 'e1',
        name: 'Alice',
        type: 'character',
        mentionCount: 1,
        mentions: [{ sectionId: 's1', excerpt: 'Alice arrived at dusk.' }],
      },
    ]);
    const mentionCall = mockExec.mock.calls.find(([s]) =>
      String(s).includes('INSERT INTO codex_mentions'),
    );
    expect(mentionCall).toBeDefined();
    const [sql] = mentionCall as [string, unknown[] | undefined];
    // ON CONFLICT must preserve any pre-existing excerpt_enc rather than overwrite it with NULL.
    expect(sql).toContain(
      'excerpt_enc = COALESCE(EXCLUDED.excerpt_enc, codex_mentions.excerpt_enc)',
    );
    expect(sql).toContain(
      'CASE\n             WHEN COALESCE(EXCLUDED.excerpt_enc, codex_mentions.excerpt_enc) IS NOT NULL THEN NULL',
    );
  });
});

// ---------------------------------------------------------------------------
// withDuckDbRetry
// ---------------------------------------------------------------------------
describe('withDuckDbRetry', () => {
  it('returns result immediately on first success', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    const result = await withDuckDbRetry(fn, 3);
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries and succeeds on second attempt', async () => {
    vi.useFakeTimers();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce('recovered');
    const promise = withDuckDbRetry(fn, 3);
    await vi.runAllTimersAsync();
    const result = await promise;
    expect(result).toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('throws after exhausting all attempts', async () => {
    vi.useFakeTimers();
    const fn = vi.fn().mockRejectedValue(new Error('permanent'));
    // Pre-attach rejection handler before running timers to prevent unhandled-rejection warnings.
    const settled = withDuckDbRetry(fn, 3).then(
      () => ({ ok: true as const }),
      (e: unknown) => ({ ok: false as const, error: e }),
    );
    await vi.runAllTimersAsync();
    const result = await settled;
    expect(result.ok).toBe(false);
    expect((result as { ok: false; error: unknown }).error).toBeInstanceOf(Error);
    expect(fn).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

// ---------------------------------------------------------------------------
// duckdbDualWrite — throws on exec failure
// ---------------------------------------------------------------------------
describe('duckdbDualWrite exec failure', () => {
  it('throws when exec returns ok: false', async () => {
    mockExec.mockResolvedValueOnce({ messageId: 'm1', ok: false, error: 'disk full' });
    await expect(duckdbDualWrite('p1', 'T', 'L', 100, undefined, null, [], [])).rejects.toThrow(
      'disk full',
    );
  });
});
