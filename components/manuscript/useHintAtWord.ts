import { type RefObject, useLayoutEffect } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { boxOfLetter, placeBeside } from './hintPlace';
import type { MarkedWord } from './markedWord';

const leadsIn = (event: KeyboardEvent) => event.key === 'Enter' && event.altKey;

function goInto(hint: HTMLElement, event: KeyboardEvent): void {
  event.preventDefault();
  // An open list of names would take Enter as well.
  event.stopPropagation();
  hint.querySelector('button')?.focus();
}

interface HintParts {
  hintRef: RefObject<HTMLElement | null>;
  mirrorRef: RefObject<HTMLElement | null>;
  onLeave: (word: MarkedWord) => void;
}

/** Keeps the hint at its word, leads into it with Alt and Enter, and closes it with Escape. */
export function useHintAtWord(
  marked: MarkedWord | null,
  text: string,
  { hintRef, mirrorRef, onLeave }: HintParts,
): void {
  const { editorRef } = useManuscriptViewContext();
  useLayoutEffect(() => {
    if (!marked) return;
    const field = editorRef.current;
    const hint = hintRef.current;
    if (!field || !hint) return;
    const moveToWord = () => {
      const box = boxOfLetter(mirrorRef.current, text, marked.start);
      if (box) placeBeside(hint, box);
    };
    const onKey = (event: KeyboardEvent) => {
      if (leadsIn(event)) goInto(hint, event);
      if (event.key !== 'Escape') return;
      // The first Escape closes the hint and nothing behind it.
      event.stopPropagation();
      onLeave(marked);
    };
    moveToWord();
    field.addEventListener('scroll', moveToWord, { passive: true });
    window.addEventListener('resize', moveToWord);
    field.addEventListener('keydown', onKey);
    return () => {
      field.removeEventListener('scroll', moveToWord);
      window.removeEventListener('resize', moveToWord);
      field.removeEventListener('keydown', onKey);
    };
  }, [marked, text, editorRef, hintRef, mirrorRef, onLeave]);
}
