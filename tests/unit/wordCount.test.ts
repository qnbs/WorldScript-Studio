import { describe, expect, it } from 'vitest';
import { countWords, createWordCounter } from '../../services/wordCount';

const plain = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** A small repeatable random source, so that a failure can be reproduced. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state % below;
  };
}

const PIECES = [
  'a',
  'ß',
  ' ',
  '\n',
  'Größe',
  ' über ',
  '\u00a0',
  '  ',
  '😀',
  'Wort Wort',
  '\n\n',
  '',
];

describe('counting words after an edit', () => {
  it.each([1, 2, 3, 4])('agrees with a full count after 400 random edits (seed %i)', (seed) => {
    const next = random(seed);
    const count = createWordCounter();
    // Longer than a comparison chunk, so that the edits hit both sides of its borders.
    let text = 'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.\n'.repeat(150);
    for (let i = 0; i < 400; i++) {
      const at = next(text.length + 1);
      const removed = next(4) === 0 ? next(5000) : next(6);
      text = text.slice(0, at) + PIECES[next(PIECES.length)] + text.slice(at + removed);
      expect(count(text)).toBe(plain(text));
      expect(countWords(text)).toBe(plain(text));
    }
  });

  it('agrees with a full count at both ends and in the middle of a long chapter', () => {
    const line = 'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.\n';
    const long = line.repeat(400);
    for (const at of [0, 3, 4096, 12_000, long.length - 4096, long.length]) {
      const count = createWordCounter();
      count(long);
      const edited = `${long.slice(0, at)}Flut und ${long.slice(at)}`;
      expect(count(edited)).toBe(plain(edited));
      expect(count(long)).toBe(plain(long));
    }
  });

  it.each([
    ['joins two words', 'eins zwei', 'einszwei', 1],
    ['splits a word', 'einszwei', 'eins zwei', 2],
    ['repeats the same letters', 'aa aa', 'aa aa aa', 3],
    ['empties the text', 'eins zwei', '', 0],
    ['replaces everything', 'eins', 'ganz anderer Text', 3],
  ])('%s', (_name, before, after, words) => {
    const count = createWordCounter();
    count(before);
    expect(count(after)).toBe(words);
  });

  it('keeps chapters apart that begin alike', () => {
    const start = 'Kapitel über das Watt und die Flut am Abend. ';
    for (let i = 0; i < 20; i++) {
      const text = `${start}${'Wort '.repeat(i)}`;
      expect(countWords(text)).toBe(plain(text));
    }
  });
});
