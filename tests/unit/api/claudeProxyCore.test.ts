import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ClientIpSource,
  handleClaudeProxyRequest,
} from '../../../api/_shared/claudeProxyCore';

const PROXY_URL = 'https://proxy.example.test/api/claude-proxy';
const VALID_ORIGIN = 'https://proxy.example.test';
const VALID_API_KEY = 'sk-ant-api03-'.padEnd(30, 'x');

function makeRequest(
  body: unknown,
  overrides: { method?: string; origin?: string | null; headers?: Record<string, string> } = {},
): Request {
  const headers = new Headers(overrides.headers ?? {});
  if (overrides.origin !== null) {
    headers.set('origin', overrides.origin ?? VALID_ORIGIN);
  }
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body);
  if (!headers.has('content-length')) {
    headers.set('content-length', String(new TextEncoder().encode(rawBody).length));
  }
  const method = overrides.method ?? 'POST';
  // QNBS-v3: Fetch forbids bodies on GET/HEAD; the 405 test only needs method and headers.
  const bodyAllowed = method !== 'GET' && method !== 'HEAD';
  return new Request(PROXY_URL, {
    method,
    headers,
    ...(bodyAllowed ? { body: rawBody } : {}),
  });
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    apiKey: VALID_API_KEY,
    model: 'claude-sonnet-5',
    messages: [{ role: 'user', content: 'Hello Claude' }],
    ...overrides,
  };
}

// QNBS-v3: distinct test IPs isolate the module-level rate-limit map across unrelated cases.
let ipCounter = 0;
function uniqueIp(prefix = '203.0.113'): string {
  ipCounter += 1;
  return `${prefix}.${ipCounter % 255}`;
}

function mockOkFetch() {
  return vi
    .fn()
    .mockImplementation(
      async () =>
        new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 }),
    );
}

function expectSecurityHeaders(res: Response): void {
  expect(res.headers.get('cache-control')).toBe('no-store');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
}

async function exhaustAndVerifyWindow(params: {
  clientIpSource: ClientIpSource;
  headersForAttempt: (attempt: number) => Record<string, string>;
  isolatedPeerHeaders?: Record<string, string>;
}): Promise<void> {
  const fetchImpl = mockOkFetch();
  for (let i = 0; i < 20; i++) {
    const req = makeRequest(validBody(), { headers: params.headersForAttempt(i) });
    const res = await handleClaudeProxyRequest(req, {
      fetchImpl,
      clientIpSource: params.clientIpSource,
    });
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
  }
  const blocked = await handleClaudeProxyRequest(
    makeRequest(validBody(), { headers: params.headersForAttempt(20) }),
    { fetchImpl, clientIpSource: params.clientIpSource },
  );
  expect(blocked.status).toBe(429);
  expectSecurityHeaders(blocked);

  if (params.isolatedPeerHeaders) {
    const peer = await handleClaudeProxyRequest(
      makeRequest(validBody(), { headers: params.isolatedPeerHeaders }),
      { fetchImpl, clientIpSource: params.clientIpSource },
    );
    expect(peer.status).toBe(200);
    expectSecurityHeaders(peer);
  }
}

