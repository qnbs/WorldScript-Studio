#!/usr/bin/env node
/**
 * Bulk locale translation (machine translation for Beta locales).
 *
 * Provider: Azure AI Translator (scripts/i18n-translate-azure.mjs), configured only through the
 * environment (AZURE_TRANSLATOR_KEY, AZURE_TRANSLATOR_REGION, optional AZURE_TRANSLATOR_ENDPOINT).
 * There is no fallback provider: without credentials the run stops before any request.
 *
 * Behaviour (logic in scripts/i18n-translate-core.mjs):
 *   - exact-match glossary (locales/translation-glossary.json) and translation memory first;
 *   - unique strings are batched; every result is validated (placeholders, markup, emptiness);
 *   - accepted keys are recorded with a source fingerprint in `.translation-progress-<lang>-<module>.json`,
 *     failed keys are never recorded and are retried on the next run;
 *   - existing non-English values without a record (curated or hand-edited) are never overwritten;
 *   - locale file and checkpoint are written atomically after every batch; an existing file keeps its key order (new keys follow in English order);
 *   - a per-run character budget (--max-chars) and a monthly ledger (--monthly-limit) fail closed;
 *   - exit code 1 when any key failed or was left untranslated, 2 on a fatal stop (quota, auth, budget).
 *
 * Usage:
 *   node scripts/bulk-translate-locales.mjs --lang=vi --all --dry-run
 *   node scripts/bulk-translate-locales.mjs --lang=vi --files=tags,tour --max-chars=20000
 *
 * --all skips help.json (long-form HTML, English fallback for Beta) and, for a staged locale
 * (folder without common.json), common.json, so a run never activates a locale by accident.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HAND_TRANSLATED } from './i18n-locales.mjs';
import { azureTranslatorFromEnv, protectText } from './i18n-translate-azure.mjs';
import {
  createBudget,
  persistPair,
  readCheckpoint,
  translateModule,
  writeJsonAtomic,
} from './i18n-translate-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = path.join(ROOT, 'locales');
const ALL_SKIP = new Set(['help']);
const DEFAULTS = { maxChars: 50_000, monthlyLimit: 1_800_000, delay: 200 };

/** Monthly character ledger kept outside the repository (per machine, per provider). */
function ledgerPath() {
  return path.join(os.homedir(), '.local', 'state', 'worldscript-studio', 'translator-usage.json');
}

const isUsage = (value) => Number.isSafeInteger(value) && value >= 0;
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function parseLedger(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`unreadable usage ledger ${file}: ${error.message}; fix it before translating`);
  }
}

/** Usage recorded for `month`: 0 only when the row or provider entry is absent; -1 when malformed. */
function usageIn(data, month) {
  if (!isRecord(data)) return -1;
  const row = data[month];
  if (row === undefined) return 0;
  if (!isRecord(row)) return -1;
  return row.azure === undefined ? 0 : row.azure;
}

/** Reads the ledger; only a missing file means zero usage — a damaged one stops the run untouched. */
function readLedger(month) {
  const file = ledgerPath();
  if (!fs.existsSync(file)) return { data: {}, used: 0 };
  const data = parseLedger(file);
  const used = usageIn(data, month);
  if (!isUsage(used)) throw new Error(`malformed usage ledger ${file}; fix it before translating`);
  return { data, used };
}

const currentMonth = () => new Date().toISOString().slice(0, 7);

/**
 * One translating run per machine: two runs would each see the same remaining monthly allowance
 * and race on the same locale and checkpoint files. A leftover lock (crash) must be removed by hand.
 */
function acquireRunLock() {
  const file = path.join(path.dirname(ledgerPath()), 'translator.lock');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`another translation run holds ${file}; remove it if no run is active`);
  }
  process.on('exit', () => fs.rmSync(file, { force: true }));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(130));
}

/** Charges the month of dispatch and refuses a charge that would pass that month's limit. */
function addToLedger(month, chars, monthlyLimit) {
  if (!chars) return;
  const { data, used } = readLedger(month);
  if (used + chars > monthlyLimit) {
    throw new Error(`monthly limit ${monthlyLimit} would be exceeded in ${month} (${used} used)`);
  }
  data[month] = { ...data[month], azure: Number(data[month]?.azure ?? 0) + chars };
  fs.mkdirSync(path.dirname(ledgerPath()), { recursive: true });
  writeJsonAtomic(ledgerPath(), data);
}

