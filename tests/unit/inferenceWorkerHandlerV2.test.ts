// @vitest-environment jsdom
// QNBS-v3: [Parity gate for the v2 inference worker handler (docs/adr/0014) — catches drift from v1 before any consumer cuts over; named distinctly from tests/unit/inferenceWorker.test.ts until v1 is deleted.]

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkerHandlerContext } from '../../packages/worker-bus/src/workerBootstrap';

const { mockPipelineFactory, transformersEnv } = vi.hoisted(() => ({
  mockPipelineFactory: vi.fn(),
  transformersEnv: { cacheKey: 'transformers-cache' } as {
    cacheKey: string;
    fetch?: (input: string, init?: RequestInit) => Promise<Response>;
    remoteHost?: string;
  },
}));

vi.mock('@huggingface/transformers', () => ({
  pipeline: mockPipelineFactory,
  env: transformersEnv,
}));

// QNBS-v3: [Imported after the mock is declared so the worker picks up the mocked factory.]
import {
  handleInference,
  handleModelDownload,
  MODEL_NOT_STORED,
} from '../../workers/v2/inference.worker';

function makeCtx(overrides: Partial<WorkerHandlerContext> = {}): WorkerHandlerContext {
  return {
    taskId: 't1',
    taskType: 'inference.embed',
    payload: { task: 'feature-extraction', modelId: 'm', input: 'hello world' },
    signal: new AbortController().signal,
    emitProgress: vi.fn(),
    ...overrides,
  };
}

describe('inference.worker (v2) handleInference', () => {
  beforeEach(() => {
    // QNBS-v3: resetAllMocks (not clearAllMocks) clears mock implementations too, preventing state leakage between tests
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws Aborted when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(handleInference(makeCtx({ signal: controller.signal }))).rejects.toThrow(
      'Aborted',
    );
    expect(mockPipelineFactory).not.toHaveBeenCalled();
  });

  it('throws Aborted when the signal aborts between model load and inference', async () => {
    const controller = new AbortController();
    const pipe = vi.fn();
    mockPipelineFactory.mockImplementation(async () => {
      controller.abort();
      return pipe;
    });

    await expect(
      handleInference(
        makeCtx({
          signal: controller.signal,
          payload: { task: 'feature-extraction', modelId: 'abort-model', input: 'x' },
        }),
      ),
    ).rejects.toThrow('Aborted');
    expect(pipe).not.toHaveBeenCalled();
  });

  it('feature-extraction: normalizes a Float32Array result to a flat number[]', async () => {
    const pipe = vi.fn().mockResolvedValue(new Float32Array([0.1, 0.2, 0.3]));
    mockPipelineFactory.mockResolvedValue(pipe);
    const emitProgress = vi.fn();

    const result = await handleInference(
      makeCtx({
        payload: { task: 'feature-extraction', modelId: 'embed-1', input: 'x' },
        emitProgress,
      }),
    );

    expect(result).toEqual([Math.fround(0.1), Math.fround(0.2), Math.fround(0.3)]);
    expect(transformersEnv.cacheKey).toBe('worldscript-transformers-cache');
    expect(pipe).toHaveBeenCalledWith(
      'x',
      expect.objectContaining({ pooling: 'mean', normalize: true }),
    );
    expect(emitProgress).toHaveBeenNthCalledWith(1, 'loading', 0.2, 'Loading model');
    expect(emitProgress).toHaveBeenNthCalledWith(2, 'inference', 0.6, 'Running inference');
    expect(emitProgress).toHaveBeenNthCalledWith(3, 'done', 1.0, 'Complete');
  });

  it('feature-extraction: normalizes a {data: Float32Array} result to a flat number[]', async () => {
    const pipe = vi.fn().mockResolvedValue({ data: new Float32Array([1, 2]) });
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'feature-extraction', modelId: 'embed-2', input: 'x' } }),
    );

    expect(result).toEqual([1, 2]);
  });

  it('feature-extraction: normalizes a plain iterable result to a flat number[]', async () => {
    const pipe = vi.fn().mockResolvedValue([4, 5, 6]);
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'feature-extraction', modelId: 'embed-3', input: 'x' } }),
    );

    expect(result).toEqual([4, 5, 6]);
  });

  it('sentiment-analysis: returns "LABEL:score" formatted to 4 decimals', async () => {
    const pipe = vi.fn().mockResolvedValue([{ label: 'POSITIVE', score: 0.5 }]);
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'sentiment-analysis', modelId: 'sent-1', input: 'great!' } }),
    );

    expect(result).toBe('POSITIVE:0.5000');
    expect(pipe).toHaveBeenCalledWith('great!', {});
  });

  it('sentiment-analysis: defaults to NEUTRAL:0.0000 when the pipeline result is empty', async () => {
    const pipe = vi.fn().mockResolvedValue([]);
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'sentiment-analysis', modelId: 'sent-2', input: 'x' } }),
    );

    expect(result).toBe('NEUTRAL:0.0000');
  });

  it('summarization: returns summary_text', async () => {
    const pipe = vi.fn().mockResolvedValue([{ summary_text: 'a short summary' }]);
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'summarization', modelId: 'sum-1', input: 'long text...' } }),
    );

    expect(result).toBe('a short summary');
  });

  it('text-generation: returns generated_text', async () => {
    const pipe = vi.fn().mockResolvedValue([{ generated_text: 'once upon a time' }]);
    mockPipelineFactory.mockResolvedValue(pipe);

    const result = await handleInference(
      makeCtx({ payload: { task: 'text-generation', modelId: 'gen-1', input: 'prompt' } }),
    );

    expect(result).toBe('once upon a time');
  });

  it('passes inferenceOptions through to the pipeline call for non-embedding tasks', async () => {
    const pipe = vi.fn().mockResolvedValue([{ generated_text: 'x' }]);
    mockPipelineFactory.mockResolvedValue(pipe);

    await handleInference(
      makeCtx({
        payload: {
          task: 'text-generation',
          modelId: 'gen-2',
          input: 'prompt',
          inferenceOptions: { max_new_tokens: 32 },
        },
      }),
    );

    expect(pipe).toHaveBeenCalledWith('prompt', { max_new_tokens: 32 });
  });
});

