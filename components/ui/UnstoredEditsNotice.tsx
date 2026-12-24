import { type FC, useState, useSyncExternalStore } from 'react';
import {
  getUpdateReloadStatus,
  retryUpdateReload,
  subscribeUpdateReload,
} from '../../app/updateReload';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from './Button';
import { RecoveryNoticeFrame } from './RecoveryNoticeFrame';

/**
 * QNBS-v3 (#518): shown when an app update waits because this tab holds edits that are not stored. It must be part of the main bundle: the old version's on-demand files may already be gone.
 */
export const UnstoredEditsNotice: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  const { t } = useTranslation();
  const [message, setMessage] = useState('');

  if (status !== 'blocked' && status !== 'saving') return null;
  const saving = status === 'saving';

  const saveAgain = async () => {
    if (saving) return;
    setMessage('');
    await retryUpdateReload();
    // Reached only when the page did not reload.
    if (getUpdateReloadStatus() === 'blocked') setMessage(t('pwa.unstored.stillFailing'));
  };

  return (
    <RecoveryNoticeFrame
      testId="unstored-edits-notice"
      title={t('pwa.unstored.title')}
      description={t('pwa.unstored.description')}
      message={message}
      onMessage={setMessage}
      busy={saving}
      action={
        // Not `disabled`: that would drop the keyboard focus while saving.
        <Button
          onClick={() => void saveAgain()}
          aria-disabled={saving}
          className="aria-disabled:opacity-50"
        >
          {t(saving ? 'pwa.unstored.saving' : 'pwa.unstored.saveAgain')}
        </Button>
      }
    />
  );
};
