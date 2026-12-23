import type { ProjectSourceGeneration } from './projectDocumentWriteback';

// QNBS-v3 (#480): the browser build has one project slot for all tabs. A tab may only write while the stored project is still the one it loaded or last saved; otherwise it would silently undo another tab's work.

/** The stored project as this tab knows it; `ABSENT` means nothing was stored. */
export type ProjectBaseline = ProjectSourceGeneration | 'ABSENT';

let baseline: ProjectBaseline | null = null;
let outdated = false;
const listeners = new Set<() => void>();

function setOutdated(next: boolean): void {
  if (outdated === next) return;
  outdated = next;
  for (const listener of listeners) listener();
}

/** `null` when the stored project could not be read, so nothing can be claimed about it. */
export const projectBaseline = (): ProjectBaseline | null => baseline;

/** True in the browser once a stored project is known; the desktop build never sets a baseline. */
export const isStoredProjectKnown = (): boolean => baseline !== null && baseline !== 'ABSENT';

export function noteLoadedProject(loaded: ProjectBaseline | null): void {
  baseline = loaded;
  setOutdated(false);
}

export function noteSavedProject(generation: ProjectSourceGeneration): void {
  baseline = generation;
  setOutdated(false);
}

export const noteOutdatedProject = (): void => setOutdated(true);

export const isProjectOutdated = (): boolean => outdated;

export function subscribeProjectOutdated(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
