// QNBS-v3: one platform-agnostic relay core keeps Claude abuse controls and tests identical.
import { z } from 'zod';
import { ANTHROPIC_MODEL_IDS } from '../../services/ai/cloudModelCatalog';

const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';

// QNBS-v3: proxy allowlist mirrors the catalog as a defense-in-depth boundary.
export const ALLOWED_MODELS = ANTHROPIC_MODEL_IDS;

export type ClientIpSource = 'x-forwarded-for' | 'cf-connecting-ip';

export interface ClaudeProxyOptions {
  fetchImpl?: typeof fetch;
  clientIpSource?: ClientIpSource;
}

// QNBS-v3: cap message arrays while leaving room for a future multi-turn use case.
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 100_000;
const MAX_BODY_BYTES = 262_144; // 256 KiB
const MAX_TOKENS_CEILING = 8192;
const OUTBOUND_TIMEOUT_MS = 20_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
// QNBS-v3: bounds tracked keys so spoofed-header bursts cannot turn the limiter into a memory DoS.
const RATE_LIMIT_MAX_TRACKED_CLIENTS = 5000;

const claudeProxyRequestSchema = z.object({
  apiKey: z.string().min(20).max(200),
  model: z.enum(ALLOWED_MODELS),
  maxTokens: z.number().int().positive().max(MAX_TOKENS_CEILING).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(MAX_MESSAGE_CHARS),
      }),
    )
    .min(1)
    .max(MAX_MESSAGES),
});

type ValidatedClaudeRequest = z.infer<typeof claudeProxyRequestSchema>;
type BodyParseResult =
  | { ok: true; data: ValidatedClaudeRequest }
  | { ok: false; response: Response };
type StreamReadResult =
  | { ok: true; text: string }
  | { ok: false; status: 400 | 413; error: string };

// QNBS-v3: best-effort per-instance limiter; distributed enforcement belongs to platform edge WAF.
const rateLimitLog = new Map<string, number[]>();
const utf8Decoder = new TextDecoder();

function evictStaleClients(now: number, currentKey: string): void {
  for (const [id, stamps] of rateLimitLog) {
    if (id !== currentKey && stamps.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
      rateLimitLog.delete(id);
    }
  }
}

function evictOldestClients(currentKey: string): void {
  for (const id of rateLimitLog.keys()) {
    if (rateLimitLog.size <= RATE_LIMIT_MAX_TRACKED_CLIENTS) break;
    if (id !== currentKey) rateLimitLog.delete(id);
  }
}

function isRateLimited(rateLimitKey: string): boolean {
  const now = Date.now();
  const recent = (rateLimitLog.get(rateLimitKey) ?? []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );
  // QNBS-v3: cap per-client timestamps at RATE_LIMIT_MAX_REQUESTS so 429 bursts stay O(1) in memory.
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitLog.set(rateLimitKey, recent);
    return true;
  }
  recent.push(now);
  rateLimitLog.set(rateLimitKey, recent);
  // QNBS-v3: evict stale then oldest keys instead of .clear() so bursts cannot reset active callers (CWE-770).
  if (rateLimitLog.size > RATE_LIMIT_MAX_TRACKED_CLIENTS) {
    evictStaleClients(now, rateLimitKey);
    evictOldestClients(rateLimitKey);
  }
  return false;
}

function normalizeClientToken(raw: string | null): string {
  const trimmed = (raw ?? '').trim();
  return trimmed.length > 0 ? trimmed : 'unknown';
}

function resolveClientId(request: Request, clientIpSource: ClientIpSource): string {
  if (clientIpSource === 'cf-connecting-ip') {
    // QNBS-v3: Cloudflare Pages sets CF-Connecting-IP at the edge; missing values fail closed to 'unknown', never X-Forwarded-For.
    return normalizeClientToken(request.headers.get('cf-connecting-ip'));
  }
  // QNBS-v3: Vercel overwrites X-Forwarded-For by default to prevent spoofing (Trusted Proxy is Enterprise-only).
  const firstHop = (request.headers.get('x-forwarded-for') ?? '').split(',')[0] ?? null;
  return normalizeClientToken(firstHop);
}

