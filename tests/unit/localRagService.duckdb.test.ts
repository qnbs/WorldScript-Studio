// QNBS-v3: P2 — verify DuckDB RAG write path and DuckDB-backed retrieveContext.

import { beforeEach, describe, expect, it, vi } from 'vitest';

// This suite covers the DuckDB-enabled behaviour; the #716 build switch (off) is tested in duckdbUnavailable.test.ts.
vi.mock('../../services/duckdb/duckdbAvailability', () => ({
  DUCKDB_ANALYTICS_AVAILABLE: true,
  DUCKDB_UNAVAILABLE_REASON: 'unavailable',
}));

vi.mock('../../services/duckdb/duckdbAnalytics', () => ({
  duckdbRagReplace: vi.fn().mockResolvedValue('replaced'),
  queryRagSimilarity: vi.fn(),
}));

vi.mock('../../services/storageService', () => ({
  storageService: {
    saveRagVectors: vi.fn().mockResolvedValue(undefined),
    getRagVectors: vi.fn(),
  },
}));

vi.mock('../../services/ai/localEmbeddingService', () => ({
  embedText: vi.fn().mockImplementation(async () => new Float32Array(384).fill(0.1)),
  cosineSimilarity: vi.fn(),
}));

import { embedText } from '../../services/ai/localEmbeddingService';
import { duckdbRagReplace, queryRagSimilarity } from '../../services/duckdb/duckdbAnalytics';
import {
  rebuildHybridRagIndex,
  rebuildHybridRagIndexWithMirror,
  retrieveContext,
} from '../../services/localRagService';
import { storageService } from '../../services/storageService';

const mockRagWrite = vi.mocked(duckdbRagReplace);
const mockRagSimilarity = vi.mocked(queryRagSimilarity);
const mockSaveRagVectors = vi.mocked(storageService.saveRagVectors);
const mockGetRagVectors = vi.mocked(storageService.getRagVectors);
const mockEmbed = vi.mocked(embedText);

beforeEach(() => {
  vi.clearAllMocks();
  mockSaveRagVectors.mockResolvedValue(undefined);
  mockGetRagVectors.mockResolvedValue([]);
});

