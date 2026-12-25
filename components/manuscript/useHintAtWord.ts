import { type RefObject, useLayoutEffect } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { boxOfLetter, placeBeside } from './hintPlace';
import type { MarkedWord } from './markedWord';

const leadsIn = (event: KeyboardEvent) => event.key === 'Enter' && event.altKey;

function goInto(hint: HTMLElement, event: KeyboardEvent): void {
  if (!leadsIn(event)) return;
  event.preventDefault();
  hint.querySelector('button')?.focus();
}

/** Keeps the hint at its word, and leads into it with Alt and Enter. */
export function useHintAtWord(
  marked: MarkedWord | null,
  text: string,
  hintRef: RefObject<HTMLElement | null>,
  mirrorRef: RefObject<HTMLElement | null>,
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
    const enter = (event: KeyboardEvent) => goInto(hint, event);
    moveToWord();
    field.addEventListener('scroll', moveToWord, { passive: true });
    window.addEventListener('resize', moveToWord);
    field.addEventListener('keydown', enter);
    return () => {
      field.removeEventListener('scroll', moveToWord);
      window.removeEventListener('resize', moveToWord);
      field.removeEventListener('keydown', enter);
    };
  }, [marked, text, editorRef, hintRef, mirrorRef]);
}
