import { abortableLines } from './ai/abortableLines';
import {
  isAbortError,
  LocalServerError,
  localServerFetch,
  normalizeLocalBaseUrl,
} from './localServerHttp';
import { createLogger } from './logger';
import { CspConnectPolicyError } from './network/cspOriginPolicy';
import { isTauriRuntime } from './tauriRuntime';

// QNBS-v3 (#266): canonical normalization lives in localServerHttp (shared with the scanner).
const normalizeBaseUrl = normalizeLocalBaseUrl;

const log = createLogger('ollamaService');

const stripControlChars = (value: string): string => {
  let output = '';
  for (const char of String(value)) {
    const code = char.charCodeAt(0);
    output += code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f) ? ' ' : char;
  }
  return output;
};

const sanitizeOllamaPrompt = (prompt: string): string =>
  stripControlChars(prompt).replace(/```/g, '"').replace(/\s+/g, ' ').trim();

const buildOllamaPrompt = (prompt: string, systemPrompt?: string): string =>
  systemPrompt?.trim()
    ? `${sanitizeOllamaPrompt(systemPrompt)}\n\n${sanitizeOllamaPrompt(prompt)}`
    : sanitizeOllamaPrompt(prompt);

export interface OllamaRequestOptions {
  model: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  signal?: AbortSignal;
}

export interface OllamaStreamCallbacks {
  onChunk: (text: string) => void;
  onDone?: () => void;
  onError?: (error: Error) => void;
}

export interface OllamaPullProgress {
  /** Ollama status line, e.g. "pulling manifest", "downloading …", "verifying", "success". */
  status: string;
  /** 0–1 download fraction for the active layer, when total/completed bytes are present. */
  progress?: number;
  completedBytes?: number;
  totalBytes?: number;
}

export interface OllamaPullOptions {
  baseUrl?: string;
  signal?: AbortSignal;
  onProgress?: (p: OllamaPullProgress) => void;
}

/**
 * One-click model install: POST {baseUrl}/api/pull and stream the NDJSON progress until the model is
 * ready. QNBS-v3: mirrors streamOllama's reader/abort handling. Ollama reports failures inline as an
 * `{error}` line (not via HTTP status), so we surface those as a thrown Error; an aborted signal
 * propagates as the original AbortError so callers can distinguish cancel from failure.
 */
export async function pullOllamaModel(name: string, opts: OllamaPullOptions = {}): Promise<void> {
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const model = name.trim().replace(/^ollama\//, '');
  if (!model) throw new Error('Ollama pull: model name is required');

  let response: Response;
  try {
    // QNBS-v3 (#266): Tauri-aware fetch — native plugin-http on desktop (CORS-free), web fetch else.
    response = await localServerFetch(`${baseUrl}/api/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: model, stream: true }),
      signal: opts.signal ?? null,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof CspConnectPolicyError) throw err;
    throw new Error(
      `Ollama not reachable (${baseUrl}). Make sure Ollama is running: ollama serve`,
      { cause: err as Error },
    );
  }

  if (!response.ok) {
    throw new Error(`Ollama pull failed ${response.status}: ${response.statusText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('Ollama pull: no response body');

  const decoder = new TextDecoder();
  let buffer = '';

  const handleLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let payload: { status?: string; total?: number; completed?: number; error?: string };
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return; // ignore non-JSON keepalive/noise lines
    }
    if (payload.error) throw new Error(`Ollama pull error: ${payload.error}`);
    const hasBytes =
      typeof payload.total === 'number' &&
      payload.total > 0 &&
      typeof payload.completed === 'number';
    opts.onProgress?.({
      status: payload.status ?? 'pulling',
      ...(hasBytes
        ? { progress: Math.min(1, (payload.completed as number) / (payload.total as number)) }
        : {}),
      ...(typeof payload.completed === 'number' ? { completedBytes: payload.completed } : {}),
      ...(typeof payload.total === 'number' ? { totalBytes: payload.total } : {}),
    });
  };

  // QNBS-v3: cancel the reader in finally so an inline-{error} throw (or any parse error) does not
  // leave the HTTP body streaming in the background. cancel() is a no-op once the stream is drained.
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) handleLine(line);
    }
    // Flush any trailing buffered line (final "success" status without a newline).
    if (buffer.trim()) handleLine(buffer);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function listOllamaModels(baseUrl?: string): Promise<string[]> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/tags`;
  try {
    const res = await localServerFetch(url, { timeoutMs: 5000 });
    if (!res.ok) return [];
    const payload = await res.json();
    return Array.isArray(payload.models)
      ? payload.models.map((model: unknown) => String((model as { name: unknown }).name || ''))
      : [];
  } catch {
    return [];
  }
}

/**
 * Stable, i18n-mappable classification of a connection-test failure. `error` on the result stays
 * a raw/technical string for logs; UI code should prefer `kind` (+ `params` for interpolation) to
 * render a localized message, per `settings.ai.testError.*` in `locales/<lang>/settings.json`.
 */
export type TestConnectionErrorKind =
  | 'httpError'
  | 'timeout'
  | 'unreachable'
  | 'policyBlocked'
  | 'pluginUnavailable'
  | 'invalidResponse';

export interface TestConnectionResult {
  ok: boolean;
  error?: string;
  kind?: TestConnectionErrorKind;
  params?: Record<string, string | number>;
  localServer?: {
    normalizedEndpoint: string;
    transport: 'tauri-http' | 'browser-fetch';
    modelNames: string[];
  };
}

export async function testOllamaConnection(baseUrl?: string): Promise<TestConnectionResult> {
  const resolvedUrl = normalizeBaseUrl(baseUrl);
  const url = `${resolvedUrl}/api/tags`;
  try {
    const res = await localServerFetch(url, { timeoutMs: 5000 });
    if (!res.ok) {
      return {
        ok: false,
        error: `Ollama HTTP ${res.status}`,
        kind: 'httpError',
        params: { status: res.status },
      };
    }
    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      // QNBS-v3: a 200 with an unparseable body (e.g. a proxy login page) is not a working Ollama endpoint.
      return { ok: false, error: 'Invalid Ollama response', kind: 'invalidResponse' };
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      !Array.isArray((payload as { models?: unknown }).models)
    ) {
      // QNBS-v3: valid JSON without a `models` array means the endpoint isn't speaking the Ollama API.
      return { ok: false, error: 'Invalid Ollama response', kind: 'invalidResponse' };
    }
    const modelNames = (payload as { models: unknown[] }).models.flatMap((model) => {
      if (typeof model !== 'object' || model === null) return [];
      const name = (model as { name?: unknown }).name;
      return typeof name === 'string' && name.trim() ? [name.trim()] : [];
    });
    return {
      ok: true,
      localServer: {
        normalizedEndpoint: url,
        transport: isTauriRuntime() ? 'tauri-http' : 'browser-fetch',
        modelNames,
      },
    };
  } catch (error: unknown) {
    // QNBS-v3 (#266): classified failures — distinguish a hanging server from a missing one.
    if (error instanceof CspConnectPolicyError) {
      return {
        ok: false,
        error: error.message,
        kind: 'policyBlocked',
        params: { url: resolvedUrl },
      };
    }
    if (error instanceof LocalServerError && error.kind === 'timeout') {
      return {
        ok: false,
        error: `Ollama timed out (${resolvedUrl})`,
        kind: 'timeout',
        params: { url: resolvedUrl },
      };
    }
    // QNBS-v3: plugin_unavailable means the desktop HTTP transport itself failed to load — not
    // that Ollama is down. Surfacing it distinctly (rather than folding into "not reachable")
    // makes a future build-config regression immediately diagnosable from the UI alone.
    // QNBS-v3 (CodeRabbit CWE-209): `LocalServerError` is a public class whose `.message` isn't
    // guaranteed safe for every kind — build our own fixed, safe string instead of trusting it,
    // matching the 'timeout'/'unreachable' branches above which never reuse the instance message.
    if (error instanceof LocalServerError && error.kind === 'plugin_unavailable') {
      return {
        ok: false,
        error: 'Ollama: local server networking unavailable (desktop HTTP plugin failed to load)',
        kind: 'pluginUnavailable',
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    // QNBS-v3 (CodeAnt CWE-209): the raw transport message (could be a TypeError message with
    // internal detail) is logged for diagnostics but never interpolated into the user-facing
    // i18n string — only the endpoint URL, which the user already configured, is safe to show.
    log.warn('Ollama connection unreachable', { url: resolvedUrl, message });
    return {
      ok: false,
      error: `Ollama not reachable (${resolvedUrl}): ${message}`,
      kind: 'unreachable',
      params: { url: resolvedUrl },
    };
  }
}

export async function streamOllama(
  prompt: string,
  opts: OllamaRequestOptions,
  callbacks: OllamaStreamCallbacks,
): Promise<void> {
  const baseUrl = normalizeBaseUrl(opts.baseUrl);
  const model = opts.model.replace(/^ollama\//, '');
  const body = {
    model,
    prompt: buildOllamaPrompt(prompt, opts.systemPrompt),
    stream: true,
    options: {
      temperature: opts.temperature ?? 0.7,
      num_predict: opts.maxTokens ?? 2048,
    },
  } as Record<string, unknown>;

  let response: Response;
  try {
    response = await localServerFetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal ?? null,
    });
  } catch (err) {
    // QNBS-v3 (#266 review): caller cancellation must propagate unchanged — wrapping an abort as
    // 'not reachable' would push a deliberate cancel into the fallback chain. localServerFetch
    // already rethrows AbortError untouched; keep it that way here.
    if (isAbortError(err)) throw err;
    if (err instanceof CspConnectPolicyError) throw err;
    const error = new Error(
      `Ollama not reachable (${baseUrl}). Make sure Ollama is running: ollama serve`,
      { cause: err as Error },
    );
    // QNBS-v3: Only throw — do NOT call callbacks.onError here. The orchestration layer
    // (aiProviderService.streamText) owns the onError contract and fires it once after the whole
    // fallback chain is exhausted, so a failing Ollama attempt that falls back doesn't double-fire
    // (and a terminal failure isn't reported twice).
    throw error;
  }

  if (!response.ok) {
    const error = new Error(`Ollama API Error ${response.status}: ${response.statusText}`);
    throw error;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const error = new Error('Ollama: Kein Response-Body');
    throw error;
  }

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of abortableLines(lines, opts.signal)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const event = trimmed.startsWith('data: ') ? trimmed.slice(6) : trimmed;
      try {
        const payload = JSON.parse(event);
        if (payload?.response) {
          callbacks.onChunk(String(payload.response));
        }
        if (payload?.done || payload?.type === 'response' || payload?.type === 'summary') {
          callbacks.onDone?.();
        }
      } catch {
        // Ignore invalid chunk lines and continue streaming.
      }
    }
  }

  callbacks.onDone?.();
}
