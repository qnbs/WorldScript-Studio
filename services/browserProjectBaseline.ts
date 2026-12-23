import type { ProjectSourceGeneration } from './projectDocumentWriteback';

// QNBS-v3 (#480): the browser build has one project slot for all tabs, so a tab must know which stored project it loaded.

/** The stored project as this tab knows it; `ABSENT` means nothing was stored. */
export type ProjectBaseline = ProjectSourceGeneration | 'ABSENT';

let baseline: ProjectBaseline | null = null;

/** `null` when the stored project could not be read, so nothing can be claimed about it. */
export const projectBaseline = (): ProjectBaseline | null => baseline;

/** True in the browser once a stored project is known; the desktop build never sets a baseline. */
export const isStoredProjectKnown = (): boolean => baseline !== null && baseline !== 'ABSENT';

export function noteLoadedProject(loaded: ProjectBaseline | null): void {
  baseline = loaded;
}

export function noteSavedProject(generation: ProjectSourceGeneration): void {
  baseline = generation;
}