const listOf = (value) => value.split(',').filter(Boolean);
const FLAGS = {
  '--all': (opts) => {
    opts.all = true;
  },
  '--dry-run': (opts) => {
    opts.dryRun = true;
  },
};
const VALUE_OPTIONS = {
  '--lang': (opts, value) => {
    opts.lang = listOf(value);
  },
  '--files': (opts, value) => {
    opts.files = listOf(value).map((f) => f.replace(/\.json$/, ''));
  },
  '--max-chars': (opts, value) => {
    opts.maxChars = Number(value);
  },
  '--monthly-limit': (opts, value) => {
    opts.monthlyLimit = Number(value);
  },
  '--delay': (opts, value) => {
    opts.delay = Number(value);
  },
};

/** Splits `--name=value`; `value` is null for a bare `--name` and '' for `--name=`. */
function splitArg(arg) {
  const eq = arg.indexOf('=');
  return eq === -1
    ? { name: arg, value: null }
    : { name: arg.slice(0, eq), value: arg.slice(eq + 1) };
}

/** `--flag` takes no value; `--option=value` needs a non-empty one. */
function applyArg(opts, arg) {
  const { name, value } = splitArg(arg);
  if (value === null && Object.hasOwn(FLAGS, name)) return FLAGS[name](opts);
  if (value && Object.hasOwn(VALUE_OPTIONS, name)) return VALUE_OPTIONS[name](opts, value);
  throw new Error(`invalid option ${arg}\n${USAGE}`);
}

const isCount = (n) => Number.isFinite(n) && n >= 0;
const USAGE =
  'Usage: node scripts/bulk-translate-locales.mjs --lang=vi (--all | --files=a,b) [--dry-run] [--max-chars=N] [--monthly-limit=N] [--delay=ms]';

// QNBS-v3: Node runs a longer setTimeout after 1 ms, so a larger --delay would silently not wait.
const MAX_TIMER_MS = 2_147_483_647;

/** `--all` and `--files` are alternatives; exactly one must select the modules. */
function hasOneTarget(opts) {
  return opts.all !== opts.files.length > 0;
}

function validateOptions(opts) {
  const invalid = ['maxChars', 'monthlyLimit', 'delay'].find((key) => !isCount(opts[key]));
  if (invalid) throw new Error(`--${invalid} must be a non-negative number`);
  if (opts.delay > MAX_TIMER_MS) throw new Error(`--delay must be at most ${MAX_TIMER_MS} ms`);
  if (!opts.lang.length || !hasOneTarget(opts)) throw new Error(USAGE);
  return opts;
}

function parseArgs(argv) {
  const opts = { lang: [], files: [], all: false, dryRun: false, ...DEFAULTS };
  for (const arg of argv) applyArg(opts, arg);
  return validateOptions(opts);
}

function readJson(file, fallback) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}

function unknownModules(requested, english) {
  return requested.filter((m) => !english.includes(m));
}

