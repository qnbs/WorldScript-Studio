/**
 * Hybrid RAG service — wraps the BoW lexical index with optional semantic scoring.
 * QNBS-v3: Unified entry point so callers never need to know which branch is active.
 */

import type { StorySection } from '../types';
import {
  createSimilarityBuffers,
  createSimilarityPipeline,
  encodeSimilarityUniforms,
  getComputeDevice,
} from './ai/computeShaderFactory';
import { EMBEDDING_MAX_INPUT_CHARS } from './ai/embeddingLimits';
import { embedText } from './ai/localEmbeddingService';
import { duckdbRagReplace, queryRagSimilarity } from './duckdb/duckdbAnalytics';
import { DUCKDB_ANALYTICS_AVAILABLE } from './duckdb/duckdbAvailability';
import {
  hashEmbedText,
  type LocalRagChunkRecord,
  rebuildLocalRagIndex,
  searchLocalRag,
} from './localRagIndex';
import { logger } from './logger';
import { buildParagraphChunks } from './ragChunker';
import { storageService } from './storageService';

export type { LocalRagChunkRecord };
// Re-export for callers that import from this module
export { hashEmbedText, rebuildLocalRagIndex, searchLocalRag };

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RagMode = 'lexical' | 'semantic' | 'hybrid';

export interface RagChunk {
  score: number;
  text: string;
  sectionId: string;
  chunkIndex: number;
  indexedAt: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// QNBS-v3 (#1350): chunks are at most one embedding window (512 chars); 2,000 of them cover about as much text as the former 500 overlapping 300-word windows.
const MAX_CHUNKS = 2_000;
const SLIDING_WINDOW_RECENCY = 3;

// Hybrid weight distribution per plan spec (60/30/10)
const W_SEMANTIC = 0.6;
const W_LEXICAL = 0.3;
const W_RECENCY = 0.1;

// ---------------------------------------------------------------------------
// Token-based chunking (replaces paragraph-based for hybrid mode)
// ---------------------------------------------------------------------------

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/\p{L}+|\d+/gu) ?? [];
}

// ---------------------------------------------------------------------------
// Extended index record (includes indexedAt for recency scoring)
// ---------------------------------------------------------------------------

interface HybridRagRecord extends LocalRagChunkRecord {
  indexedAt: number;
  // QNBS-v3: populated by embedText() during index build; undefined when embedding unavailable.
  semanticVec?: Float32Array | undefined;
}

/**
 * Rebuild the local RAG index using token-based chunking.
 * Records carry an `indexedAt` timestamp so recency scoring works correctly.
 * Falls back to the BoW rebuilder signature for backward compat.
 */
// QNBS-v3 (#1350): the newest rebuild per project; a superseded one writes neither the IndexedDB index nor the mirror.
const rebuildGenerations = new Map<string, number>();

/** Register a rebuild of `projectId`; the returned check stays true until a later rebuild of the project starts. */
function startRebuild(projectId: string): () => boolean {
  const generation = (rebuildGenerations.get(projectId) ?? 0) + 1;
  rebuildGenerations.set(projectId, generation);
  return () => rebuildGenerations.get(projectId) === generation;
}

// QNBS-v3 (#1350): a project's saves run in start order; same-tab only, other tabs keep their own queue.
const ragSaveQueues = new Map<string, Promise<unknown>>();

/**
 * Save `records` as the project's index once the saves queued before it settled, but only if the rebuild still owns
 * the project then: an older rebuild that waited behind a newer one can never commit after it. Resolves whether it
 * saved; rejects when the storage write fails, and the queue still runs the next save.
 */
