import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { config } from '../../../api/claude-proxy';
import { onRequest } from '../../../functions/api/claude-proxy';

const VALID_API_KEY = 'sk-ant-api03-'.padEnd(30, 'y');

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
}): Promise<void> {
  stubOkUpstreamFetch();
  let lastRes: Response | undefined;
  for (let i = 0; i < 21; i++) {
    const req = makeProxyPost(params.url, params.origin, params.headersForAttempt(i));
    lastRes = await params.invoke(req);
    if (i === 0) {
      expect(lastRes.status).toBe(200);
      expect(lastRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(lastRes.headers.get('cache-control')).toBe('no-store');
    }
  }
  expect(lastRes?.status).toBe(429);
  expect(lastRes?.headers.get('x-content-type-options')).toBe('nosniff');
}

describe('api/claude-proxy.ts (Vercel Edge Function entry point)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('declares the edge runtime', () => {
    expect(config).toEqual({ runtime: 'edge' });
  });

  it('delegates to the shared relay core with nosniff on local errors', async () => {
    const req = new Request('https://worldscript-studio.vercel.app/api/claude-proxy', {
      method: 'GET',
    });
    const res = await handler(req);
    expect(res.status).toBe(405);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('pins Vercel rate limiting to X-Forwarded-For and adds nosniff to relayed responses', async () => {
    await assertPinnedRateLimitAndHeaders({
      url: 'https://worldscript-studio.vercel.app/api/claude-proxy',
      origin: 'https://worldscript-studio.vercel.app',
      invoke: (req) => handler(req),
      headersForAttempt: (i) => ({
        'x-forwarded-for': '203.0.113.241, 10.0.0.5',
        'cf-connecting-ip': `198.51.100.${(i % 200) + 1}`,
      }),
    });
  });
});

describe('functions/api/claude-proxy.ts (Cloudflare Pages Function entry point)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('delegates to the shared relay core with nosniff on local errors', async () => {
    const req = new Request('https://worldscript-studio.pages.dev/api/claude-proxy', {
      method: 'GET',
    });
    const res = await onRequest({ request: req });
    expect(res.status).toBe(405);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('pins Cloudflare Pages rate limiting to CF-Connecting-IP and ignores spoofed X-Forwarded-For', async () => {
    await assertPinnedRateLimitAndHeaders({
      url: 'https://worldscript-studio.pages.dev/api/claude-proxy',
      origin: 'https://worldscript-studio.pages.dev',
      invoke: (req) => onRequest({ request: req }),
      headersForAttempt: (i) => ({
        'cf-connecting-ip': '198.51.100.242',
        'x-forwarded-for': `203.0.113.${(i % 200) + 1}`,
      }),
    });
  });

  it('falls back to unknown when CF-Connecting-IP is missing on Cloudflare Pages', async () => {
    await assertPinnedRateLimitAndHeaders({
      url: 'https://worldscript-studio.pages.dev/api/claude-proxy',
      origin: 'https://worldscript-studio.pages.dev',
      invoke: (req) => onRequest({ request: req }),
      headersForAttempt: (i) => ({
        'x-forwarded-for': `192.0.2.${(i % 200) + 1}`,
      }),
    });
  });
});
