// QNBS-v3: [Semantic embedding service — routes to workers/v2/inference.worker.ts via WorkerBus v2 (docs/adr/0014 migration). Xenova/all-MiniLM-L6-v2, 384-dim, L2-normalized.]
// QNBS-v3 (#1402): embedding loads are cache-only in every AI mode; only downloadEmbeddingModel() may fetch the weights.

import { ensureInferencePool } from '../workerBusManager';
import { EMBEDDING_MAX_INPUT_CHARS as MAX_INPUT_CHARS } from './embeddingLimits';
import { hasCachedModelFiles } from './modelFetchGate';

export const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
// QNBS-v3 (#1402): measured 2026-12-16 at revision 751bff37 (Apache-2.0): 22,972,370 B ONNX weights (sha256 afdb6f1a…bdb1) + 711,661 B tokenizer + configs ≈ 23.7 MB.
export const EMBEDDING_MODEL_DOWNLOAD_MB = 24;
export const EMBEDDING_MODEL_SOURCE = 'huggingface.co';
// QNBS-v3: every file the cache-only feature-extraction load reads (transformers.js 4.3.2: config, tokenizer pair, q8 weights).
export const EMBEDDING_MODEL_FILES: readonly string[] = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
];
// QNBS-v3: the bucket transformers.js writes to (packages/ai-core/src/vendor-transformers.ts env.cacheKey).
const MODEL_CACHE_NAME = 'worldscript-transformers-cache';
const MICRO_BATCH_SIZE = 8;

// QNBS-v3: LRU cache — eliminates ~400ms re-embedding per RAG query on unchanged sections.
//          Map preserves insertion order; we evict the first (oldest) entry at capacity.
// QNBS-v3 (#1350): holds every chunk of a full RAG index (MAX_CHUNKS) plus query headroom, so unchanged chunks never re-embed.
const EMBEDDING_CACHE_MAX = 2_500;
const embeddingCache = new Map<string, EmbeddingVector>();

/** Build a stable cache key from the model and truncated text. */
function makeCacheKey(text: string): string {
  // \x00 separator prevents model name from bleeding into text content
  return `${EMBEDDING_MODEL}\x00${text}`;
}

export type EmbeddingVector = Float32Array;

function truncate(text: string): string {
  if (text.length <= MAX_INPUT_CHARS) return text;
  // QNBS-v3: Silent truncation — warn in dev builds only.
  if (import.meta.env?.DEV) {
    console.warn(
      `[localEmbeddingService] Input truncated from ${text.length} to ${MAX_INPUT_CHARS} chars`,
    );
  }
  return text.slice(0, MAX_INPUT_CHARS);
}

// QNBS-v3: L2-normalise a float vector so cosine similarity = dot product.
function l2Normalize(vec: number[]): EmbeddingVector {
  const magnitude = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  if (magnitude === 0) return new Float32Array(vec.length);
  return new Float32Array(vec.map((v) => v / magnitude));
}

