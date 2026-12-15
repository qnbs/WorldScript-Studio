// Bulk translator (#1377) Azure adapter, against a mocked fetch only.
import { describe, expect, it, vi } from 'vitest';
import {
  createAzureTranslator,
  httpsEndpoint,
  protectText,
  restoreText,
  retryAfterMs,
} from '../../../scripts/i18n-translate-azure.mjs';
import type { TranslationError, Translator } from '../../../scripts/i18n-translate-core.mjs';

describe('Azure adapter (mocked fetch)', () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const make = (fetchImpl: typeof fetch) =>
    createAzureTranslator({ key: 'test-key', region: 'global', fetchImpl });

  it('protects placeholders and HTML, maps zh, and restores the result', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body)) as Array<{ Text: string }>;
      return ok(
        sent.map((s) => ({ translations: [{ text: s.Text.replace('Hello', 'Xin chào') }] })),
      );
    });
    const result = await make(fetchImpl as unknown as typeof fetch).translateBatch(
      ['Hello {{name}} & <b>'],
      'zh',
    );
    expect(result).toEqual(['Xin chào {{name}} & <b>']);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toContain('to=zh-Hans');
    expect(String(url)).toContain('textType=html');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers['Ocp-Apim-Subscription-Key']).toBe('test-key');
    expect(protectText('{{a}} <x>')).toBe('<span translate="no">{{a}}</span> &lt;x&gt;');
    expect(restoreText('<span translate="no"> {{a}} </span> &lt;x&gt;')).toBe('{{a}} <x>');
  });

  it('maps HTTP failures to error kinds without leaking the key', async () => {
    const reply = (status: number, code: number, headers: Record<string, string> = {}) =>
      make(
        (async () =>
          new Response(JSON.stringify({ error: { code, message: 'denied' } }), {
            status,
            headers,
          })) as unknown as typeof fetch,
      );
    const kinds = async (t: Translator) =>
      t.translateBatch(['a'], 'vi').catch((e: TranslationError) => e);
    expect(await kinds(reply(401, 401000))).toMatchObject({ kind: 'auth', retryable: false });
    expect(await kinds(reply(403, 403001))).toMatchObject({ kind: 'quota', retryable: false });
    expect(await kinds(reply(403, 403000))).toMatchObject({ kind: 'auth', retryable: false });
    expect(await kinds(reply(408, 408001))).toMatchObject({ kind: 'transient', retryable: true });
    expect(await kinds(reply(429, 429001, { 'retry-after': '3' }))).toMatchObject({
      kind: 'rate-limit',
      retryAfterMs: 3000,
    });
    expect(await kinds(reply(503, 503000))).toMatchObject({ kind: 'transient', retryable: true });
    expect(await kinds(reply(408, 408001, { 'retry-after': '60' }))).toMatchObject({
      kind: 'transient',
      retryAfterMs: 60_000,
    });
    expect(await kinds(reply(503, 503000, { 'retry-after': '300' }))).toMatchObject({
      kind: 'transient',
      retryAfterMs: 300_000,
    });
    const error = await kinds(reply(400, 400036));
    expect(error).toMatchObject({ kind: 'request' });
    expect(String((error as Error).message)).not.toContain('test-key');
    expect((await kinds(reply(403, 403001))) as Error).toHaveProperty(
      'message',
      'HTTP 403 (code 403001)',
    );
  });

  it('never copies fetch exception text, which can quote the key, into the error', async () => {
    const leaky = make((async () =>
      Promise.reject(
        new TypeError('Headers.append: "secret-api-key" is an invalid header value.'),
      )) as unknown as typeof fetch);
    const error = await leaky.translateBatch(['a'], 'vi').catch((e: TranslationError) => e);
    expect(error).toMatchObject({ kind: 'transient', message: 'network error (TypeError)' });
    expect(() =>
      createAzureTranslator({ key: 'secret\nkey', region: 'global', fetchImpl: fetch }),
    ).toThrow(/^AZURE_TRANSLATOR_KEY contains whitespace or control characters$/);
  });

  it('rejects malformed bodies and network errors as typed failures', async () => {
    const notArray = make((async () =>
      ok([{ translations: { 0: { text: 'Lưu' } } }])) as unknown as typeof fetch);
    await expect(notArray.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'malformed' });
    const bad = make((async () => ok({ unexpected: true })) as unknown as typeof fetch);
    await expect(bad.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'malformed' });
    const notJson = make(
      (async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch,
    );
    await expect(notJson.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'malformed' });
    const down = make((async () =>
      Promise.reject(new Error('ECONNRESET'))) as unknown as typeof fetch);
    await expect(down.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'transient' });
  });

  it('reads Retry-After as seconds or as an HTTP date', () => {
    const at = (value: string) =>
      new Response(null, { status: 429, headers: { 'retry-after': value } });
    const now = Date.parse('2026-12-15T10:00:00Z');
    expect(retryAfterMs(at('3'), now)).toBe(3000);
    expect(retryAfterMs(at('Tue, 15 Dec 2026 10:00:20 GMT'), now)).toBe(20_000);
    expect(retryAfterMs(at('soon'), now)).toBeUndefined();
    expect(retryAfterMs(at('9'.repeat(400)), now)).toBe(Number.POSITIVE_INFINITY);
    expect(retryAfterMs(new Response(null, { status: 429 }), now)).toBeUndefined();
  });

  it('refuses redirects instead of following them with the key', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: 'http://elsewhere.example/' } }),
    );
    const error = await make(fetchImpl as unknown as typeof fetch)
      .translateBatch(['a'], 'vi')
      .catch((e: TranslationError) => e);
    expect(error).toMatchObject({ kind: 'endpoint', retryable: false });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = (fetchImpl.mock.calls[0] as unknown[] | undefined)?.[1] as RequestInit | undefined;
    expect(init?.redirect).toBe('manual');
  });

  it('sends the key only over HTTPS', () => {
    expect(httpsEndpoint('https://example.cognitiveservices.azure.com/')).toBe(
      'https://example.cognitiveservices.azure.com',
    );
    expect(() => httpsEndpoint('http://api.cognitive.microsofttranslator.com')).toThrow(/https/);
    expect(() =>
      createAzureTranslator({ key: 'k', region: 'global', endpoint: 'http://x' }),
    ).toThrow(/https/);
    expect(() => httpsEndpoint('not a url')).toThrow(/valid URL/);
  });

  it('retries an interrupted body but not a non-JSON one', async () => {
    const stalled = {
      ok: true,
      status: 200,
      text: async () => Promise.reject(new Error('body timeout')),
    } as unknown as Response;
    const t = make((async () => stalled) as unknown as typeof fetch);
    await expect(t.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'transient' });
  });

  it('gives up on a provider that never answers', async () => {
    const silent = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    const t = createAzureTranslator({
      key: 'k',
      region: 'global',
      fetchImpl: silent,
      timeoutMs: 20,
    });
    await expect(t.translateBatch(['a'], 'vi')).rejects.toMatchObject({ kind: 'transient' });
  });

  it('refuses to start without credentials', () => {
    expect(() => createAzureTranslator({ key: undefined, region: 'global' })).toThrow(
      /AZURE_TRANSLATOR_KEY/,
    );
    expect(() => createAzureTranslator({ key: 'k', region: undefined })).toThrow(
      /AZURE_TRANSLATOR_REGION/,
    );
  });
});
