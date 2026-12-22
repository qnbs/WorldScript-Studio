import type React from 'react';
import { useAppSelector } from '../../app/hooks';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from './Icon';
import { Spinner } from './Spinner';

export const SaveStatusIndicator: React.FC = () => {
  const { t } = useTranslation();
  const savingStatus = useAppSelector((state) => state.status.saving);

  if (savingStatus === 'idle') {
    return null;
  }

  return (
    <div className="flex items-center text-sm text-[var(--sc-text-muted)] transition-opacity duration-sc-normal">
      {/* Narrow screens show only the symbol: the full text is too long for the header in most languages. */}
      {savingStatus === 'saving' && (
        <>
          <Spinner className="w-4 h-4 sm:me-2 border-current" label={t('common.saving')} />
          <span className="hidden sm:inline" aria-hidden="true">
            {t('common.saving')}
          </span>
        </>
      )}
      {savingStatus === 'saved' && (
        <span className="text-[var(--sc-success-fg)]">
          <Icon name="check" size="sm" className="sm:hidden" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{t('common.saved')}</span>
        </span>
      )}
    </div>
  );
};
SaveStatusIndicator.displayName = 'SaveStatusIndicator';
