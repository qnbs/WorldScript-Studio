import { isStoredProjectKnown } from '../services/browserProjectBaseline';
import type { RootState } from './store';

// QNBS-v3 (#518): remembers exactly which state reached storage, so a caller can tell "nothing to lose" from "not stored yet" instead of assuming either.
type ProjectSlices = {
  project: RootState['project']['present'];
  branches: RootState['versionControl']['branches'];
  snapshots: RootState['versionControl']['snapshots'];
  currentBranchId: RootState['versionControl']['currentBranchId'];
};

/** `unknown` means no state was ever recorded as stored in this page, so neither claim is proven. */
export type StoredVerdict = 'stored' | 'unstored' | 'unknown';

let storedProject: ProjectSlices | null = null;
let storedSettings: RootState['settings'] | null = null;
/** What the interface shows about saving; a new object with every change, so it can serve as a React snapshot. */
export interface ProjectStorage {
  stored: ProjectSlices | null;
  /** The last attempt failed and none has succeeded since. */
  failed: boolean;
}
let projectStorage: ProjectStorage = { stored: null, failed: false };
const listeners = new Set<() => void>();

// QNBS-v3: exactly what the project save persists; versionControl also carries isPanelOpen (UI only), which must not count as an edit.
const projectSlices = (state: RootState): ProjectSlices => ({
  project: state.project.present,
  branches: state.versionControl.branches,
  snapshots: state.versionControl.snapshots,
  currentBranchId: state.versionControl.currentBranchId,
});

const sameProject = (a: ProjectSlices, b: ProjectSlices): boolean =>
  a.project === b.project &&
  a.branches === b.branches &&
  a.snapshots === b.snapshots &&
  a.currentBranchId === b.currentBranchId;

export const samePersistedState = (a: RootState, b: RootState): boolean =>
  a.settings === b.settings && sameProject(projectSlices(a), projectSlices(b));

const announce = (): void => {
  for (const listener of listeners) listener();
};

/** Call inside the queued save operation, after the write: queued order is then the stored order. */
export function noteProjectStored(state: RootState): void {
  storedProject = projectSlices(state);
  projectStorage = { stored: storedProject, failed: false };
  announce();
}

/** Call when a queued project save did not reach storage. */
export function noteProjectSaveFailed(): void {
  projectStorage = { ...projectStorage, failed: true };
  announce();
}

export const getProjectStorage = (): ProjectStorage => projectStorage;

/** What can be said truthfully about the project in memory; `null` when no stored state is known. */
export function projectSaveState(
  state: RootState,
  { stored, failed }: ProjectStorage,
): 'saved' | 'saving' | 'failed' | null {
  if (stored !== null && sameProject(stored, projectSlices(state))) return 'saved';
  if (failed) return 'failed';
  return stored === null ? null : 'saving';
}

export function noteSettingsStored(settings: RootState['settings']): void {
  storedSettings = settings;
  announce();
}

/** The settings this page loaded or last saved; another tab may have stored newer ones since. */
export const knownStoredSettings = (): RootState['settings'] | null => storedSettings;

/** The state a page starts with came from storage (or is an empty first project). */
export function noteHydratedState(state: RootState): void {
  storedProject = projectSlices(state);
  projectStorage = { stored: storedProject, failed: false };
  storedSettings = state.settings;
}

/** Whether the project itself (not the settings) differs from what is known to be stored. */
export const isProjectEdited = (state: RootState): boolean =>
  storedProject !== null && !sameProject(storedProject, projectSlices(state));

export function storedVerdict(state: RootState): StoredVerdict {
  if (storedProject === null || storedSettings === null) return 'unknown';
  const stored =
    storedSettings === state.settings && sameProject(storedProject, projectSlices(state));
  return stored ? 'stored' : 'unstored';
}

/**
 * QNBS-v3 (#480): writing an unedited project back can still change its text (older format, new default) and would make every other tab outdated. Ask inside the queued save, when earlier saves have finished.
 */
export const needsNoProjectWrite = (state: RootState): boolean =>
  isStoredProjectKnown() &&
  storedProject !== null &&
  sameProject(storedProject, projectSlices(state));

export function subscribeStoredState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetStoredStateForTests(): void {
  storedProject = null;
  projectStorage = { stored: null, failed: false };
  storedSettings = null;
  listeners.clear();
}
