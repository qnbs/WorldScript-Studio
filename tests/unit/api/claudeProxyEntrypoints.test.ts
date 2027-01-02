import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { config } from '../../../api/claude-proxy';
import { onRequest } from '../../../functions/api/claude-proxy';

const VALID_API_KEY = 'sk-ant-api03-'.padEnd(30, 'y');
const VERCEL_ORIGIN = 'https://vercel-proxy.example.test';
const VERCEL_URL = `${VERCEL_ORIGIN}/api/claude-proxy`;
const PAGES_ORIGIN = 'https://pages-proxy.example.test';
const PAGES_URL = `${PAGES_ORIGIN}/api/claude-proxy`;

function makeProxyPost(url: string, origin: string, headers: Record<string, string>): Request {
  const body = JSON.stringify({
    apiKey: VALID_API_KEY,
    model: 'claude-sonnet-5',
    messages: [{ role: 'user', content: 'ping' }],
  });
  return new Request(url, {
    method: 'POST',
    headers: {
      origin,
      'content-length': String(new TextEncoder().encode(body).length),
      ...headers,
    },
    body,
  });
}

function stubOkUpstreamFetch(): void {
  const mockFetch = vi.fn().mockImplementation(
    async () =>
      new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), {
        status: 200,
      }),
  );
  vi.stubGlobal('fetch', mockFetch);
}

async function assertPinnedRateLimitAndHeaders(params: {
  url: string;
  origin: string;
  invoke: (request: Request) => Promise<Response>;
  headersForAttempt: (attempt: number) => Record<string, string>;
  isolatedPeerHeaders?: Record<string, string>;
}): Promise<void> {
  stubOkUpstreamFetch();
  for (let i = 0; i < 20; i++) {
    const req = makeProxyPost(params.url, params.origin, params.headersForAttempt(i));
    const res = await params.invoke(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  }
  const blocked = await params.invoke(
    makeProxyPost(params.url, params.origin, params.headersForAttempt(20)),
  );
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get('x-content-type-options')).toBe('nosniff');

  if (params.isolatedPeerHeaders) {
    const peer = await params.invoke(
      makeProxyPost(params.url, params.origin, params.isolatedPeerHeaders),
    );
    expect(peer.status).toBe(200);
    expect(peer.headers.get('x-content-type-options')).toBe('nosniff');
  }
}

describe('api/claude-proxy.ts (Vercel Edge Function entry point)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T01:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('declares the edge runtime', () => {
    expect(config).toEqual({ runtime: 'edge' });
  });

  it('delegates to the shared relay core with nosniff on local errors', async () => {
    const req = new Request(VERCEL_URL, { method: 'GET' });
    const res = await handler(req);
    expect(res.status).toBe(405);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('pins Vercel rate limiting to first-hop X-Forwarded-For and isolates distinct clients', async () => {
    await assertPinnedRateLimitAndHeaders({
      url: VERCEL_URL,
      origin: VERCEL_ORIGIN,
      invoke: (req) => handler(req),
      headersForAttempt: (i) => ({
        'x-forwarded-for': `203.0.113.241, 10.0.0.${i + 1}`,
        'cf-connecting-ip': `198.51.100.${(i % 200) + 1}`,
      }),
      isolatedPeerHeaders: {
        'x-forwarded-for': '203.0.113.242, 10.0.0.1',
        'cf-connecting-ip': '198.51.100.1',
      },
    });
  });
});

describe('functions/api/claude-proxy.ts (Cloudflare Pages Function entry point)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T02:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('delegates to the shared relay core with nosniff on local errors', async () => {
    const req = new Request(PAGES_URL, { method: 'GET' });
    const res = await onRequest({ request: req });
    expect(res.status).toBe(405);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it.each([
    {
      label:
        'pins Cloudflare Pages rate limiting to CF-Connecting-IP, ignores spoofed X-Forwarded-For, and isolates peers',
      headersForAttempt: (i: number) => ({
        'cf-connecting-ip': '198.51.100.242',
        'x-forwarded-for': `203.0.113.${(i % 200) + 1}`,
      }),
      isolatedPeerHeaders: {
        'cf-connecting-ip': '198.51.100.243',
        'x-forwarded-for': '203.0.113.1',
      },
    },
    {
      label:
        'maps missing and whitespace-only CF-Connecting-IP to the shared unknown bucket on Cloudflare Pages',
      headersForAttempt: (i: number) =>
        i % 2 === 0
          ? { 'x-forwarded-for': `192.0.2.${(i % 200) + 1}` }
          : { 'cf-connecting-ip': '   ', 'x-forwarded-for': `192.0.2.${(i % 200) + 1}` },
    },
  ])('$label', async ({ headersForAttempt, isolatedPeerHeaders }) => {
    await assertPinnedRateLimitAndHeaders({
      url: PAGES_URL,
      origin: PAGES_ORIGIN,
      invoke: (req) => onRequest({ request: req }),
      headersForAttempt,
      ...(isolatedPeerHeaders ? { isolatedPeerHeaders } : {}),
    });
  });
});
