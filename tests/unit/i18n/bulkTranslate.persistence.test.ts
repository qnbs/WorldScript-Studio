// Bulk translator (#1377) persistence: checkpoint files, commit marker and edits on disk during a run.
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
import { afterEach, describe, expect, it } from 'vitest';
import {
  type CheckpointEntry,
  createBudget,
  persistPair,
  planModule,
  readCheckpoint,
  sourceFingerprint,
  TranslationError,
  type Translator,
  translateModule,
  translateWithRetry,
  valueFingerprint,
  writeJsonAtomic,
} from '../../../scripts/i18n-translate-core.mjs';
import { EMPTY, noSleep } from './bulkTranslate.fixtures';

describe('state carried across batches', () => {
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

  it('completes a multi-batch run without a conflict when nobody edits the file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'bulk-translate-'));
    const localePath = join(dir, 'tags.json');
    const en = { a: 'Alpha', b: 'Beta', c: 'Gamma' };
    const { paths, translator, persist } = diskRun(localePath, () => {});
    const report = await translateModule({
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
    });
    expect(report.stopped).toBeNull();
    expect(report.translated).toBe(3);
    expect(readFileSync(localePath, 'utf8')).toBe(
      `${JSON.stringify({ a: 'vi:Alpha', b: 'vi:Beta', c: 'vi:Gamma' }, null, 2)}\n`,
    );
    const entries = readCheckpoint(paths.checkpointPath).entries;
    expect(Object.values(entries).every((entry) => entry.prev === undefined)).toBe(true);
  });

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
