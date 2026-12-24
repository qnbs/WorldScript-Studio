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

/** The scenes of a chapter, in order. Parts without a word are left out. */
export function splitScenes(content: string): Scene[] {
  const scenes: Scene[] = [];
  const add = (from: number, to: number) => {
    const text = content.slice(from, to);
    const words = text.match(/\S+/g)?.length ?? 0;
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
export function sceneAt(scenes: Scene[], place: number): number {
  return Math.max(
    0,
    scenes.findLastIndex((scene) => scene.start <= place),
  );
}
