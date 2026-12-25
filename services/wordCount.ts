const isSpace = (char: string | undefined): boolean => char === undefined || /\s/.test(char);

const countAll = (text: string): number => text.match(/\S+/g)?.length ?? 0;

const CHUNK = 4096;

/** Length of the common beginning of two texts. Whole chunks are compared first because that is much faster. */
function sharedStart(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let at = 0;
  while (at + CHUNK <= limit && a.slice(at, at + CHUNK) === b.slice(at, at + CHUNK)) at += CHUNK;
  while (at < limit && a[at] === b[at]) at += 1;
  return at;
}

function sharedEnd(a: string, b: string, limit: number): number {
  let length = 0;
  while (
    length + CHUNK <= limit &&
    a.slice(a.length - length - CHUNK, a.length - length) ===
      b.slice(b.length - length - CHUNK, b.length - length)
  ) {
    length += CHUNK;
  }
  while (length < limit && a[a.length - 1 - length] === b[b.length - 1 - length]) length += 1;
  return length;
}

/**
 * Counts words like `text.split(/\s+/)`, but remembers the last text, so that after an edit only the changed place is
 * counted again. A counter belongs to one text that is edited over time.
 */
export function createWordCounter(): (text: string) => number {
  let known = { text: '', words: 0 };
  return (text) => {
    if (text === known.text) return known.words;
    const before = known.text;
    let start = sharedStart(before, text);
    let end = sharedEnd(before, text, Math.min(before.length, text.length) - start);
    // The window has to begin and end between two words, or a word would be cut in half.
    while (start > 0 && !isSpace(text[start - 1])) start -= 1;
    while (end > 0 && !isSpace(text[text.length - end])) end -= 1;
    const words =
      known.words -
      countAll(before.slice(start, before.length - end)) +
      countAll(text.slice(start, text.length - end));
    known = { text, words };
    return words;
  };
}

const KEPT = 8;
const recent: { text: string; count: (text: string) => number }[] = [];

/** Words of a chapter. Several places ask for the same text on every key, and only the first one has to count (#1348). */
export function countWords(text: string): number {
  if (text === '') return 0;
  const same = recent.find((entry) => entry.text === text);
  // Otherwise continue from an earlier state of this text: about as long, with the same beginning or the same end.
  const entry = same ??
    recent.find(
      (known) =>
        Math.abs(known.text.length - text.length) <= CHUNK &&
        (known.text.slice(0, 32) === text.slice(0, 32) ||
          known.text.slice(-32) === text.slice(-32)),
    ) ?? { text: '', count: createWordCounter() };
  const words = entry.count(text);
  entry.text = text;
  if (recent[0] !== entry) {
    const at = recent.indexOf(entry);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(entry);
    recent.length = Math.min(recent.length, KEPT);
  }
  return words;
}