function saveIfCurrent(
  projectId: string,
  records: HybridRagRecord[],
  isCurrent: () => boolean,
): Promise<boolean> {
  const run = (ragSaveQueues.get(projectId) ?? Promise.resolve()).then(async () => {
    if (!isCurrent()) return false;
    await storageService.saveRagVectors(projectId, records);
    return true;
  });
  const settled = run.catch(() => undefined);
  ragSaveQueues.set(projectId, settled);
  void settled.then(() => {
    if (ragSaveQueues.get(projectId) === settled) ragSaveQueues.delete(projectId);
  });
  return run;
}

/**
 * What a rebuild did with the DuckDB mirror (#1350): `incomplete` means the replacement ran but some chunks have no
 * semantic vector (embedding model unavailable); `superseded` means a newer rebuild of the project took over.
 */
export type RagMirrorOutcome = 'replaced' | 'incomplete' | 'denied' | 'superseded' | 'failed';

/** A finished rebuild: its chunk count, and its own mirror replacement, which settles later and never rejects. */
export interface RagRebuildResult {
  chunkCount: number;
  mirror: Promise<RagMirrorOutcome>;
  /** Live: true while no later rebuild of the project has started. */
  ownsIndex: () => boolean;
}

/** Rebuild the hybrid index; the DuckDB mirror is written in the background (see {@link rebuildHybridRagIndexWithMirror}). */
export async function rebuildHybridRagIndex(
  projectId: string,
  manuscript: StorySection[],
  duckDbEnabled: boolean | (() => boolean) = false,
): Promise<number> {
  const { chunkCount } = await rebuildHybridRagIndexWithMirror(
    projectId,
    manuscript,
    duckDbEnabled,
  );
  return chunkCount;
}

/**
 * Rebuild the hybrid index of `projectId` into IndexedDB, then queue the DuckDB mirror replacement.
 * The rebuild becomes the project's newest one synchronously on call, before its first await.
 */
export async function rebuildHybridRagIndexWithMirror(
  projectId: string,
  manuscript: StorySection[],
  // QNBS-v3: P2 dual-write — vectors (not text) mirrored to DuckDB when analytics persistence is
  // allowed. SEC: accepts a callback so the caller can re-evaluate the privacy gate at write time
  // (the embedding loop is async — a boolean captured up-front would let an opt-out toggled mid-rebuild
  // leak one stale mirror write). A plain boolean is still accepted for simple/synchronous callers.
  duckDbEnabled: boolean | (() => boolean) = false,
): Promise<RagRebuildResult> {
  const isCurrent = startRebuild(projectId);
  const records = await embedManuscript(manuscript);

  // QNBS-v3 (#1350): a rebuild that started later owns the index; an older one finishing its embeddings or its save last must not overwrite it.
  if (!(await saveIfCurrent(projectId, records, isCurrent)))
    return {
      chunkCount: records.length,
      mirror: Promise.resolve('superseded'),
      ownsIndex: isCurrent,
    };

  // QNBS-v3: SEC — mirror vectors only (text stays in IDB); the queued replacement re-reads this gate before each write.
  const privacyAllows: () => boolean =
    typeof duckDbEnabled === 'function' ? duckDbEnabled : () => duckDbEnabled;
  const gateAllows = () => privacyAllows() && isCurrent();
  return {
    chunkCount: records.length,
    mirror: mirrorRecords(projectId, records, gateAllows, isCurrent),
    ownsIndex: isCurrent,
  };
}

async function embedManuscript(manuscript: StorySection[]): Promise<HybridRagRecord[]> {
  const records: HybridRagRecord[] = [];
  for (let i = 0; i < manuscript.length && records.length < MAX_CHUNKS; i++) {
    const sec = manuscript[i];
    // QNBS-v3: no real updatedAt on sections; the 1-based position is a stable recency stamp that is always > 0.
    if (sec) await embedSection(sec, (i + 1) * 1_000, records);
    if (i % 5 === 4) await Promise.resolve();
  }
  return records;
}

