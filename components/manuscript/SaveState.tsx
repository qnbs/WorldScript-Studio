import { type FC, useState, useSyncExternalStore } from 'react';
import { useAppSelector } from '../../app/hooks';
import { flushPersistedState } from '../../app/persistedStateFlush';
import {
  getProjectStorage,
  projectSaveState,
  subscribeStoredState,
} from '../../app/storedStateTracker';
import { appStoreRef } from '../../app/storeRef';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { isProjectOutdated, subscribeProjectOutdated } from '../../services/browserProjectBaseline';
import { logger } from '../../services/logger';
import { downloadManuscriptText } from '../../services/unsavedCopy';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

function useSaveState() {
  const storage = useSyncExternalStore(subscribeStoredState, getProjectStorage);
  // Another tab has stored a newer version: this one no longer saves, and says so in its own notice.
  const isOutdated = useSyncExternalStore(subscribeProjectOutdated, isProjectOutdated);
  const state = useAppSelector((root) => projectSaveState(root, storage));
  return { state: isOutdated && state !== null ? 'failed' : state, isOutdated };
}

const LOOK = {
  saved: { icon: 'check', color: 'text-[var(--sc-success-fg)]' },
  saving: { icon: null, color: 'text-[var(--sc-text-muted)]' },
  failed: { icon: 'warning', color: 'font-semibold text-[var(--sc-danger-fg)]' },
} as const;

/** The state of saving as one word. */
export const SaveWord: FC<{ className?: string; withIcon?: boolean }> = ({
  className = '',
  withIcon = false,
}) => {
  const { t } = useManuscriptViewContext();
  const { state } = useSaveState();
  if (!state) return null;
  const { icon, color } = LOOK[state];
  return (
    <span
      data-testid="save-word"
      data-state={state}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${color} ${className}`}
    >
      {withIcon && icon && <Icon name={icon} size="sm" aria-hidden />}
      {t(`manuscript.save.${state}`)}
    </span>
  );
};

/** Reads the end of a save out, and offers a way out when saving has failed. */
export const SaveNotice: FC = () => {
  const { t } = useManuscriptViewContext();
  const { state, isOutdated } = useSaveState();
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState('');

  const saveAgain = async () => {
    const root = appStoreRef.current?.getState();
    if (!root || isBusy) return;
    setIsBusy(true);
    setMessage('');
    try {
      await flushPersistedState(root);
    } catch (error) {
      logger.error('Saving again from the manuscript view failed:', error);
      setMessage(t('pwa.unstored.stillFailing'));
    } finally {
      setIsBusy(false);
    }
  };

  const downloadText = () => {
    const root = appStoreRef.current?.getState();
    if (!root) return;
    try {
      downloadManuscriptText(root);
      setMessage('');
    } catch (error) {
      logger.error('Copy of the unsaved text failed:', error);
      setMessage(t('pwa.unstored.copyFailed'));
    }
  };

  return (
    <>
      <p role="status" className="sr-only">
        {state === 'saved' && t('manuscript.save.saved')}
      </p>
      {state === 'failed' && !isOutdated && (
        <section
          aria-label={t('manuscript.save.failed')}
          data-testid="save-failed"
          className="mx-3 mb-2 flex flex-shrink-0 gap-3 rounded-sc-lg border border-[var(--sc-danger-border)] bg-[var(--sc-danger-bg)] p-4 max-md:mt-2"
        >
          <Icon
            name="warning"
            size="md"
            className="flex-shrink-0 text-[var(--sc-danger-fg)]"
            aria-hidden
          />
          <div className="min-w-0">
            <div role="alert">
              <p className="font-semibold text-[var(--sc-text-primary)]">
                {t('manuscript.save.failed')}
              </p>
              <p className="mt-1 text-sm text-[var(--sc-text-secondary)]">
                {t('manuscript.save.failedHint')}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={downloadText}>{t('pwa.unstored.downloadText')}</Button>
              {/* Not `disabled`: that would drop the keyboard focus while saving. */}
              <Button
                variant="secondary"
                onClick={() => void saveAgain()}
                aria-disabled={isBusy}
                className="aria-disabled:opacity-50"
              >
                {t(isBusy ? 'manuscript.save.saving' : 'manuscript.save.again')}
              </Button>
            </div>
            <p role="status" className="mt-2 text-sm text-[var(--sc-text-primary)] empty:hidden">
              {message}
            </p>
          </div>
        </section>
      )}
    </>
  );
};
