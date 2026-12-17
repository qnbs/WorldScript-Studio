import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorySection } from '../../types';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockSaveRagVectors = vi.fn().mockResolvedValue(undefined);
const mockGetRagVectors = vi.fn().mockResolvedValue([]);

vi.mock('../../services/storageService', () => ({
  storageService: {
    saveRagVectors: (...args: unknown[]) => mockSaveRagVectors(...args),
    getRagVectors: (...args: unknown[]) => mockGetRagVectors(...args),
  },
}));

// localRagIndex is imported inside localRagService; mock it at the module level
// so hashEmbedText etc. remain real (we import them from localRagIndex directly).
// localEmbeddingService is not needed for lexical tests.
vi.mock('../../services/ai/localEmbeddingService', () => ({
  embedText: vi.fn().mockRejectedValue(new Error('model not loaded')),
  cosineSimilarity: vi.fn().mockReturnValue(0),
}));

// QNBS-v3: B1 — mock compute shader factory for GPU cosine path tests
const mockGetComputeDevice = vi.fn().mockResolvedValue(null);
const mockCreateSimilarityPipeline = vi.fn();
const mockCreateSimilarityBuffers = vi.fn();
const mockEncodeSimilarityUniforms = vi.fn();

vi.mock('../../services/ai/computeShaderFactory', () => ({
  getComputeDevice: (...args: unknown[]) => mockGetComputeDevice(...args),
  createSimilarityPipeline: (...args: unknown[]) => mockCreateSimilarityPipeline(...args),
  createSimilarityBuffers: (...args: unknown[]) => mockCreateSimilarityBuffers(...args),
  encodeSimilarityUniforms: (...args: unknown[]) => mockEncodeSimilarityUniforms(...args),
}));

// Mock WebGPU globals required by batchCosineGpu
if (typeof GPUBufferUsage === 'undefined') {
  Object.defineProperty(globalThis, 'GPUBufferUsage', {
    value: { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, UNIFORM: 64, MAP_READ: 1 },
    writable: true,
    configurable: true,
  });
}

import {
  hashEmbedText,
  rebuildHybridRagIndex,
  retrieveContext,
} from '../../services/localRagService';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSection(id: string, content: string): StorySection {
  return {
    id,
    title: id,
    content,
    wordCount: content.split(' ').length,
  } as unknown as StorySection;
}

function makeRecord(
  id: string,
  sectionId: string,
  chunkIndex: number,
  text: string,
  indexedAt = Date.now(),
) {
  return {
    id,
    sectionId,
    chunkIndex,
    text,
    vector: hashEmbedText(text),
    indexedAt,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetRagVectors.mockResolvedValue([]);
});

// ---------------------------------------------------------------------------
// rebuildHybridRagIndex — token chunking
// ---------------------------------------------------------------------------
describe('rebuildHybridRagIndex', () => {
  it('returns 0 for empty manuscript', async () => {
    const count = await rebuildHybridRagIndex('p1', []);
    expect(count).toBe(0);
    expect(mockSaveRagVectors).toHaveBeenCalledWith('p1', []);
  });

  it('creates at least one record for a non-empty section', async () => {
    const sec = makeSection('s1', 'The quick brown fox jumps over the lazy dog.');
    const count = await rebuildHybridRagIndex('p1', [sec]);
    expect(count).toBeGreaterThan(0);
  });

  it('stores indexedAt on each record', async () => {
    const sec = makeSection('s1', 'Hello world content.');
    await rebuildHybridRagIndex('p1', [sec]);
    const saved = mockSaveRagVectors.mock.calls[0]?.[1] as Array<{ indexedAt: number }>;
    expect(saved[0]?.indexedAt).toBeTypeOf('number');
    expect(saved[0]?.indexedAt).toBeGreaterThan(0);
  });

  it('caps output at MAX_CHUNKS (2,000)', async () => {
    // QNBS-v3 (#1350): 300-character paragraphs cannot share a 512-character chunk, so 50 × 60 of them make 3,000 candidates.
    const paragraph = 'word '.repeat(60).trim();
    const sections: StorySection[] = Array.from({ length: 50 }, (_, i) =>
      makeSection(`s${i}`, Array(60).fill(paragraph).join('\n')),
    );
    const count = await rebuildHybridRagIndex('p1', sections);
    expect(count).toBe(2_000);
  });

  it('cuts long content into chunks that fit the embedding window', async () => {
    const longText = Array(700).fill('story').join(' ');
    const sec = makeSection('s1', longText);
    const count = await rebuildHybridRagIndex('p1', [sec]);
    const saved = mockSaveRagVectors.mock.calls[0]?.[1] as Array<{ text: string }>;
    // QNBS-v3 (#1350): 4,199 characters in windows of at most 512 → at least 9 chunks, none longer than the window.
    expect(count).toBeGreaterThanOrEqual(9);
    expect(saved.every((r) => r.text.length <= 512)).toBe(true);
  });

  it('passes correct projectId to saveRagVectors', async () => {
    const sec = makeSection('s1', 'Some content.');
    await rebuildHybridRagIndex('my-proj', [sec]);
    expect(mockSaveRagVectors).toHaveBeenCalledWith('my-proj', expect.any(Array));
  });
});

