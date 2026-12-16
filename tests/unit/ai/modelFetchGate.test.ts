// QNBS-v3 (#1402): the worker's transformers.js fetch gate — network only for a model the user is downloading.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createModelDownloadAuthorizations,
  createModelFetchGate,
  type FetchLike,
  hasCachedModelFiles,
  MODEL_DOWNLOAD_NOT_AUTHORIZED,
  modelIdOfRemoteUrl,
} from '../../../services/ai/modelFetchGate';

const ORIGIN = 'https://app.example';
const HF = 'https://huggingface.co/';
const MODEL = 'Xenova/all-MiniLM-L6-v2';
const MODEL_URL = `${HF}${MODEL}/resolve/main/onnx/model_quantized.onnx`;

function setup(remoteHost = HF) {
  const baseFetch = vi.fn<FetchLike>(async () => new Response('ok', { status: 200 }));
  const authorizations = createModelDownloadAuthorizations();
  const gate = createModelFetchGate({
    baseFetch,
    authorizations,
    origin: ORIGIN,
    remoteHost: () => remoteHost,
  });
  return { baseFetch, authorizations, gate };
}

async function expectRefused(response: Promise<Response>) {
  const res = await response;
  expect(res.status).toBe(403);
  expect(res.statusText).toBe(MODEL_DOWNLOAD_NOT_AUTHORIZED);
}

describe('modelIdOfRemoteUrl', () => {
  it('reads owner/name from a resolve URL', () => {
    expect(modelIdOfRemoteUrl(new URL(MODEL_URL), HF)).toBe(MODEL);
  });

  it('decodes percent-encoded segments', () => {
    expect(modelIdOfRemoteUrl(new URL(`${HF}Xenova/all%2DMiniLM/resolve/main/x`), HF)).toBe(
      'Xenova/all-MiniLM',
    );
  });

  it('honours a remote host with a path prefix', () => {
    const host = 'https://mirror.example/hf/';
    expect(modelIdOfRemoteUrl(new URL(`${host}${MODEL}/resolve/main/x`), host)).toBe(MODEL);
    expect(
      modelIdOfRemoteUrl(new URL(`https://mirror.example/${MODEL}/resolve/main/x`), host),
    ).toBe(null);
  });

  it('returns null for another origin, a non-resolve path, a bad host or bad encoding', () => {
    expect(modelIdOfRemoteUrl(new URL(`https://evil.example/${MODEL}/resolve/main/x`), HF)).toBe(
      null,
    );
    expect(modelIdOfRemoteUrl(new URL(`${HF}api/models/${MODEL}`), HF)).toBe(null);
    expect(modelIdOfRemoteUrl(new URL(MODEL_URL), 'not a url')).toBe(null);
    expect(modelIdOfRemoteUrl(new URL(`${HF}a%E0/b/resolve/main/x`), HF)).toBe(null);
  });
});

