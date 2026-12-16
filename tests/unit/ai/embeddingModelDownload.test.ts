// QNBS-v3 (#1402): the explicit embedding-model download and the cache status the settings card shows.
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockEnqueue, mockEnsureInferencePool } = vi.hoisted(() => ({
  mockEnqueue: vi.fn(),
  mockEnsureInferencePool: vi.fn(),
}));

vi.mock('../../../services/workerBusManager', () => ({
  ensureInferencePool: mockEnsureInferencePool,
}));

const {
  downloadEmbeddingModel,
  EMBEDDING_MODEL,
  EMBEDDING_MODEL_DOWNLOAD_MB,
  EMBEDDING_MODEL_FILES,
  EMBEDDING_MODEL_SOURCE,
  embedText,
  clearEmbeddingCache,
  isEmbeddingModelDownloaded,
} = await import('../../../services/ai/localEmbeddingService');

type ProgressListener = (p: { stage: string; progress: number }) => void;

function makeHandle(result: Promise<unknown>) {
  return { taskId: 't1', result, cancel: vi.fn() };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearEmbeddingCache();
  mockEnsureInferencePool.mockResolvedValue({ enqueue: mockEnqueue });
  mockEnqueue.mockImplementation(() => makeHandle(Promise.resolve(true)));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('downloadEmbeddingModel', () => {
  it('enqueues the one download task for the embedding model, without retries', async () => {
    await downloadEmbeddingModel();
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
    const [taskType, payload, opts] = mockEnqueue.mock.calls[0] as [
      string,
      unknown,
      { capabilities?: unknown; retryPolicy?: unknown; onProgress?: unknown },
    ];
    expect(taskType).toBe('inference.download');
    expect(payload).toEqual({
      task: 'feature-extraction',
      modelId: EMBEDDING_MODEL,
      requiredFiles: EMBEDDING_MODEL_FILES,
    });
    // QNBS-v3: config, both tokenizer files and the q8 weights — what the cache-only load reads.
    expect(EMBEDDING_MODEL_FILES).toEqual([
      'config.json',
      'tokenizer.json',
      'tokenizer_config.json',
      'onnx/model_quantized.onnx',
    ]);
    expect(opts.capabilities).toEqual(['inference.embed']);
    expect(opts.retryPolicy).toEqual({ maxRetries: 0 });
    expect(opts.onProgress).toBeUndefined();
  });

  it('reports only download-stage progress as a fraction', async () => {
    const onProgress = vi.fn();
    mockEnqueue.mockImplementation(
      (_t: string, _p: unknown, opts: { onProgress: ProgressListener }) => {
        opts.onProgress({ stage: 'download', progress: 0.4 });
        opts.onProgress({ stage: 'done', progress: 1 });
        return makeHandle(Promise.resolve(true));
      },
    );
    await downloadEmbeddingModel({ onProgress });
    expect(onProgress.mock.calls).toEqual([[0.4]]);
  });

  it('cancels the task and rejects with AbortError when the caller aborts', async () => {
    const controller = new AbortController();
    let reject: (e: Error) => void = () => {};
    const handle = makeHandle(
      new Promise((_, r) => {
        reject = r;
      }),
    );
    handle.cancel.mockImplementation(() => reject(new Error('Cancelled')));
    mockEnqueue.mockReturnValue(handle);

    const pending = downloadEmbeddingModel({ signal: controller.signal });
    await vi.waitFor(() => expect(mockEnqueue).toHaveBeenCalled());
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(handle.cancel).toHaveBeenCalledWith('Aborted');
  });

  it('rejects with the worker error when the download fails', async () => {
    mockEnqueue.mockReturnValue(makeHandle(Promise.reject(new Error('Forbidden access to file'))));
    await expect(downloadEmbeddingModel()).rejects.toThrow('Forbidden access to file');
  });

  it('does not enqueue when already aborted or when the pool is unavailable', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(downloadEmbeddingModel({ signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    mockEnsureInferencePool.mockResolvedValue(null);
    await expect(downloadEmbeddingModel()).rejects.toThrow('WorkerBus v2 unavailable');
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('declares the measured size and source shown before the download', () => {
    expect(EMBEDDING_MODEL_DOWNLOAD_MB).toBe(24);
    expect(EMBEDDING_MODEL_SOURCE).toBe('huggingface.co');
  });
});

describe('embedText never downloads', () => {
  it('uses the cache-only inference.embed task, never inference.download', async () => {
    mockEnqueue.mockReturnValue(makeHandle(Promise.resolve([1, 0])));
    await embedText('hello');
    expect(mockEnqueue.mock.calls.map((c) => c[0])).toEqual(['inference.embed']);
  });

  it('is the only production source that starts the download task', () => {
    const hits = execFileSync(
      'git',
      ['grep', '-l', 'inference.download', '--', '*.ts', '*.tsx', ':!tests/**'],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n')
      .sort();
    // QNBS-v3: the worker registers the handler; only the embedding service enqueues it.
    expect(hits).toEqual([
      'services/ai/localEmbeddingService.ts',
      'workers/v2/inference.worker.ts',
    ]);
  });
});

describe('isEmbeddingModelDownloaded', () => {
  function stubCache(urls: string[]) {
    const open = vi.fn(async () => ({
      keys: async () => urls.map((url) => new Request(url)),
    }));
    vi.stubGlobal('caches', { has: async () => true, open });
    return open;
  }

  it('is true when every model file is in the app cache bucket', async () => {
    const open = stubCache(
      EMBEDDING_MODEL_FILES.map(
        (file) => `https://huggingface.co/${EMBEDDING_MODEL}/resolve/main/${file}`,
      ),
    );
    await expect(isEmbeddingModelDownloaded()).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith('worldscript-transformers-cache');
  });

  it('is false when the weights are missing or belong to another model', async () => {
    stubCache([
      `https://huggingface.co/${EMBEDDING_MODEL}/resolve/main/config.json`,
      'https://huggingface.co/Xenova/whisper-tiny.en/resolve/main/onnx/encoder_model_quantized.onnx',
    ]);
    await expect(isEmbeddingModelDownloaded()).resolves.toBe(false);
  });

  it('is false without the Cache API or when it fails', async () => {
    vi.stubGlobal('caches', undefined);
    await expect(isEmbeddingModelDownloaded()).resolves.toBe(false);
    vi.stubGlobal('caches', {
      has: async () => true,
      open: async () => {
        throw new Error('SecurityError');
      },
    });
    await expect(isEmbeddingModelDownloaded()).resolves.toBe(false);
  });
});
