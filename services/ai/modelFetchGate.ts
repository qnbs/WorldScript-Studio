// QNBS-v3 (#1402): network gate for transformers.js model files — no model download the user did not start.

type FetchInput = string | URL | Request;
export type FetchLike = (input: FetchInput, init?: RequestInit) => Promise<Response>;

export const MODEL_DOWNLOAD_NOT_AUTHORIZED = 'Model download not authorized';

// QNBS-v3: blob:/data: URLs are read in memory; same-origin covers the self-hosted ONNX Runtime WASM files.
const LOCAL_PROTOCOLS = new Set(['blob:', 'data:']);

export interface ModelDownloadAuthorizations {
  /** Allow fetches of one model's files until the returned release runs or the signal aborts. */
  readonly authorize: (modelId: string, signal: AbortSignal) => () => void;
  /** The signal of the download that authorized this model, if one is running. */
  readonly signalFor: (modelId: string) => AbortSignal | undefined;
}

export function createModelDownloadAuthorizations(): ModelDownloadAuthorizations {
  const active = new Map<string, AbortSignal[]>();
  return {
    authorize(modelId, signal) {
      const signals = active.get(modelId) ?? [];
      signals.push(signal);
      active.set(modelId, signals);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const remaining = (active.get(modelId) ?? []).filter((s) => s !== signal);
        if (remaining.length > 0) active.set(modelId, remaining);
        else active.delete(modelId);
      };
    },
    signalFor(modelId) {
      return active.get(modelId)?.find((signal) => !signal.aborted);
    },
  };
}

function urlOf(input: FetchInput, base: string): URL | null {
  const raw = input instanceof Request ? input.url : String(input);
  try {
    return new URL(raw, base);
  } catch {
    return null;
  }
}

/** The `owner/name` model id of a `<remoteHost>/<owner>/<name>/resolve/<revision>/<file>` URL. */
export function modelIdOfRemoteUrl(url: URL, remoteHost: string): string | null {
  let host: URL;
  try {
    host = new URL(remoteHost);
  } catch {
    return null;
  }
  if (url.origin !== host.origin) return null;
  const prefix = host.pathname.endsWith('/') ? host.pathname : `${host.pathname}/`;
  if (!url.pathname.startsWith(prefix)) return null;
  const match = /^([^/]+)\/([^/]+)\/resolve\//.exec(url.pathname.slice(prefix.length));
  if (!match) return null;
  try {
    return `${decodeURIComponent(match[1] as string)}/${decodeURIComponent(match[2] as string)}`;
  } catch {
    return null;
  }
}

// QNBS-v3: AbortSignal.any is missing on older engines; the manual fallback still aborts on either signal.
function eitherSignal(a: AbortSignal, b: AbortSignal): AbortSignal {
  const any = (AbortSignal as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  if (any) return any([a, b]);
  const combined = new AbortController();
  const abort = () => combined.abort();
  if (a.aborted || b.aborted) abort();
  a.addEventListener('abort', abort, { once: true });
  b.addEventListener('abort', abort, { once: true });
  return combined.signal;
}

function withDownloadSignal(init: RequestInit | undefined, signal: AbortSignal): RequestInit {
  const own = init?.signal;
  return { ...init, signal: own ? eitherSignal(own, signal) : signal };
}

function refuse(): Response {
  return new Response(null, { status: 403, statusText: MODEL_DOWNLOAD_NOT_AUTHORIZED });
}

export interface ModelFetchGateOptions {
  readonly baseFetch: FetchLike;
  readonly authorizations: ModelDownloadAuthorizations;
  /** The page or worker origin; its own files (the ONNX Runtime WASM) stay reachable. */
  readonly origin: string;
  /** transformers.js `env.remoteHost`, read per request so a reconfigured host is still gated. */
  readonly remoteHost: () => string;
}

/**
 * A cache hit never reaches fetch, so a downloaded model keeps loading offline. A cross-origin fetch
 * is answered locally with 403 unless a download of exactly that model is running. transformers.js
 * treats 403 as a missing file: a required file fails the load, an optional one is skipped, and
 * nothing leaves the device.
 */
export function createModelFetchGate(options: ModelFetchGateOptions): FetchLike {
  const { baseFetch, authorizations, origin } = options;
  return (input, init) => {
    const url = urlOf(input, origin);
    if (!url) return Promise.resolve(refuse());
    if (LOCAL_PROTOCOLS.has(url.protocol) || url.origin === origin) return baseFetch(input, init);
    const modelId = modelIdOfRemoteUrl(url, options.remoteHost());
    const signal = modelId ? authorizations.signalFor(modelId) : undefined;
    if (!signal) return Promise.resolve(refuse());
    return baseFetch(input, withDownloadSignal(init, signal));
  };
}

function hasCacheApi(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

/** The file path inside the model repo (`onnx/model.onnx`) of a `…/<model>/resolve/<revision>/<file>` URL. */
function repoFileOf(request: Request, modelId: string): string | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return null;
  }
  const marker = `/${modelId}/resolve/`;
  const at = pathname.indexOf(marker);
  if (at === -1) return null;
  const afterRevision = pathname.slice(at + marker.length).indexOf('/');
  if (afterRevision === -1) return null;
  return pathname.slice(at + marker.length + afterRevision + 1);
}

/**
 * Whether every listed file of a model is stored in a Cache API bucket, so a cache-only load can
 * read it. False for an empty list, without the Cache API, or when it fails: what loading would find.
 */
export async function hasCachedModelFiles(model: {
  readonly modelId: string;
  readonly cacheName: string;
  readonly files: readonly string[];
}): Promise<boolean> {
  const { modelId, cacheName, files } = model;
  if (files.length === 0 || !hasCacheApi()) return false;
  try {
    // QNBS-v3: caches.open() creates a missing bucket; probing first leaves no empty bucket after a status check.
    if (!(await caches.has(cacheName))) return false;
    const requests = await (await caches.open(cacheName)).keys();
    const stored = new Set(requests.map((request) => repoFileOf(request, modelId)));
    return files.every((file) => stored.has(file));
  } catch {
    return false;
  }
}
