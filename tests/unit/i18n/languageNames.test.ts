// @vitest-environment node
/**
 * QNBS-v3: the language selector shows `portal.language.names.<code>` in the current UI language.
 * Pins that every registered locale has a name in every shipped bundle and that locales written in
 * a non-Latin script never fall back to English names (the ar/he selector listed "German", "Greek").
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALE_CODES, LOCALES } from '../../../i18n/locales';

const PREFIX = 'portal.language.names.';

function loadBundle(lang: string): Record<string, unknown> {
  const path = join(process.cwd(), 'public', 'locales', lang, 'bundle.json');
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

function languageNames(lang: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(loadBundle(lang))
      .filter(([key, value]) => key.startsWith(PREFIX) && typeof value === 'string')
      .map(([key, value]) => [key.slice(PREFIX.length), value as string]),
  );
}

describe('language names in the selector', () => {
  it.each(LOCALE_CODES)('bundle "%s" names every registered locale', (lang) => {
    const names = languageNames(lang);
    const missing = LOCALE_CODES.filter((code) => !names[code]?.trim());
    expect(missing).toEqual([]);
  });

  it.each(LOCALES.filter((l) => l.script !== 'latin').map((l) => l.code))(
    'non-Latin bundle "%s" has no ASCII-only language names',
    (lang) => {
      const englishOnly = Object.entries(languageNames(lang))
        .filter(([, name]) => /^[\x20-\x7e]+$/.test(name))
        .map(([code, name]) => `${code}=${name}`);
      expect(englishOnly).toEqual([]);
    },
  );
});