/** Append the section's non-blank chunks to `records`, up to the index cap. */
async function embedSection(
  sec: StorySection,
  indexedAt: number,
  records: HybridRagRecord[],
): Promise<void> {
  const chunks = buildParagraphChunks(sec.content ?? '', EMBEDDING_MAX_INPUT_CHARS);
  for (let ci = 0; ci < chunks.length && records.length < MAX_CHUNKS; ci++) {
    const text = chunks[ci] ?? '';
    if (!text.trim()) continue;
    // QNBS-v3: attempt semantic embedding; graceful degradation to BoW when model not loaded.
    const semanticVec = await embedText(text).catch(() => undefined);
    records.push({
      id: `${sec.id}:${ci}`,
      sectionId: sec.id,
      chunkIndex: ci,
      text,
      vector: hashEmbedText(text),
      indexedAt,
      semanticVec,
    });
  }
}

// QNBS-v3 (#1350): the mirror is replaced, not upserted, so no vector of a removed or re-cut chunk survives; an empty set clears it.
async function mirrorRecords(
  projectId: string,
  records: HybridRagRecord[],
  gateAllows: () => boolean,
  isCurrent: () => boolean,
): Promise<RagMirrorOutcome> {
  const duckChunks = records
    .filter((r) => r.semanticVec && r.semanticVec.length > 0)
    .map((r) => ({
      id: r.id,
      sectionId: r.sectionId,
      chunkIndex: r.chunkIndex,
      embedding: r.semanticVec as Float32Array,
      vector: r.vector,
    }));
  if (!gateAllows()) return isCurrent() ? 'denied' : 'superseded';
  try {
    const outcome = await duckdbRagReplace(projectId, duckChunks, gateAllows);
    // A newer rebuild that started during the write owns the mirror now, even when this write finished.
    if (!isCurrent()) return 'superseded';
    if (outcome === 'denied') return 'denied';
    return duckChunks.length < records.length ? 'incomplete' : 'replaced';
  } catch (err: unknown) {
    logger.warn('DuckDB RAG vector write failed (non-critical):', err);
    return 'failed';
  }
}

// ---------------------------------------------------------------------------
// Lexical token overlap score (for hybrid branch)
// ---------------------------------------------------------------------------

function tokenOverlapScore(queryTokens: string[], chunkText: string): number {
  if (queryTokens.length === 0) return 0;
  const chunkTokens = new Set(tokenize(chunkText));
  const matches = queryTokens.filter((t) => chunkTokens.has(t)).length;
  return matches / queryTokens.length;
}

// ---------------------------------------------------------------------------
// GPU batch cosine similarity (B1 — WebGPU acceleration)
// ---------------------------------------------------------------------------

/**
 * Compute cosine similarities for all document vectors against a query embedding on the GPU.
 * Returns null if WebGPU is unavailable or the pipeline dispatch fails.
 * QNBS-v3: Uses batchCosineSimilarity WGSL kernel — 64 threads/workgroup, one thread per doc.
 */
