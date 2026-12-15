// Bulk translator (#1377) core: planning, validation, normalisation, retries and budget, with a fake provider.
import { describe, expect, it, vi } from 'vitest';
import {
  batchTexts,
  type CheckpointEntry,
  createBudget,
  normalizeResult,
  planModule,
  rejectionReason,
  sourceFingerprint,
  TranslationError,
  type Translator,
  translateWithRetry,
  valueFingerprint,
} from '../../../scripts/i18n-translate-core.mjs';
import { EN, fakeTranslator, noSleep, run } from './bulkTranslate.fixtures';

describe('result validation', () => {
  it('rejects empty results, changed placeholders and leftover protection markup', () => {
    expect(rejectionReason('Hello {{name}}', 'Xin chào {{name}}')).toBeNull();
    expect(rejectionReason('Tap <span>here</span>', 'Nhấn <span>vào đây</span>')).toBeNull();
    expect(rejectionReason('Tap <span>here</span>', 'Nhấn <span translate="no">x</span>')).toBe(
      'leftover protection markup',
    );
    expect(rejectionReason('Hello {{name}}', '  ')).toBe('empty translation');
    expect(rejectionReason('Hello {{name}}', 'Xin chào {{tên}}')).toMatch(/placeholders changed/);
    expect(rejectionReason('Hello {{name}}', 'Xin chào')).toMatch(/placeholders changed/);
    expect(rejectionReason('{{a}} {{a}}', '{{a}}')).toMatch(/placeholders changed/);
    expect(rejectionReason('Hello {{name}}', 'Chào {{name}} {{123}}')).toMatch(
      /placeholders changed/,
    );
    expect(rejectionReason('Hello {{name}}', 'Chào {{ name }}')).toMatch(/placeholders changed/);
    expect(rejectionReason('Hello {{name}}', 'Xin chào <span translate="no">{{name}}</span>')).toBe(
      'leftover protection markup',
    );
  });
});

describe('result normalisation', () => {
  it('restores the typographic ellipsis and drops a full stop the label never had', () => {
    expect(normalizeResult('Export Project…', 'Xuất dự án...')).toBe('Xuất dự án…');
    expect(normalizeResult('Help', 'Trợ giúp.')).toBe('Trợ giúp');
    expect(normalizeResult('Done.', 'Xong.')).toBe('Xong.');
    expect(normalizeResult('Loading', 'Đang tải...')).toBe('Đang tải...');
    expect(normalizeResult('Wait...', 'Chờ...')).toBe('Chờ...');
  });
});

