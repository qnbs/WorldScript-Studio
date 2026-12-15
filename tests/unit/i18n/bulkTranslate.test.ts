// Bulk translator (#1377): provider-independent core and Azure adapter, against mocked endpoints only.
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAzureTranslator,
  httpsEndpoint,
  protectText,
  restoreText,
  retryAfterMs,
} from '../../../scripts/i18n-translate-azure.mjs';
import {
  batchTexts,
  type Checkpoint,
  type CheckpointEntry,
  createBudget,
  normalizeResult,
  persistPair,
  planModule,
  readCheckpoint,
  rejectionReason,
  sourceFingerprint,
  type TranslateModuleOptions,
  TranslationError,
  type Translator,
  translateModule,
  translateWithRetry,
  valueFingerprint,
  writeJsonAtomic,
} from '../../../scripts/i18n-translate-core.mjs';

const EN = {
  title: 'Settings',
  greeting: 'Hello {{name}}',
  count: '{{count}} scenes',
  brand: 'WorldScript Studio',
  save: 'Save',
};
const EMPTY: Checkpoint = { entries: {}, legacy: new Set() };
const noSleep = { retries: 2, baseDelayMs: 0, sleep: async () => {} };

/** Fake provider: prefixes "vi:" and keeps placeholders, unless a hook overrides a text. */
function fakeTranslator(override: (text: string) => string | Error | undefined = () => undefined) {
  const calls: string[][] = [];
  const translator: Translator = {
    async translateBatch(texts) {
      calls.push(texts);
      return texts.map((text) => {
        const result = override(text);
        if (result instanceof Error) throw result;
        return result ?? `vi:${text}`;
      });
    },
  };
  return { translator, calls };
}

async function run(
  opts: Partial<Parameters<typeof translateModule>[0]> & { translator: Translator | null },
) {
  const saved: Array<{
    values: Record<string, unknown>;
    entries: Record<string, CheckpointEntry>;
  }> = [];
  const options = {
    en: EN,
    existing: {},
    checkpoint: EMPTY,
    budget: createBudget(10_000),
    memory: new Map(),
    lang: 'vi',
    retry: noSleep,
    persist: (values, entries) => {
      saved.push({ values, entries });
      return undefined;
    },
    ...opts,
  } as TranslateModuleOptions;
  const report = await translateModule(options);
  return { report, last: saved.at(-1), saved };
}

