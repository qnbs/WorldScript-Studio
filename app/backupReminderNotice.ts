import { statusActions } from '../features/status/statusSlice';
import { takeBackupReminder } from '../services/backupReminder';
import { getCurrentLanguage, getStaticTranslation } from '../services/i18n/staticTranslate';
import type { AppDispatch, RootState } from './store';

/** One quiet message at the start of the app, at most every two weeks. */
export async function remindOfBackup(store: {
  getState(): RootState;
  dispatch: AppDispatch;
}): Promise<void> {
  if (!takeBackupReminder(store.getState().project.present?.data?.id)) return;
  const language = getCurrentLanguage();
  const [title, description] = await Promise.all([
    getStaticTranslation('dashboard.backup.title', language),
    getStaticTranslation('dashboard.backup.overdue', language),
  ]);
  store.dispatch(statusActions.addNotification({ type: 'info', title, description }));
}