// QNBS-v3 (#1402): model weights reach the network only through the explicit download task.
describe('inference.worker (v2) model download gate', () => {
  const MODEL = 'Xenova/all-MiniLM-L6-v2';
  const MODEL_URL = `https://huggingface.co/${MODEL}/resolve/main/onnx/model_quantized.onnx`;
  const REQUIRED = ['config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'];
  let networkFetch: ReturnType<typeof vi.fn>;
  let cachedUrls: string[];
  let openedCaches: string[];

  beforeEach(() => {
    vi.resetAllMocks();
    networkFetch = vi.fn(async () => new Response('weights', { status: 200 }));
    vi.stubGlobal('fetch', networkFetch);
    cachedUrls = REQUIRED.map((file) => `https://huggingface.co/${MODEL}/resolve/main/${file}`);
    openedCaches = [];
    vi.stubGlobal('caches', {
      has: async () => true,
      open: async (name: string) => {
        openedCaches.push(name);
        return { keys: async () => cachedUrls.map((url) => new Request(url)) };
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function downloadCtx(overrides: Partial<WorkerHandlerContext> = {}): WorkerHandlerContext {
    return makeCtx({
      taskType: 'inference.download',
      payload: { task: 'feature-extraction', modelId: MODEL, requiredFiles: REQUIRED },
      ...overrides,
    });
  }

  it('gates transformers.js fetches: an ordinary embed load cannot reach the model host', async () => {
    let gated: Response | undefined;
    mockPipelineFactory.mockImplementation(async () => {
      gated = await transformersEnv.fetch?.(MODEL_URL);
      return vi.fn().mockResolvedValue(new Float32Array([1]));
    });

    await handleInference(
      makeCtx({ payload: { task: 'feature-extraction', modelId: MODEL, input: 'x' } }),
    );

    expect(gated?.status).toBe(403);
    expect(networkFetch).not.toHaveBeenCalled();
    // QNBS-v3: same-origin files (the self-hosted ONNX Runtime WASM) stay reachable.
    await transformersEnv.fetch?.(`${globalThis.location.origin}/assets/ort.wasm`);
    expect(networkFetch).toHaveBeenCalledTimes(1);
  });

  it('downloads only the requested model, reports progress, disposes the pipeline and revokes access', async () => {
    const dispose = vi.fn();
    const emitProgress = vi.fn();
    let options: { dtype?: string; device?: string; progress_callback?: (e: unknown) => void } = {};
    let otherModel: Response | undefined;
    mockPipelineFactory.mockImplementation(async (_task, _model, opts) => {
      options = opts as typeof options;
      await transformersEnv.fetch?.(MODEL_URL);
      otherModel = await transformersEnv.fetch?.(
        'https://huggingface.co/Xenova/other/resolve/main/model.onnx',
      );
      const progress = options.progress_callback ?? (() => {});
      progress({ status: 'progress', progress: 90 });
      progress({ status: 'progress_total', progress: 50 });
      progress({ status: 'progress_total', progress: 250 });
      return Object.assign(vi.fn(), { dispose });
    });

    await expect(handleModelDownload(downloadCtx({ emitProgress }))).resolves.toBe(true);

    expect(networkFetch).toHaveBeenCalledTimes(1);
    expect(networkFetch.mock.calls[0]?.[0]).toBe(MODEL_URL);
    expect(otherModel?.status).toBe(403);
    expect(options).toEqual(expect.objectContaining({ dtype: 'q8', device: 'wasm' }));
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(emitProgress.mock.calls).toEqual([
      ['download', 0, 'Downloading model'],
      ['download', 0.5, 'Downloading'],
      ['download', 1, 'Downloading'],
      ['done', 1, 'Complete'],
    ]);

    const afterwards = await transformersEnv.fetch?.(MODEL_URL);
    expect(afterwards?.status).toBe(403);
    expect(networkFetch).toHaveBeenCalledTimes(1);
  });

  it('still succeeds when disposing the download pipeline fails after the weights were stored', async () => {
    const dispose = vi.fn().mockRejectedValue(new Error('session already released'));
    mockPipelineFactory.mockResolvedValue(Object.assign(vi.fn(), { dispose }));
    await expect(handleModelDownload(downloadCtx())).resolves.toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
    const afterwards = await transformersEnv.fetch?.(MODEL_URL);
    expect(afterwards?.status).toBe(403);
  });

  it('fails when transformers.js could not store a required file (quota or blocked storage)', async () => {
    // QNBS-v3: the weights alone are not enough — the cache-only load also reads the tokenizer.
    cachedUrls = cachedUrls.filter((u) => !u.endsWith('/tokenizer.json'));
    const emitProgress = vi.fn();
    mockPipelineFactory.mockResolvedValue(Object.assign(vi.fn(), { dispose: vi.fn() }));
    await expect(handleModelDownload(downloadCtx({ emitProgress }))).rejects.toThrow(
      MODEL_NOT_STORED,
    );
    expect(openedCaches).toEqual(['worldscript-transformers-cache']);
    expect(emitProgress).not.toHaveBeenCalledWith('done', 1, 'Complete');
  });

  it('fails closed when the download request names no required files', async () => {
    mockPipelineFactory.mockResolvedValue(Object.assign(vi.fn(), { dispose: vi.fn() }));
    await expect(
      handleModelDownload(downloadCtx({ payload: { task: 'feature-extraction', modelId: MODEL } })),
    ).rejects.toThrow(MODEL_NOT_STORED);
  });

  it('revokes access when the download fails', async () => {
    mockPipelineFactory.mockRejectedValue(new Error('network down'));
    await expect(handleModelDownload(downloadCtx())).rejects.toThrow('network down');
    const afterwards = await transformersEnv.fetch?.(MODEL_URL);
    expect(afterwards?.status).toBe(403);
    expect(networkFetch).not.toHaveBeenCalled();
  });

  it('refuses before loading when aborted, and reports Aborted when cancelled mid-download', async () => {
    const before = new AbortController();
    before.abort();
    await expect(handleModelDownload(downloadCtx({ signal: before.signal }))).rejects.toThrow(
      'Aborted',
    );
    expect(mockPipelineFactory).not.toHaveBeenCalled();

    const during = new AbortController();
    mockPipelineFactory.mockImplementation(async () => {
      during.abort();
      // QNBS-v3: once the download signal aborts, further model fetches are refused too.
      const refused = await transformersEnv.fetch?.(MODEL_URL);
      expect(refused?.status).toBe(403);
      return vi.fn();
    });
    await expect(handleModelDownload(downloadCtx({ signal: during.signal }))).rejects.toThrow(
      'Aborted',
    );
    expect(networkFetch).not.toHaveBeenCalled();
  });
});

// QNBS-v3: navigator.gpu can exist without a usable adapter (blocklisted GPU); the load falls back to WASM.
describe('inference.worker (v2) WebGPU fallback', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(globalThis.navigator, 'gpu', { value: {}, configurable: true });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis.navigator, 'gpu');
  });

  it('retries a failed WebGPU pipeline on WASM', async () => {
    const pipe = vi.fn().mockResolvedValue(new Float32Array([1, 2]));
    mockPipelineFactory.mockImplementation(async (_t, _m, opts: { device: string }) => {
      if (opts.device === 'webgpu') throw new Error('No available adapters.');
      return pipe;
    });
    const result = await handleInference(
      makeCtx({ payload: { task: 'feature-extraction', modelId: 'gpu-fallback', input: 'x' } }),
    );
    expect(result).toEqual([1, 2]);
    expect(mockPipelineFactory.mock.calls.map((c) => (c[2] as { device: string }).device)).toEqual([
      'webgpu',
      'wasm',
    ]);
  });

  it('downloads on WASM even when navigator.gpu exists', async () => {
    vi.stubGlobal('caches', {
      has: async () => true,
      open: async () => ({
        keys: async () => [new Request('https://huggingface.co/a/b/resolve/main/config.json')],
      }),
    });
    mockPipelineFactory.mockResolvedValue(Object.assign(vi.fn(), { dispose: vi.fn() }));
    await handleModelDownload(
      makeCtx({
        taskType: 'inference.download',
        payload: { task: 'feature-extraction', modelId: 'a/b', requiredFiles: ['config.json'] },
      }),
    );
    const opts = mockPipelineFactory.mock.calls[0]?.[2] as { device?: string } | undefined;
    expect(opts?.device).toBe('wasm');
    vi.unstubAllGlobals();
  });
});