describe('handleClaudeProxyRequest', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T00:00:00Z'));
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    // QNBS-v3: ADR-0016 statelessness forbids logging keys, prompts, or responses on any path.
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('rejects non-POST methods with 405 and nosniff', async () => {
    const req = makeRequest(validBody(), {
      method: 'GET',
      headers: { 'x-forwarded-for': uniqueIp() },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(405);
    expectSecurityHeaders(res);
  });

  it('rejects a request with no Origin header with 403 and nosniff', async () => {
    const req = makeRequest(validBody(), {
      origin: null,
      headers: { 'x-forwarded-for': uniqueIp() },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(403);
    expectSecurityHeaders(res);
  });

  it('rejects cross-origin and scheme-mismatched origins with 403 and nosniff', async () => {
    for (const badOrigin of ['https://evil.example.test', 'http://proxy.example.test', 'null']) {
      const req = makeRequest(validBody(), {
        origin: badOrigin,
        headers: { 'x-forwarded-for': uniqueIp() },
      });
      const res = await handleClaudeProxyRequest(req);
      expect(res.status).toBe(403);
      expectSecurityHeaders(res);
    }
  });

  it('rejects a body over the declared content-length limit with 413 and nosniff', async () => {
    const oversizedBody = validBody({ messages: [{ role: 'user', content: 'x'.repeat(300_000) }] });
    const req = makeRequest(oversizedBody, { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(413);
    expectSecurityHeaders(res);
  });

  it('stops streaming an oversized body with a spoofed content-length before buffering the rest', async () => {
    let chunksPulled = 0;
    let streamCancelled = false;
    const chunk = new Uint8Array(64 * 1024).fill(97);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        streamCancelled = true;
      },
    });
    const req = new Request(PROXY_URL, {
      method: 'POST',
      headers: {
        origin: VALID_ORIGIN,
        'x-forwarded-for': uniqueIp(),
        'content-length': '10',
      },
      body: stream,
      // @ts-expect-error Node/undici requires duplex when constructing a streaming Request body.
      duplex: 'half',
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(413);
    expectSecurityHeaders(res);
    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThanOrEqual(6);
  });

  it('rejects multi-byte UTF-8 payloads exceeding 256 KiB even when UTF-16 length is lower', async () => {
    const multibyteText = JSON.stringify(
      validBody({ messages: [{ role: 'user', content: '€'.repeat(90_000) }] }),
    );
    expect(multibyteText.length).toBeLessThan(262_144);
    const req = makeRequest(multibyteText, {
      headers: { 'x-forwarded-for': uniqueIp(), 'content-length': '10' },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(413);
    expectSecurityHeaders(res);
  });

  it('rejects invalid JSON with 400 and nosniff', async () => {
    const req = makeRequest('{not valid json', { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(400);
    expectSecurityHeaders(res);
  });

  it('returns 400 with nosniff when the request body stream is locked or already consumed', async () => {
    const lockedReq = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });
    const heldReader = lockedReq.body?.getReader();
    try {
      const lockedRes = await handleClaudeProxyRequest(lockedReq);
      expect(lockedRes.status).toBe(400);
      expectSecurityHeaders(lockedRes);
    } finally {
      heldReader?.releaseLock();
    }

    const consumedReq = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });
    await consumedReq.text();
    const consumedRes = await handleClaudeProxyRequest(consumedReq);
    expect(consumedRes.status).toBe(400);
    expectSecurityHeaders(consumedRes);
  });

  it('rejects a body that fails schema validation (missing apiKey) with 400 and nosniff', async () => {
    const invalidBody: Record<string, unknown> = validBody();
    delete invalidBody['apiKey'];
    const req = makeRequest(invalidBody, { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(400);
    expectSecurityHeaders(res);
  });

  it('rejects an unlisted model with 400 and nosniff', async () => {
    const req = makeRequest(validBody({ model: 'claude-does-not-exist' }), {
      headers: { 'x-forwarded-for': uniqueIp() },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(400);
    expectSecurityHeaders(res);
  });

  it('rate-limits a client after 20 requests and recovers after the 60s window expires', async () => {
    const ip = uniqueIp();
    const peerIp = uniqueIp();
    await exhaustAndVerifyWindow({
      clientIpSource: 'x-forwarded-for',
      headersForAttempt: () => ({ 'x-forwarded-for': ip }),
      isolatedPeerHeaders: { 'x-forwarded-for': peerIp },
    });

    // Repeated blocked calls do not extend lockout past the original 60s window.
    vi.advanceTimersByTime(30_000);
    const stillBlocked = await handleClaudeProxyRequest(
      makeRequest(validBody(), { headers: { 'x-forwarded-for': ip } }),
      { fetchImpl: mockOkFetch() },
    );
    expect(stillBlocked.status).toBe(429);

    vi.advanceTimersByTime(30_001);
    const recovered = await handleClaudeProxyRequest(
      makeRequest(validBody(), { headers: { 'x-forwarded-for': ip } }),
      { fetchImpl: mockOkFetch() },
    );
    expect(recovered.status).toBe(200);
    expectSecurityHeaders(recovered);
  });

  it('uses CF-Connecting-IP exclusively on Cloudflare Pages, ignoring rotating X-Forwarded-For while isolating distinct peers', async () => {
    const cfIp = uniqueIp('198.51.100');
    const otherCfIp = uniqueIp('198.51.100');
    await exhaustAndVerifyWindow({
      clientIpSource: 'cf-connecting-ip',
      headersForAttempt: (i) => ({
        'cf-connecting-ip': cfIp,
        'x-forwarded-for': `203.0.113.${(i % 200) + 1}`,
      }),
      isolatedPeerHeaders: {
        'cf-connecting-ip': otherCfIp,
        'x-forwarded-for': '203.0.113.1',
      },
    });
  });

  it('maps missing and whitespace-only CF-Connecting-IP headers to the shared unknown bucket, never X-Forwarded-For', async () => {
    await exhaustAndVerifyWindow({
      clientIpSource: 'cf-connecting-ip',
      headersForAttempt: (i) =>
        i % 2 === 0
          ? { 'x-forwarded-for': `192.0.2.${(i % 200) + 1}` }
          : { 'cf-connecting-ip': '   ', 'x-forwarded-for': `192.0.2.${(i % 200) + 1}` },
    });
  });

  it('retains first-hop X-Forwarded-For on Vercel even when trailing hops and CF-Connecting-IP rotate', async () => {
    const vercelIp = uniqueIp();
    const peerVercelIp = uniqueIp();
    await exhaustAndVerifyWindow({
      clientIpSource: 'x-forwarded-for',
      headersForAttempt: (i) => ({
        'x-forwarded-for': `${vercelIp}, 10.0.0.${i + 1}`,
        'cf-connecting-ip': `198.51.100.${(i % 200) + 1}`,
      }),
      isolatedPeerHeaders: {
        'x-forwarded-for': `${peerVercelIp}, 10.0.0.1`,
        'cf-connecting-ip': '198.51.100.1',
      },
    });
  });

  it('relays a valid request to Anthropic and attaches no-store and nosniff to the response', async () => {
    const upstreamBody = { content: [{ type: 'text', text: 'Hello from Claude' }] };
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(upstreamBody), { status: 200 }));
    const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });

    const res = await handleClaudeProxyRequest(req, { fetchImpl });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(upstreamBody);
    expectSecurityHeaders(res);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const sentHeaders = init.headers as Record<string, string>;
    expect(sentHeaders['x-api-key']).toBe(VALID_API_KEY);
    expect(sentHeaders['anthropic-version']).toBe('2023-06-01');
    const sentBody = JSON.parse(init.body as string);
    expect(sentBody.model).toBe('claude-sonnet-5');
    expect(sentBody.max_tokens).toBe(2048);
    expect(sentBody.messages).toEqual([{ role: 'user', content: 'Hello Claude' }]);
  });

  it('honors a caller-supplied maxTokens instead of the 2048 default', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ content: [] }), { status: 200 }));
    const req = makeRequest(validBody({ maxTokens: 512 }), {
      headers: { 'x-forwarded-for': uniqueIp() },
    });
    await handleClaudeProxyRequest(req, { fetchImpl });
    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).max_tokens).toBe(512);
  });

  it('propagates a non-2xx upstream status and body with nosniff and no-store', async () => {
    const errorBody = { type: 'error', error: { message: 'invalid x-api-key' } };
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(errorBody), {
        status: 401,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      }),
    );
    const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req, { fetchImpl });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(errorBody);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expectSecurityHeaders(res);
  });

  it('returns 504 with nosniff when the upstream call times out', async () => {
    const timeoutError = new Error('The operation was aborted');
    timeoutError.name = 'TimeoutError';
    const fetchImpl = vi.fn().mockRejectedValue(timeoutError);
    const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req, { fetchImpl });
    expect(res.status).toBe(504);
    expectSecurityHeaders(res);
  });

  it('returns 502 with nosniff when the upstream call fails for a non-timeout reason', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('network down'));
    const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req, { fetchImpl });
    expect(res.status).toBe(502);
    expectSecurityHeaders(res);
  });

  it(
    "preserves the current client's own request history through a bounded eviction instead of " +
      'wiping the whole map (CodeRabbit, CWE-770, PR #301)',
    async () => {
      const fetchImpl = vi
        .fn()
        .mockImplementation(
          async () => new Response(JSON.stringify({ content: [] }), { status: 200 }),
        );

      for (let i = 0; i < 5000; i++) {
        const spoofedIp = `10.${Math.floor(i / 65025)}.${Math.floor(i / 255) % 255}.${i % 255}`;
        const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': spoofedIp } });
        await handleClaudeProxyRequest(req, { fetchImpl });
      }

      const attackerIp = '198.51.100.1';
      let lastRes: Response | undefined;
      for (let i = 0; i < 21; i++) {
        const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': attackerIp } });
        lastRes = await handleClaudeProxyRequest(req, { fetchImpl });
      }
      expect(lastRes?.status).toBe(429);
      if (lastRes) expectSecurityHeaders(lastRes);
    },
  );
});