function modulesFor(lang, opts) {
  const english = fs
    .readdirSync(path.join(LOCALES, 'en'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort();
  const unknown = unknownModules(opts.files, english);
  if (unknown.length) throw new Error(`not English module name(s): ${unknown.join(', ')}`);
  if (!opts.all) return opts.files;
  const staged = !fs.existsSync(path.join(LOCALES, lang, 'common.json'));
  return english.filter((m) => !ALL_SKIP.has(m) && !(staged && m === 'common'));
}

function validateLang(lang) {
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(lang)) throw new Error(`invalid locale code ${lang}`);
  if (lang === 'en' || HAND_TRANSLATED.has(lang))
    throw new Error(`${lang} is hand-translated; refusing machine translation`);
}

function summarise(module, report, dryRun) {
  const parts = dryRun
    ? [`${report.pendingChars} chars to send`]
    : [`${report.translated} translated`, `${report.chars} chars`];
  parts.push(`${report.glossary} glossary`, `${report.memory} memory`, `${report.kept} kept`);
  if (report.adopted) parts.push(`${report.adopted} hand-edited value(s) adopted as curated`);
  if (report.stale.length)
    parts.push(`${report.stale.length} curated value(s) need review (English changed)`);
  if (report.failed.length) parts.push(`${report.failed.length} FAILED`);
  if (report.notAttempted) parts.push(`${report.notAttempted} not attempted`);
  console.log(`  ${module}: ${parts.join(' · ')}`);
  for (const { key, reason } of report.failed.slice(0, 10)) console.log(`    ✗ ${key}: ${reason}`);
}

async function runLang(lang, opts, ctx) {
  validateLang(lang);
  const glossaryAll = readJson(path.join(LOCALES, 'translation-glossary.json'), {});
  const memory = new Map();
  const totals = { failed: 0, notAttempted: 0, stale: 0, stopped: null, pendingChars: 0 };
  console.log(`\n🌐 ${lang}`);
  for (const module of modulesFor(lang, opts)) {
    const en = readJson(path.join(LOCALES, 'en', `${module}.json`), null);
    if (!en) throw new Error(`no English module ${module}`);
    const outPath = path.join(LOCALES, lang, `${module}.json`);
    const cpPath = path.join(ROOT, `.translation-progress-${lang}-${module}.json`);
    const existing = readJson(outPath, {});
    const paths = { localePath: outPath, checkpointPath: cpPath };
    let baseline = existing;
    const report = await translateModule({
      en,
      lang,
      memory,
      dryRun: opts.dryRun,
      budget: ctx.budget,
      translator: ctx.translator,
      pace: ctx.pace,
      existing,
      checkpoint: readCheckpoint(cpPath),
      glossary: glossaryAll[lang],
      measure: (text) => protectText(text).length,
      batch: { maxItems: 50, maxChars: 5000 },
      retry: { retries: 4, baseDelayMs: 2000 },
      persist: (values, entries) => {
        const committed = persistPair(paths, values, entries, baseline);
        baseline = committed.values;
        return committed;
      },
    });
    summarise(module, report, opts.dryRun);
    totals.failed += report.failed.length;
    totals.notAttempted += report.notAttempted ?? 0;
    totals.stale += report.stale.length;
    totals.pendingChars += report.pendingChars;
    if (report.stopped) {
      totals.stopped = report.stopped;
      break;
    }
  }
  return totals;
}

/** Every request waits `ms` first (gentle on the F0 rate limit); the core paces before charging. */
const paceEvery = (ms) => () => new Promise((resolve) => setTimeout(resolve, ms));

function createRunBudget(opts, month) {
  const { used } = readLedger(month);
  const allowance = Math.max(0, Math.min(opts.maxChars, opts.monthlyLimit - used));
  console.log(
    `Character budget: ${allowance} this run (per-run cap ${opts.maxChars}, ${used}/${opts.monthlyLimit} used in ${month}).`,
  );
  if (opts.dryRun) return createBudget(allowance);
  // QNBS-v3: the run cap is per run only; each charge checks the monthly limit of the month it is sent in.
  return createBudget(opts.maxChars, (chars) =>
    addToLedger(currentMonth(), chars, opts.monthlyLimit),
  );
}

async function runAll(opts, ctx) {
  const outcome = { exitCode: 0, pendingChars: 0 };
  for (const lang of opts.lang) {
    const totals = await runLang(lang, opts, ctx);
    outcome.pendingChars += totals.pendingChars;
    if (totals.failed + totals.notAttempted + totals.stale > 0) outcome.exitCode = 1;
    if (totals.stopped) {
      console.error(
        `\n⛔ Stopped (${totals.stopped}). Nothing further was sent; re-run resumes from the checkpoint.`,
      );
      outcome.exitCode = 2;
      return outcome;
    }
  }
  return outcome;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  // QNBS-v3: every target is validated before the lock and before any locale is written.
  for (const lang of opts.lang) validateLang(lang);
  if (!opts.dryRun) acquireRunLock();
  const budget = createRunBudget(opts, currentMonth());
  const translator = opts.dryRun ? null : azureTranslatorFromEnv();
  const outcome = await runAll(opts, { budget, translator, pace: paceEvery(opts.delay) });
  if (opts.dryRun) {
    const fits = outcome.pendingChars <= budget.limit ? 'fits' : 'EXCEEDS';
    console.log(
      `\nDry run: ${outcome.pendingChars} characters would be sent; ${fits} this run's budget of ${budget.limit}.`,
    );
  } else {
    console.log(
      `\nSent ${budget.used} characters. Run \`pnpm run i18n:check\` to validate parity.`,
    );
  }
  // QNBS-v3: exitCode (not exit()) lets piped stdout/stderr flush; the exit listener still frees the lock.
  process.exitCode = outcome.exitCode;
}

main().catch((error) => {
  console.error(`bulk-translate: ${error.message}`);
  process.exitCode = 2;
});
