import { type FC, useSyncExternalStore } from 'react';
import { getUpdateReloadStatus, subscribeUpdateReload } from '../../app/updateReload';
import { isProjectOutdated, subscribeProjectOutdated } from '../../services/browserProjectBaseline';
import { PWAUpdateToast } from './PWAComponents';
import { RecoveryNotice } from './RecoveryNotice';

/** One message at a time: all sit in the same corner, and edits at risk come first (#518, #480). */
export const UpdateNotices: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  const outdated = useSyncExternalStore(subscribeProjectOutdated, isProjectOutdated);
  return status === 'idle' && !outdated ? <PWAUpdateToast /> : <RecoveryNotice />;
};
