import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

/** Typing goes on over a word for a moment before the hint appears. */
const PAUSE = 400;

const cursorOf = ({ selectionStart, selectionEnd }: HTMLTextAreaElement): number | null =>
  selectionStart === selectionEnd ? selectionStart : null;

/** The cursor, unless the field is left or something is selected. */
function cursorIn(field: HTMLTextAreaElement | null): number | null {
  if (!field || document.activeElement !== field) return null;
  return cursorOf(field);
}

type Range = Readonly<{ start: number; end: number }>;

const isIn = (range: Range | null, place: number) =>
  range !== null && range.start <= place && place <= range.end;

/**
 * The place of a resting cursor in the field; `null` while typing, selecting or being elsewhere.
 * After `leave(word)` it stays `null` until the cursor rests outside that word.
 */
export function useRestingCursor(
  fieldRef: RefObject<HTMLTextAreaElement | null>,
  hintRef: RefObject<HTMLElement | null>,
) {
  const [place, setPlace] = useState<number | null>(null);
  const left = useRef<Range | null>(null);
  const leave = useCallback((word: Range | null) => {
    left.current = word;
    setPlace(null);
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const rest = (cursor: number) => {
      if (isIn(left.current, cursor)) return;
      left.current = null;
      setPlace(cursor);
    };
    const update = () => {
      // The way into the hint leaves the field, but not the word.
      if (hintRef.current?.contains(document.activeElement)) return;
      clearTimeout(timer);
      setPlace(null);
      const cursor = cursorIn(fieldRef.current);
      if (cursor !== null) timer = setTimeout(() => rest(cursor), PAUSE);
    };
    const later = () => setTimeout(update, 0);
    document.addEventListener('selectionchange', update);
    document.addEventListener('focusout', later);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('focusout', later);
    };
  }, [fieldRef, hintRef]);
  return [place, leave] as const;
}
