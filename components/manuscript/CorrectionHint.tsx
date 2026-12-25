import { type FC, type RefObject, useMemo, useRef } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { LanguageToolMatch } from '../../services/languageToolService';
import { HintBox } from './HintBox';
import { type MarkedWord, markedWordAt, type SpellingRules } from './markedWord';
import { useHintAtWord } from './useHintAtWord';
import { useRestingCursor } from './useRestingCursor';

/** LanguageTool explains its findings itself. */
const titleOf = (marked: MarkedWord | null, t: (key: string) => string) =>
  marked?.match?.message ?? t('manuscript.spellcheck.didYouMean');

const withWord = (text: string, { start, end }: MarkedWord, word: string) =>
  text.slice(0, start) + word + text.slice(end);

/** The field has its new text in the next frame. */
function putCursor(fieldRef: RefObject<HTMLTextAreaElement | null>, cursor: number): void {
  requestAnimationFrame(() => {
    fieldRef.current?.focus({ preventScroll: true });
    fieldRef.current?.setSelectionRange(cursor, cursor);
  });
}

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
  const [place, leave] = useRestingCursor(editorRef, hintRef);
  const marked = useMemo(
    () =>
      place === null ? null : markedWordAt(text, place, { typos, matches, languageToolActive }),
    [text, place, typos, matches, languageToolActive],
  );
  useHintAtWord(marked, text, { hintRef, mirrorRef, onLeave: leave });

  const apply = (word: MarkedWord, replacement: string) => {
    if (word.match) onApplyMatch(word.match, replacement);
    else onChangeText(withWord(text, word, replacement));
    leave(null);
    putCursor(editorRef, word.start + replacement.length);
  };

  const goBack = (word: MarkedWord) => {
    leave(word);
    putCursor(editorRef, word.end);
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
          onLeave={() => goBack(marked)}
        />
      )}
    </>
  );
};
