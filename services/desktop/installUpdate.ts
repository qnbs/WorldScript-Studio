import { flushPersistedState } from '../../app/persistedStateFlush';
import { appStoreRef } from '../../app/storeRef';
import { desktopPlatform } from '../desktopPlatform';
import { logger } from '../logger';

/**
 * How installing an update ended.
 * - `unsaved`: the work could not be stored, so nothing was installed.
 * - `installed`: the new version is there and runs from the next start on.
 * - `installedUnsaved`: the same, but the latest changes are not stored yet, so the app stays open.
 */
export type UpdateResult = 'unsaved' | 'installed' | 'installedUnsaved';

// Outlives the settings page: an installed update must not be offered again before the next start.
let afterInstall: UpdateResult | null = null;
// How the latest attempt ended, for a settings page that opens just then.
let latest: UpdateResult | null = null;
export const resultOfInstall = (): UpdateResult | null => afterInstall ?? latest;
/** Whether an update waits for the next start; there is nothing left to check for until then. */
export const isInstalled = (): boolean => afterInstall !== null;
export const forgetInstallForTests = (): void => {
  afterInstall = null;
  latest = null;
};

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

async function everythingIsStored(): Promise<boolean> {
  const state = appStoreRef.current?.getState();
  if (!state) return false;
  try {
    await flushPersistedState(state);
    return true;
  } catch (error) {
    logger.warn('Saving before the restart failed', { error: textOf(error) });
    return false;
  }
}

/** A refused restart or exit is no error to show: the update is installed, and the text says what to do. */
async function end(what: string, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    logger.warn(`The app could not ${what} after the update`, { error: textOf(error) });
  }
}

async function install(): Promise<UpdateResult | null> {
  if (afterInstall) return afterInstall;
  const pending = await desktopPlatform.updater.check();
  if (!pending) return null;
  if (!(await everythingIsStored())) return 'unsaved';
  await pending.download();
  // Writing goes on during the download, and on Windows installing ends the app: store again right before it.
  if (!(await everythingIsStored())) return 'unsaved';
  await pending.install();
  afterInstall = 'installed';
  if (!(await everythingIsStored())) {
    afterInstall = 'installedUnsaved';
    return afterInstall;
  }
  await end('restart', desktopPlatform.updater.relaunch);
  return afterInstall;
}

// Goes on when the settings page is left; opened again, the page joins it instead of starting a second one.
let running: Promise<UpdateResult | null> | null = null;
export const isInstalling = (): boolean => running !== null;
/** From the start of the installation on there is nothing more to look for. */
export const isUpdateHandled = (): boolean => isInstalling() || isInstalled();

/** Installs the pending update and restarts. Nothing is installed or restarted over unsaved work. */
export function installUpdate(): Promise<UpdateResult | null> {
  if (running) return running;
  latest = null;
  running = install()
    .then((result) => {
      latest = result;
      return result;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Ends the app after an update, once everything is stored. */
export async function quitAfterUpdate(): Promise<UpdateResult> {
  afterInstall = (await everythingIsStored()) ? 'installed' : 'installedUnsaved';
  if (afterInstall === 'installed') await end('quit', desktopPlatform.lifecycle.quit);
  return afterInstall;
}
