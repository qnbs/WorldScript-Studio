#!/usr/bin/env node
/**
 * Provider-independent core of the bulk locale translator (scripts/bulk-translate-locales.mjs).
 *
 * A translator is any object with `translateBatch(texts, targetLang) → Promise<string[]>` that
 * throws a TranslationError (below) on failure. This module decides which keys need translation,
 * protects `{{placeholders}}`, validates every result before accepting it, keeps per-key source
 * fingerprints in an atomic checkpoint, enforces a character budget and reports truthfully.
 *
 * Checkpoint v2 (`.translation-progress-<lang>-<module>.json`):
 *   { version: 2, entries: { [key]: { source: <sha256 of English>, origin: 'mt' | 'glossary' | 'memory' } } }
 * Only keys whose translation was accepted are recorded. A failed key is never recorded, keeps its
 * previous value (or stays absent) and is retried on the next run.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Failure kinds a translator may raise. `retryable` errors are retried with backoff. */
export class TranslationError extends Error {
  constructor(kind, message, { retryAfterMs, retryable } = {}) {
    super(message);
    this.name = 'TranslationError';
    this.kind = kind; // see TranslationErrorKind in i18n-translate-core.d.mts
    this.retryable = retryable ?? (kind === 'rate-limit' || kind === 'transient');
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}

/** Errors that must stop the whole run (fail closed) instead of skipping one batch. */
export const FATAL_KINDS = new Set([
  'quota',
  'auth',
  'budget',
  'throttled',
  'conflict',
  'endpoint',
]);

const ORIGINS = new Set(['mt', 'glossary', 'memory', 'curated']);
const FINGERPRINT = /^[0-9a-f]{16}$/;

/** Short stable fingerprint of an English source string. */
export function sourceFingerprint(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

/** Fingerprint of a locale value as found on disk (a missing or non-string value counts as empty). */
export function valueFingerprint(value) {
  return sourceFingerprint(typeof value === 'string' ? value : '');
}

const ANY_DOUBLE_BRACE = /\{\{[^{}]*\}\}/g;

/**
 * Sorted multiset of every `{{...}}` group in a string, joined for comparison. Raw groups are
 * compared so a malformed token in a result (`{{123}}`, `{{ name }}`) is a mismatch, not ignored.
 */
export function placeholderSignature(text) {
  return (text.match(ANY_DOUBLE_BRACE) ?? []).sort().join(',');
}

/**
 * Validates one machine translation against its English source. Returns null when acceptable,
 * otherwise a short reason. Placeholders must survive exactly; leftover protection markup or an
 * empty result is rejected.
 */
// QNBS-v3: each marker is counted on its own, so a dropped source tag cannot offset an added attribute.
const PROTECTION_MARKERS = [/translate="no"/gi, /<span\b/gi, /<\/span\b/gi];
const countOf = (text, marker) => (text.match(marker) ?? []).length;
const addsMarkup = (source, translated) =>
  PROTECTION_MARKERS.some((marker) => countOf(translated, marker) > countOf(source, marker));

export function rejectionReason(source, translated) {
  if (typeof translated !== 'string' || translated.trim() === '') return 'empty translation';
  // QNBS-v3: only markup beyond what the English source itself contains is leftover protection.
  if (addsMarkup(source, translated)) return 'leftover protection markup';
  if (placeholderSignature(source) !== placeholderSignature(translated)) {
    return `placeholders changed (${placeholderSignature(translated)} vs ${placeholderSignature(source)})`;
  }
  return null;
}

const ELLIPSIS = '…';
const ENDS_WITH_PUNCTUATION = /[.!?。…]$/;
const ENDS_WITH_SINGLE_STOP = /[^.]\.$/;

function usesTypographicEllipsis(text) {
  return text.includes(ELLIPSIS) && !text.includes('...');
}

function restoreEllipsis(source, out) {
  if (usesTypographicEllipsis(source) && !out.includes(ELLIPSIS))
    return out.replaceAll('...', ELLIPSIS);
  return out;
}

function dropAddedFullStop(source, out) {
  if (ENDS_WITH_PUNCTUATION.test(source.trim())) return out;
  return ENDS_WITH_SINGLE_STOP.test(out.trim()) ? out.trim().slice(0, -1) : out;
}

/**
 * Undoes two systematic machine-translation habits seen in the Vietnamese canary: a typographic
 * ellipsis turned into three dots, and a full stop appended to a label that had none.
 */
export function normalizeResult(source, translated) {
  if (typeof translated !== 'string') return translated;
  return dropAddedFullStop(source, restoreEllipsis(source, translated));
}

function parseCheckpointFile(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(
      `unreadable checkpoint ${path}: ${error.message} (move it aside to start over)`,
    );
  }
}

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFingerprint = (value) => typeof value === 'string' && FINGERPRINT.test(value);
const isOptionalFingerprint = (value) => value === undefined || isFingerprint(value);

// QNBS-v3: a recovery marker is only meaningful next to the value it guards, so `prev` requires `value`.
const hasGuardedMarker = (entry) => entry.prev === undefined || entry.value !== undefined;

function hasValidFingerprints(entry) {
  const required = isFingerprint(entry.source) && hasGuardedMarker(entry);
  return required && isOptionalFingerprint(entry.value) && isOptionalFingerprint(entry.prev);
}

function isValidEntry(entry) {
  return isPlainObject(entry) && ORIGINS.has(entry.origin) && hasValidFingerprints(entry);
}

/** A v2 checkpoint grants overwrite authority, so every entry must be well-formed. */
function isFingerprintCheckpoint(data) {
  if (data.version !== 2 || !isPlainObject(data.entries)) return false;
  return Object.values(data.entries).every(isValidEntry);
}

const isLegacyCheckpoint = (data) =>
  Array.isArray(data.done) && data.done.every((key) => typeof key === 'string');

/** Picks the reader by version: a versioned file is v2 or refused; only unversioned files are v1. */
function checkpointFrom(data) {
  if (!isPlainObject(data)) return null;
  if (data.version !== undefined) {
    return isFingerprintCheckpoint(data) ? { entries: data.entries, legacy: new Set() } : null;
  }
  return isLegacyCheckpoint(data) ? { entries: {}, legacy: new Set(data.done) } : null;
}

/** Reads a checkpoint; v1 (`{ done: [...] }`) is returned as legacy keys without fingerprints. */
export function readCheckpoint(path) {
  if (!existsSync(path)) return { entries: {}, legacy: new Set() };
  const checkpoint = checkpointFrom(parseCheckpointFile(path));
  if (!checkpoint) throw new Error(`unrecognised checkpoint format in ${path}`);
  return checkpoint;
}

/** Writes JSON atomically: a sibling temp file is renamed over the target, and removed on failure. */
export function writeJsonAtomic(path, value) {
  const tmp = `${path}.tmp-${process.pid}`;
  try {
    writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    renameSync(tmp, path);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
}

// QNBS-v3: locale keys and source texts are data; a key like `toString` must never resolve to Object.prototype.
const own = (map, key) => (map && Object.hasOwn(map, key) ? map[key] : undefined);
const ownCopy = (map) => Object.assign(Object.create(null), map);

/**
 * Orders `values` like the locale file it updates: keys the file already had keep their position,
 * new keys follow in English order, and keys English no longer has are dropped. A new locale (empty
 * file) therefore comes out in English order.
 */
export function inLocaleOrder(en, existing, values) {
  const out = Object.create(null);
  // QNBS-v3: re-sorting an existing locale into English order turned a 169-key catch-up into a 1,300-line diff (#1380); only new keys may move.
  for (const key of [...Object.keys(existing ?? {}), ...Object.keys(en)]) {
    if (Object.hasOwn(out, key) || !Object.hasOwn(en, key)) continue;
    const value = own(values, key);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

const hasText = (value) => typeof value === 'string' && value.trim() !== '';

/** The translator recorded what it wrote; a different value on disk was never written or was edited since. */
function changedSinceWrite(current, record) {
  return record?.value !== undefined && valueFingerprint(current) !== record.value;
}

function classifyChangedValue(source, current, record) {
  if (valueFingerprint(current) === record.prev) return 'translate';
  if (!hasText(current) || current === source) return 'translate';
  return record.source === sourceFingerprint(source) ? 'adopt' : 'adopt-stale';
}

function classifyRecorded(source, record) {
  const fresh = record.source === sourceFingerprint(source);
  if (record.origin === 'curated') return fresh ? 'keep' : 'stale';
  return fresh ? 'keep' : 'translate';
}

function classifyKey(source, current, record) {
  if (changedSinceWrite(current, record)) return classifyChangedValue(source, current, record);
  if (record && hasText(current)) return classifyRecorded(source, record);
  if (!hasText(current) || current === source) return 'translate';
  return record ? 'translate' : 'keep';
}

/**
 * Decides per key what to do. Categories:
 * - `translate`: missing, still English, or machine/glossary output whose English source changed.
 * - `keep`: checkpointed with the current source, or an existing non-English value with no
 *   checkpoint record (curated/legacy content is never overwritten automatically).
 * - `stale`: curated/legacy value whose English source changed — reported, not overwritten.
 * A value that differs from what the translator recorded writing is either an interrupted write
 * (it still matches the recorded previous value → `translate`) or a human edit, which is adopted
 * as curated (`adopted`) and never overwritten.
 */
const ADOPTION = { adopt: 'keep', 'adopt-stale': 'stale' };

export function planModule({ en, existing, checkpoint }) {
  const plan = { translate: [], keep: [], stale: [], adopted: [] };
  for (const [key, source] of Object.entries(en)) {
    if (typeof source !== 'string') continue;
    const category = classifyKey(source, own(existing, key), own(checkpoint.entries, key));
    plan[ADOPTION[category] ?? category].push(key);
    if (ADOPTION[category]) plan.adopted.push(key);
  }
  return plan;
}

const isCommitted = (entry, written) =>
  entry.prev !== undefined && entry.value === valueFingerprint(written);

function withoutPrev({ prev: _prev, ...entry }) {
  return entry;
}

/** Drops the recovery marker only where the recorded replacement is now on disk. */
function committedEntries(entries, written) {
  const out = Object.create(null);
  for (const [key, entry] of Object.entries(entries)) {
    out[key] = isCommitted(entry, own(written, key)) ? withoutPrev(entry) : entry;
  }
  return out;
}

function readLocale(localePath) {
  return existsSync(localePath) ? JSON.parse(readFileSync(localePath, 'utf8')) : {};
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function sameValues(a, b) {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}

/**
 * The run never merges with, or writes over, a locale file someone else changed: it stops instead,
 * and the next run adopts the edit. This check cannot close the short window before the rename, so
 * a locale must not be edited while a run for it is active.
 */
function assertUnchangedOnDisk(localePath, baseline) {
  if (sameValues(readLocale(localePath), baseline)) return;
  throw new TranslationError(
    'conflict',
    `${localePath} was changed outside this run; nothing was written. Rerun to adopt the edit.`,
  );
}

/**
 * Three atomic writes: the checkpoint with `prev` (what the locale write replaces), the locale file,
 * then the checkpoint without `prev` for the entries whose replacement is now on disk (the commit
 * marker). A value on disk that still equals a recorded `prev` therefore means the locale write
 * never happened (retry); without `prev`, a differing value is a human edit (adopt). `baseline` is
 * what the run last read or wrote. Returns the committed state: the values written (the next
 * `baseline`) and the entries as the checkpoint now holds them.
 */
export function persistPair({ localePath, checkpointPath }, values, entries, baseline) {
  mkdirSync(dirname(localePath), { recursive: true });
  if (baseline) assertUnchangedOnDisk(localePath, baseline);
  writeJsonAtomic(checkpointPath, { version: 2, entries });
  writeJsonAtomic(localePath, values);
  const committed = committedEntries(entries, values);
  writeJsonAtomic(checkpointPath, { version: 2, entries: committed });
  return { values, entries: committed };
}

const BATCH_DEFAULTS = { maxItems: 25, maxChars: 5000 };
const rawLength = (text) => text.length;

function startsNewBatch(current, chars, size, limits) {
  if (current.length === 0) return false;
  return current.length >= limits.maxItems || chars + size > limits.maxChars;
}

/**
 * Splits items into batches bounded by count and by characters as `measure` counts them (the
 * protected text the provider receives). An item larger than `maxChars` alone is the caller's to
 * reject before sending.
 */
export function batchTexts(items, limits = {}, measure = rawLength) {
  const bounds = { ...BATCH_DEFAULTS, ...limits };
  const batches = [];
  let current = [];
  let chars = 0;
  for (const item of items) {
    const size = measure(item.text);
    if (startsNewBatch(current, chars, size, bounds)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

const sleepFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function oneResultPerText(result, count) {
  if (Array.isArray(result) && result.length === count) return result;
  throw new TranslationError('malformed', 'translator returned a different number of results');
}

/** Milliseconds to wait before the next attempt, or null when the error must propagate. */
function retryDelay(error, attempt, policy) {
  const retryable = error instanceof TranslationError && error.retryable;
  if (!retryable) return null;
  // QNBS-v3: an over-cap provider wait stops the run even on the last attempt, so no batch is sent into it.
  if (error.retryAfterMs !== undefined) boundedDelay(error.retryAfterMs, policy);
  if (attempt >= policy.retries) return null;
  return error.retryAfterMs ?? policy.baseDelayMs * 2 ** attempt;
}

/** A provider-requested wait beyond the cap stops the run (and frees the lock) instead of sleeping. */
function boundedDelay(delay, policy) {
  if (delay <= policy.maxDelayMs) return delay;
  const resumeAt = new Date(Date.now() + delay);
  const when = Number.isNaN(resumeAt.getTime()) ? 'a later run' : resumeAt.toISOString();
  throw new TranslationError(
    'throttled',
    `provider asked to wait ${Math.ceil(delay / 1000)} s; resume after ${when}`,
  );
}

/** Calls the translator with bounded retries for retryable errors; validates the result shape. */
export async function translateWithRetry(translator, texts, lang, options = {}) {
  const policy = {
    retries: 3,
    baseDelayMs: 2000,
    maxDelayMs: 120_000,
    sleep: sleepFor,
    ...options,
  };
  for (let attempt = 0; ; attempt++) {
    try {
      return oneResultPerText(await translator.translateBatch(texts, lang), texts.length);
    } catch (error) {
      const delay = retryDelay(error, attempt, policy);
      if (delay === null) throw error;
      await policy.sleep(boundedDelay(delay, policy));
    }
  }
}

/**
 * Character budget shared by a run. Callers check `canSpend` before a request and stop (fail
 * closed) instead of overspending; `onSpend` lets the caller record usage before the request.
 */
export function createBudget(limit, onSpend = () => {}) {
  return {
    limit,
    used: 0,
    canSpend(chars) {
      return this.used + chars <= this.limit;
    },
    spend(chars) {
      onSpend(chars);
      this.used += chars;
    },
  };
}

function acceptCached(source, candidate) {
  return typeof candidate === 'string' && rejectionReason(source, candidate) === null;
}

/** Resolves glossary and translation-memory hits; returns the keys that still need the provider. */
function resolveLocally(run, keys) {
  const { en, glossary, memory } = run.options;
  const pending = [];
  for (const key of keys) {
    const source = en[key];
    const hit = own(glossary, source);
    if (acceptCached(source, hit)) run.accept(key, hit, 'glossary');
    else if (acceptCached(source, memory.get(source)))
      run.accept(key, memory.get(source), 'memory');
    else pending.push(key);
  }
  return pending;
}

function uniqueSources(en, keys) {
  const bySource = new Map();
  for (const key of keys) {
    const text = en[key];
    if (!bySource.has(text)) bySource.set(text, { text, keys: [] });
    bySource.get(text).keys.push(key);
  }
  return [...bySource.values()];
}

/** Usage is recorded before a request; if recording fails nothing is sent and the run stops. */
function chargeOrStop(budget, chars) {
  try {
    budget.spend(chars);
  } catch (error) {
    throw new TranslationError('budget', `usage could not be recorded: ${error.message}`);
  }
}

const sumChars = (items, measure) => items.reduce((sum, item) => sum + measure(item.text), 0);

/** State of one module run: values, checkpoint entries and the truthful report. */
class ModuleRun {
  constructor(options) {
    this.options = options;
    this.values = ownCopy(options.existing);
    this.entries = ownCopy(options.checkpoint.entries);
    this.accepted = new Set();
    this.report = {
      translated: 0,
      glossary: 0,
      memory: 0,
      kept: 0,
      adopted: 0,
      stale: [],
      failed: [],
      chars: 0,
      pendingChars: 0,
      stopped: null,
    };
  }

  accept(key, text, origin) {
    const { en, existing } = this.options;
    this.values[key] = text;
    this.accepted.add(key);
    this.entries[key] = {
      source: sourceFingerprint(en[key]),
      origin,
      value: valueFingerprint(text),
      prev: valueFingerprint(own(existing, key)),
    };
    this.report[origin === 'mt' ? 'translated' : origin]++;
  }

  /** A failed key keeps its previous record (a stale fingerprint), so the next run retries it. */
  fail(key, reason) {
    this.report.failed.push({ key, reason });
  }

  /** Records kept values (curated ones get a record) and offers them as translation memory. */
  /** A human edit of a machine value becomes curated; its source fingerprint keeps staleness visible. */
  adopt(keys) {
    for (const key of keys) {
      this.entries[key] = { source: this.entries[key].source, origin: 'curated' };
      this.report.adopted++;
    }
  }

  keep(keys) {
    const { en, memory } = this.options;
    for (const key of keys) {
      this.report.kept++;
      this.entries[key] ??= { source: sourceFingerprint(en[key]), origin: 'curated' };
      if (!memory.has(en[key])) memory.set(en[key], this.values[key]);
    }
  }

  /** Adopts the committed state, so kept disk edits and dropped markers hold for later batches. */
  persist() {
    const committed = this.options.persist(
      inLocaleOrder(this.options.en, this.options.existing, this.values),
      this.entries,
    );
    if (!committed) return;
    this.values = ownCopy(committed.values);
    this.entries = ownCopy(committed.entries);
  }

  /** Wraps the provider so every attempt, retries included, is checked against and charged to the budget. */
  chargedTranslator(chars) {
    const { translator, budget, pace } = this.options;
    return {
      translateBatch: async (texts, lang) => {
        // QNBS-v3: pacing comes first, so the charge (and its month) is taken right before dispatch.
        if (pace) await pace();
        if (!budget.canSpend(chars)) {
          throw new TranslationError('budget', 'character budget exhausted before this attempt');
        }
        chargeOrStop(budget, chars);
        this.report.chars += chars;
        return translator.translateBatch(texts, lang);
      },
    };
  }

  async translateBatch(batch, chars) {
    const { lang, retry, memory } = this.options;
    const texts = batch.map((item) => item.text);
    const translations = await translateWithRetry(
      this.chargedTranslator(chars),
      texts,
      lang,
      retry,
    );
    batch.forEach((item, index) => {
      const text = normalizeResult(item.text, translations[index]);
      const reason = rejectionReason(item.text, text);
      if (!reason) memory.set(item.text, text);
      for (const key of item.keys) {
        if (reason) this.fail(key, reason);
        else this.accept(key, text, 'mt');
      }
    });
  }

  failBatch(batch, error) {
    const kind = error instanceof TranslationError ? error.kind : 'transient';
    for (const key of batch.flatMap((item) => item.keys))
      this.fail(key, `${kind}: ${error.message}`);
    if (FATAL_KINDS.has(kind)) this.report.stopped = kind;
  }

  async sendBatch(batch, chars) {
    try {
      await this.translateBatch(batch, chars);
    } catch (error) {
      this.failBatch(batch, error);
    }
    this.persist();
  }

  /** An item the provider could not take in one request fails before anything is charged. */
  dropOversized(pending, measure) {
    const maxChars = this.options.batch?.maxChars ?? BATCH_DEFAULTS.maxChars;
    const fits = [];
    for (const item of pending) {
      if (measure(item.text) <= maxChars) fits.push(item);
      else
        for (const key of item.keys) this.fail(key, `request: longer than ${maxChars} characters`);
    }
    return fits;
  }

  async sendAll(pending, measure) {
    const sendable = this.dropOversized(pending, measure);
    for (const batch of batchTexts(sendable, this.options.batch, measure)) {
      const chars = sumChars(batch, measure);
      if (!this.options.budget.canSpend(chars)) {
        this.report.stopped = 'budget';
        return;
      }
      await this.sendBatch(batch, chars);
      if (this.report.stopped) return;
    }
  }

  countNotAttempted(pending) {
    const failed = new Set(this.report.failed.map((f) => f.key));
    const keys = pending.flatMap((item) => item.keys);
    return keys.filter((key) => !failed.has(key) && !this.accepted.has(key)).length;
  }
}

/**
 * Translates one module. `persist(values, entries)` is called after every batch so an
 * interrupted run keeps all accepted work. Returns a truthful report; `stopped` names a fatal
 * condition (quota, auth, budget) that must end the whole run.
 */
/**
 * Preserve-first: only a JSON object of strings may be planned over. A malformed root (array, number,
 * null) or a non-string value stops the module untouched; an empty English module is refused too,
 * because writing against it would erase the locale.
 */
function assertStringMap(values, label, { nonEmpty = false } = {}) {
  if (!isPlainObject(values)) throw new Error(`${label} is not a JSON object; fix it first`);
  const keys = Object.keys(values);
  if (nonEmpty && keys.length === 0) throw new Error(`${label} has no keys; fix it first`);
  const bad = keys.filter((key) => typeof values[key] !== 'string');
  if (bad.length) {
    throw new Error(
      `${label} has non-string value(s) for ${bad.slice(0, 5).join(', ')}; fix them first`,
    );
  }
}

export async function translateModule(options) {
  if (!options.dryRun && !options.translator)
    throw new Error('a translator is required unless dryRun');
  assertStringMap(options.en, 'English module', { nonEmpty: true });
  assertStringMap(options.existing, 'locale file');
  const run = new ModuleRun(options);
  const plan = planModule(options);
  run.adopt(plan.adopted);
  run.keep(plan.keep);
  run.report.stale = plan.stale;
  const measure = options.measure ?? ((text) => text.length);
  const pending = uniqueSources(options.en, resolveLocally(run, plan.translate));
  run.report.pendingChars = sumChars(pending, measure);
  if (options.dryRun) return run.report;
  await run.sendAll(pending, measure);
  if (!run.report.chars) run.persist();
  run.report.notAttempted = run.countNotAttempted(pending);
  return run.report;
}
