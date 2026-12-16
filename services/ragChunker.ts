// QNBS-v3 (#1350): paragraph-anchored RAG chunks that fit the embedding window; an edit re-chunks only nearby text.

/** A chunk ends early only after an anchor unit once it holds at least this many characters. */
const MIN_CHUNK_CHARS = 200;
/** About one unit in four is an anchor, so packing re-synchronises within a few paragraphs after an edit. */
const ANCHOR_MODULUS = 4;

interface ChunkUnit {
  readonly text: string;
  /** True for the first unit of a paragraph; paragraphs are joined by a line break, sentences by a space. */
  readonly startsParagraph: boolean;
}

type SentenceSegmenter = new (
  locale?: string,
  options?: { granularity: 'sentence' },
) => { segment(text: string): Iterable<{ segment: string }> };

function splitSentences(text: string): string[] {
  const Segmenter = (Intl as { Segmenter?: SentenceSegmenter }).Segmenter;
  if (Segmenter) {
    const segments = new Segmenter(undefined, { granularity: 'sentence' }).segment(text);
    return Array.from(segments, (s) => s.segment.trim()).filter(Boolean);
  }
  // Every character belongs to a match: text up to and including a sentence end, or the unterminated rest.
  return (text.match(/[^.!?…]*[.!?…]+["'”’»)\]]*|[^.!?…]+$/gu) ?? [text])
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Cut a word longer than the window into pieces of at most `maxChars` UTF-16 units, never inside a surrogate pair. */
function hardCut(word: string, maxChars: number): string[] {
  if (word.length <= maxChars) return [word];
  const pieces: string[] = [];
  let piece = '';
  for (const codePoint of word) {
    if (piece.length + codePoint.length > maxChars) {
      pieces.push(piece);
      piece = '';
    }
    piece += codePoint;
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** Last resort for a sentence longer than the window: pack words, cutting a single overlong word. */
function splitAtWhitespace(text: string, maxChars: number): string[] {
  const parts: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    for (const piece of hardCut(word, maxChars)) {
      if (current && current.length + 1 + piece.length > maxChars) {
        parts.push(current);
        current = '';
      }
      current = current ? `${current} ${piece}` : piece;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function paragraphUnits(paragraph: string, maxChars: number): ChunkUnit[] {
  const pieces =
    paragraph.length <= maxChars
      ? [paragraph]
      : splitSentences(paragraph).flatMap((s) =>
          s.length <= maxChars ? [s] : splitAtWhitespace(s, maxChars),
        );
  return pieces.map((text, i) => ({ text, startsParagraph: i === 0 }));
}

/** FNV-1a: a content-defined anchor, independent of where the unit sits in the section. */
function isAnchor(text: string): boolean {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % ANCHOR_MODULUS === 0;
}

/** Non-empty paragraphs with their inner whitespace collapsed; the textarea separates paragraphs by line breaks. */
function toParagraphs(content: string): string[] {
  return content
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function join(current: string, unit: ChunkUnit): string {
  if (!current) return unit.text;
  return `${current}${unit.startsParagraph ? '\n' : ' '}${unit.text}`;
}

/**
 * Split plain section text into chunks of at most `maxChars` characters.
 * Chunks follow paragraph and sentence boundaries and end early only at content-defined anchors,
 * so editing one paragraph changes its chunk and at most a few after it, never every later chunk.
 */
export function buildParagraphChunks(content: string, maxChars: number): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const unit of toParagraphs(content).flatMap((p) => paragraphUnits(p, maxChars))) {
    const joined = join(current, unit);
    const overflows = current !== '' && joined.length > maxChars;
    if (overflows) chunks.push(current);
    current = overflows ? unit.text : joined;
    if (current.length >= MIN_CHUNK_CHARS && isAnchor(unit.text)) {
      chunks.push(current);
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