describe('result validation', () => {
  it('rejects empty results, changed placeholders and leftover protection markup', () => {
    expect(rejectionReason('Hello {{name}}', 'Xin chào {{name}}')).toBeNull();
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

describe('review wave 3', () => {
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

describe('review wave 4: state carried across batches', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  function diskRun(localePath: string, onSecondCall: () => void) {
    const paths = { localePath, checkpointPath: join(dirname(localePath), 'cp.json') };
    let baseline: Record<string, unknown> = readLocaleFile(localePath);
    let call = 0;
    const translator: Translator = {
      async translateBatch(texts) {
        call += 1;
        if (call === 2) onSecondCall();
        return texts.map((text) => `vi:${text}`);
      },
    };
    const persist = (values: Record<string, unknown>, entries: Record<string, CheckpointEntry>) => {
      const committed = persistPair(paths, values, entries, baseline);
      baseline = committed.values;
      return committed;
    };
    return { paths, translator, persist };
  }

  function readLocaleFile(path: string): Record<string, unknown> {
    return existsSync(path)
      ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>)
      : {};
  }

  function editOnDisk(path: string, edit: Record<string, string>) {
    writeFileSync(path, JSON.stringify({ ...readLocaleFile(path), ...edit }));
  }

  it('stops without writing when the file is edited during the run, and adopts the edit next run', async () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const localePath = join(dir, 'tags.json');
    const en = { a: 'Alpha', b: 'Beta', c: 'Gamma' };
    const { paths, translator, persist } = diskRun(localePath, () =>
      editOnDisk(localePath, { a: 'sửa tay' }),
    );
    await expect(
      translateModule({
        en,
        existing: {},
        checkpoint: EMPTY,
        budget: createBudget(10_000),
        memory: new Map(),
        lang: 'vi',
        retry: noSleep,
        batch: { maxItems: 1, maxChars: 5000 },
        translator,
        persist,
      }),
    ).rejects.toMatchObject({ kind: 'conflict' });
    const onDisk = readLocaleFile(localePath);
    expect(onDisk).toEqual({ a: 'sửa tay' });
    const next = planModule({
      en,
      existing: onDisk,
      checkpoint: readCheckpoint(paths.checkpointPath),
    });
    expect(next.adopted).toEqual(['a']);
    expect(next.translate).toEqual(['b', 'c']);
  });

  it('does not bring back a committed recovery marker in a later batch', async () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const localePath = join(dir, 'tags.json');
    writeFileSync(localePath, JSON.stringify({ a: 'cũ' }));
    const en = { a: 'Alpha', b: 'Beta' };
    const stale = {
      source: sourceFingerprint('Old alpha'),
      origin: 'mt' as const,
      value: valueFingerprint('cũ'),
    };
    const { paths, translator, persist } = diskRun(localePath, () =>
      editOnDisk(localePath, { a: 'cũ' }),
    );
    await expect(
      translateModule({
        en,
        existing: { a: 'cũ' },
        checkpoint: { entries: { a: stale }, legacy: new Set() },
        budget: createBudget(10_000),
        memory: new Map(),
        lang: 'vi',
        retry: noSleep,
        batch: { maxItems: 1, maxChars: 5000 },
        translator,
        persist,
      }),
    ).rejects.toMatchObject({ kind: 'conflict' });
    const onDisk = readLocaleFile(localePath);
    expect(onDisk).toEqual({ a: 'cũ' });
    const next = planModule({
      en,
      existing: onDisk,
      checkpoint: readCheckpoint(paths.checkpointPath),
    });
    expect(next.adopted).toEqual(['a']);
    expect(next.translate).toEqual(['b']);
  });

  it('stops cleanly when the requested wait cannot be represented as a date', async () => {
    const throttled: Translator = {
      translateBatch: async () =>
        Promise.reject(new TranslationError('rate-limit', '429', { retryAfterMs: 1e300 })),
    };
    await expect(
      translateWithRetry(throttled, ['a'], 'vi', { sleep: async () => {} }),
    ).rejects.toMatchObject({
      kind: 'throttled',
      message: expect.stringContaining('a later run'),
    });
  });
});

describe('review wave 5', () => {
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

describe('checkpoint persistence', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('writes atomically and reads v2 and legacy v1 checkpoints', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const file = join(dir, 'cp.json');
    writeJsonAtomic(file, {
      version: 2,
      entries: { a: { source: '0123456789abcdef', origin: 'mt' } },
    });
    expect(readCheckpoint(file).entries['a']?.origin).toBe('mt');
    expect(readFileSync(file, 'utf8').endsWith('\n')).toBe(true);
    writeFileSync(file, JSON.stringify({ done: ['a', 'b'] }));
    const legacy = readCheckpoint(file);
    expect(legacy.entries).toEqual({});
    expect([...legacy.legacy]).toEqual(['a', 'b']);
    expect(readCheckpoint(join(dir, 'missing.json')).entries).toEqual({});
  });

  it.each([
    ['array entries', { version: 2, entries: [] }],
    [
      'unknown origin',
      { version: 2, entries: { a: { source: '0123456789abcdef', origin: 'unknown' } } },
    ],
    ['bad fingerprint', { version: 2, entries: { a: { source: 'bad', origin: 'mt' } } }],
  ])('refuses a checkpoint with %s', (_label, data) => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const file = join(dir, 'cp.json');
    writeFileSync(file, JSON.stringify(data));
    expect(() => readCheckpoint(file)).toThrow(/unrecognised checkpoint/);
  });

  it('writes the checkpoint before the locale file and commits by dropping prev', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const localePath = join(dir, 'vi', 'tags.json');
    mkdirSync(join(localePath, 'blocked'), { recursive: true });
    const entries = {
      a: {
        source: '0123456789abcdef',
        origin: 'mt' as const,
        value: valueFingerprint('x'),
        prev: 'fedcba9876543210',
      },
    };
    expect(() =>
      persistPair({ localePath, checkpointPath: join(dir, 'cp.json') }, { a: 'x' }, entries),
    ).toThrow();
    expect(readCheckpoint(join(dir, 'cp.json')).entries).toEqual(entries);
    expect(readdirSync(join(dir, 'vi'))).toEqual(['tags.json']);
    const ok = join(dir, 'ok.json');
    persistPair({ localePath: ok, checkpointPath: join(dir, 'cp2.json') }, { a: 'x' }, entries);
    expect(readCheckpoint(join(dir, 'cp2.json')).entries['a']).toEqual({
      source: '0123456789abcdef',
      origin: 'mt',
      value: valueFingerprint('x'),
    });
  });

  it('checks the disk against what this run last wrote, not what it first read', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const paths = { localePath: join(dir, 'tags.json'), checkpointPath: join(dir, 'cp.json') };
    writeFileSync(paths.localePath, JSON.stringify({ a: 'old', b: 'B' }));
    const afterFirst = persistPair(paths, { a: 'new', b: 'B' }, {}, { a: 'old', b: 'B' });
    writeFileSync(paths.localePath, JSON.stringify({ a: 'old', b: 'B' }));
    expect(() => persistPair(paths, { a: 'new', b: 'Bé' }, {}, afterFirst.values)).toThrow(
      /changed outside this run/,
    );
    expect(JSON.parse(readFileSync(paths.localePath, 'utf8'))).toEqual({ a: 'old', b: 'B' });
    writeFileSync(paths.localePath, JSON.stringify({ b: 'B', a: 'new' }));
    persistPair(paths, { a: 'new', b: 'Bé' }, {}, afterFirst.values);
    expect(JSON.parse(readFileSync(paths.localePath, 'utf8'))).toEqual({ a: 'new', b: 'Bé' });
  });

  it('keeps the recovery marker for entries whose replacement was not written', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const paths = { localePath: join(dir, 'tags.json'), checkpointPath: join(dir, 'cp.json') };
    const pending = {
      source: sourceFingerprint('Old'),
      origin: 'mt' as const,
      value: valueFingerprint('mới'),
      prev: valueFingerprint('cũ'),
    };
    writeFileSync(paths.localePath, JSON.stringify({ a: 'cũ' }));
    persistPair(paths, { a: 'cũ' }, { a: pending }, { a: 'cũ' });
    expect(readCheckpoint(paths.checkpointPath).entries['a']).toEqual(pending);
    const next = planModule({
      en: { a: 'Old' },
      existing: { a: 'cũ' },
      checkpoint: readCheckpoint(paths.checkpointPath),
    });
    expect(next.translate).toEqual(['a']);
  });

  it('stops instead of merging when someone else changed the file', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const localePath = join(dir, 'tags.json');
    const checkpointPath = join(dir, 'cp.json');
    writeFileSync(localePath, JSON.stringify({ title: 'Edited meanwhile', save: 'Save' }));
    expect(() =>
      persistPair(
        { localePath, checkpointPath },
        { title: 'Cài đặt', save: 'Lưu' },
        {},
        { title: 'Settings', save: 'Save' },
      ),
    ).toThrow(expect.objectContaining({ kind: 'conflict' }));
    expect(JSON.parse(readFileSync(localePath, 'utf8'))).toEqual({
      title: 'Edited meanwhile',
      save: 'Save',
    });
    expect(existsSync(checkpointPath)).toBe(false);
  });

  it.each([
    [
      'recovery marker without a value fingerprint',
      {
        version: 2,
        entries: { a: { source: '0123456789abcdef', origin: 'mt', prev: 'fedcba9876543210' } },
      },
    ],
    [
      'array value fingerprint',
      {
        version: 2,
        entries: { a: { source: '0123456789abcdef', origin: 'mt', value: ['0123456789abcdef'] } },
      },
    ],
    ['broken v2 with a v1 done list', { version: 2, entries: [], done: [] }],
    ['v1 with non-string keys', { done: [1] }],
  ])('refuses a checkpoint with %s', (_label, data) => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const file = join(dir, 'cp.json');
    writeFileSync(file, JSON.stringify(data));
    expect(() => readCheckpoint(file)).toThrow(/unrecognised checkpoint/);
  });

  it('refuses an unreadable checkpoint instead of silently starting over', () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const file = join(dir, 'cp.json');
    writeFileSync(file, '{"version":2,');
    expect(() => readCheckpoint(file)).toThrow(/unreadable checkpoint/);
  });

  it('treats legacy "done" keys whose value is still English as untranslated', () => {
    const plan = planModule({
      en: { a: 'Save', b: 'Cancel' },
      existing: { a: 'Save', b: 'Hủy' },
      checkpoint: { entries: {}, legacy: new Set(['a', 'b']) },
    });
    expect(plan).toEqual({ translate: ['a'], keep: ['b'], stale: [], adopted: [] });
  });
});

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
    expect(error).toMatchObject({ kind: 'request', retryable: false });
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

