/**
 * The start page and the overviews of characters and worlds are what every writer sees first. A text
 * that is still the English source there is a gap, not a translation (#1484, #1602).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALES = join(__dirname, '../../../locales');
const FILES = ['dashboard.json', 'common.json', 'characters.json', 'worlds.json'];
const FIRST_SEEN =
  /^(dashboard|roster|characters\.(stats|search)|worlds\.(stats|search|heuristic))/;
/** One word can be the same in two languages ("Final", "Total"); a phrase is not. */
const ENGLISH_PHRASE = /[A-Za-z]{2,}[^A-Za-z]+[A-Za-z]{2,}/;

function texts(locale: string): Array<[string, string]> {
  return FILES.flatMap((file) =>
    Object.entries(JSON.parse(readFileSync(join(LOCALES, locale, file), 'utf8'))),
  ) as Array<[string, string]>;
}

const english = new Map(texts('en').filter(([key]) => FIRST_SEEN.test(key)));
const others = readdirSync(LOCALES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'en')
  .map((entry) => entry.name);

describe('texts of the start page and the overviews', () => {
  it.each(others)('are translated in %s', (locale) => {
    const untranslated = texts(locale)
      .filter(([key, text]) => {
        const source = english.get(key);
        return text === source && ENGLISH_PHRASE.test(text.replace(/\{\{.*?\}\}/g, ''));
      })
      .map(([key]) => key);
    expect(untranslated).toEqual([]);
  });
});
