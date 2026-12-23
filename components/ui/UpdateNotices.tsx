import { type FC, useSyncExternalStore } from 'react';
import { getUpdateReloadStatus, subscribeUpdateReload } from '../../app/updateReload';
import { PWAUpdateToast } from './PWAComponents';
import { UnstoredEditsNotice } from './UnstoredEditsNotice';

/** One update message at a time: both sit in the same corner, and unstored edits come first (#518). */
export const UpdateNotices: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  return status === 'idle' ? <PWAUpdateToast /> : <UnstoredEditsNotice />;
};