async function waitForInferencePool(signal?: AbortSignal) {
  if (!signal) return ensureInferencePool();
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([ensureInferencePool(), aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

interface CancellableHandle<T> {
  readonly result: Promise<T>;
  readonly cancel: (reason?: string) => void;
}

function abortError(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

// QNBS-v3: one pool acquisition for every task here — an abort during pool start never enqueues.
async function acquireInferenceBus(signal?: AbortSignal) {
  const bus = await waitForInferencePool(signal);
  if (signal?.aborted) throw abortError();
  if (!bus) throw new Error('WorkerBus v2 unavailable');
  return bus;
}

// QNBS-v3: the caller's signal cancels the worker task; a rejection after an abort is an AbortError.
async function awaitCancellable<T>(handle: CancellableHandle<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return handle.result;
  const onAbort = () => handle.cancel('Aborted');
  if (signal.aborted) handle.cancel('Aborted');
  else signal.addEventListener('abort', onAbort, { once: true });
  try {
    return await handle.result;
  } catch (error) {
    if (signal.aborted) throw abortError();
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function requestEmbedding(
  task: string,
  modelId: string,
  input: string,
  signal?: AbortSignal,
): Promise<number[]> {
  const bus = await acquireInferenceBus(signal);
  const handle = bus.enqueue<{ task: string; modelId: string; input: string }, number[]>(
    'inference.embed',
    { task, modelId, input },
    { capabilities: ['inference.embed'] },
  );
  return awaitCancellable(handle, signal);
}

// QNBS-v3: preserve existing Array.map(embedText) consumers while the optional signal remains a real cancellation channel.
export function embedText(text: string, signal?: AbortSignal): Promise<EmbeddingVector>;
export function embedText(text: string, index: number, array: string[]): Promise<EmbeddingVector>;
export async function embedText(
  text: string,
  signalOrIndex?: AbortSignal | number,
): Promise<EmbeddingVector> {
  const signal = typeof signalOrIndex === 'number' ? undefined : signalOrIndex;
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const truncated = truncate(text);
  const cacheKey = makeCacheKey(truncated);

  // QNBS-v3: LRU hit — delete then re-insert to move to the end (most-recently-used).
  const cached = embeddingCache.get(cacheKey);
  if (cached) {
    embeddingCache.delete(cacheKey);
    embeddingCache.set(cacheKey, cached);
    return cached;
  }

  const raw = await requestEmbedding('feature-extraction', EMBEDDING_MODEL, truncated, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const vector = l2Normalize(raw);

  // QNBS-v3: Evict the oldest (first) entry when at capacity before inserting.
  if (embeddingCache.size >= EMBEDDING_CACHE_MAX) {
    const firstKey = embeddingCache.keys().next().value;
    if (firstKey !== undefined) embeddingCache.delete(firstKey);
  }
  embeddingCache.set(cacheKey, vector);

  return vector;
}

/**
 * QNBS-v3 (#1402): whether every embedding model file is in the app's model cache. Embedding loads are
 * cache-only, so this is what decides between semantic and keyword ranking. False when the Cache
 * API is missing or fails: the status then says "not downloaded", which is what loading would find.
 */
export function isEmbeddingModelDownloaded(): Promise<boolean> {
  return hasCachedModelFiles({
    modelId: EMBEDDING_MODEL,
    cacheName: MODEL_CACHE_NAME,
    files: EMBEDDING_MODEL_FILES,
  });
}

export interface EmbeddingModelDownloadOptions {
  readonly signal?: AbortSignal;
  /** Fraction 0–1 of the bytes downloaded so far. */
  readonly onProgress?: (fraction: number) => void;
}

/**
 * QNBS-v3 (#1402): the one explicit, user-started download of the embedding model (about
 * {@link EMBEDDING_MODEL_DOWNLOAD_MB} MB from {@link EMBEDDING_MODEL_SOURCE}). Every other embedding
 * request is cache-only in the worker, so nothing else can fetch these weights.
 */
export async function downloadEmbeddingModel(
  options: EmbeddingModelDownloadOptions = {},
): Promise<void> {
  const { signal, onProgress } = options;
  const bus = await acquireInferenceBus(signal);
  const handle = bus.enqueue<
    { task: string; modelId: string; requiredFiles: readonly string[] },
    true
  >(
    'inference.download',
    { task: 'feature-extraction', modelId: EMBEDDING_MODEL, requiredFiles: EMBEDDING_MODEL_FILES },
    {
      capabilities: ['inference.embed'],
      // QNBS-v3: a failed download is reported, never silently repeated.
      retryPolicy: { maxRetries: 0 },
      ...downloadProgressOption(onProgress),
    },
  );
  await awaitCancellable(handle, signal);
}

function downloadProgressOption(onProgress?: (fraction: number) => void) {
  if (!onProgress) return {};
  return {
    onProgress: (p: { stage: string; progress: number }) => {
      if (p.stage === 'download') onProgress(p.progress);
    },
  };
}

/** Clear the in-memory embedding cache (e.g. when model version changes). */
export function clearEmbeddingCache(): void {
  embeddingCache.clear();
}

// QNBS-v3: Micro-batch to avoid overwhelming the worker queue; batch size = MICRO_BATCH_SIZE.
export async function embedBatch(texts: string[]): Promise<EmbeddingVector[]> {
  const results: EmbeddingVector[] = [];
  for (let i = 0; i < texts.length; i += MICRO_BATCH_SIZE) {
    const batch = texts.slice(i, i + MICRO_BATCH_SIZE);
    const batchResults = await Promise.all(batch.map((t) => embedText(t)));
    results.push(...batchResults);
  }
  return results;
}

export function cosineSimilarity(a: EmbeddingVector, b: EmbeddingVector): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  // Both vectors are already L2-normalised, so cosine = dot product
  return Math.max(-1, Math.min(1, dot));
}