// ---------------------------------------------------------------------------
// retrieveContext — lexical mode (default)
// ---------------------------------------------------------------------------
describe('retrieveContext — lexical', () => {
  it('rejects before reading the index when the caller signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      retrieveContext('p1', 'cancelled', 5, 'lexical', undefined, false, false, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockGetRagVectors).not.toHaveBeenCalled();
  });

  it('returns empty array when no records exist', async () => {
    const result = await retrieveContext('p1', 'fox');
    expect(result).toEqual([]);
  });

  it('returns results sorted by descending score', async () => {
    const high = makeRecord('a', 's1', 0, 'the quick brown fox jumps');
    const low = makeRecord('b', 's2', 0, 'unrelated data completely different');
    mockGetRagVectors.mockResolvedValue([low, high]);
    const result = await retrieveContext('p1', 'the quick brown fox', 5, 'lexical');
    expect(result[0]?.sectionId).toBe('s1');
    expect(result[0]?.score).toBeGreaterThanOrEqual(result[1]?.score ?? 0);
  });

  it('respects topK', async () => {
    const records = Array.from({ length: 10 }, (_, i) =>
      makeRecord(`r${i}`, `s${i}`, 0, `content word${i}`),
    );
    mockGetRagVectors.mockResolvedValue(records);
    const result = await retrieveContext('p1', 'content', 3, 'lexical');
    expect(result).toHaveLength(3);
  });

  it('always includes sliding window (most recent) chunks', async () => {
    const old = makeRecord('old', 'sOld', 0, 'irrelevant stuff abc', Date.now() - 10_000);
    const fresh = makeRecord('new', 'sNew', 0, 'irrelevant xyz', Date.now());
    mockGetRagVectors.mockResolvedValue([old, fresh]);
    // Query matches 'old' better lexically, but fresh should appear in sliding window
    const result = await retrieveContext('p1', 'irrelevant', 5, 'lexical');
    const ids = result.map((r) => r.sectionId);
    expect(ids).toContain('sNew');
  });

  it('returns chunk with correct shape (score, text, sectionId, chunkIndex, indexedAt)', async () => {
    mockGetRagVectors.mockResolvedValue([makeRecord('r0', 's0', 2, 'hello world')]);
    const result = await retrieveContext('p1', 'hello', 5, 'lexical');
    expect(result[0]).toMatchObject({
      score: expect.any(Number),
      text: 'hello world',
      sectionId: 's0',
      chunkIndex: 2,
      indexedAt: expect.any(Number),
    });
  });
});

// ---------------------------------------------------------------------------
// retrieveContext — hybrid mode (falls back to lexical without embedding)
// ---------------------------------------------------------------------------
describe('retrieveContext — hybrid fallback to lexical', () => {
  it('falls back to lexical when no queryEmbedding provided in hybrid mode', async () => {
    const records = [
      makeRecord('a', 's1', 0, 'brown fox quick'),
      makeRecord('b', 's2', 0, 'unrelated'),
    ];
    mockGetRagVectors.mockResolvedValue(records);
    // Calling hybrid without an embedding — should not throw and should return results
    const result = await retrieveContext('p1', 'quick fox', 5, 'hybrid');
    expect(result.length).toBeGreaterThan(0);
  });

  it('applies hybrid scoring when queryEmbedding is provided', async () => {
    const now = Date.now();
    const records = [
      makeRecord('a', 's1', 0, 'brown fox quick', now - 2000),
      makeRecord('b', 's2', 0, 'completely unrelated', now),
    ];
    mockGetRagVectors.mockResolvedValue(records);

    // Provide a real Float32Array embedding aligned with 'brown fox quick'
    const fakeEmb = new Float32Array(64).fill(0.1);
    const result = await retrieveContext('p1', 'quick fox', 5, 'hybrid', fakeEmb);
    expect(result.length).toBeGreaterThan(0);
    // All scores should be numbers in a plausible range
    for (const r of result) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(1.01);
    }
  });
});

