import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleClaudeProxyRequest } from '../../../api/_shared/claudeProxyCore';

const PROXY_URL = 'https://worldscript-studio.vercel.app/api/claude-proxy';
const VALID_ORIGIN = 'https://worldscript-studio.vercel.app';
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
function uniqueIp(): string {
  ipCounter += 1;
  return `203.0.113.${ipCounter % 255}`;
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

describe('handleClaudeProxyRequest', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    // QNBS-v3: ADR-0016 statelessness forbids logging keys, prompts, or responses on any path.
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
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

  it('rejects a cross-origin request with 403 and nosniff', async () => {
    const req = makeRequest(validBody(), {
      origin: 'https://evil.example.com',
      headers: { 'x-forwarded-for': uniqueIp() },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(403);
    expectSecurityHeaders(res);
  });

  it('rejects a body over the declared content-length limit with 413 and nosniff', async () => {
    const oversizedBody = validBody({ messages: [{ role: 'user', content: 'x'.repeat(300_000) }] });
    const req = makeRequest(oversizedBody, { headers: { 'x-forwarded-for': uniqueIp() } });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(413);
    expectSecurityHeaders(res);
  });

  it('rejects a spoofed content-length by re-checking the actual UTF-8 byte length', async () => {
    const oversizedText = JSON.stringify(
      validBody({ messages: [{ role: 'user', content: 'x'.repeat(300_000) }] }),
    );
    const req = makeRequest(oversizedText, {
      headers: { 'x-forwarded-for': uniqueIp(), 'content-length': '10' },
    });
    const res = await handleClaudeProxyRequest(req);
    expect(res.status).toBe(413);
    expectSecurityHeaders(res);
  });

  it('rejects multi-byte UTF-8 payloads exceeding 256 KiB even when UTF-16 length is lower', async () => {
    // 90,000 3-byte UTF-8 characters = 270,000 bytes (> 262,144) but only 90,000 JS code units.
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

  it('rate-limits a client after exceeding the per-window request count with nosniff', async () => {
    const ip = uniqueIp();
    const fetchImpl = mockOkFetch();
    let lastRes: Response | undefined;
    for (let i = 0; i < 21; i++) {
      const req = makeRequest(validBody(), { headers: { 'x-forwarded-for': ip } });
      lastRes = await handleClaudeProxyRequest(req, { fetchImpl });
    }
    expect(lastRes?.status).toBe(429);
    if (lastRes) expectSecurityHeaders(lastRes);
  });

  it('uses CF-Connecting-IP exclusively at the Cloudflare Pages edge and ignores rotating X-Forwarded-For', async () => {
    ipCounter += 1;
    const cfIp = `198.51.100.${ipCounter % 255}`;
    const fetchImpl = mockOkFetch();
    let lastRes: Response | undefined;
    for (let i = 0; i < 21; i++) {
      const req = makeRequest(validBody(), {
        headers: {
          'cf-connecting-ip': cfIp,
          'x-forwarded-for': `203.0.113.${(i % 200) + 1}`,
        },
      });
      lastRes = await handleClaudeProxyRequest(req, {
        fetchImpl,
        clientIpSource: 'cf-connecting-ip',
      });
    }
    expect(lastRes?.status).toBe(429);
    if (lastRes) expectSecurityHeaders(lastRes);
  });

  it('falls back to the shared unknown bucket on Cloudflare Pages when CF-Connecting-IP is absent, never X-Forwarded-For', async () => {
    const fetchImpl = mockOkFetch();
    let lastRes: Response | undefined;
    for (let i = 0; i < 21; i++) {
      const req = makeRequest(validBody(), {
        headers: {
          'x-forwarded-for': `192.0.2.${(i % 200) + 1}`,
        },
      });
      lastRes = await handleClaudeProxyRequest(req, {
        fetchImpl,
        clientIpSource: 'cf-connecting-ip',
      });
    }
    expect(lastRes?.status).toBe(429);
    if (lastRes) expectSecurityHeaders(lastRes);
  });

  it('retains X-Forwarded-For on Vercel and ignores an injected CF-Connecting-IP header', async () => {
    const vercelIp = uniqueIp();
    const fetchImpl = mockOkFetch();
    let lastRes: Response | undefined;
    for (let i = 0; i < 21; i++) {
      const req = makeRequest(validBody(), {
        headers: {
          'x-forwarded-for': `${vercelIp}, 10.0.0.1`,
          'cf-connecting-ip': `198.51.100.${(i % 200) + 1}`,
        },
      });
      lastRes = await handleClaudeProxyRequest(req, {
        fetchImpl,
        clientIpSource: 'x-forwarded-for',
      });
    }
    expect(lastRes?.status).toBe(429);
    if (lastRes) expectSecurityHeaders(lastRes);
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
