import type { LanguageToolMatch } from '../../services/languageToolService';

const TYPOS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: {
    teh: 'the',
    recieve: 'receive',
    seperate: 'separate',
    occured: 'occurred',
    definately: 'definitely',
    wierd: 'weird',
    wich: 'which',
    thier: 'their',
    alot: 'a lot',
    dont: "don't",
  },
  de: {
    warscheinlich: 'wahrscheinlich',
    nähmlich: 'nämlich',
    standart: 'Standard',
    vorraus: 'voraus',
    packet: 'Paket',
    entgültig: 'endgültig',
    rythmus: 'Rhythmus',
  },
};

/** Only spellings that are never right: a list cannot tell "das" from "dass" or "its" from "it's" (#1491). */
export const typosOf = (language: string): Readonly<Record<string, string>> =>
  TYPOS[language] ?? {};

function likeWritten(word: string, suggestion: string): string {
  const first = word.charAt(0);
  if (first === first.toLowerCase()) return suggestion;
  if (word.length > 1 && word === word.toUpperCase()) return suggestion.toUpperCase();
  return suggestion.charAt(0).toUpperCase() + suggestion.slice(1);
}

export interface MarkedWord {
  word: string;
  start: number;
  end: number;
  suggestions: readonly string[];
  /** Set for a finding of LanguageTool, which explains itself. */
  match?: LanguageToolMatch;
}

export interface SpellingRules {
  typos: Readonly<Record<string, string>>;
  matches: readonly LanguageToolMatch[];
  /** With LanguageTool active its findings decide; otherwise the static typo list does. */
  languageToolActive: boolean;
}

const WORD_LETTER = /[\wÀ-ſ']/;
const MOST_SUGGESTIONS = 5;

function wordAround(text: string, place: number): { start: number; end: number } {
  let start = place;
  let end = place;
  while (start > 0 && WORD_LETTER.test(text.charAt(start - 1))) start -= 1;
  while (end < text.length && WORD_LETTER.test(text.charAt(end))) end += 1;
  return { start, end };
}

function foundByLanguageTool(
  text: string,
  place: number,
  matches: readonly LanguageToolMatch[],
): MarkedWord | null {
  const match = matches.find(({ offset, length }) => offset <= place && place <= offset + length);
  if (!match) return null;
  const { offset: start, length, matchedText: word, replacements } = match;
  const end = start + length;
  // The findings belong to a moment ago; one that no longer fits the text is not shown.
  if (text.slice(start, end) !== word) return null;
  return { word, start, end, match, suggestions: replacements.slice(0, MOST_SUGGESTIONS) };
}

/** The marked word the cursor is in or directly beside. */
export function markedWordAt(text: string, place: number, rules: SpellingRules): MarkedWord | null {
  if (rules.languageToolActive) return foundByLanguageTool(text, place, rules.matches);
  const { start, end } = wordAround(text, place);
  const word = text.slice(start, end);
  const listed = word.toLowerCase();
  const suggestion = Object.hasOwn(rules.typos, listed) ? rules.typos[listed] : undefined;
  return suggestion ? { word, start, end, suggestions: [likeWritten(word, suggestion)] } : null;
}