describe('translateModule', () => {
  it('translates every key, keeps English key order and records fingerprints', async () => {
    const { translator } = fakeTranslator();
    const { report, last } = await run({ translator });
    expect(report.translated).toBe(5);
    expect(report.failed).toEqual([]);
    expect(Object.keys(last?.values ?? {})).toEqual(Object.keys(EN));
    expect(last?.entries['greeting']).toEqual({
      source: sourceFingerprint(EN.greeting),
      origin: 'mt',
      value: valueFingerprint('vi:Hello {{name}}'),
      prev: valueFingerprint(undefined),
    });
  });

  it('keeps the key order of an existing locale file and appends new keys in English order', async () => {
    const { translator } = fakeTranslator();
    const existing = {
      save: 'Lưu',
      brand: 'WorldScript Studio',
      title: 'Settings',
      retired: 'gone',
    };
    const { last } = await run({ translator, existing });
    expect(Object.keys(last?.values ?? {})).toEqual([
      'save',
      'brand',
      'title',
      'greeting',
      'count',
    ]);
  });

  it('never records a failed batch as done, keeps the old value and retries it next run', async () => {
    const network = new TranslationError('transient', 'socket hang up');
    const { translator } = fakeTranslator(() => network);
    const first = await run({ translator, existing: { title: 'Settings' } });
    expect(first.report.failed).toHaveLength(5);
    expect(first.last?.entries).toEqual({});
    expect(first.last?.values['title']).toBe('Settings');
    const retry = fakeTranslator();
    const second = await run({ translator: retry.translator, existing: first.last?.values ?? {} });
    expect(second.report.translated).toBe(5);
  });

  it('rejects malformed results per key and accepts the rest of the batch', async () => {
    const { translator } = fakeTranslator((text) =>
      text === EN.greeting ? 'Xin chào' : undefined,
    );
    const { report, last } = await run({ translator });
    expect(report.failed).toEqual([
      { key: 'greeting', reason: expect.stringMatching(/placeholders changed/) },
    ]);
    expect(last?.entries['greeting']).toBeUndefined();
    expect(last?.values['greeting']).toBeUndefined();
    expect(report.translated).toBe(4);
  });

  it('treats a wrong result count as a failed batch', async () => {
    const translator: Translator = { translateBatch: async () => ['only one'] };
    const { report } = await run({ translator });
    expect(report.failed).toHaveLength(5);
    expect(report.failed[0]?.reason).toMatch(/^malformed/);
  });

  it('retranslates machine output whose English source changed, but keeps fresh entries', async () => {
    const entries: Record<string, CheckpointEntry> = {
      title: { source: sourceFingerprint('Old settings'), origin: 'mt' },
      save: { source: sourceFingerprint('Save'), origin: 'mt' },
    };
    const { translator, calls } = fakeTranslator();
    const { report } = await run({
      translator,
      existing: { title: 'Cài đặt cũ', save: 'Lưu' },
      checkpoint: { entries, legacy: new Set() },
      en: { title: 'Settings', save: 'Save' },
    });
    expect(calls.flat()).toEqual(['Settings']);
    expect(report.kept).toBe(1);
  });

  it('never overwrites curated values and reports them stale when English changes', async () => {
    const { translator, calls } = fakeTranslator();
    const first = await run({ translator, en: { save: 'Save' }, existing: { save: 'Lưu' } });
    expect(calls).toEqual([]);
    expect(first.last?.entries['save']?.origin).toBe('curated');
    const second = await run({
      translator,
      en: { save: 'Save all' },
      existing: { save: 'Lưu' },
      checkpoint: { entries: first.last?.entries ?? {}, legacy: new Set() },
    });
    expect(calls).toEqual([]);
    expect(second.report.stale).toEqual(['save']);
    expect(second.last?.values['save']).toBe('Lưu');
  });

  it('keeps an accepted identical translation (brand term) instead of resending it', async () => {
    const { translator, calls } = fakeTranslator((text) =>
      text === EN.brand ? EN.brand : undefined,
    );
    const first = await run({ translator });
    const before = calls.length;
    await run({
      translator,
      existing: first.last?.values ?? {},
      checkpoint: { entries: first.last?.entries ?? {}, legacy: new Set() },
    });
    expect(calls.length).toBe(before);
  });

  it('uses glossary and translation memory before the provider and sends duplicates once', async () => {
    const { translator, calls } = fakeTranslator();
    const memory = new Map([['Save', 'Lưu']]);
    const en = { a: 'Settings', b: 'Settings', c: 'Save', d: 'Manuscript' };
    const { report } = await run({ translator, en, memory, glossary: { Manuscript: 'Bản thảo' } });
    expect(calls).toEqual([['Settings']]);
    expect(report).toMatchObject({ translated: 2, glossary: 1, memory: 1 });
  });

  it('stops before overspending the character budget and leaves the rest untouched', async () => {
    const { translator, calls } = fakeTranslator();
    const { report, last } = await run({
      translator,
      budget: createBudget(12),
      batch: { maxItems: 1 },
    });
    expect(report.stopped).toBe('budget');
    expect(calls).toEqual([['Settings']]);
    expect(report.notAttempted).toBe(4);
    expect(Object.keys(last?.entries ?? {})).toEqual(['title']);
  });

  it('fails closed on quota exhaustion after persisting accepted work', async () => {
    let n = 0;
    const translator: Translator = {
      async translateBatch(texts) {
        n++;
        if (n > 1) throw new TranslationError('quota', 'quota exceeded');
        return texts.map((t) => `vi:${t}`);
      },
    };
    const { report, saved } = await run({ translator, batch: { maxItems: 2 } });
    expect(report.stopped).toBe('quota');
    expect(n).toBe(2);
    expect(Object.keys(saved.at(-1)?.entries ?? {})).toEqual(['title', 'greeting']);
    expect(report.notAttempted).toBe(1);
  });

  it('dry run sends nothing and estimates the characters to send', async () => {
    const { report } = await run({ translator: null, dryRun: true });
    const expected = Object.values(EN).reduce((sum, text) => sum + text.length, 0);
    expect(report.pendingChars).toBe(expected);
  });
});