describe('bulk-translate CLI guards', () => {
  let home = '';
  afterEach(() => {
    if (home) rmSync(home, { recursive: true, force: true });
    home = '';
  });
  const cli = (args: string[]) => {
    home ||= mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    return spawnSync(process.execPath, ['scripts/bulk-translate-locales.mjs', ...args], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', HOME: home, USERPROFILE: home },
    });
  };

  it('refuses module names that are not English modules (no path traversal)', () => {
    const result = cli(['--lang=vi', '--files=../en/common', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('not English module name(s): ../en/common');
  });

  it('allows one translating run at a time and releases its lock on exit', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const lock = join(home, '.local', 'state', 'worldscript-studio', 'translator.lock');
    const unlocked = cli(['--lang=vi', '--files=tags']);
    expect(unlocked.status).toBe(2);
    expect(unlocked.stderr).toContain('AZURE_TRANSLATOR_KEY is not set');
    expect(existsSync(lock)).toBe(false);
    writeFileSync(lock, '12345\n');
    const locked = cli(['--lang=vi', '--files=tags']);
    expect(locked.status).toBe(2);
    expect(locked.stderr).toContain('another translation run holds');
    expect(readFileSync(lock, 'utf8')).toBe('12345\n');
  });

  it.each([['--monthly-limit'], ['--monthly-limit='], ['--dry-run=false']])(
    'refuses the malformed option %s',
    (arg) => {
      const result = cli(
        ['--lang=vi', '--files=tags', '--dry-run', arg].filter((a, i, all) => all.indexOf(a) === i),
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('invalid option');
    },
  );

  it.each([
    [['--lang=vi', '--files=tags', '--dry-run', 'toString'], 'invalid option toString'],
    [['--lang=vi', '--all', '--files=tags', '--dry-run'], 'Usage:'],
    [['--lang=vi', '--files=tags', '--dry-run', '--delay=3000000000'], '--delay must be at most'],
  ])('refuses the invocation %j', (args, message) => {
    const result = cli(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(message);
  });

  it('refuses a ledger row whose usage is not a count', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const ledger = join(home, '.local', 'state', 'worldscript-studio', 'translator-usage.json');
    mkdirSync(join(ledger, '..'), { recursive: true });
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const rows = {
      [now.toISOString().slice(0, 7)]: { azure: null },
      [next.toISOString().slice(0, 7)]: { azure: null },
    };
    writeFileSync(ledger, JSON.stringify(rows));
    const result = cli(['--lang=vi', '--files=tags', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('malformed usage ledger');
  });

  it('refuses a damaged usage ledger instead of resetting it', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const ledger = join(home, '.local', 'state', 'worldscript-studio', 'translator-usage.json');
    mkdirSync(join(ledger, '..'), { recursive: true });
    writeFileSync(ledger, '{"2026-12":');
    const result = cli(['--lang=vi', '--files=tags', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unreadable usage ledger');
    expect(readFileSync(ledger, 'utf8')).toBe('{"2026-12":');
  });
});
