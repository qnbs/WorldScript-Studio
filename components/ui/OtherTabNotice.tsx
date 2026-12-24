import { type FC, useSyncExternalStore } from 'react';
import { dismissOpenElsewhere, isOpenElsewhere, subscribeOpenElsewhere } from '../../app/otherTab';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from './Button';

/** QNBS-v3 (#480): both tabs stay editable; this one only says what happens when both are used for writing. */
export const OtherTabNotice: FC = () => {
  const { t } = useTranslation();
  const elsewhere = useSyncExternalStore(subscribeOpenElsewhere, isOpenElsewhere);
  if (!elsewhere) return null;
  return (
    <section
      aria-label={t('pwa.otherTab.title')}
      data-testid="other-tab-notice"
      className="fixed top-4 end-4 z-[var(--sc-z-toast)] w-80 max-w-[calc(100vw-2rem)] p-4 rounded-2xl bg-[var(--sc-surface-raised)] border border-[var(--sc-border-subtle)] shadow-2xl"
    >
      <div role="status">
        <p className="text-sm font-semibold text-[var(--sc-text-primary)]">
          {t('pwa.otherTab.title')}
        </p>
        <p className="text-sm text-[var(--sc-text-secondary)] mt-1">
          {t('pwa.otherTab.description')}
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="mt-3 min-h-touch"
        onClick={dismissOpenElsewhere}
      >
        {t('common.close')}
      </Button>
    </section>
  );
};