// ---------------------------------------------------------------------------
// rebuildHybridRagIndex — DuckDB dual-write
// ---------------------------------------------------------------------------
describe('rebuildHybridRagIndex — DuckDB dual-write', () => {
  const manuscript = [
    { id: 's1', title: 'Chapter 1', content: 'The hero arrived at dawn ready for battle.' },
    { id: 's2', title: 'Chapter 2', content: 'She crossed the river slowly under moonlight.' },
  ];

  it('calls duckdbRagReplace when duckDbEnabled=true', async () => {
    await rebuildHybridRagIndex('p1', manuscript, true);

    expect(mockSaveRagVectors).toHaveBeenCalledOnce();
    // Give fire-and-forget time to settle
    await Promise.resolve();
    expect(mockRagWrite).toHaveBeenCalledOnce();
    const [projectId, chunks] = mockRagWrite.mock.calls[0] as [
      string,
      { id: string; sectionId: string; chunkIndex: number; embedding: Float32Array }[],
    ];
    expect(projectId).toBe('p1');
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0]).toMatchObject({ sectionId: 's1', chunkIndex: 0 });
    expect(chunks[0]?.embedding).toBeInstanceOf(Float32Array);
  });

  it('does NOT call duckdbRagReplace when duckDbEnabled=false (default)', async () => {
    await rebuildHybridRagIndex('p1', manuscript);
    await Promise.resolve();
    expect(mockRagWrite).not.toHaveBeenCalled();
  });

  // QNBS-v3 (#1350): an empty index replaces the mirror with nothing, so no vector of deleted text survives.
  it('clears the mirror for an empty manuscript', async () => {
    await rebuildHybridRagIndex('p1', [], true);
    await Promise.resolve();
    expect(mockRagWrite).toHaveBeenCalledExactlyOnceWith('p1', [], expect.any(Function));
  });

  // QNBS-v3: SEC — the gate may be a callback re-evaluated at write time (after the async embedding
  // loop), so a privacy opt-out toggled mid-rebuild is honoured.
  it('calls duckdbRagReplace when the duckDbEnabled callback returns true at write time', async () => {
    await rebuildHybridRagIndex('p1', manuscript, () => true);
    await Promise.resolve();
    expect(mockRagWrite).toHaveBeenCalledOnce();
  });

  // QNBS-v3 (#1350): an older rebuild that finishes its embeddings last must not overwrite a newer one's index or mirror.
  it('lets only the newest rebuild of a project write the index and the mirror', async () => {
    let releaseOlder: () => void = () => {};
    mockEmbed.mockImplementationOnce(
      () => new Promise((res) => (releaseOlder = () => res(new Float32Array(384).fill(0.2)))),
    );
    const older = rebuildHybridRagIndex(
      'p1',
      [{ id: 'old', title: 'A', content: 'Old text.' }],
      true,
    );
    await Promise.resolve();
    await rebuildHybridRagIndex('p1', [{ id: 'new', title: 'A', content: 'New text.' }], true);
    releaseOlder();
    await older;
    expect(mockSaveRagVectors).toHaveBeenCalledOnce();
    expect(mockSaveRagVectors.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({ sectionId: 'new' }),
    ]);
    expect(mockRagWrite).toHaveBeenCalledOnce();
    expect(mockRagWrite.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({ sectionId: 'new' }),
    ]);
  });

  it('closes a queued mirror write once a newer rebuild of the same project starts, not of another project', async () => {
    await rebuildHybridRagIndex('p1', manuscript, true);
    const gate = mockRagWrite.mock.calls[0]?.[2] as () => boolean;
    await rebuildHybridRagIndex('p2', manuscript, true);
    expect(gate()).toBe(true);
    await rebuildHybridRagIndex('p1', manuscript, true);
    expect(gate()).toBe(false);
  });

  // SEC: the replacement may wait in a queue, so it receives the live gate to re-read when it actually writes.
  it('hands the live privacy gate to the queued replacement', async () => {
    let enabled = true;
    await rebuildHybridRagIndex('p1', manuscript, () => enabled);
    const gate = mockRagWrite.mock.calls[0]?.[2] as () => boolean;
    expect(gate()).toBe(true);
    enabled = false;
    expect(gate()).toBe(false);
  });

  it('does NOT call duckdbRagReplace when the duckDbEnabled callback returns false at write time', async () => {
    await rebuildHybridRagIndex('p1', manuscript, () => false);
    await Promise.resolve();
    expect(mockRagWrite).not.toHaveBeenCalled();
  });

  // QNBS-v3: SEC — prove the decision is made at WRITE time, not function entry: flip the gate to
  // false DURING the async embedding loop (embedText is awaited per chunk). A service that evaluated
  // the callback once at entry (when it was true) would still write; the write-time contract must not.
  it('honours a mid-rebuild opt-out: gate flipped false during embedding suppresses the write', async () => {
    let allowed = true;
    mockEmbed.mockImplementation(async () => {
      allowed = false; // user toggles Privacy → Analytics off while embeddings are computing
      return new Float32Array(384).fill(0.1);
    });
    await rebuildHybridRagIndex('p1', manuscript, () => allowed);
    await Promise.resolve();
    expect(mockSaveRagVectors).toHaveBeenCalledOnce(); // local index still rebuilt
    expect(mockRagWrite).not.toHaveBeenCalled(); // but no DuckDB mirror write
  });

  it('mid-rebuild opt-IN: gate flipped true during embedding allows the write', async () => {
    let allowed = false;
    mockEmbed.mockImplementation(async () => {
      allowed = true;
      return new Float32Array(384).fill(0.1);
    });
    await rebuildHybridRagIndex('p1', manuscript, () => allowed);
    await Promise.resolve();
    expect(mockRagWrite).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// retrieveContext — DuckDB query path
// ---------------------------------------------------------------------------
// QNBS-v3 (#1350): the migration waits for its own replacement, so the rebuild reports how that replacement ended.
describe('rebuildHybridRagIndexWithMirror — mirror outcome', () => {
  const manuscript = [{ id: 's1', title: 'Chapter 1', content: 'The hero arrived at dawn.' }];

  it('reports replaced once its own replacement succeeded', async () => {
    const { chunkCount, mirror } = await rebuildHybridRagIndexWithMirror('m1', manuscript, true);
    expect(chunkCount).toBe(1);
    await expect(mirror).resolves.toBe('replaced');
  });

  it('reports failed, without rejecting, when the replacement fails', async () => {
    mockRagWrite.mockRejectedValueOnce(new Error('disk full'));
    const { mirror } = await rebuildHybridRagIndexWithMirror('m1', manuscript, true);
    await expect(mirror).resolves.toBe('failed');
  });

  it('reports denied when the gate is closed and nothing was queued', async () => {
    const { mirror } = await rebuildHybridRagIndexWithMirror('m1', manuscript, () => false);
    await expect(mirror).resolves.toBe('denied');
    expect(mockRagWrite).not.toHaveBeenCalled();
  });

  it('reports superseded when a newer rebuild of the project starts while the replacement waits', async () => {
    let release: (outcome: 'replaced' | 'denied') => void = () => {};
    mockRagWrite.mockImplementationOnce(() => new Promise((res) => (release = res)));
    const { mirror } = await rebuildHybridRagIndexWithMirror('m1', manuscript, true);
    await rebuildHybridRagIndex('m1', manuscript, true);
    release('denied');
    await expect(mirror).resolves.toBe('superseded');
  });

  // QNBS-v3 (#1350): with the embedding model missing (cache-only consent), the mirror is written but not semantically complete.
  it('reports incomplete when some chunks have no semantic vector, and replaced for an empty manuscript', async () => {
    mockEmbed.mockRejectedValueOnce(new Error('model not downloaded'));
    const twoSections = [
      ...manuscript,
      { id: 's2', title: 'Chapter 2', content: 'She left at dusk.' },
    ];
    const { mirror } = await rebuildHybridRagIndexWithMirror('m1', twoSections, true);
    await expect(mirror).resolves.toBe('incomplete');
    expect(mockRagWrite.mock.calls[0]?.[1]).toHaveLength(1);
    const empty = await rebuildHybridRagIndexWithMirror('m1', [], true);
    await expect(empty.mirror).resolves.toBe('replaced');
  });

  it('reports superseded when a newer rebuild starts while its replacement is being written', async () => {
    mockRagWrite.mockImplementationOnce(async () => {
      await rebuildHybridRagIndex('m1', manuscript, true);
      return 'replaced';
    });
    const { mirror } = await rebuildHybridRagIndexWithMirror('m1', manuscript, true);
    await expect(mirror).resolves.toBe('superseded');
  });

  it('reports superseded without saving when a newer rebuild started during embedding', async () => {
    let releaseOlder: () => void = () => {};
    mockEmbed.mockImplementationOnce(
      () => new Promise((res) => (releaseOlder = () => res(new Float32Array(384).fill(0.2)))),
    );
    const older = rebuildHybridRagIndexWithMirror('m1', manuscript, true);
    await Promise.resolve();
    await rebuildHybridRagIndex('m1', manuscript, true);
    mockSaveRagVectors.mockClear();
    releaseOlder();
    await expect((await older).mirror).resolves.toBe('superseded');
    expect(mockSaveRagVectors).not.toHaveBeenCalled();
  });
});

describe('retrieveContext — DuckDB path', () => {
  // A healthy index: every passage has its semantic vector, so the mirror holds all of them.
  const idbChunks = [
    {
      id: 's1:0',
      sectionId: 's1',
      chunkIndex: 0,
      text: 'The hero arrived at dawn.',
      vector: new Array(64).fill(0.1),
      semanticVec: new Float32Array(64).fill(0.1),
      indexedAt: Date.now(),
    },
    {
      id: 's2:0',
      sectionId: 's2',
      chunkIndex: 0,
      text: 'She crossed the river.',
      vector: new Array(64).fill(0.05),
      semanticVec: new Float32Array(64).fill(0.1),
      indexedAt: Date.now() - 1000,
    },
  ];

  beforeEach(() => {
    mockGetRagVectors.mockResolvedValue(idbChunks);
    mockRagSimilarity.mockResolvedValue([
      { chunk_id: 's1:0', section_id: 's1', chunk_index: 0, score: 0.92 },
    ]);
  });

  it('uses DuckDB ranking when useDuckDb=true and queryEmbedding provided', async () => {
    const embedding = new Float32Array(64).fill(0.5);
    const results = await retrieveContext('p1', 'hero', 5, 'semantic', embedding, true);

    expect(mockRagSimilarity).toHaveBeenCalledWith('p1', embedding, 5);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      score: 0.92,
      text: 'The hero arrived at dawn.',
      sectionId: 's1',
    });
  });

  it('rejects when DuckDB resolves after the request is aborted', async () => {
    const controller = new AbortController();
    mockRagSimilarity.mockImplementationOnce(async () => {
      controller.abort();
      return [];
    });

    await expect(
      retrieveContext(
        'p1',
        'hero',
        5,
        'semantic',
        new Float32Array(64).fill(0.5),
        true,
        false,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockGetRagVectors).not.toHaveBeenCalled();
  });

  it('rejects when IDB vectors resolve after the request is aborted', async () => {
    const controller = new AbortController();
    mockGetRagVectors.mockImplementationOnce(async () => {
      controller.abort();
      return idbChunks;
    });

    await expect(
      retrieveContext(
        'p1',
        'hero',
        5,
        'semantic',
        new Float32Array(64).fill(0.5),
        true,
        false,
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  // QNBS-v3 (#1350): a mirror with no usable match must not hide the IndexedDB index.
  it('falls back to IndexedDB scoring when the DuckDB rows match no IndexedDB record', async () => {
    mockRagSimilarity.mockResolvedValue([
      { chunk_id: 'missing:0', section_id: 'missing', chunk_index: 0, score: 0.8 },
    ]);

    const embedding = new Float32Array(64).fill(0.5);
    const results = await retrieveContext('p1', 'hero', 5, 'semantic', embedding, true);
    expect(results.map((r) => r.text)).toContain('The hero arrived at dawn.');
  });

  it('serves the lexical index after a rebuild whose embeddings all failed left the mirror empty', async () => {
    mockEmbed.mockRejectedValue(new Error('model not downloaded'));
    const manuscript = [{ id: 's1', title: 'Chapter 1', content: 'The lighthouse keeper waited.' }];
    await rebuildHybridRagIndexWithMirror('p1', manuscript, true);
    mockGetRagVectors.mockResolvedValue(mockSaveRagVectors.mock.calls[0]?.[1] ?? []);
    mockRagSimilarity.mockResolvedValue([]);

    const embedding = new Float32Array(64).fill(0.5);
    const results = await retrieveContext('p1', 'lighthouse', 5, 'hybrid', embedding, true);
    expect(results.map((r) => r.text)).toEqual(['The lighthouse keeper waited.']);
  });

  it('scores in IndexedDB when the only match has no semantic vector and the mirror holds another passage', async () => {
    const embedded = { ...idbChunks[1], semanticVec: new Float32Array(64).fill(0.5) };
    const lexicalOnly = {
      ...idbChunks[0],
      text: 'The lighthouse keeper waited.',
      semanticVec: undefined,
    };
    mockGetRagVectors.mockResolvedValue([embedded, lexicalOnly]);
    mockRagSimilarity.mockResolvedValue([
      { chunk_id: 's2:0', section_id: 's2', chunk_index: 0, score: 0.9 },
    ]);
    const embedding = new Float32Array(64).fill(0.5);
    const results = await retrieveContext('p1', 'lighthouse', 5, 'hybrid', embedding, true);
    expect(results.map((r) => r.text)).toContain('The lighthouse keeper waited.');
  });

  it('ranks in DuckDB when every passage has a vector, including one restored from the encrypted store', async () => {
    const decrypted = JSON.parse(
      JSON.stringify({ ...idbChunks[0], semanticVec: new Float32Array([0.5, 0.25]) }),
    );
    mockGetRagVectors.mockResolvedValue([decrypted]);
    const embedding = new Float32Array(64).fill(0.5);
    const results = await retrieveContext('p1', 'hero', 5, 'semantic', embedding, true);
    expect(results).toEqual([expect.objectContaining({ score: 0.92 })]);
  });

  it('scores semantic vectors that the encrypted store returned as plain objects', async () => {
    const asStored = (text: string, vec: number[]) =>
      JSON.parse(
        JSON.stringify({ ...idbChunks[0], id: text, text, semanticVec: new Float32Array(vec) }),
      );
    mockGetRagVectors.mockResolvedValue([asStored('Far.', [0, 1]), asStored('Near.', [1, 0])]);
    const results = await retrieveContext('p1', 'zzz', 1, 'semantic', new Float32Array([1, 0]));
    expect(results.map((r) => r.text)).toEqual(['Near.']);
  });

  it('returns nothing for a project with neither mirror rows nor IndexedDB records', async () => {
    mockRagSimilarity.mockResolvedValue([]);
    mockGetRagVectors.mockResolvedValue([]);
    const embedding = new Float32Array(64).fill(0.5);
    await expect(retrieveContext('p1', 'hero', 5, 'semantic', embedding, true)).resolves.toEqual(
      [],
    );
  });

  it('falls back to JS path when useDuckDb=false', async () => {
    const embedding = new Float32Array(64).fill(0.5);
    await retrieveContext('p1', 'hero', 5, 'lexical', embedding, false);
    expect(mockRagSimilarity).not.toHaveBeenCalled();
    expect(mockGetRagVectors).toHaveBeenCalled();
  });

  it('falls back to JS path when queryEmbedding absent even if useDuckDb=true', async () => {
    await retrieveContext('p1', 'hero', 5, 'lexical', undefined, true);
    expect(mockRagSimilarity).not.toHaveBeenCalled();
    expect(mockGetRagVectors).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// IndexedDB save order (#1350)
// ---------------------------------------------------------------------------
describe('rebuildHybridRagIndexWithMirror — IndexedDB save order', () => {
  // The durable store: a save takes effect when it resolves, so a slow older save could land last.
  const durable = new Map<string, unknown[]>();
  const durableTexts = (projectId: string) =>
    (durable.get(projectId) as { text: string }[] | undefined)?.map((r) => r.text);
  const section = (content: string) => [{ id: 's1', title: 'Chapter 1', content }];
  const settleMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

  function holdNextSave(): () => void {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockSaveRagVectors.mockImplementationOnce(async (projectId, records) => {
      await released;
      durable.set(projectId, records);
    });
    return release;
  }

  beforeEach(() => {
    durable.clear();
    mockSaveRagVectors.mockImplementation(async (projectId, records) => {
      durable.set(projectId, records);
    });
  });

  it('keeps the newer rebuild when an older save is still being written', async () => {
    const releaseOlder = holdNextSave();
    const older = rebuildHybridRagIndexWithMirror('p1', section('Old draft text.'));
    await vi.waitFor(() => expect(mockSaveRagVectors).toHaveBeenCalledOnce());
    const newer = rebuildHybridRagIndexWithMirror('p1', section('New draft text.'));
    await settleMicrotasks();
    expect(mockSaveRagVectors).toHaveBeenCalledOnce();

    releaseOlder();
    await expect((await older).mirror).resolves.toBe('superseded');
    await expect((await newer).mirror).resolves.toBe('denied');
    expect(durableTexts('p1')).toEqual(['New draft text.']);
  });

  it('skips a queued save whose rebuild was superseded while it waited', async () => {
    const releaseFirst = holdNextSave();
    const first = rebuildHybridRagIndexWithMirror('p1', section('First text.'));
    await vi.waitFor(() => expect(mockSaveRagVectors).toHaveBeenCalledOnce());
    const second = rebuildHybridRagIndexWithMirror('p1', section('Second text.'));
    await settleMicrotasks();
    const third = rebuildHybridRagIndexWithMirror('p1', section('Third text.'));
    await settleMicrotasks();

    releaseFirst();
    await Promise.all([first, third]);
    await expect((await second).mirror).resolves.toBe('superseded');
    expect(mockSaveRagVectors).toHaveBeenCalledTimes(2);
    expect(durableTexts('p1')).toEqual(['Third text.']);
  });

  it('keeps projects independent and recovers after a newer save fails', async () => {
    const releaseOlder = holdNextSave();
    const older = rebuildHybridRagIndexWithMirror('p1', section('Old draft text.'));
    await vi.waitFor(() => expect(mockSaveRagVectors).toHaveBeenCalledOnce());
    await rebuildHybridRagIndexWithMirror('p2', section('Other project text.'));
    expect(durableTexts('p2')).toEqual(['Other project text.']);

    mockSaveRagVectors.mockRejectedValueOnce(new Error('quota exceeded'));
    const failing = rebuildHybridRagIndexWithMirror('p1', section('Failing text.'));
    await settleMicrotasks();
    releaseOlder();
    await older;
    await expect(failing).rejects.toThrow('quota exceeded');

    await rebuildHybridRagIndexWithMirror('p1', section('Recovered text.'));
    expect(durableTexts('p1')).toEqual(['Recovered text.']);
  });
});
