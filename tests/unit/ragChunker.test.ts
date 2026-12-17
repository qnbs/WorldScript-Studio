// QNBS-v3 (#1350): RAG chunks fit the embedding window, lose no text, and a local edit re-chunks only nearby text.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDING_MAX_INPUT_CHARS } from '../../services/ai/embeddingLimits';
import { buildParagraphChunks } from '../../services/ragChunker';

const MAX = EMBEDDING_MAX_INPUT_CHARS;

/** Deterministic manuscript: paragraphs of 2–9 sentences, sentences of 4–16 words. */
function manuscript(paragraphs: number, seed = 7): string[] {
  let state = seed;
  const next = (n: number) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state % n;
  };
  const vocab = [
    'river',
    'lantern',
    'quiet',
    'storm',
    'letter',
    'harbor',
    'ash',
    'mirror',
    'Mara',
    'Ilyas',
  ];
  return Array.from({ length: paragraphs }, () =>
    Array.from({ length: 2 + next(8) }, () => {
      const words = Array.from({ length: 4 + next(13) }, () => vocab[next(vocab.length)]);
      return `${words.join(' ')}.`;
    }).join(' '),
  );
}

const words = (text: string) => text.split(/\s+/).filter(Boolean);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildParagraphChunks', () => {
  it('keeps every chunk within the embedding window and loses or repeats no word', () => {
    const text = manuscript(120).join('\n\n');
    const chunks = buildParagraphChunks(text, MAX);
    expect(chunks.length).toBeGreaterThan(10);
    expect(chunks.every((c) => c.length > 0 && c.length <= MAX)).toBe(true);
    expect(chunks.flatMap(words)).toEqual(words(text));
  });

  it('re-chunks only the edited chunk and a few after it, not every later chunk', () => {
    const paragraphs = manuscript(120);
    const before = buildParagraphChunks(paragraphs.join('\n'), MAX);
    const edited = [...paragraphs];
    edited[60] = `Suddenly ${edited[60]}`;
    const after = buildParagraphChunks(edited.join('\n'), MAX);

    const previous = new Set(before);
    const changed = after.filter((c) => !previous.has(c));
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length).toBeLessThanOrEqual(4);
    // QNBS-v3: everything before the edited paragraph is byte-identical, so those embeddings are cache hits.
    const firstChanged = after.findIndex((c) => !previous.has(c));
    expect(after.slice(0, firstChanged)).toEqual(before.slice(0, firstChanged));
  });

  it('re-synchronises after an edit even when many short paragraphs share each chunk', () => {
    // QNBS-v3: greedy packing alone would shift every later boundary here; the content-defined anchors stop that.
    const lines = manuscript(400, 11).map((p) => p.split('. ')[0] ?? p);
    const before = buildParagraphChunks(lines.join('\n'), MAX);
    const edited = [...lines];
    edited[100] = `${edited[100]} again and again`;
    const after = buildParagraphChunks(edited.join('\n'), MAX);
    const previous = new Set(before);
    expect(before.length).toBeGreaterThan(20);
    expect(after.filter((c) => !previous.has(c)).length).toBeLessThanOrEqual(4);
  });

  it('splits an overlong paragraph at sentence ends', () => {
    const sentence = `${'The harbor lantern swung in the storm'.repeat(2)}.`;
    const paragraph = Array(12).fill(sentence).join(' ');
    const chunks = buildParagraphChunks(paragraph, MAX);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= MAX && c.endsWith('.'))).toBe(true);
  });

  it('falls back to whitespace and then to hard cuts for text without sentence ends', () => {
    const run = 'x'.repeat(MAX * 2 + 10);
    const chunks = buildParagraphChunks(`${'word '.repeat(300)}${run}`, MAX);
    expect(chunks.every((c) => c.length <= MAX)).toBe(true);
    expect(chunks.join('').replace(/\s+/g, '')).toBe(`${'word'.repeat(300)}${run}`);
  });

  it('never cuts a surrogate pair when hard-cutting a run without spaces', () => {
    // QNBS-v3: 'a' shifts every 😀 (two UTF-16 units) onto an odd offset, so a cut at exactly 512 units would split one.
    const run = `a${'😀'.repeat(400)}`;
    const chunks = buildParagraphChunks(run, MAX);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= MAX && c.isWellFormed())).toBe(true);
    expect(chunks.join('')).toBe(run);
  });

  it('splits sentences with a regex when Intl.Segmenter is unavailable', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    const text = Array(8).fill(manuscript(1, 3)[0]).join(' ');
    const chunks = buildParagraphChunks(text, MAX);
    expect(chunks.every((c) => c.length <= MAX)).toBe(true);
    expect(chunks.flatMap(words)).toEqual(words(text));
  });

  it('keeps leading punctuation of an overlong paragraph in the regex fallback', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    const text = `... ${'word '.repeat(200).trim()}. Then “quiet”… and more`;
    const chunks = buildParagraphChunks(text, MAX);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flatMap(words)).toEqual(words(text));
  });

  it('joins paragraphs with a line break and ignores blank lines', () => {
    expect(buildParagraphChunks('\n\nFirst line.\n\n\nSecond line.\n', MAX)).toEqual([
      'First line.\nSecond line.',
    ]);
    expect(buildParagraphChunks('  \n\t\n', MAX)).toEqual([]);
  });
});