describe('translateModule review fixes', () => {
  it('keeps the stale record of a failed retranslation so the next run retries it', async () => {
    const stale = { source: sourceFingerprint('Old settings'), origin: 'mt' as const };
    const { translator } = fakeTranslator(() => new TranslationError('transient', 'down'));
    const { last } = await run({
      translator,
      en: { title: 'Settings' },
      existing: { title: 'Cài đặt cũ' },
      checkpoint: { entries: { title: stale }, legacy: new Set() },
    });
    expect(last?.entries['title']).toEqual(stale);
    const next = planModule({
      en: { title: 'Settings' },
      existing: last?.values ?? {},
      checkpoint: { entries: last?.entries ?? {}, legacy: new Set() },
    });
    expect(next.translate).toEqual(['title']);
  });

  it('charges every attempt, retries included, and stops when a retry would overspend', async () => {
    let n = 0;
    const flaky: Translator = {
      async translateBatch(texts) {
        n++;
        if (n < 3) throw new TranslationError('transient', '503');
        return texts.map((t) => `vi:${t}`);
      },
    };
    const budget = createBudget(100);
    const ok = await run({ translator: flaky, en: { save: 'Save' }, budget });
    expect(ok.report.chars).toBe(12);
    expect(budget.used).toBe(12);
    n = 0;
    const tight = await run({ translator: flaky, en: { save: 'Save' }, budget: createBudget(8) });
    expect(tight.report.stopped).toBe('budget');
    expect(tight.report.chars).toBe(8);
  });
});

describe('interrupted writes and human edits', () => {
  const mtRecord = (source: string, value: string, prev: string) => ({
    source: sourceFingerprint(source),
    origin: 'mt' as const,
    value: valueFingerprint(value),
    prev: valueFingerprint(prev),
  });

  it('retries a key whose locale write never happened (old value still on disk)', () => {
    const plan = planModule({
      en: { title: 'Settings' },
      existing: { title: 'Thiết lập' },
      checkpoint: {
        entries: { title: mtRecord('Settings', 'Cài đặt', 'Thiết lập') },
        legacy: new Set(),
      },
    });
    expect(plan.translate).toEqual(['title']);
  });

  it('adopts a hand-edited machine value as curated and never overwrites it', async () => {
    const entries = { title: mtRecord('Settings', 'Cài đặt', '') };
    const { translator, calls } = fakeTranslator();
    const first = await run({
      translator,
      en: { title: 'Settings' },
      existing: { title: 'Thiết lập' },
      checkpoint: { entries, legacy: new Set() },
    });
    expect(first.report.adopted).toBe(1);
    expect(first.last?.entries['title']).toEqual({
      source: sourceFingerprint('Settings'),
      origin: 'curated',
    });
    const second = await run({
      translator,
      en: { title: 'All settings' },
      existing: { title: 'Thiết lập' },
      checkpoint: { entries: first.last?.entries ?? {}, legacy: new Set() },
    });
    expect(calls).toEqual([]);
    expect(second.report.stale).toEqual(['title']);
    expect(second.last?.values['title']).toBe('Thiết lập');
  });

  it('reports a hand edit made before the English changed as stale, not retranslated', () => {
    const plan = planModule({
      en: { title: 'All settings' },
      existing: { title: 'Thiết lập' },
      checkpoint: { entries: { title: mtRecord('Settings', 'Cài đặt', '') }, legacy: new Set() },
    });
    expect(plan).toEqual({ translate: [], keep: [], stale: ['title'], adopted: ['title'] });
  });
});

