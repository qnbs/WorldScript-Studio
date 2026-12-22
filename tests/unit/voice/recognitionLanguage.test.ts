/** Tests for services/voice/recognitionLanguage.ts (#1475). */
import { describe, expect, it } from 'vitest';
import { LOCALE_CODES } from '../../../i18n/locales';
import { recognitionLanguage } from '../../../services/voice/recognitionLanguage';

describe('recognitionLanguage', () => {
  it.each([
    ['fr', ['de-DE', 'en'], 'fr-FR'],
    ['de', ['en-US', 'de-AT'], 'de-AT'],
    ['en', ['en'], 'en-US'],
    ['', ['de-DE'], 'en-US'],
    ['xx', [], 'en-US'],
  ])('app language %j with %j is %s', (app, preferred, expected) => {
    expect(recognitionLanguage(app, preferred)).toBe(expected);
  });

  it('every app language has its own tag', () => {
    for (const code of LOCALE_CODES) {
      expect(recognitionLanguage(code, []).startsWith(`${code}-`)).toBe(true);
    }
  });
});
