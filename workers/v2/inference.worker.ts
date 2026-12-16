/// <reference lib="webworker" />
// QNBS-v3: WorkerBus v2 inference worker. Wraps legacy inference.worker.ts logic
//          in the typed bootstrap protocol.

import {
  registerTaskHandler,
  type WorkerHandlerContext,
} from '../../packages/worker-bus/src/workerBootstrap';
import {
  createModelDownloadAuthorizations,
  createModelFetchGate,
  type FetchLike,
  hasCachedModelFiles,
} from '../../services/ai/modelFetchGate';
import { PipelineLruCache } from '../../services/ai/pipelineLruCache';

interface TransformersModule {
  pipeline: (...args: unknown[]) => Promise<unknown>;
  env: { fetch?: FetchLike; remoteHost?: string; cacheKey?: string };
}

// QNBS-v3 (#1402): model downloads need an explicit 'inference.download' task; every other load is cache-only.
const downloadAuthorizations = createModelDownloadAuthorizations();

// QNBS-v3: Lazy import transformers.js to keep worker spawn fast.
let transformersModule: TransformersModule | null = null;

// QNBS-v3 (#1402): gate before the first pipeline runs; this worker owns its own transformers instance.
function installFetchGate(env: TransformersModule['env']): void {
  const baseFetch: FetchLike = env.fetch ?? ((input, init) => fetch(input, init));
  env.fetch = createModelFetchGate({
    baseFetch,
    authorizations: downloadAuthorizations,
    origin: globalThis.location?.origin ?? 'null',
    remoteHost: () => env.remoteHost ?? 'https://huggingface.co/',
  });
}

async function getTransformers(): Promise<TransformersModule> {
  if (!transformersModule) {
    const mod = (await import(
      '../../packages/ai-core/src/vendor-transformers'
    )) as unknown as TransformersModule;
    installFetchGate(mod.env);
    transformersModule = mod;
  }
  return transformersModule;
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('Aborted');
}

export const MODEL_NOT_STORED = 'The model could not be stored on this device';

function preferredDevice(): 'webgpu' | 'wasm' {
  return typeof globalThis.navigator !== 'undefined' && 'gpu' in globalThis.navigator
    ? 'webgpu'
    : 'wasm';
}

// QNBS-v3: Phase 2.3 — shared LRU (dispose-on-evict + in-flight dedup), same instance contract
//          as the legacy worker. Was a duplicated Map+eviction loop with no dispose.
const pipelineCache = new PipelineLruCache<unknown>({
  // QNBS-v3: return the (possibly async) dispose result; PipelineLruCache catches sync/async failure.
  dispose: (pipe) => (pipe as { dispose?: () => void | Promise<void> }).dispose?.(),
});

async function loadPipeline(task: string, modelId: string, quantized = true) {
  const cacheKey = `${task}::${modelId}`;
  return pipelineCache.getOrLoad(cacheKey, async () => {
    const { pipeline } = await getTransformers();
    const dtype = quantized ? 'q8' : 'fp32';
    const device = preferredDevice();
    try {
      return await pipeline(task, modelId, { dtype, device });
    } catch (error) {
      // QNBS-v3: navigator.gpu can exist without a usable adapter (blocklisted GPU); WASM still works there.
      if (device !== 'webgpu') throw error;
      return pipeline(task, modelId, { dtype, device: 'wasm' });
    }
  });
}

// QNBS-v3: [Exported for tests/unit/inferenceWorkerHandlerV2.test.ts to verify real handler logic without a live worker.]
export async function handleInference(ctx: WorkerHandlerContext): Promise<unknown> {
  const { payload, signal, emitProgress } = ctx;
  const req = payload as {
    task: string;
    modelId: string;
    input: string;
    pipelineOptions?: { quantized?: boolean };
    inferenceOptions?: Record<string, unknown>;
  };

  assertNotAborted(signal);
  emitProgress('loading', 0.2, 'Loading model');

  const pipe = await loadPipeline(req.task, req.modelId, req.pipelineOptions?.quantized ?? true);
  assertNotAborted(signal);
  emitProgress('inference', 0.6, 'Running inference');

  const opts = req.inferenceOptions ?? {};
  let rawResult: unknown;

  if (req.task === 'feature-extraction') {
    rawResult = await (pipe as (input: string, opts: unknown) => Promise<unknown>)(req.input, {
      pooling: 'mean',
      normalize: true,
      ...opts,
    });
  } else {
    rawResult = await (pipe as (input: string, opts: unknown) => Promise<unknown>)(req.input, opts);
  }

  emitProgress('done', 1.0, 'Complete');

  if (req.task === 'feature-extraction') {
    const flat = rawResult as { data?: Float32Array } | Float32Array | number[];
    if (flat instanceof Float32Array) return Array.from(flat);
    if (
      'data' in (flat as object) &&
      (flat as { data: Float32Array }).data instanceof Float32Array
    ) {
      return Array.from((flat as { data: Float32Array }).data);
    }
    return Array.from(flat as Iterable<number>);
  }

  const arr = rawResult as Array<{
    generated_text?: string;
    summary_text?: string;
    label?: string;
    score?: number;
  }>;
  if (req.task === 'sentiment-analysis') {
    return `${arr[0]?.label ?? 'NEUTRAL'}:${(arr[0]?.score ?? 0).toFixed(4)}`;
  }
  return arr[0]?.generated_text ?? arr[0]?.summary_text ?? '';
}

