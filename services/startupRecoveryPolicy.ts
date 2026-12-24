import { DesktopStorageAuthorityUnavailableError } from './fs/fsCore';
import { ProjectLoadError } from './fs/projectFsStore';
import { PersistedProjectNotLoadableError } from './persistedProjectErrors';

export type StartupStorageBackend = 'indexeddb' | 'filesystem';
export type StartupRecoveryFailureKind =
  | 'storage'
  | 'project-corrupt'
  | 'project-io'
  | 'project-unsupported'
  | 'project-migration-gap';

/**
 * QNBS-v3 (#485): the browser reports this when a newer app version has already updated the database. The data is intact and a reload gets the newer app, so deleting it must never be offered.
 */
export const isDataFromNewerApp = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'name' in error && error.name === 'VersionError';

export interface StartupRecoveryActions {
  failureKind: StartupRecoveryFailureKind;
  canQuarantine: boolean;
  canReset: boolean;
  canSafeOpen: boolean;
}

function failureKindOf(
  error: ProjectLoadError | null,
  backend: StartupStorageBackend,
): StartupRecoveryFailureKind {
  if (!error) return backend === 'filesystem' ? 'project-io' : 'storage';
  if (error.classification === 'UNSUPPORTED_OLDER') return 'project-migration-gap';
  if (error.reason === 'unsupported-version') return 'project-unsupported';
  return error.reason === 'corrupt' ? 'project-corrupt' : 'project-io';
}

// QNBS-v3: separate project I/O retry UX from corruption so non-destructive failures never gain quarantine authority.
export function getStartupRecoveryActions(
  error: unknown,
  backend: StartupStorageBackend,
): StartupRecoveryActions {
  const projectLoadError = error instanceof ProjectLoadError ? error : null;
  // QNBS-v3 (#553 a8): desktop storage that could not be opened is an access problem of the filesystem store — retry only, never an IndexedDB reset or a quarantine.
  // QNBS-v3 (#553 a9): a stored project the editor cannot load is kept as it is — reload only; no quarantine, no database reset.
  if (error instanceof PersistedProjectNotLoadableError) {
    return {
      failureKind: 'project-corrupt',
      canQuarantine: false,
      canReset: false,
      canSafeOpen: false,
    };
  }
  if (error instanceof DesktopStorageAuthorityUnavailableError) {
    return { failureKind: 'project-io', canQuarantine: false, canReset: false, canSafeOpen: false };
  }
  const failureKind = failureKindOf(projectLoadError, backend);
  return {
    failureKind,
    canQuarantine: failureKind === 'project-corrupt' && backend === 'filesystem',
    canReset: failureKind === 'storage' && backend === 'indexeddb' && !isDataFromNewerApp(error),
    // QNBS-v3: Safe Open is non-destructive and only meaningful for a refused desktop project — never for I/O, corrupt, or IndexedDB failures.
    canSafeOpen:
      projectLoadError !== null &&
      backend === 'filesystem' &&
      (failureKind === 'project-unsupported' || failureKind === 'project-migration-gap'),
  };
}