describe('human edits, curated values and long waits', () => {
  it('treats a value restored after a committed write as a human edit, not a crash', () => {
    const committed = {
      source: sourceFingerprint('Settings'),
      origin: 'mt' as const,
      value: valueFingerprint('Cài đặt'),
    };
    const plan = planModule({
      en: { title: 'Settings' },
      existing: { title: 'Thiết lập' },
      checkpoint: { entries: { title: committed }, legacy: new Set() },
    });
    expect(plan).toEqual({ translate: [], keep: ['title'], stale: [], adopted: ['title'] });
  });

  it('keeps a curated value even when the new English equals it', () => {
    const curated = { source: sourceFingerprint('Confirm'), origin: 'curated' as const };
    const plan = planModule({
      en: { ok: 'OK' },
      existing: { ok: 'OK' },
      checkpoint: { entries: { ok: curated }, legacy: new Set() },
    });
    expect(plan.stale).toEqual(['ok']);
  });

  it('stops instead of sleeping through a very long Retry-After', async () => {
    const sleep = vi.fn(async () => {});
    const throttled: Translator = {
      translateBatch: async () =>
        Promise.reject(new TranslationError('rate-limit', '429', { retryAfterMs: 3_000_000_000 })),
    };
    await expect(translateWithRetry(throttled, ['a'], 'vi', { sleep })).rejects.toMatchObject({
      kind: 'throttled',
    });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('stops the run when usage cannot be recorded and sends nothing', async () => {
    const { translator, calls } = fakeTranslator();
    const budget = createBudget(100, () => {
      throw new Error('disk full');
    });
    const { report } = await run({ translator, en: { save: 'Save' }, budget });
    expect(calls).toEqual([]);
    expect(report.stopped).toBe('budget');
    expect(report.chars).toBe(0);
    expect(budget.used).toBe(0);
  });
});

describe('retry cap, request size, pacing and translator guard', () => {
  it('stops on an over-cap provider wait even on the last attempt', async () => {
    const sleep = vi.fn(async () => {});
    const throttled: Translator = {
      translateBatch: async () =>
        Promise.reject(new TranslationError('rate-limit', '429', { retryAfterMs: 3_600_000 })),
    };
    await expect(
      translateWithRetry(throttled, ['a'], 'vi', { retries: 0, sleep }),
    ).rejects.toMatchObject({ kind: 'throttled' });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('packs batches by the measured (protected) size and fails an oversized string before charging', async () => {
    const items = [{ text: 'aaaa' }, { text: 'bbbb' }, { text: 'cccc' }];
    expect(batchTexts(items, { maxItems: 10, maxChars: 10 }).length).toBe(2);
    expect(batchTexts(items, { maxItems: 10, maxChars: 10 }, (t) => t.length * 2).length).toBe(3);
    const { translator, calls } = fakeTranslator();
    const budget = createBudget(10_000);
    const { report } = await run({
      translator,
      en: { long: 'x'.repeat(40), short: 'Save' },
      budget,
      batch: { maxItems: 50, maxChars: 20 },
    });
    expect(calls).toEqual([['Save']]);
    expect(report.failed).toEqual([{ key: 'long', reason: 'request: longer than 20 characters' }]);
    expect(budget.used).toBe(4);
  });

  it('paces before charging, so the charge is taken right before dispatch', async () => {
    const order: string[] = [];
    const { translator } = fakeTranslator();
    await run({
      translator,
      en: { save: 'Save' },
      budget: createBudget(100, () => order.push('charge')),
      pace: async () => {
        order.push('pace');
      },
    });
    expect(order).toEqual(['pace', 'charge']);
  });

  it('refuses a locale file with non-string values instead of replacing them', async () => {
    const { translator, calls } = fakeTranslator();
    const outcome = run({
      translator,
      en: { save: 'Save' },
      existing: { save: { reviewed: 'Lưu' } },
    });
    await expect(outcome).rejects.toThrow(/locale file has non-string value\(s\) for save/);
    expect(calls).toEqual([]);
    await expect(run({ translator: null, dryRun: true, en: { save: ['Save'] } })).rejects.toThrow(
      /English module has non-string/,
    );
  });

  it.each([
    ['an array root', [], /English module is not a JSON object/],
    ['a number root', 42, /English module is not a JSON object/],
    ['an empty module', {}, /English module has no keys/],
  ])(
    'refuses an English module with %s before anything is written',
    async (_label, en, message) => {
      const persist = vi.fn();
      await expect(
        run({
          translator: null,
          dryRun: true,
          en: en as Record<string, unknown>,
          existing: { save: 'Lưu' },
          persist,
        }),
      ).rejects.toThrow(message);
      expect(persist).not.toHaveBeenCalled();
    },
  );

  it('stops the whole run on a misconfigured endpoint (redirect)', async () => {
    const calls: string[][] = [];
    const translator: Translator = {
      translateBatch: async (texts) => {
        calls.push(texts);
        throw new TranslationError('endpoint', 'HTTP 302: redirect refused');
      },
    };
    const { report } = await run({ translator, batch: { maxItems: 1, maxChars: 5000 } });
    expect(report.stopped).toBe('endpoint');
    expect(calls).toHaveLength(1);
  });

  it('treats keys and sources named like Object.prototype members as plain data', async () => {
    const en = { toString: 'Convert to text', constructor: 'Builder', save: 'Save' };
    const existing = { toString: 'Chuyển thành văn bản' };
    expect(planModule({ en, existing, checkpoint: { entries: {}, legacy: new Set() } })).toEqual({
      translate: ['constructor', 'save'],
      keep: ['toString'],
      stale: [],
      adopted: [],
    });
    const { translator, calls } = fakeTranslator();
    const { report, last } = await run({
      translator,
      en,
      existing,
      glossary: { Builder: 'Trình dựng' },
    });
    expect(calls.flat()).toEqual(['Save']);
    expect(report.kept).toBe(1);
    expect(report.glossary).toBe(1);
    expect(last?.values).toEqual({
      toString: 'Chuyển thành văn bản',
      constructor: 'Trình dựng',
      save: 'vi:Save',
    });
  });

  it('keeps a __proto__ key from parsed JSON as data', async () => {
    const en = JSON.parse('{"__proto__":"Save","b":"Beta"}') as Record<string, string>;
    const existing = JSON.parse('{"__proto__":"Lưu"}') as Record<string, string>;
    const { translator } = fakeTranslator();
    const { last } = await run({ translator, en, existing });
    expect(last && Object.hasOwn(last.values, '__proto__')).toBe(true);
    expect(JSON.stringify(last?.values)).toBe('{"__proto__":"Lưu","b":"vi:Beta"}');
    expect(last && Object.hasOwn(last.entries, '__proto__')).toBe(true);
  });

  it('checks each protection marker on its own', () => {
    expect(rejectionReason('Tap <span>here</span>', 'Nhấn <span translate="no">x')).toBe(
      'leftover protection markup',
    );
  });

  it('refuses to send without a translator', async () => {
    await expect(run({ translator: null, en: { save: 'Save' } })).rejects.toThrow(
      /translator is required/,
    );
  });
});

describe('translateWithRetry', () => {
  it('retries rate limits with Retry-After, then succeeds', async () => {
    const sleep = vi.fn(async () => {});
    let n = 0;
    const translator: Translator = {
      async translateBatch(texts) {
        n++;
        if (n === 1) throw new TranslationError('rate-limit', '429', { retryAfterMs: 7000 });
        return texts;
      },
    };
    await expect(translateWithRetry(translator, ['a'], 'vi', { sleep })).resolves.toEqual(['a']);
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it('does not retry auth or quota errors and gives up after the retry bound', async () => {
    const auth = {
      translateBatch: vi.fn(async () => Promise.reject(new TranslationError('auth', '401'))),
    };
    await expect(translateWithRetry(auth, ['a'], 'vi', noSleep)).rejects.toThrow('401');
    expect(auth.translateBatch).toHaveBeenCalledTimes(1);
    const flaky = {
      translateBatch: vi.fn(async () => Promise.reject(new TranslationError('transient', '503'))),
    };
    await expect(translateWithRetry(flaky, ['a'], 'vi', noSleep)).rejects.toThrow('503');
    expect(flaky.translateBatch).toHaveBeenCalledTimes(3);
  });
});
