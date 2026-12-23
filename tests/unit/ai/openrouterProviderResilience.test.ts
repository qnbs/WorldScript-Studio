/**
 * Rate-limit pause across reloads, request contents, retry delays, stream parsing and error reporting of
 * services/ai/providers/openrouterProvider.ts. Added for #764: mutation testing showed these were executed but not checked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AIRequestOptions, AIStreamCallbacks } from '../../../services/aiProviderService';

type Provider = typeof import('../../../services/ai/providers/openrouterProvider');

const STORAGE_KEY = 'worldscript-or-cb-state';
const START = new Date('2026-12-23T12:00:00Z').getTime();
const PAUSE_MS = 5 * 60 * 1000;

const baseOpts: AIRequestOptions = {
  model: 'deepseek/deepseek-r1:free' as AIRequestOptions['model'],
  provider: 'openrouter',
};

const fetchMock = vi.fn<typeof fetch>();
let delays: number[] = [];
let provider: Provider;

// A fresh module instance is what a page reload gives the app: memory is empty, localStorage is kept.
async function reload(): Promise<void> {
  vi.resetModules();
  provider = await import('../../../services/ai/providers/openrouterProvider');
  provider.__setTestDelayProvider(async (ms) => {
    delays.push(ms);
  });
}

const rateLimited = (retryAfter?: string) =>
  new Response('{}', {
    status: 429,
    headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter },
  });
const serverError = () => new Response('{"error":{"message":"Upstream broke"}}', { status: 500 });
const event = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n`;
const streamOf = (...parts: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    }),
  );
const completion = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }));

function answerWith(...responses: Array<() => Response>): void {
  fetchMock.mockReset();
  for (const response of responses) fetchMock.mockImplementationOnce(async () => response());
}

const generate = (opts: Partial<AIRequestOptions> = {}) =>
  provider.generateOpenRouterText('Write a line', { ...baseOpts, ...opts }, 'test-key');
const stream = (callbacks: Partial<AIStreamCallbacks> = {}, opts: Partial<AIRequestOptions> = {}) =>
  provider.streamOpenRouter(
    'Write a line',
    { ...baseOpts, ...opts },
    { onChunk: () => {}, ...callbacks },
    'test-key',
  );

async function openCircuit(): Promise<void> {
  answerWith(rateLimited, rateLimited, rateLimited, rateLimited);
  await expect(generate()).rejects.toThrow('OPENROUTER_RATE_LIMITED');
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  window.localStorage.removeItem(STORAGE_KEY);
  delays = [];
  await reload();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.localStorage.removeItem(STORAGE_KEY);
});

describe('rate-limit pause', () => {
  it('starts with the fourth 429 in a row and stores only its end', async () => {
    answerWith(rateLimited, rateLimited, rateLimited, () => completion('ok'));
    await generate();
    expect(provider.isCircuitOpen()).toBe(false);

    await openCircuit();
    expect(provider.isCircuitOpen()).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '')).toEqual({
      circuitOpenUntil: START + PAUSE_MS,
    });
  });

  it.each([
    ['generation', () => generate(), () => completion('ok')],
    ['streaming', () => stream(), () => streamOf(event('ok'))],
  ])('counts from zero again after a successful %s', async (_name, call, success) => {
    for (let round = 0; round < 2; round++) {
      answerWith(rateLimited, rateLimited, rateLimited, success);
      await call();
    }
    expect(provider.isCircuitOpen()).toBe(false);
  });

  it('survives a reload and sends nothing until it ends', async () => {
    await openCircuit();
    await reload();
    fetchMock.mockReset();

    vi.setSystemTime(START + PAUSE_MS - 1);
    expect(provider.isCircuitOpen()).toBe(true);
    await expect(generate()).rejects.toThrow('OPENROUTER_CIRCUIT_OPEN');
    await expect(stream()).rejects.toThrow('OPENROUTER_CIRCUIT_OPEN');
    expect(fetchMock).not.toHaveBeenCalled();

    vi.setSystemTime(START + PAUSE_MS);
    expect(provider.isCircuitOpen()).toBe(false);
    answerWith(() => completion('back again'));
    await expect(generate()).resolves.toBe('back again');
  });

  it('needs four new 429s after it has ended', async () => {
    await openCircuit();
    vi.setSystemTime(START + PAUSE_MS);
    expect(provider.isCircuitOpen()).toBe(false);
    answerWith(rateLimited, () => completion('ok'));
    await generate();
    expect(provider.isCircuitOpen()).toBe(false);
  });

  it('stays lifted after a manual reset and a reload', async () => {
    await openCircuit();
    provider.resetOpenRouterCircuit();
    expect(provider.isCircuitOpen()).toBe(false);
    await reload();
    expect(provider.isCircuitOpen()).toBe(false);
  });

  it('does not carry the count of earlier 429s over a reload', async () => {
    const threeThenError = async () => {
      answerWith(rateLimited, rateLimited, rateLimited, serverError);
      await expect(generate()).rejects.toThrow('Upstream broke');
    };
    const oneMore = async () => {
      answerWith(rateLimited, () => completion('ok'));
      await generate();
      return provider.isCircuitOpen();
    };

    await threeThenError();
    expect(await oneMore()).toBe(true);

    provider.resetOpenRouterCircuit();
    await threeThenError();
    await reload();
    expect(await oneMore()).toBe(false);
  });

  it.each([
    ['broken JSON', '{"circuitOpenUntil":'],
    ['a deadline that is not a number', `{"circuitOpenUntil":"${START + PAUSE_MS}"}`],
    ['no deadline', '{}'],
  ])('ignores a stored state with %s', async (_name, stored) => {
    window.localStorage.setItem(STORAGE_KEY, stored);
    await reload();
    expect(provider.isCircuitOpen()).toBe(false);
    answerWith(() => completion('works'));
    await expect(generate()).resolves.toBe('works');
  });

  it('still pauses when the browser refuses to store it', async () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await openCircuit();
    expect(setItem).toHaveBeenCalled();
    expect(provider.isCircuitOpen()).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('request', () => {
  it.each([
    ['generation', false, generate, () => completion('ok')],
    ['streaming', true, (o: Partial<AIRequestOptions>) => stream({}, o), () => streamOf()],
  ])('sends key, model, prompt and defaults for %s', async (_name, streaming, call, answer) => {
    const { signal } = new AbortController();
    answerWith(answer);
    await call({ signal });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init?.method).toBe('POST');
    expect(init?.signal).toBe(signal);
    expect(init?.headers).toEqual({
      Authorization: 'Bearer test-key',
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/qnbs/WorldScript-Studio',
      'X-Title': 'WorldScript Studio',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      model: baseOpts.model,
      messages: [{ role: 'user', content: 'Write a line' }],
      temperature: 0.7,
      max_tokens: 2048,
      stream: streaming,
    });
  });

  it('puts a system prompt first, keeps a temperature of 0 and leaves out a blank system prompt', async () => {
    answerWith(
      () => completion('ok'),
      () => completion('ok'),
    );
    await generate({ systemPrompt: 'Be brief', temperature: 0, maxTokens: 64 });
    await generate({ systemPrompt: '   ' });

    const [first, second] = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(first).toMatchObject({
      messages: [
        { role: 'system', content: 'Be brief' },
        { role: 'user', content: 'Write a line' },
      ],
      temperature: 0,
      max_tokens: 64,
    });
    expect(second.messages).toEqual([{ role: 'user', content: 'Write a line' }]);
  });
});

describe('waiting between retries', () => {
  it.each([
    ['doubles without a header', undefined, [1000, 2000, 4000]],
    ['follows the header', '2', [2000, 2000, 2000]],
    ['caps the header at 30 seconds', '120', [30_000, 30_000, 30_000]],
    ['ignores a header that is not a number', 'soon', [1000, 2000, 4000]],
    ['ignores a header of zero', '0', [1000, 2000, 4000]],
  ])('%s', async (_name, header, expected) => {
    for (const call of [() => generate(), () => stream()]) {
      provider.resetOpenRouterCircuit();
      delays = [];
      const limited = () => rateLimited(header);
      answerWith(limited, limited, limited, limited);
      await expect(call()).rejects.toThrow('OPENROUTER_RATE_LIMITED');
      expect(delays).toEqual(expected);
    }
  });
});

describe('request rate shown in the interface', () => {
  it('counts every attempt of the last 60 seconds', async () => {
    answerWith(rateLimited, () => completion('ok'));
    await generate();
    vi.setSystemTime(START + 30_000);
    answerWith(() => streamOf(event('ok')));
    await stream();
    expect(provider.getApproxRpm()).toBe(3);

    vi.setSystemTime(START + 60_001);
    expect(provider.getApproxRpm()).toBe(1);
    vi.setSystemTime(START + 90_001);
    expect(provider.getApproxRpm()).toBe(0);
  });
});

describe('stream', () => {
  it('joins an event that arrives in pieces, also inside a character', async () => {
    const bytes = new TextEncoder().encode(event('Käfer'));
    const cut = bytes.indexOf(0xc3) + 1;
    answerWith(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(bytes.slice(0, cut));
              controller.enqueue(bytes.slice(cut));
              controller.close();
            },
          }),
        ),
    );
    const onChunk = vi.fn();
    const onDone = vi.fn();
    await stream({ onChunk, onDone });
    expect(onChunk.mock.calls).toEqual([['Käfer']]);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('passes on text only, not comments, empty parts or the end marker', async () => {
    answerWith(() =>
      streamOf(
        ': OPENROUTER PROCESSING\n\n',
        event(''),
        'data: {}\n',
        `${event('one')}\n${event('two')}`,
        'data: [DONE]\n',
      ),
    );
    const onChunk = vi.fn();
    await stream({ onChunk });
    expect(onChunk.mock.calls).toEqual([['one'], ['two']]);
  });

  it('stops reading and reports no completion when it is cancelled midway', async () => {
    const controller = new AbortController();
    answerWith(() => streamOf(event('one'), event('two')));
    const onDone = vi.fn();
    const onChunk = vi.fn(() => controller.abort());
    await expect(stream({ onChunk, onDone }, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(onChunk).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it.each([
    ['an error', new Error('connection lost'), 'connection lost'],
    ['another value', 'socket closed', 'socket closed'],
  ])('reports %s while reading', async (_name, reason, message) => {
    answerWith(
      () => new Response(new ReadableStream({ start: (controller) => controller.error(reason) })),
    );
    const onDone = vi.fn();
    const failure = await stream({ onDone }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe(message);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('reports an answer without a body', async () => {
    answerWith(() => new Response(null));
    await expect(stream()).rejects.toThrow('OpenRouter: No response body');
  });
});

describe('error answers', () => {
  it.each([
    ['generation', () => generate()],
    ['streaming', () => stream()],
  ])('names status and reason for %s and does not retry', async (_name, call) => {
    answerWith(serverError);
    await expect(call()).rejects.toThrow('OpenRouter API Error 500: Upstream broke');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    for (const body of ['<html>', '{}']) {
      answerWith(() => new Response(body, { status: 503, statusText: 'Service Unavailable' }));
      await expect(call()).rejects.toThrow('OpenRouter API Error 503: Service Unavailable');
    }
  });

  it('attaches the status to a streaming error', async () => {
    answerWith(() => new Response('{}', { status: 401 }));
    await expect(stream()).rejects.toMatchObject({ status: 401 });
  });

  it.each(['{}', '{"choices":[]}', '{"choices":[{}]}', '{"choices":[{"message":{}}]}'])(
    'treats %s as an empty response',
    async (body) => {
      answerWith(() => new Response(body));
      await expect(generate()).rejects.toThrow('OpenRouter: Empty response from model');
    },
  );
});
