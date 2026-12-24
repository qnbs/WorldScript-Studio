import type { FC, ReactNode, Ref } from 'react';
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
  message: string;
  onMessage: (message: string) => void;
  busy?: boolean;
  /** Shown before the copies that are always offered. */
  action?: ReactNode;
  /** Shown after the copies: an action that gives up what is only in this tab. */
  lastAction?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/** A notice for edits that are only in this tab: says why and always offers a copy of them. It stands above the page in the document, so on a phone it moves the text down instead of covering it. */
export const RecoveryNoticeFrame: FC<RecoveryNoticeFrameProps> = ({
  testId,
  title,
  description,
  message,
  onMessage,
  busy = false,
  action,
  lastAction,
  ref,
}) => {
  const { t } = useTranslation();

  const keepCopy = (write: (state: RootState) => void) => {
    const state = appStoreRef.current?.getState();
    if (!state) return;
    try {
      write(state);
      onMessage('');
    } catch (error) {
      logger.error('Copy of the unstored edits failed:', error);
      onMessage(t('pwa.unstored.copyFailed'));
    }
  };

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      aria-busy={busy}
      data-testid={testId}
      className="shrink-0 m-2 max-h-[45dvh] md:fixed md:m-0 md:top-4 md:end-4 md:z-[var(--sc-z-toast)] md:w-96 md:max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 rounded-2xl bg-[var(--sc-surface-raised)] border border-[var(--sc-warning-border)] shadow-2xl"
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
        {lastAction}
      </div>
      <p role="status" className="text-sm text-[var(--sc-text-primary)] mt-2 empty:hidden">
        {message}
      </p>
    </section>
  );
};
