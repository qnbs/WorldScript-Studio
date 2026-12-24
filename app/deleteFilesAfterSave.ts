import { isFactoryResetInProgress } from '../services/factoryResetService';
import { logger } from '../services/logger';
import { isProjectPersistenceAdmitted } from '../services/startupSafeSession';
import { flushPersistedState } from './persistedStateFlush';
import type { RootState } from './store';

export interface FileDeletion {
  getState: () => RootState | undefined;
  /** Asked after the save, because the user may have undone the deletion meanwhile. */
  isUnused: (state: RootState) => boolean;
  remove: () => Promise<void>;
}

async function storeProject(state: RootState | undefined): Promise<boolean> {
  // The flush skips both cases without an error, so nothing would be stored.
  if (!state || isFactoryResetInProgress()) return false;
  if (!isProjectPersistenceAdmitted(state.project.present?.data?.id)) return false;
  await flushPersistedState(state);
  return true;
}

/**
 * Deletes files of an entry that was just removed from the project, once the project without it is stored.
 *
 * QNBS-v3 (#480): a tab with an outdated project cannot save, but it used to delete the files at once, and the newer project then pointed to nothing. A file that is left behind only takes up space.
 */
export async function deleteFilesAfterSave({
  getState,
  isUnused,
  remove,
}: FileDeletion): Promise<void> {
  try {
    if (!(await storeProject(getState()))) return;
    const state = getState();
    if (state && isUnused(state)) await remove();
  } catch (error) {
    logger.warn('Files of a removed entry were kept', { error: String(error) });
  }
}
