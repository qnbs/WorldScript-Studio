import type React from 'react';
import { useAppSelector } from '../../app/hooks';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from './Icon';
import { Spinner } from './Spinner';

export const SaveStatusIndicator: React.FC = () => {
  const { t } = useTranslation();
  const savingStatus = useAppSelector((state) => state.status.saving);

  // Narrow screens show only the symbol: the full text is too long for the header in most languages.
  return (
    <div
      data-testid="save-status"
      className={
        savingStatus === 'idle'
          ? 'sr-only'
          : 'flex items-center text-sm text-[var(--sc-text-muted)] transition-opacity duration-sc-normal'
      }
    >
      {savingStatus === 'saving' && (
        <>
          <Spinner className="w-4 h-4 sm:me-2" label={t('common.saving')} />
          <span className="hidden sm:inline" aria-hidden="true">
            {t('common.saving')}
          </span>
        </>
      )}
      {/* Always present, so screen readers announce the text when it appears. */}
      <span role="status" className="text-[var(--sc-success-fg)]">
        {savingStatus === 'saved' && (
          <>
            <Icon name="check" size="sm" className="sm:hidden" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t('common.saved')}</span>
          </>
        )}
      </span>
    </div>
  );
};
SaveStatusIndicator.displayName = 'SaveStatusIndicator';