async function batchCosineGpu(
  queryEmbedding: Float32Array,
  docVecs: Float32Array[],
): Promise<number[] | null> {
  if (docVecs.length === 0) return null;
  const device = await getComputeDevice();
  if (!device) return null;

  try {
    const dim = queryEmbedding.length;
    const numDocs = docVecs.length;

    // Flatten all doc vectors into a contiguous Float32Array
    const flatDocs = new Float32Array(numDocs * dim);
    for (let i = 0; i < numDocs; i++) {
      const v = docVecs[i];
      if (v) flatDocs.set(v.length >= dim ? v.subarray(0, dim) : v, i * dim);
    }

    const pipeline = await createSimilarityPipeline(device);
    const buffers = createSimilarityBuffers(device, numDocs, dim);

    device.queue.writeBuffer(buffers.queryBuffer, 0, queryEmbedding);
    device.queue.writeBuffer(buffers.docBuffer, 0, flatDocs);
    encodeSimilarityUniforms(device, buffers.uniformBuffer, numDocs, dim);

    const bindGroup = device.createBindGroup({
      layout: pipeline.bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: buffers.queryBuffer } },
        { binding: 1, resource: { buffer: buffers.docBuffer } },
        { binding: 2, resource: { buffer: buffers.outBuffer } },
        { binding: 3, resource: { buffer: buffers.uniformBuffer } },
      ],
    });

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(numDocs / 64));
    pass.end();
    device.queue.submit([encoder.finish()]);

    // Readback via staging buffer
    const readBuffer = device.createBuffer({
      size: numDocs * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const copyEncoder = device.createCommandEncoder();
    copyEncoder.copyBufferToBuffer(buffers.outBuffer, 0, readBuffer, 0, numDocs * 4);
    device.queue.submit([copyEncoder.finish()]);

    // 1 = GPUMapMode.READ (avoids global reference for SSR/test compat)
    await readBuffer.mapAsync(1);
    const scores = Array.from(new Float32Array(readBuffer.getMappedRange()));
    readBuffer.unmap();

    // Cleanup GPU resources
    buffers.queryBuffer.destroy();
    buffers.docBuffer.destroy();
    buffers.outBuffer.destroy();
    buffers.uniformBuffer.destroy();
    readBuffer.destroy();

    return scores;
  } catch (err) {
    logger.warn('batchCosineGpu failed, falling back to CPU', { error: String(err) });
    return null;
  }
}

// ---------------------------------------------------------------------------
// retrieveContext — unified entry point
// ---------------------------------------------------------------------------

type ScoredChunk = RagChunk & { _raw: number };

interface ScoringContext {
  activeMode: RagMode;
  queryEmbedding: Float32Array | undefined;
  queryBow: number[];
  queryTokens: string[];
  gpuScores: Map<number, number> | null;
  minTs: number;
  tsRange: number;
}

// QNBS-v3: Fall back to lexical when no embedding supplied (model not loaded).
function resolveRagMode(mode: RagMode, queryEmbedding: Float32Array | undefined): RagMode {
  const needsEmbedding = mode === 'semantic' || mode === 'hybrid';
  return needsEmbedding && !queryEmbedding ? 'lexical' : mode;
}

/** Oldest timestamp used to normalise recency (at least one hour back), and the span up to now. */
function recencyRange(raw: HybridRagRecord[], now: number): { minTs: number; tsRange: number } {
  const timestamps = raw.map((r) => r.indexedAt ?? now).filter(Boolean);
  const minTs = Math.min(...timestamps, now - 3_600_000);
  return { minTs, tsRange: now - minTs || 1 };
}

// QNBS-v3: B1 — when useGpuSimilarity=true and WebGPU is available, scores all semantic embeddings in one dispatch instead of per-doc CPU loops.
async function gpuSemanticScores(
  raw: HybridRagRecord[],
  activeMode: RagMode,
  queryEmbedding: Float32Array | undefined,
  useGpuSimilarity: boolean,
): Promise<Map<number, number> | null> {
  if (!useGpuSimilarity || !queryEmbedding || activeMode === 'lexical') return null;
  const semVecsWithIndex: Array<[number, Float32Array]> = raw
    .map((r, i): [number, Float32Array | undefined] => [i, r.semanticVec])
    .filter((pair): pair is [number, Float32Array] => pair[1] !== undefined);
  if (semVecsWithIndex.length === 0) return null;
  const gpuScores = await batchCosineGpu(
    queryEmbedding,
    semVecsWithIndex.map(([, v]) => v),
  );
  if (!gpuScores) return null;
  return new Map(semVecsWithIndex.map(([idx], i) => [idx, gpuScores[i] ?? 0]));
}

