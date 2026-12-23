import { type FC, useState, useSyncExternalStore } from 'react';
import type { RootState } from '../../app/store';
import { appStoreRef } from '../../app/storeRef';
import {
  getUpdateReloadStatus,
  retryUpdateReload,
  subscribeUpdateReload,
} from '../../app/updateReload';
import { useTranslation } from '../../hooks/useTranslation';
import { logger } from '../../services/logger';
import { downloadManuscriptText, downloadProjectCopy } from '../../services/unsavedCopy';
import { Button } from './Button';

/**
 * QNBS-v3 (#518): shown when an app update waits because this tab holds edits that are not stored. It must be part of the main bundle: the old version's on-demand files may already be gone.
 */
export const UnstoredEditsNotice: FC = () => {
  const status = useSyncExternalStore(subscribeUpdateReload, getUpdateReloadStatus);
  const { t } = useTranslation();
  const [message, setMessage] = useState('');

  if (status === 'idle') return null;
  const saving = status === 'saving';

  const saveAgain = async () => {
    if (saving) return;
    setMessage('');
    await retryUpdateReload();
    // Reached only when the page did not reload.
    if (getUpdateReloadStatus() === 'blocked') setMessage(t('pwa.unstored.stillFailing'));
  };

  const keepCopy = (write: (state: RootState) => void) => {
    const state = appStoreRef.current?.getState();
    if (!state) return;
    try {
      write(state);
      setMessage('');
    } catch (error) {
      logger.error('Copy of the unstored edits failed:', error);
      setMessage(t('pwa.unstored.copyFailed'));
    }
  };

  return (
    <section
      aria-label={t('pwa.unstored.title')}
      aria-busy={saving}
      data-testid="unstored-edits-notice"
      className="fixed top-4 end-4 z-[var(--sc-z-toast)] w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 rounded-2xl bg-[var(--sc-surface-raised)] border border-[var(--sc-warning-border)] shadow-2xl"
    >
      <div role="alert">
        <p className="text-sm font-semibold text-[var(--sc-text-primary)]">
          {t('pwa.unstored.title')}
        </p>
        <p className="text-sm text-[var(--sc-text-secondary)] mt-1">
          {t('pwa.unstored.description')}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {/* Not `disabled`: that would drop the keyboard focus while saving. */}
        <Button
          onClick={() => void saveAgain()}
          aria-disabled={saving}
          className="aria-disabled:opacity-50"
        >
          {t(saving ? 'pwa.unstored.saving' : 'pwa.unstored.saveAgain')}
        </Button>
        <Button variant="secondary" onClick={() => keepCopy(downloadManuscriptText)}>
          {t('pwa.unstored.downloadText')}
        </Button>
        <Button variant="secondary" onClick={() => keepCopy(downloadProjectCopy)}>
          {t('pwa.unstored.downloadProject')}
        </Button>
      </div>
      <p role="status" className="text-sm text-[var(--sc-text-primary)] mt-2 empty:hidden">
        {message}
      </p>
    </section>
  );
};