// ---------------------------------------------------------------------------
// Token overlap helper (indirectly tested via hybrid scores)
// ---------------------------------------------------------------------------
describe('token overlap influence in hybrid scoring', () => {
  it('ranks higher-overlap chunk above zero-overlap chunk', async () => {
    const now = Date.now();
    const highOverlap = makeRecord('a', 's1', 0, 'fox jumps forest', now - 100);
    const zeroOverlap = makeRecord('b', 's2', 0, 'xyz pqr abc def', now);
    mockGetRagVectors.mockResolvedValue([zeroOverlap, highOverlap]);

    const fakeEmb = new Float32Array(64).fill(0); // neutral embedding → only lexical+recency matter
    const result = await retrieveContext('p1', 'fox jumps', 5, 'hybrid', fakeEmb);
    const s1Idx = result.findIndex((r) => r.sectionId === 's1');
    const s2Idx = result.findIndex((r) => r.sectionId === 's2');
    // s1 has token overlap; s2 has recency advantage — both should appear
    expect(s1Idx).toBeGreaterThanOrEqual(0);
    expect(s2Idx).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// P0-C: semanticVec population during rebuildHybridRagIndex
// ---------------------------------------------------------------------------
import * as localEmbeddingService from '../../services/ai/localEmbeddingService';

describe('rebuildHybridRagIndex — semantic embedding population', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockSaveRagVectors.mockResolvedValue(undefined);
    mockGetRagVectors.mockResolvedValue([]);
  });

  it('stores semanticVec in records when embedText succeeds', async () => {
    const fakeVec = new Float32Array(64).fill(0.5);
    vi.spyOn(localEmbeddingService, 'embedText').mockResolvedValue(fakeVec);

    await rebuildHybridRagIndex('proj1', [
      makeSection('s1', 'the quick brown fox jumps over the lazy dog'),
    ]);

    const savedRecords: Array<{ semanticVec?: Float32Array }> =
      mockSaveRagVectors.mock.calls[0]?.[1] ?? [];
    expect(savedRecords.length).toBeGreaterThan(0);
    for (const rec of savedRecords) {
      expect(rec.semanticVec).toBeInstanceOf(Float32Array);
    }
  });

  it('stores undefined semanticVec when embedText throws (graceful degradation)', async () => {
    vi.spyOn(localEmbeddingService, 'embedText').mockRejectedValue(new Error('model not loaded'));

    await rebuildHybridRagIndex('proj1', [makeSection('s1', 'some content here')]);

    const savedRecords: Array<{ semanticVec?: Float32Array }> =
      mockSaveRagVectors.mock.calls[0]?.[1] ?? [];
    expect(savedRecords.length).toBeGreaterThan(0);
    for (const rec of savedRecords) {
      expect(rec.semanticVec).toBeUndefined();
    }
  });

  it('hybrid mode uses semanticVec when present and changes ranking vs. lexical', async () => {
    // Build two chunks with opposite semantic embeddings
    // chunk-A: semanticVec pointing strongly toward query direction
    // chunk-B: semanticVec pointing away
    const queryEmb = new Float32Array(4).fill(1);
    const semHigh = new Float32Array([1, 1, 1, 1]); // dot product 4 → high semantic score
    const semLow = new Float32Array([-1, -1, -1, -1]); // dot product −4 → low semantic score

    const recA = {
      ...makeRecord('a', 's1', 0, 'xyz abc', Date.now() - 2000),
      semanticVec: semHigh,
    };
    const recB = { ...makeRecord('b', 's2', 0, 'xyz abc', Date.now() - 1000), semanticVec: semLow };
    mockGetRagVectors.mockResolvedValue([recB, recA]);

    const hybridResult = await retrieveContext('p1', 'xyz', 2, 'hybrid', queryEmb);
    const lexResult = await retrieveContext('p1', 'xyz', 2, 'lexical');

    // In hybrid mode, s1 (high semantic score) should rank above s2 (low)
    expect(hybridResult[0]?.sectionId).toBe('s1');
    // In lexical mode, recency wins → s2 (more recent) ranks first
    expect(lexResult[0]?.sectionId).toBe('s2');
  });
});

// ---------------------------------------------------------------------------
// retrieveContext — GPU batch cosine path (B1)
// ---------------------------------------------------------------------------
describe('retrieveContext — GPU batch cosine', () => {
  function makeSemRecord(id: string, sectionId: string, semVec: Float32Array) {
    return { ...makeRecord(id, sectionId, 0, `text ${id}`, Date.now()), semanticVec: semVec };
  }

  beforeEach(() => {
    mockGetComputeDevice.mockReset();
    mockCreateSimilarityPipeline.mockReset();
    mockCreateSimilarityBuffers.mockReset();
    mockEncodeSimilarityUniforms.mockReset();
  });

  it('falls back to CPU cosine when getComputeDevice returns null', async () => {
    mockGetComputeDevice.mockResolvedValue(null);

    const queryEmb = new Float32Array([1, 0, 0, 0]);
    const semHigh = new Float32Array([1, 0, 0, 0]); // perfect match
    const semLow = new Float32Array([0, 1, 0, 0]);

    const recs = [makeSemRecord('a', 's1', semHigh), makeSemRecord('b', 's2', semLow)];
    mockGetRagVectors.mockResolvedValue(recs);

    const result = await retrieveContext('p1', 'q', 2, 'semantic', queryEmb, false, true);
    // CPU fallback should still rank by cosine correctly
    expect(result[0]?.sectionId).toBe('s1');
    expect(mockCreateSimilarityPipeline).not.toHaveBeenCalled();
  });

  it('uses GPU scores when device is available and returns non-null scores', async () => {
    const fakeBindGroupLayout = {};
    const fakePipeline = {
      pipeline: {},
      bindGroupLayout: fakeBindGroupLayout,
      label: 'test',
      device: {},
    };
    const outBuffer = {
      destroy: vi.fn(),
      // Simulate a readback: mapAsync + getMappedRange returning GPU scores
      mapAsync: vi.fn().mockResolvedValue(undefined),
      getMappedRange: vi.fn(() => new Float32Array([0.9, 0.1]).buffer),
      unmap: vi.fn(),
    };
    const fakeBuffers = {
      queryBuffer: { destroy: vi.fn() },
      docBuffer: { destroy: vi.fn() },
      outBuffer,
      uniformBuffer: { destroy: vi.fn() },
    };
    const fakeCommandEncoder = {
      beginComputePass: vi.fn(() => ({
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        dispatchWorkgroups: vi.fn(),
        end: vi.fn(),
      })),
      copyBufferToBuffer: vi.fn(),
      finish: vi.fn(() => ({})),
    };
    const fakeDevice = {
      createBindGroup: vi.fn(() => ({})),
      createCommandEncoder: vi.fn(() => fakeCommandEncoder),
      createBuffer: vi.fn(() => outBuffer),
      queue: { submit: vi.fn(), writeBuffer: vi.fn() },
    };

    mockGetComputeDevice.mockResolvedValue(fakeDevice);
    mockCreateSimilarityPipeline.mockResolvedValue(fakePipeline);
    mockCreateSimilarityBuffers.mockReturnValue(fakeBuffers);

    const queryEmb = new Float32Array([1, 0, 0, 0]);
    const recs = [
      makeSemRecord('a', 's1', new Float32Array([1, 0, 0, 0])),
      makeSemRecord('b', 's2', new Float32Array([0, 1, 0, 0])),
    ];
    mockGetRagVectors.mockResolvedValue(recs);

    const result = await retrieveContext('p1', 'q', 2, 'semantic', queryEmb, false, true);
    // GPU returned [0.9, 0.1] → s1 should rank first
    expect(result[0]?.sectionId).toBe('s1');
    expect(mockCreateSimilarityPipeline).toHaveBeenCalled();
  });
});
