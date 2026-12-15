#!/usr/bin/env node
/**
 * Validates staged (inactive) locale folders: `locales/<code>/` directories without `common.json`.
 *
 * A complete locale exceeds one PR's size budget, so its translated modules land first in a folder
 * that every runtime/build consumer ignores (getLocales() in scripts/i18n-locales.mjs requires
 * common.json) and are activated later together with the registry entry and `common.json`. The ordinary parity gate
 * only checks active locales, so staged modules get their own, per-module check here: each file
 * must be a known English module with exactly that module's keys, a non-empty string wherever
 * English has a string, and the same `{{placeholder}}` multiset as English.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LOCALES_DIR, REF_LANG } from './i18n-locales.mjs';

const DOUBLE_BRACE = /\{\{(\p{L}[\p{L}\p{N}]*)\}\}/gu;
// QNBS-v3: same token rule as tests/unit/i18nPlaceholders.test.ts; the runtime renders a lone `{name}` literally.
const SINGLE_BRACE = /(?<!\{)\{\p{L}[\p{L}\p{N}]*\}(?!\})/u;

const ANY_DOUBLE_BRACE = /\{\{[^{}]*\}\}/g;
const VALID_TOKEN = /^\{\{\p{L}[\p{L}\p{N}]*\}\}$/u;
// QNBS-v3: a run of 3+ braces is never a token; `{{{name}}}` hides a valid `{{name}}`, a bare `}}}` still renders.
const BRACE_RUN = /\{{3,}[^{}]*\}+|\{+[^{}]*\}{3,}|\{{3,}|\}{3,}/g;

/** Invalid `{{...}}` groups (e.g. `{{123}}`, `{{ name }}`) and brace runs around a token (`{{{name}}}`). */
function malformedTokens(value) {
  const invalid = (value.match(ANY_DOUBLE_BRACE) ?? []).filter((token) => !VALID_TOKEN.test(token));
  return [...invalid, ...(value.match(BRACE_RUN) ?? [])];
}

/** Sorted multiset of `{{token}}` names in a string. */
function placeholderTokens(value) {
  return [...value.matchAll(DOUBLE_BRACE)].map((m) => m[1]).sort();
}

/** Staged (inactive) locale folders = subdirectories without common.json, the complement of getLocales(). */
export function getStagedLocales(localesDir = LOCALES_DIR) {
  return readdirSync(localesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !existsSync(join(localesDir, d.name, 'common.json')))
    .map((d) => d.name)
    .sort();
}

/** English module names (same rule as getModules() in scripts/i18n-locales.mjs, for any root). */
function englishModules(localesDir) {
  return readdirSync(join(localesDir, REF_LANG))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5));
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Errors for one string value: empty, single-brace or malformed tokens, or a different placeholder multiset. */
function stringValueErrors(where, key, refValue, value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return [`${where}: "${key}" must be a non-empty string`];
  }
  const errors = [];
  if (SINGLE_BRACE.test(value)) {
    errors.push(`${where}: "${key}" has a single-brace placeholder (use {{...}})`);
  }
  const malformed = malformedTokens(value);
  if (malformed.length > 0) {
    errors.push(`${where}: "${key}" has malformed placeholder(s) ${malformed.join(' ')}`);
  }
  const expected = placeholderTokens(refValue).join(',');
  const actual = placeholderTokens(value).join(',');
  if (expected !== actual) {
    errors.push(`${where}: "${key}" placeholders [${actual}] differ from English [${expected}]`);
  }
  return errors;
}

/** Errors for one staged entry compared with the English value under the same key. */
function entryErrors(where, refData, key, value) {
  if (!Object.hasOwn(refData, key)) return [`${where}: extra key "${key}" (not in English)`];
  const refValue = refData[key];
  if (typeof refValue === 'string') return stringValueErrors(where, key, refValue, value);
  return typeof value === typeof refValue ? [] : [`${where}: "${key}" has the wrong type`];
}

/**
 * Compares one staged module against its English source. Returns a list of human-readable errors
 * (empty when the module is valid).
 */
export function validateStagedModule(code, moduleName, refData, stagedData) {
  const where = `locales/${code}/${moduleName}.json`;
  if (!isPlainObject(stagedData)) return [`${where}: top level must be a JSON object`];
  const missing = Object.keys(refData)
    .filter((key) => !Object.hasOwn(stagedData, key))
    .map((key) => `${where}: missing key "${key}"`);
  const invalid = Object.entries(stagedData).flatMap(([key, value]) =>
    entryErrors(where, refData, key, value),
  );
  return [...missing, ...invalid];
}

/** Module name for a directory entry, or null when it is not a `<english-module>.json` file. */
function moduleNameOf(entry, modules) {
  if (!entry.isFile() || !entry.name.endsWith('.json')) return null;
  const name = entry.name.slice(0, -5);
  return modules.has(name) ? name : null;
}

/** Parses the English and staged copies of one module; returns `{ error }` when either is invalid. */
function readModulePair(localesDir, code, fileName) {
  try {
    return {
      refData: JSON.parse(readFileSync(join(localesDir, REF_LANG, fileName), 'utf8')),
      stagedData: JSON.parse(readFileSync(join(localesDir, code, fileName), 'utf8')),
    };
  } catch (error) {
    return { error: `locales/${code}/${fileName}: invalid JSON (${error.message})` };
  }
}

/** Validates one staged folder; unknown or unreadable entries fail closed. */
export function validateStagedLocale(code, localesDir = LOCALES_DIR) {
  const modules = new Set(englishModules(localesDir));
  const errors = [];
  const present = [];
  for (const entry of readdirSync(join(localesDir, code), { withFileTypes: true })) {
    const moduleName = moduleNameOf(entry, modules);
    const pair = moduleName ? readModulePair(localesDir, code, entry.name) : null;
    if (!pair) errors.push(`locales/${code}/${entry.name}: not an English module file`);
    else if (pair.error) errors.push(pair.error);
    else {
      present.push(moduleName);
      errors.push(...validateStagedModule(code, moduleName, pair.refData, pair.stagedData));
    }
  }
  return { code, modules: present.sort(), total: modules.size, errors };
}

/** Validates every staged folder under `localesDir`. */
export function validateStagedLocales(localesDir = LOCALES_DIR) {
  return getStagedLocales(localesDir).map((code) => validateStagedLocale(code, localesDir));
}
