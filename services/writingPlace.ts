/** Where the writer last changed the text: only the chapter's id and a position, never any text. */
export interface WritingPlace {
  sectionId: string;
  offset: number;
}

const KEY = 'worldscript-writing-places';
const MAX_PROJECTS = 50;
const places = new Map<string, WritingPlace>();
let isLoaded = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function isPlace(value: unknown): value is WritingPlace {
  const place = value as Partial<WritingPlace> | null;
  return (
    typeof place?.sectionId === 'string' &&
    Number.isInteger(place.offset) &&
    (place.offset as number) >= 0
  );
}

function load(): void {
  if (isLoaded) return;
  isLoaded = true;
  try {
    for (const [projectId, place] of JSON.parse(localStorage.getItem(KEY) ?? '[]')) {
      if (isPlace(place)) places.set(String(projectId), place);
    }
  } catch {
    // Without readable storage the place is known only until the window closes.
  }
}

function store(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...places].slice(-MAX_PROJECTS)));
  } catch {
    // See load().
  }
}

export function getWritingPlace(projectId: string): WritingPlace | null {
  load();
  return places.get(projectId) ?? null;
}

export function noteWritingPlace(projectId: string, place: WritingPlace): void {
  load();
  // Set again at the end, so that the projects used last are the ones that are kept.
  places.delete(projectId);
  places.set(projectId, place);
  clearTimeout(timer);
  timer = setTimeout(store, 500);
}

/** For tests: forget what is in memory, as a new start of the app does. */
export function forgetLoadedWritingPlaces(): void {
  clearTimeout(timer);
  places.clear();
  isLoaded = false;
}
