#!/usr/bin/env node
/**
 * Validates staged (inactive) locale folders: `locales/<code>/` directories without `common.json`.
 *
 * A complete locale exceeds one PR's size budget, so its translated modules land first in a folder
 * that every runtime/build consumer ignores (see getStagedLocales in scripts/i18n-locales.mjs) and
 * are activated later together with the registry entry and `common.json`. The ordinary parity gate
 * only checks active locales, so staged modules get their own, per-module check here: each file
 * must be a known English module with exactly that module's keys, a non-empty string wherever
 * English has a string, and the same `{{placeholder}}` multiset as English.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getModules, getStagedLocales, LOCALES_DIR, REF_LANG } from './i18n-locales.mjs';

const DOUBLE_BRACE = /\{\{(\p{L}[\p{L}\p{N}]*)\}\}/gu;
// QNBS-v3: same token rule as tests/unit/i18nPlaceholders.test.ts; the runtime renders a lone `{name}` literally.
const SINGLE_BRACE = /(?<!\{)\{\p{L}[\p{L}\p{N}]*\}(?!\})/u;

/** Sorted multiset of `{{token}}` names in a string. */
function placeholderTokens(value) {
  return [...value.matchAll(DOUBLE_BRACE)].map((m) => m[1]).sort();
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Compares one staged module against its English source. Returns a list of human-readable errors
 * (empty when the module is valid).
 */
export function validateStagedModule(code, moduleName, refData, stagedData) {
  const where = `locales/${code}/${moduleName}.json`;
  if (!isPlainObject(stagedData)) return [`${where}: top level must be a JSON object`];
  const errors = [];
  for (const key of Object.keys(refData)) {
    if (!Object.hasOwn(stagedData, key)) errors.push(`${where}: missing key "${key}"`);
  }
  for (const [key, value] of Object.entries(stagedData)) {
    if (!Object.hasOwn(refData, key)) {
      errors.push(`${where}: extra key "${key}" (not in ${REF_LANG}/${moduleName}.json)`);
      continue;
    }
    const refValue = refData[key];
    if (typeof refValue !== 'string') {
      if (typeof value !== typeof refValue) errors.push(`${where}: "${key}" has the wrong type`);
      continue;
    }
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${where}: "${key}" must be a non-empty string`);
      continue;
    }
    if (SINGLE_BRACE.test(value)) {
      errors.push(`${where}: "${key}" has a single-brace placeholder (use {{...}})`);
    }
    const expected = placeholderTokens(refValue).join(',');
    const actual = placeholderTokens(value).join(',');
    if (expected !== actual) {
      errors.push(`${where}: "${key}" placeholders [${actual}] differ from English [${expected}]`);
    }
  }
  return errors;
}

/** Validates one staged folder; unknown or unreadable entries fail closed. */
export function validateStagedLocale(code, localesDir = LOCALES_DIR) {
  const modules = new Set(getModules(localesDir));
  const errors = [];
  const present = [];
  for (const entry of readdirSync(join(localesDir, code), { withFileTypes: true })) {
    const moduleName = entry.name.endsWith('.json') ? entry.name.slice(0, -5) : null;
    if (!entry.isFile() || moduleName === null || !modules.has(moduleName)) {
      errors.push(`locales/${code}/${entry.name}: not an English module file`);
      continue;
    }
    let refData;
    let stagedData;
    try {
      refData = JSON.parse(readFileSync(join(localesDir, REF_LANG, entry.name), 'utf8'));
      stagedData = JSON.parse(readFileSync(join(localesDir, code, entry.name), 'utf8'));
    } catch (error) {
      errors.push(`locales/${code}/${entry.name}: invalid JSON (${error.message})`);
      continue;
    }
    present.push(moduleName);
    errors.push(...validateStagedModule(code, moduleName, refData, stagedData));
  }
  return { code, modules: present.sort(), total: modules.size, errors };
}

/** Validates every staged folder under `localesDir`. */
export function validateStagedLocales(localesDir = LOCALES_DIR) {
  return getStagedLocales(localesDir).map((code) => validateStagedLocale(code, localesDir));
}
