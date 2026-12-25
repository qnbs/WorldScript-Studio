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
import { boxOfLetter, placeBeside } from './hintPlace';
import { type MarkedWord, markedWordAt, type SpellingRules } from './markedWord';

/** Typing goes on over a word for a moment before the hint appears. */
const PAUSE = 400;

/** The cursor, unless the field is left or something is selected. */
function cursorIn(field: HTMLTextAreaElement | null): number | null {
  if (!field || document.activeElement !== field) return null;
  return field.selectionStart === field.selectionEnd ? field.selectionStart : null;
}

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
      const cursor = cursorIn(fieldRef.current);
      if (cursor !== null) timer = setTimeout(() => setPlace(cursor), PAUSE);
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

/** Moves with the arrow keys between the suggestions. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  buttons.at((at + step) % buttons.length)?.focus();
}

function goInto(hint: HTMLElement | null, event: globalThis.KeyboardEvent): void {
  if (event.key !== 'Enter' || !event.altKey) return;
  event.preventDefault();
  hint?.querySelector('button')?.focus();
}

/** Keeps the hint at its word, and leads into it with Alt and Enter. */
function useHintAtWord(
  marked: MarkedWord | null,
  text: string,
  hintRef: RefObject<HTMLElement | null>,
  mirrorRef: RefObject<HTMLElement | null>,
): void {
  const { editorRef } = useManuscriptViewContext();
  useLayoutEffect(() => {
    const field = editorRef.current;
    if (!marked || !field) return;
    const moveToWord = () => {
      const box = boxOfLetter(mirrorRef.current, text, marked.start);
      if (box && hintRef.current) placeBeside(hintRef.current, box);
    };
    const enter = (event: globalThis.KeyboardEvent) => goInto(hintRef.current, event);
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

/** LanguageTool explains its findings itself. */
const titleOf = (marked: MarkedWord | null, t: (key: string) => string) =>
  marked?.match?.message ?? t('manuscript.spellcheck.didYouMean');

interface HintBoxProps {
  title: string;
  suggestions: readonly string[];
  hintRef: RefObject<HTMLFieldSetElement | null>;
  onChoose: (suggestion: string) => void;
  onLeave: () => void;
}

const HintBox: FC<HintBoxProps> = ({ title, suggestions, hintRef, onChoose, onLeave }) => {
  const { t } = useManuscriptViewContext();
  return (
    <fieldset
      ref={hintRef}
      aria-label={title}
      data-testid="correction-hint"
      onKeyDown={(event) => (event.key === 'Escape' ? onLeave() : moveFocus(event))}
      className="absolute z-20 max-w-72 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-1 shadow-sc-lg"
    >
      <p className="px-2 pt-1 text-xs text-[var(--sc-text-secondary)]">{title}</p>
      {suggestions.length === 0 && (
        <p className="px-2 py-1 text-sm text-[var(--sc-text-secondary)]">
          {t('writer.grammar.noSuggestions')}
        </p>
      )}
      <div className="flex flex-wrap gap-1 px-1 py-1.5">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => onChoose(suggestion)}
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
  );
};

interface CorrectionHintProps extends SpellingRules {
  mirrorRef: RefObject<HTMLDivElement | null>;
  text: string;
  onChangeText: (text: string) => void;
  onApplyMatch: (match: LanguageToolMatch, replacement: string) => void;
}

/** Offers corrections for the marked word at the cursor, so that a click on it still only places the cursor. */
export const CorrectionHint: FC<CorrectionHintProps> = ({
  typos,
  matches,
  languageToolActive,
  mirrorRef,
  text,
  onChangeText,
  onApplyMatch,
}) => {
  const { t, editorRef } = useManuscriptViewContext();
  const hintRef = useRef<HTMLFieldSetElement>(null);
  const [place, setPlace] = useRestingCursor(editorRef, hintRef);
  const marked = useMemo(
    () =>
      place === null ? null : markedWordAt(text, place, { typos, matches, languageToolActive }),
    [text, place, typos, matches, languageToolActive],
  );
  useHintAtWord(marked, text, hintRef, mirrorRef);

  const backToField = (cursor: number) => {
    setPlace(null);
    // The field has its new text in the next frame.
    requestAnimationFrame(() => {
      editorRef.current?.focus({ preventScroll: true });
      editorRef.current?.setSelectionRange(cursor, cursor);
    });
  };

  const apply = ({ start, end, match }: MarkedWord, replacement: string) => {
    if (match) onApplyMatch(match, replacement);
    else onChangeText(text.slice(0, start) + replacement + text.slice(end));
    backToField(start + replacement.length);
  };

  const title = titleOf(marked, t);
  return (
    <>
      {/* A status is only read out when it was there before its text. */}
      <p role="status" className="sr-only">
        {marked &&
          `${title} ${marked.suggestions.join(', ')}. ${t('manuscript.spellcheck.shortcut')}`}
      </p>
      {marked && (
        <HintBox
          title={title}
          suggestions={marked.suggestions}
          hintRef={hintRef}
          onChoose={(suggestion) => apply(marked, suggestion)}
          onLeave={() => backToField(marked.end)}
        />
      )}
    </>
  );
};