describe('createModelFetchGate', () => {
  it('refuses a model fetch that no download authorized, without touching the network', async () => {
    const { baseFetch, gate } = setup();
    await expectRefused(gate(MODEL_URL));
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it('refuses any other cross-origin request', async () => {
    const { baseFetch, gate } = setup();
    await expectRefused(gate('https://cdn.example/ort.wasm'));
    await expectRefused(gate(new Request('https://us.aws.cdn.hf.co/file')));
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it('refuses an unparseable URL', async () => {
    const { baseFetch, gate } = setup();
    await expectRefused(gate('http://[bad'));
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it('passes same-origin, relative, blob: and data: requests through unchanged', async () => {
    const { baseFetch, gate } = setup();
    const init = { method: 'GET' };
    await gate(`${ORIGIN}/assets/ort-wasm.wasm`, init);
    await gate('/assets/ort-wasm.mjs');
    await gate('blob:https://app.example/123');
    await gate('data:application/octet-stream;base64,AA==');
    expect(baseFetch).toHaveBeenCalledTimes(4);
    expect(baseFetch.mock.calls[0]).toEqual([`${ORIGIN}/assets/ort-wasm.wasm`, init]);
  });

  it('lets the authorized model through while its download runs, with the download signal', async () => {
    const { baseFetch, authorizations, gate } = setup();
    const download = new AbortController();
    const release = authorizations.authorize(MODEL, download.signal);

    await gate(MODEL_URL);
    expect(baseFetch).toHaveBeenCalledTimes(1);
    expect(baseFetch.mock.calls[0]?.[1]?.signal).toBe(download.signal);

    // QNBS-v3: authorizing one model never opens another.
    await expectRefused(gate(`${HF}Xenova/other-model/resolve/main/model.onnx`));

    release();
    await expectRefused(gate(MODEL_URL));
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });

  it('combines the caller signal with the download signal, so cancelling the download aborts the fetch', async () => {
    const { baseFetch, authorizations, gate } = setup();
    const download = new AbortController();
    authorizations.authorize(MODEL, download.signal);
    const caller = new AbortController();

    await gate(MODEL_URL, { signal: caller.signal });
    const signal = baseFetch.mock.calls[0]?.[1]?.signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    download.abort();
    expect(signal.aborted).toBe(true);
  });

  it('still aborts on either signal when AbortSignal.any is unavailable', async () => {
    const original = AbortSignal.any;
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true });
    try {
      for (const cancel of ['download', 'caller'] as const) {
        const { baseFetch, authorizations, gate } = setup();
        const download = new AbortController();
        authorizations.authorize(MODEL, download.signal);
        const caller = new AbortController();
        await gate(MODEL_URL, { signal: caller.signal });
        const signal = baseFetch.mock.calls[0]?.[1]?.signal as AbortSignal;
        expect(signal.aborted).toBe(false);
        (cancel === 'download' ? download : caller).abort();
        expect(signal.aborted).toBe(true);
      }
      // QNBS-v3: a caller signal that is already aborted yields an aborted fetch signal at once.
      const { baseFetch, authorizations, gate } = setup();
      authorizations.authorize(MODEL, new AbortController().signal);
      await gate(MODEL_URL, { signal: AbortSignal.abort() });
      expect(baseFetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    } finally {
      Object.defineProperty(AbortSignal, 'any', { value: original, configurable: true });
    }
  });

  it('stops authorizing once the download signal aborts, even before release', async () => {
    const { baseFetch, authorizations, gate } = setup();
    const download = new AbortController();
    authorizations.authorize(MODEL, download.signal);
    download.abort();
    await expectRefused(gate(MODEL_URL));
    expect(baseFetch).not.toHaveBeenCalled();
  });

  it('keeps a second download of the same model authorized when the first releases', async () => {
    const { baseFetch, authorizations, gate } = setup();
    const first = authorizations.authorize(MODEL, new AbortController().signal);
    const second = new AbortController();
    const releaseSecond = authorizations.authorize(MODEL, second.signal);

    first();
    first(); // QNBS-v3: a repeated release must not drop the other download's authorization.
    await gate(MODEL_URL);
    expect(baseFetch.mock.calls[0]?.[1]?.signal).toBe(second.signal);

    releaseSecond();
    await expectRefused(gate(MODEL_URL));
  });

  it('reads the remote host per request', async () => {
    let host = HF;
    const baseFetch = vi.fn<FetchLike>(async () => new Response('ok'));
    const authorizations = createModelDownloadAuthorizations();
    const gate = createModelFetchGate({
      baseFetch,
      authorizations,
      origin: ORIGIN,
      remoteHost: () => host,
    });
    authorizations.authorize(MODEL, new AbortController().signal);
    host = 'https://mirror.example/';
    await expectRefused(gate(MODEL_URL));
    await gate(`https://mirror.example/${MODEL}/resolve/main/model.onnx`);
    expect(baseFetch).toHaveBeenCalledTimes(1);
  });
});

describe('hasCachedModelFiles', () => {
  afterEach(() => vi.unstubAllGlobals());

  const FILES = ['config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'];
  const url = (file: string, model = MODEL, revision = 'main') =>
    `${HF}${model}/resolve/${revision}/${file}`;
  const check = (files: string[], modelId = MODEL) =>
    hasCachedModelFiles({ modelId, cacheName: 'bucket', files });

  function stubCache(urls: string[]) {
    const open = vi.fn(async () => ({ keys: async () => urls.map((u) => new Request(u)) }));
    vi.stubGlobal('caches', { has: async () => true, open });
    return open;
  }

  it('never opens (and so never creates) a bucket that does not exist yet', async () => {
    const open = vi.fn();
    const has = vi.fn(async () => false);
    vi.stubGlobal('caches', { has, open });
    await expect(check(FILES)).resolves.toBe(false);
    expect(has).toHaveBeenCalledWith('bucket');
    expect(open).not.toHaveBeenCalled();
  });

  it('is true only when every listed file of this model is in the named bucket', async () => {
    const open = stubCache(FILES.map((f) => url(f)));
    await expect(check(FILES)).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith('bucket');
    await expect(check(FILES, 'Xenova/other')).resolves.toBe(false);
  });

  it('is false when one file is missing, even with the weights stored', async () => {
    stubCache([url('config.json'), url('onnx/model_quantized.onnx')]);
    await expect(check(FILES)).resolves.toBe(false);
  });

  it('matches whole repo paths, not suffixes, under any revision', async () => {
    stubCache([
      url('tokenizer_config.json'),
      url('tokenizer.json', MODEL, '751bff37'),
      url('onnx/model_quantized.onnx'),
    ]);
    // QNBS-v3: tokenizer_config.json must not satisfy config.json.
    await expect(check(FILES)).resolves.toBe(false);
    await expect(check(['tokenizer.json', 'onnx/model_quantized.onnx'])).resolves.toBe(true);
  });

  it('is false for an empty file list, without the Cache API, or when it fails', async () => {
    stubCache(FILES.map((f) => url(f)));
    await expect(check([])).resolves.toBe(false);
    vi.stubGlobal('caches', undefined);
    await expect(check(FILES)).resolves.toBe(false);
    vi.stubGlobal('caches', {
      has: async () => true,
      open: async () => {
        throw new Error('SecurityError');
      },
    });
    await expect(check(FILES)).resolves.toBe(false);
  });
});
