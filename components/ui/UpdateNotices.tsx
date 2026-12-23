import { type FC, useSyncExternalStore } from 'react';
import { getUpdateReloadStatus, subscribeUpdateReload } from '../../app/updateReload';
import { PWAUpdateToast } from './PWAComponents';
import { RecoveryNotice } from './RecoveryNotice';
import { UnstoredEditsNotice } from './UnstoredEditsNotice';

/** One message at a time: all sit in the same corner, and edits at risk come first (#518, #480). */
export const UpdateNotices: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  const editsAtRisk = status === 'blocked' || status === 'saving';
  return <RecoveryNotice otherwise={editsAtRisk ? <UnstoredEditsNotice /> : <PWAUpdateToast />} />;
};
