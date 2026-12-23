import type { FC, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { memo, useMemo, useRef } from 'react';
import type { LanguageToolMatch } from '../../services/languageToolService';
import { type KeyedParagraph, keyParagraphs, matchesByParagraph } from './mirrorParagraphs';

export type SpellErrorHandler = (
  event: MouseEvent,
  word: string,
  match?: LanguageToolMatch,
) => void;

interface HighlightRules {
  characterNames: ReadonlySet<string>;
  worldNames: ReadonlySet<string>;
  typos: Readonly<Record<string, string>>;
  /** With LanguageTool active its matches decide; otherwise the static typo list does. */
  languageToolActive: boolean;
  onSpellError: SpellErrorHandler;
}

interface ParagraphProps extends HighlightRules {
  text: string;
  isLast: boolean;
  /** Offset of the paragraph in the chapter; 0 without matches, so typing above it does not re-render it. */
  start: number;
  matches: readonly LanguageToolMatch[] | undefined;
}

const TOKEN = /([@#][\w\s]+?)(?=[.,:;!?\s]|$)|(\b[\wÀ-ſ']+\b)/g;

const SpellError: FC<{
  word: string;
  match: LanguageToolMatch | undefined;
  onSpellError: SpellErrorHandler;
}> = ({ word, match, onSpellError }) => {
  // QNBS-v3: the keyboard path derives the popover position from the word itself, since a KeyboardEvent has no pointer position.
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const synthetic = { clientX: rect.left, clientY: rect.bottom, stopPropagation: () => {} };
    onSpellError(synthetic as MouseEvent, word, match);
  };
  return (
    <button
      type="button"
      className="spell-error bg-transparent border-0 p-0 font-[inherit] text-[inherit]"
      onClick={(event) => onSpellError(event, word, match)}
      onKeyDown={handleKeyDown}
    >
      {word}
    </button>
  );
};

function mentionClass(mention: string, rules: HighlightRules): string | null {
  const name = mention.substring(1).toLowerCase();
  if (mention.startsWith('@')) {
    return rules.characterNames.has(name) ? 'mention-pill mention-pill-character' : null;
  }
  return rules.worldNames.has(name) ? 'mention-pill mention-pill-world' : null;
}

function highlight(token: RegExpExecArray, key: number, props: ParagraphProps): ReactNode | null {
  const [, mention, word] = token;
  if (mention) {
    const className = mentionClass(mention, props);
    return className ? (
      <span key={key} className={className}>
        {mention}
      </span>
    ) : null;
  }
  if (!word) return null;
  const offset = props.start + token.index;
  const match = props.matches?.find((m) => m.offset === offset && m.matchedText === word);
  const isListedTypo = !props.languageToolActive && Object.hasOwn(props.typos, word.toLowerCase());
  if (!match && !isListedTypo) return null;
  return <SpellError key={key} word={word} match={match} onSpellError={props.onSpellError} />;
}

/** Only highlights become nodes; the text between them stays in single text nodes (#1348). */
function renderParagraph(props: ParagraphProps): ReactNode[] {
  const { text } = props;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let highlights = 0;
  for (const token of text.matchAll(TOKEN)) {
    const node = highlight(token, highlights, props);
    if (!node) continue;
    highlights += 1;
    if (token.index > lastIndex) parts.push(text.substring(lastIndex, token.index));
    parts.push(node);
    lastIndex = token.index + token[0].length;
  }
  if (lastIndex < text.length) parts.push(text.substring(lastIndex));
  return parts;
}

const MirrorParagraph: FC<ParagraphProps> = memo((props) => {
  // A line break at the end of a block adds no line of its own, but it gives an empty paragraph its height.
  const lineEnd = props.isLast ? props.text === '' && <br /> : '\n';
  return (
    <div>
      {renderParagraph(props)}
      {lineEnd}
    </div>
  );
});
MirrorParagraph.displayName = 'MirrorParagraph';

function useKeyedParagraphs(content: string): KeyedParagraph[] {
  const state = useRef<{ paragraphs: KeyedParagraph[]; nextKey: number }>({
    paragraphs: [],
    nextKey: 0,
  });
  return useMemo(() => {
    const current = state.current;
    current.paragraphs = keyParagraphs(current.paragraphs, content.split('\n'), () => {
      current.nextKey += 1;
      return current.nextKey;
    });
    return current.paragraphs;
  }, [content]);
}

interface EditorHighlightMirrorProps extends HighlightRules {
  content: string;
  matches: readonly LanguageToolMatch[];
}

/**
 * The visible text behind the transparent textarea. One block per paragraph keeps the browser from laying out the
 * whole chapter again for every typed character (#1348).
 */
export const EditorHighlightMirror: FC<EditorHighlightMirrorProps> = memo(
  ({ content, matches, ...rules }) => {
    const paragraphs = useKeyedParagraphs(content);
    const matched = useMemo(
      () => matchesByParagraph(paragraphs, rules.languageToolActive ? matches : []),
      [paragraphs, matches, rules.languageToolActive],
    );
    return paragraphs.map(({ key, text }, index) => (
      <MirrorParagraph
        key={key}
        {...rules}
        text={text}
        isLast={index === paragraphs.length - 1}
        start={matched.get(key)?.start ?? 0}
        matches={matched.get(key)?.matches}
      />
    ));
  },
);
EditorHighlightMirror.displayName = 'EditorHighlightMirror';
