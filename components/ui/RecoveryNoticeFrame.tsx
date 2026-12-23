import { type FC, type ReactNode, useState } from 'react';
import type { RootState } from '../../app/store';
import { appStoreRef } from '../../app/storeRef';
import { useTranslation } from '../../hooks/useTranslation';
import { logger } from '../../services/logger';
import { downloadManuscriptText, downloadProjectCopy } from '../../services/unsavedCopy';
import { Button } from './Button';

interface RecoveryNoticeFrameProps {
  testId: string;
  title: string;
  description: string;
  message?: string;
  busy?: boolean;
  /** What to do about it, next to the copies that are always offered. */
  action: ReactNode;
}

/** A notice for edits that are only in this tab: says why and always offers a copy of them. */
export const RecoveryNoticeFrame: FC<RecoveryNoticeFrameProps> = ({
  testId,
  title,
  description,
  message = '',
  busy = false,
  action,
}) => {
  const { t } = useTranslation();
  const [copyFailed, setCopyFailed] = useState(false);

  const keepCopy = (write: (state: RootState) => void) => {
    const state = appStoreRef.current?.getState();
    if (!state) return;
    try {
      write(state);
      setCopyFailed(false);
    } catch (error) {
      logger.error('Copy of the unstored edits failed:', error);
      setCopyFailed(true);
    }
  };

  return (
    <section
      aria-label={title}
      aria-busy={busy}
      data-testid={testId}
      className="fixed top-4 end-4 z-[var(--sc-z-toast)] w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 rounded-2xl bg-[var(--sc-surface-raised)] border border-[var(--sc-warning-border)] shadow-2xl"
    >
      <div role="alert">
        <p className="text-sm font-semibold text-[var(--sc-text-primary)]">{title}</p>
        <p className="text-sm text-[var(--sc-text-secondary)] mt-1">{description}</p>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {action}
        <Button variant="secondary" onClick={() => keepCopy(downloadManuscriptText)}>
          {t('pwa.unstored.downloadText')}
        </Button>
        <Button variant="secondary" onClick={() => keepCopy(downloadProjectCopy)}>
          {t('pwa.unstored.downloadProject')}
        </Button>
      </div>
      <p role="status" className="text-sm text-[var(--sc-text-primary)] mt-2 empty:hidden">
        {copyFailed ? t('pwa.unstored.copyFailed') : message}
      </p>
    </section>
  );
};
