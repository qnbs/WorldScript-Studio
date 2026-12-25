import type { LanguageToolMatch } from '../../services/languageToolService';

export interface KeyedParagraph {
  key: number;
  text: string;
}

/**
 * Carries the keys of unchanged paragraphs over an edit, so that adding or removing a paragraph in the middle
 * does not rewrite every paragraph after it.
 */
export function keyParagraphs(
  previous: readonly KeyedParagraph[],
  texts: readonly string[],
  createKey: () => number,
): KeyedParagraph[] {
  const shared = Math.min(previous.length, texts.length);
  let head = 0;
  while (head < shared && previous[head]?.text === texts[head]) head += 1;
  let tail = 0;
  while (tail < shared - head && previous.at(-1 - tail)?.text === texts.at(-1 - tail)) tail += 1;

  const changedKeys = previous.slice(head, previous.length - tail).map(({ key }) => key);
  const changed = texts
    .slice(head, texts.length - tail)
    .map((text, index) => ({ key: changedKeys[index] ?? createKey(), text }));
  return [...previous.slice(0, head), ...changed, ...previous.slice(previous.length - tail)];
}

export type MatchedParagraphs = ReadonlyMap<
  number,
  { start: number; matches: LanguageToolMatch[] }
>;
export const NO_MATCHES: MatchedParagraphs = new Map();

/** The matches for a block, and always the same empty list for a block without any, so that it is not drawn again. */
export function matchesInBlock(
  block: readonly KeyedParagraph[],
  matched: MatchedParagraphs,
): MatchedParagraphs {
  return block.some(({ key }) => matched.has(key)) ? matched : NO_MATCHES;
}

/** Groups LanguageTool matches by the paragraph they start in, with that paragraph's offset in the chapter. */
export function matchesByParagraph(
  paragraphs: readonly KeyedParagraph[],
  matches: readonly LanguageToolMatch[],
): Map<number, { start: number; matches: LanguageToolMatch[] }> {
  const words = [...matches].sort((a, b) => a.offset - b.offset);
  const result = new Map<number, { start: number; matches: LanguageToolMatch[] }>();
  let start = 0;
  let next = 0;
  for (const { key, text } of paragraphs) {
    const end = start + text.length;
    const first = next;
    while ((words[next]?.offset ?? Number.POSITIVE_INFINITY) <= end) next += 1;
    if (next > first) result.set(key, { start, matches: words.slice(first, next) });
    start = end + 1;
  }
  return result;
}
