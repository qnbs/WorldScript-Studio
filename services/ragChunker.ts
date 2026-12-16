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

/** Splits text that does not fit the embedding window: at sentence ends, then between words, then between code points. */
class WindowSplitter {
  private readonly maxChars: number;

  constructor(maxChars: number) {
    this.maxChars = maxChars;
  }

  paragraphUnits(paragraph: string): ChunkUnit[] {
    const pieces =
      paragraph.length <= this.maxChars
        ? [paragraph]
        : splitSentences(paragraph).flatMap((s) =>
            s.length <= this.maxChars ? [s] : this.splitAtWhitespace(s),
          );
    return pieces.map((text, i) => ({ text, startsParagraph: i === 0 }));
  }

  /** Last resort for a sentence longer than the window: pack words, cutting a single overlong word. */
  private splitAtWhitespace(text: string): string[] {
    const parts: string[] = [];
    let current = '';
    for (const piece of text.split(' ').flatMap((word) => this.hardCut(word))) {
      if (current && current.length + 1 + piece.length > this.maxChars) {
        parts.push(current);
        current = '';
      }
      current = current ? `${current} ${piece}` : piece;
    }
    if (current) parts.push(current);
    return parts;
  }

  /** Cut a word longer than the window into pieces of at most `maxChars` UTF-16 units, never inside a surrogate pair. */
  private hardCut(word: string): string[] {
    if (word.length <= this.maxChars) return [word];
    const pieces: string[] = [];
    let piece = '';
    for (const codePoint of word) {
      if (piece.length + codePoint.length > this.maxChars) {
        pieces.push(piece);
        piece = '';
      }
      piece += codePoint;
    }
    if (piece) pieces.push(piece);
    return pieces;
  }
}

/** FNV-1a: a content-defined anchor, independent of where the unit sits in the section. */
function isAnchor(unit: ChunkUnit): boolean {
  let hash = 0x811c9dc5;
  for (let i = 0; i < unit.text.length; i++) {
    hash ^= unit.text.charCodeAt(i);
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
  const splitter = new WindowSplitter(maxChars);
  for (const unit of toParagraphs(content).flatMap((p) => splitter.paragraphUnits(p))) {
    const joined = join(current, unit);
    const overflows = current !== '' && joined.length > maxChars;
    if (overflows) chunks.push(current);
    current = overflows ? unit.text : joined;
    if (current.length >= MIN_CHUNK_CHARS && isAnchor(unit)) {
      chunks.push(current);
      current = '';
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
