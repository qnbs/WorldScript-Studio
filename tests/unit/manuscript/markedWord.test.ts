import { describe, expect, it } from 'vitest';
import { markedWordAt, typosOf } from '../../../components/manuscript/markedWord';
import type { LanguageToolMatch } from '../../../services/languageToolService';

const typos = { teh: 'the', größ: 'groß' };
const plain = { typos, matches: [], languageToolActive: false };

const finding = (offset: number, matchedText: string, replacements: string[]) =>
  ({
    offset,
    length: matchedText.length,
    matchedText,
    replacements,
    message: 'why',
  }) as unknown as LanguageToolMatch;

describe('markedWordAt', () => {
  const text = 'one teh two\nGröß teh';

  it.each([4, 5, 6, 7])('finds the word with the cursor at %i, also at its edges', (place) => {
    expect(markedWordAt(text, place, plain)).toEqual({
      word: 'teh',
      start: 4,
      end: 7,
      suggestions: ['the'],
    });
  });

  it.each([0, 3, 9, 11])('finds nothing at %i', (place) => {
    expect(markedWordAt(text, place, plain)).toBeNull();
  });

  it('keeps words with umlauts whole and tells equal words apart', () => {
    expect(markedWordAt(text, 13, plain)).toMatchObject({ word: 'Größ', start: 12 });
    expect(markedWordAt(text, text.length, plain)).toMatchObject({ word: 'teh', start: 17 });
  });

  it('does not mistake words like "constructor" for typos', () => {
    expect(markedWordAt('constructor', 3, plain)).toBeNull();
  });

  it('keeps the capital letter of the word', () => {
    expect(markedWordAt('Teh end', 1, plain)?.suggestions).toEqual(['The']);
    expect(markedWordAt('teh end', 1, plain)?.suggestions).toEqual(['the']);
    expect(markedWordAt('TEH END', 1, plain)?.suggestions).toEqual(['THE']);
  });

  it('never marks words that can be right (#1491)', () => {
    const right = ['das', 'dass', 'seit', 'seid', 'wieder', 'wider', 'maschine', 'haken'];
    for (const word of right) expect(typosOf('de')).not.toHaveProperty(word);
    for (const word of ['its', 'your', 'there', 'then', 'cant', 'accommodate'])
      expect(typosOf('en')).not.toHaveProperty(word);
    expect(typosOf('fr')).toEqual({});
  });

  it('follows LanguageTool alone when it is active', () => {
    const match = finding(0, 'one', ['a', 'b', 'c', 'd', 'e', 'f']);
    const rules = { typos, matches: [match], languageToolActive: true };
    expect(markedWordAt(text, 2, rules)).toEqual({
      word: 'one',
      start: 0,
      end: 3,
      match,
      suggestions: ['a', 'b', 'c', 'd', 'e'],
    });
    expect(markedWordAt(text, 5, rules)).toBeNull();
  });

  it('ignores a finding that no longer fits the text', () => {
    const rules = { typos, matches: [finding(1, 'one', ['a'])], languageToolActive: true };
    expect(markedWordAt(text, 2, rules)).toBeNull();
  });
});