function isSameOriginRequest(request: Request): boolean {
  const originHeader = request.headers.get('origin');
  if (!originHeader) return false;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    return parsedOrigin !== 'null' && parsedOrigin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function buildProxyHeaders(contentType: string): Record<string, string> {
  return {
    'content-type': contentType,
    // QNBS-v3: stateless relay of key-authenticated user data must never be cached or MIME-sniffed.
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildProxyHeaders('application/json'),
  });
}

function checkRequestEnvelope(request: Request, clientIpSource: ClientIpSource): Response | null {
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed' });
  }
  if (!isSameOriginRequest(request)) {
    return jsonResponse(403, { error: 'Origin not allowed' });
  }
  const clientKey = `${clientIpSource}:${resolveClientId(request, clientIpSource)}`;
  if (isRateLimited(clientKey)) {
    return jsonResponse(429, { error: 'Rate limit exceeded' });
  }
  const declaredBytes = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
    return jsonResponse(413, { error: 'Request body too large' });
  }
  return null;
}

function concatChunks(chunks: Uint8Array[], totalBytes: number): Uint8Array {
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

async function readStreamChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<StreamReadResult> {
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  // QNBS-v3: stream and cancel incrementally so spoofed-small Content-Length cannot exhaust edge memory.
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, error: 'Request body too large' };
    }
    chunks.push(value);
  }
  return { ok: true, text: utf8Decoder.decode(concatChunks(chunks, totalBytes)) };
}

async function readBoundedBody(request: Request): Promise<StreamReadResult> {
  if (!request.body) {
    return { ok: true, text: '' };
  }
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = request.body.getReader();
    return await readStreamChunks(reader);
  } catch {
    return { ok: false, status: 400, error: 'Could not read request body' };
  } finally {
    reader?.releaseLock();
  }
}

async function parseAndValidateBody(request: Request): Promise<BodyParseResult> {
  const bodyResult = await readBoundedBody(request);
  if (!bodyResult.ok) {
    return { ok: false, response: jsonResponse(bodyResult.status, { error: bodyResult.error }) };
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(bodyResult.text);
  } catch {
    return { ok: false, response: jsonResponse(400, { error: 'Invalid JSON body' }) };
  }

  const validated = claudeProxyRequestSchema.safeParse(parsedBody);
  if (!validated.success) {
    return { ok: false, response: jsonResponse(400, { error: 'Request body failed validation' }) };
  }
  return { ok: true, data: validated.data };
}

async function relayToAnthropic(
  { apiKey, model, messages, maxTokens }: ValidatedClaudeRequest,
  fetchImpl: typeof fetch,
): Promise<Response> {
  try {
    const upstreamResponse = await fetchImpl(ANTHROPIC_MESSAGES_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens ?? 2048,
        messages,
      }),
      signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS),
    });
    const upstreamText = await upstreamResponse.text();
    const contentType = upstreamResponse.headers.get('content-type')?.trim() || 'application/json';
    return new Response(upstreamText, {
      status: upstreamResponse.status,
      headers: buildProxyHeaders(contentType),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return jsonResponse(isTimeout ? 504 : 502, {
      error: isTimeout ? 'Upstream request timed out' : 'Upstream request failed',
    });
  }
}

/**
 * Relays a validated `{ apiKey, model, messages, maxTokens? }` body to the Anthropic Messages API
 * and returns Anthropic's own response (or a proxy-level error) with `no-store` and `nosniff`,
 * keeping client-side parsing identical to Track A (desktop). Never logs the API key, prompt, or
 * response — see ADR-0016 statelessness guarantee.
 */
export async function handleClaudeProxyRequest(
  request: Request,
  options: ClaudeProxyOptions = {},
): Promise<Response> {
  const clientIpSource = options.clientIpSource ?? 'x-forwarded-for';
  const fetchImpl = options.fetchImpl ?? fetch;

  const envelopeError = checkRequestEnvelope(request, clientIpSource);
  if (envelopeError) {
    return envelopeError;
  }

  const parsed = await parseAndValidateBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  return relayToAnthropic(parsed.data, fetchImpl);
}
