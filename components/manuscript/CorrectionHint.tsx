import {
  type FC,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { LanguageToolMatch } from '../../services/languageToolService';
import { type MarkedWord, markedWordAt, type SpellingRules } from './markedWord';

/** Typing goes on over a word for a moment before the hint appears. */
const PAUSE = 400;

/** The place of a resting cursor in the field; `null` while typing, selecting or being elsewhere. */
function useRestingCursor(
  fieldRef: RefObject<HTMLTextAreaElement | null>,
  hintRef: RefObject<HTMLElement | null>,
) {
  const [place, setPlace] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      // The way into the hint leaves the field, but not the word.
      if (hintRef.current?.contains(document.activeElement)) return;
      clearTimeout(timer);
      setPlace(null);
      const field = fieldRef.current;
      if (!field || document.activeElement !== field) return;
      if (field.selectionStart !== field.selectionEnd) return;
      timer = setTimeout(() => setPlace(field.selectionStart), PAUSE);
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
  return [place, setPlace] as const;
}

/** Where a letter of the chapter is on the screen. The visible layer has one block for each line. */
function boxOfLetter(mirror: HTMLElement, text: string, offset: number): DOMRect | null {
  const before = text.slice(0, offset);
  const block = mirror.children[before.split('\n').length - 1];
  if (!block) return null;
  let rest = offset - (before.lastIndexOf('\n') + 1);
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (rest < length) {
      const range = document.createRange();
      range.setStart(node, rest);
      range.setEnd(node, rest + 1);
      return range.getBoundingClientRect();
    }
    rest -= length;
  }
  return null;
}

/** Moves with the arrow keys between the suggestions. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons.at((at + step) % buttons.length)?.focus();
}

interface CorrectionHintProps extends SpellingRules {
  mirrorRef: RefObject<HTMLDivElement | null>;
  onApplyMatch: (match: LanguageToolMatch, replacement: string) => void;
}

/** Offers corrections for the marked word at the cursor, so that a click on it still only places the cursor. */
export const CorrectionHint: FC<CorrectionHintProps> = ({
  typos,
  matches,
  languageToolActive,
  mirrorRef,
  onApplyMatch,
}) => {
  const { t, activeSection, editorRef, handleContentChange } = useManuscriptViewContext();
  const hintRef = useRef<HTMLFieldSetElement>(null);
  const [place, setPlace] = useRestingCursor(editorRef, hintRef);
  const text = activeSection?.content ?? '';
  const marked = useMemo(
    () =>
      place === null ? null : markedWordAt(text, place, { typos, matches, languageToolActive }),
    [text, place, typos, matches, languageToolActive],
  );

  useLayoutEffect(() => {
    const field = editorRef.current;
    if (!marked || !field) return;
    const moveToWord = () => {
      const hint = hintRef.current;
      const frame = hint?.offsetParent?.getBoundingClientRect();
      const box = mirrorRef.current && boxOfLetter(mirrorRef.current, text, marked.start);
      if (!hint || !frame || !box) return;
      const isVisible = box.bottom > frame.top && box.top < frame.bottom;
      hint.style.visibility = isVisible ? 'visible' : 'hidden';
      const below = box.bottom - frame.top + 4;
      const fitsBelow = below + hint.offsetHeight <= frame.height;
      hint.style.top = `${fitsBelow ? below : box.top - frame.top - hint.offsetHeight - 4}px`;
      const rightmost = frame.width - hint.offsetWidth - 8;
      hint.style.left = `${Math.max(8, Math.min(box.left - frame.left, rightmost))}px`;
    };
    const enter = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Enter' || !event.altKey) return;
      event.preventDefault();
      hintRef.current?.querySelector('button')?.focus();
    };
    moveToWord();
    field.addEventListener('scroll', moveToWord, { passive: true });
    window.addEventListener('resize', moveToWord);
    field.addEventListener('keydown', enter);
    return () => {
      field.removeEventListener('scroll', moveToWord);
      window.removeEventListener('resize', moveToWord);
      field.removeEventListener('keydown', enter);
    };
  }, [marked, text, editorRef, mirrorRef]);

  const backToField = (cursor: number) => {
    setPlace(null);
    // The field has its new text in the next frame.
    requestAnimationFrame(() => {
      editorRef.current?.focus({ preventScroll: true });
      editorRef.current?.setSelectionRange(cursor, cursor);
    });
  };

  const apply = ({ start, end, match }: MarkedWord, replacement: string) => {
    if (!activeSection) return;
    if (match) onApplyMatch(match, replacement);
    else
      handleContentChange(activeSection.id, text.slice(0, start) + replacement + text.slice(end));
    backToField(start + replacement.length);
  };

  const title = marked?.match?.message ?? t('manuscript.spellcheck.didYouMean');
  return (
    <>
      <p role="status" className="sr-only">
        {marked &&
          `${title} ${marked.suggestions.join(', ')}. ${t('manuscript.spellcheck.shortcut')}`}
      </p>
      {marked && (
        <fieldset
          ref={hintRef}
          aria-label={title}
          data-testid="correction-hint"
          onKeyDown={(event) => {
            if (event.key === 'Escape') backToField(marked.end);
            else moveFocus(event);
          }}
          className="absolute z-20 max-w-72 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-1 shadow-sc-lg"
        >
          <p className="px-2 pt-1 text-xs text-[var(--sc-text-secondary)]">{title}</p>
          {marked.suggestions.length === 0 && (
            <p className="px-2 py-1 text-sm text-[var(--sc-text-secondary)]">
              {t('writer.grammar.noSuggestions')}
            </p>
          )}
          <div className="flex flex-wrap">
            {marked.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => apply(marked, suggestion)}
                className="min-h-touch rounded-sc-md px-3 text-sm font-semibold text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-overlay)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
              >
                {suggestion}
              </button>
            ))}
          </div>
          <p className="px-2 pb-1 text-xs text-[var(--sc-text-secondary)] any-pointer-coarse:hidden">
            {t('manuscript.spellcheck.shortcut')}
          </p>
        </fieldset>
      )}
    </>
  );
};
