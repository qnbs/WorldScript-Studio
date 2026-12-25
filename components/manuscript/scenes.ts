import { createWordCounter } from '../../services/wordCount';

export interface Scene {
  /** Where the first letter of the scene is in the chapter. */
  start: number;
  words: number;
  /** The beginning of the scene, to recognise it by. */
  opening: string;
}

// QNBS-v3: a line with nothing but the usual signs for a break, as writers type them or as they come from Markdown and Word.
const BREAK_LINE = /^[ \t]*(?:\*(?:[ \t]*\*){2,}|-{3,}|_{3,}|~{3,}|#|⁂|•(?:[ \t]*•){2,})[ \t]*$/gm;
const OPENING_LENGTH = 60;

function opening(text: string): string {
  const line = text.trimStart().split('\n', 1)[0] ?? '';
  if (line.length <= OPENING_LENGTH) return line.trimEnd();
  return `${line.slice(0, line.lastIndexOf(' ', OPENING_LENGTH) + 1 || OPENING_LENGTH).trimEnd()}…`;
}

// QNBS-v3 (#1348): one counter for each part between two breaks, so that typing in one scene does not count the others again.
const counters: ReturnType<typeof createWordCounter>[] = [];

function wordsOf(text: string, place: number): number {
  counters[place] ??= createWordCounter();
  return counters[place](text);
}

/** The scenes of a chapter, in order. Parts without a word are left out. */
export function splitScenes(content: string): Scene[] {
  const scenes: Scene[] = [];
  let part = 0;
  const add = (from: number, to: number) => {
    const text = content.slice(from, to);
    const words = wordsOf(text, part);
    part += 1;
    if (words === 0) return;
    scenes.push({ start: from + text.search(/\S/), words, opening: opening(text) });
  };
  let from = 0;
  for (const line of content.matchAll(BREAK_LINE)) {
    add(from, line.index);
    from = line.index + line[0].length;
  }
  add(from, content.length);
  return scenes;
}

/** Index of the scene that holds this place in the text. */
export function sceneAt(scenes: readonly Scene[], place: number): number {
  return Math.max(
    0,
    scenes.findLastIndex((scene) => scene.start <= place),
  );
}