interface DownloadProgressEvent {
  status?: string;
  progress?: number;
}

/**
 * QNBS-v3 (#1402): the only path that may fetch model weights. It authorizes exactly the requested
 * model for the duration of this task, lets transformers.js store the files in its Cache API bucket,
 * and disposes the pipeline again: use happens later through the cache-only {@link handleInference}.
 */
// QNBS-v3: transformers.js reports aggregate progress in percent; the bus expects a 0–1 fraction.
function downloadProgressReporter(emitProgress: WorkerHandlerContext['emitProgress']) {
  return (event: DownloadProgressEvent) => {
    if (event.status !== 'progress_total' || typeof event.progress !== 'number') return;
    emitProgress('download', Math.min(1, Math.max(0, event.progress / 100)), 'Downloading');
  };
}

interface DownloadRequest {
  readonly task: string;
  readonly modelId: string;
  readonly quantized?: boolean;
  /** Repo paths a cache-only load of this model reads; the download succeeds only when all are stored. */
  readonly requiredFiles?: readonly string[];
}

// QNBS-v3: freeing the download's session is best-effort; whether the files were stored is checked next.
async function disposeQuietly(pipe: { dispose?: () => void | Promise<void> }): Promise<void> {
  try {
    await pipe.dispose?.();
  } catch {
    // The pipeline is dropped either way; verifyModelStored decides success.
  }
}

// QNBS-v3: loads the pipeline once with network access for this model only, so transformers.js stores its files.
async function fetchModelIntoCache(
  transformers: TransformersModule,
  req: DownloadRequest,
  ctx: WorkerHandlerContext,
): Promise<void> {
  const release = downloadAuthorizations.authorize(req.modelId, ctx.signal);
  try {
    ctx.emitProgress('download', 0, 'Downloading model');
    const pipe = (await transformers.pipeline(req.task, req.modelId, {
      dtype: req.quantized === false ? 'fp32' : 'q8',
      // QNBS-v3: the stored files depend on dtype only; WASM needs no GPU session and works without an adapter.
      device: 'wasm',
      progress_callback: downloadProgressReporter(ctx.emitProgress),
    })) as { dispose?: () => void | Promise<void> };
    await disposeQuietly(pipe);
  } finally {
    release();
  }
}

// QNBS-v3: transformers.js swallows a failed cache write (quota, blocked storage); later loads are cache-only, so verify.
async function verifyModelStored(
  transformers: TransformersModule,
  req: DownloadRequest,
): Promise<void> {
  const stored = await hasCachedModelFiles({
    modelId: req.modelId,
    cacheName: transformers.env.cacheKey ?? '',
    files: req.requiredFiles ?? [],
  });
  if (!stored) throw new Error(MODEL_NOT_STORED);
}

export async function handleModelDownload(ctx: WorkerHandlerContext): Promise<true> {
  const req = ctx.payload as DownloadRequest;
  assertNotAborted(ctx.signal);
  const transformers = await getTransformers();
  await fetchModelIntoCache(transformers, req, ctx);
  assertNotAborted(ctx.signal);
  await verifyModelStored(transformers, req);
  ctx.emitProgress('done', 1, 'Complete');
  return true;
}

registerTaskHandler('inference.text', handleInference, ['inference.text']);
registerTaskHandler('inference.embed', handleInference, ['inference.embed']);
registerTaskHandler('inference.download', handleModelDownload, ['inference.embed']);
