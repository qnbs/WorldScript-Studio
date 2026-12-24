import type { FC } from 'react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAnnounce } from '../../contexts/LiveRegionContext';
import { useTranslation } from '../../hooks/useTranslation';
import { getBackupStatus, subscribeBackupLog } from '../../services/backupReminder';
import {
  getStorageProtection,
  type StorageProtection as Protection,
  requestStorageProtection,
  subscribeStorageProtection,
} from '../../services/persistentStorage';
import { Button } from '../ui/Button';

type Shown = Protection | 'refused';

const TEXT_KEYS = {
  protected: 'dashboard.backup.storageProtected',
  atRisk: 'dashboard.backup.storageAtRisk',
  refused: 'dashboard.backup.storageRefused',
} as const;

function useStorageProtection() {
  const { t } = useTranslation();
  const announce = useAnnounce();
  const [shown, setShown] = useState<Shown>('unsupported');
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getStorageProtection().then((current) => {
      if (mounted) setShown(current);
    });
    const unsubscribe = subscribeStorageProtection(setShown);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const protect = async () => {
    if (asking) return;
    setAsking(true);
    // Without an answer the texts are as unprotected as after a refusal, and the advice is the same.
    const result = (await requestStorageProtection()) === 'protected' ? 'protected' : 'refused';
    setAsking(false);
    setShown(result);
    announce(t(TEXT_KEYS[result]));
  };
  return { shown, asking, protect };
}

const StorageProtection: FC = () => {
  const { t } = useTranslation();
  const { shown, asking, protect } = useStorageProtection();
  if (shown === 'unsupported') return null;

  return (
    <div className="space-y-2" aria-busy={asking}>
      <p className="text-xs text-[var(--sc-text-muted)]">{t(TEXT_KEYS[shown])}</p>
      {shown !== 'protected' && (
        // Not `disabled`: that would drop the keyboard focus while the browser asks.
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-touch aria-disabled:opacity-50"
          aria-disabled={asking}
          onClick={() => void protect()}
        >
          {t('dashboard.backup.protectStorage')}
        </Button>
      )}
    </div>
  );
};

/** Says how old the last copy outside the app is and whether the browser may delete the texts. */
export const BackupStatus: FC<{ projectId: string | undefined }> = ({ projectId }) => {
  const { t } = useTranslation();
  const exportedAt = useSyncExternalStore(
    subscribeBackupLog,
    () => getBackupStatus(projectId).exportedAt,
  );
  const overdue = useSyncExternalStore(
    subscribeBackupLog,
    () => getBackupStatus(projectId).overdue,
  );

  return (
    <>
      <p className="text-xs text-[var(--sc-text-muted)]">
        {exportedAt === null
          ? t('dashboard.backup.neverExported')
          : t('dashboard.backup.lastExport', { date: new Date(exportedAt).toLocaleDateString() })}
      </p>
      {overdue && (
        <p className="text-sm rounded-lg px-3 py-2 bg-[var(--sc-warning-bg)] border border-[var(--sc-warning-border)] text-[var(--sc-warning-fg)]">
          {t('dashboard.backup.overdue')}
        </p>
      )}
      <StorageProtection />
    </>
  );
};