/** GPU-batched score when available; otherwise CPU cosine. */
function semanticScore(r: HybridRagRecord, rawIdx: number, ctx: ScoringContext): number {
  const gpu = ctx.gpuScores?.get(rawIdx);
  if (gpu !== undefined) return gpu;
  return r.semanticVec && ctx.queryEmbedding ? cosineSim(r.semanticVec, ctx.queryEmbedding) : 0;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

function toScoredChunk(r: HybridRagRecord, score: number, now: number): ScoredChunk {
  const indexedAt = r.indexedAt ?? now;
  return {
    score,
    text: r.text,
    sectionId: r.sectionId,
    chunkIndex: r.chunkIndex,
    indexedAt,
    _raw: indexedAt,
  };
}

function scoreRecord(r: HybridRagRecord, rawIdx: number, ctx: ScoringContext): number {
  if (ctx.activeMode === 'lexical') {
    // Pure BoW cosine on number[] vectors
    const bowVec =
      Array.isArray(r.vector) && r.vector.length === ctx.queryBow.length ? r.vector : null;
    return bowVec ? bowCosineSim(bowVec, ctx.queryBow) : 0;
  }
  if (!ctx.queryEmbedding) return 0;
  const semScore = semanticScore(r, rawIdx, ctx);
  if (ctx.activeMode === 'semantic') return semScore;
  const lexScore = tokenOverlapScore(ctx.queryTokens, r.text);
  const recencyScore = ((r.indexedAt ?? ctx.minTs) - ctx.minTs) / ctx.tsRange;
  return W_SEMANTIC * semScore + W_LEXICAL * lexScore + W_RECENCY * recencyScore;
}

/** Always include the SLIDING_WINDOW_RECENCY most-recent chunks, then fill up with the best-scored rest. */
function mergeWithRecencyWindow(scored: ScoredChunk[], topK: number): ScoredChunk[] {
  const slidingWindow = [...scored]
    .sort((a, b) => b._raw - a._raw)
    .slice(0, SLIDING_WINDOW_RECENCY);
  const slidingIds = new Set(slidingWindow.map((c) => `${c.sectionId}:${c.chunkIndex}`));
  const ranked = scored
    .filter((c) => !slidingIds.has(`${c.sectionId}:${c.chunkIndex}`))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, topK - slidingWindow.length));
  return [...slidingWindow, ...ranked].sort((a, b) => b.score - a.score).slice(0, topK);
}

/**
 * Retrieve the most relevant context chunks for `query` from `projectId`.
 *
 * Modes:
 *   - 'lexical'  — BoW cosine similarity only (original behaviour)
 *   - 'semantic' — Requires a Float32Array embedding for the query
 *   - 'hybrid'   — 60% semantic + 30% lexical token overlap + 10% recency
 *
 * When `mode` is 'semantic' or 'hybrid' and no `queryEmbedding` is provided,
 * the function falls back to 'lexical' transparently.
 * Set `useGpuSimilarity=true` (with `enableComputeShaders` flag) to batch-rank via WebGPU.
 */
export async function retrieveContext(
  projectId: string,
  query: string,
  topK = 5,
  mode: RagMode = 'lexical',
  queryEmbedding?: Float32Array,
  // QNBS-v3: P2 — when true and queryEmbedding is provided, delegates ranking to DuckDB.
  useDuckDb = false,
  // QNBS-v3: B1 — when true and WebGPU available, uses GPU batch cosine similarity.
  useGpuSimilarity = false,
  signal?: AbortSignal,
): Promise<RagChunk[]> {
  throwIfAborted(signal);
  // DuckDB path: vector similarity via list_dot_product; text fetched from IDB after ranking.
  if (ranksInDuckDb(useDuckDb, queryEmbedding)) {
    const ranked = await retrieveContextViaDuckDb(projectId, topK, queryEmbedding, signal);
    // QNBS-v3 (#1350): an empty or stale mirror (no semantic vectors yet, a failed query) must not hide the IndexedDB index.
    if (ranked.length > 0) return ranked;
  }

  const raw = await readRagRecords(projectId);
  throwIfAborted(signal);
  if (!raw.length) return [];

  const activeMode = resolveRagMode(mode, queryEmbedding);
  const now = Date.now();
  const gpuScores = await gpuSemanticScores(raw, activeMode, queryEmbedding, useGpuSimilarity);
  throwIfAborted(signal);

  const context: ScoringContext = {
    activeMode,
    queryEmbedding,
    queryBow: hashEmbedText(query),
    queryTokens: tokenize(query),
    gpuScores,
    ...recencyRange(raw, now),
  };
  const scored = raw.map((r, rawIdx) => toScoredChunk(r, scoreRecord(r, rawIdx, context), now));
  throwIfAborted(signal);

  const merged = mergeWithRecencyWindow(scored, topK);
  throwIfAborted(signal);

  return merged.map(({ _raw: _r, ...rest }) => rest);
}

// ---------------------------------------------------------------------------
// DuckDB retrieval path (P2)
// ---------------------------------------------------------------------------

/**
 * Whether a retrieval ranks in DuckDB: asked for, with a query embedding, in a build that has DuckDB analytics.
 * QNBS-v3 (#716): callers pass the stored flag, so a build without DuckDB analytics must rank from the IDB index.
 */
function ranksInDuckDb(
  useDuckDb: boolean,
  queryEmbedding: Float32Array | undefined,
): queryEmbedding is Float32Array {
  return useDuckDb && queryEmbedding !== undefined && DUCKDB_ANALYTICS_AVAILABLE;
}

// QNBS-v3: Ranking from DuckDB list_dot_product; text resolved from IDB map to avoid BLOB decryption.
/**
 * The project's stored records. The encrypted store round-trips them through JSON, which turns a Float32Array into
 * an index-keyed object, so semantic vectors are restored to Float32Array here (#1350).
 */
async function readRagRecords(projectId: string): Promise<HybridRagRecord[]> {
  const raw = (await storageService.getRagVectors(projectId)) as HybridRagRecord[];
  return raw.map(withTypedSemanticVec);
}

function withTypedSemanticVec(record: HybridRagRecord): HybridRagRecord {
  const vec: unknown = record.semanticVec;
  if (vec == null || vec instanceof Float32Array) return record;
  return {
    ...record,
    semanticVec: Float32Array.from(Object.values(vec as Record<string, number>)),
  };
}

async function retrieveContextViaDuckDb(
  projectId: string,
  topK: number,
  queryEmbedding: Float32Array,
  signal?: AbortSignal,
): Promise<RagChunk[]> {
  const duckRows = signal
    ? await queryRagSimilarity(projectId, queryEmbedding, topK, signal)
    : await queryRagSimilarity(projectId, queryEmbedding, topK);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (duckRows.length === 0) return [];
  const raw = await readRagRecords(projectId);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  // QNBS-v3 (#1350): a passage without a semantic vector is not in the mirror, so DuckDB alone cannot rank it.
  if (raw.some((r) => r.semanticVec == null)) return [];
  const rawById = new Map(raw.map((r) => [r.id, r]));
  const now = Date.now();

  return duckRows
    .map((row) => {
      const rec = rawById.get(row.chunk_id);
      if (!rec) return null;
      return {
        score: row.score,
        text: rec.text,
        sectionId: row.section_id,
        chunkIndex: row.chunk_index,
        indexedAt: rec.indexedAt ?? now,
      };
    })
    .filter((r): r is RagChunk => r !== null);
}

// ---------------------------------------------------------------------------
// Helpers: cosine similarity
// ---------------------------------------------------------------------------

// QNBS-v3: localRagIndex.cosineSimilarity is not exported — reimplemented here for number[].
function bowCosineSim(a: number[], b: number[]): number {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return dot; // vectors from hashEmbedText are already L2-normalised
}

function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
    na += (a[i] ?? 0) ** 2;
    nb += (b[i] ?? 0) ** 2;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
