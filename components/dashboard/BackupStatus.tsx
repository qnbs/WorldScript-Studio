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

const StorageProtection: FC = () => {
  const { t } = useTranslation();
  const announce = useAnnounce();
  const [protection, setProtection] = useState<Protection>('unsupported');
  const [refused, setRefused] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getStorageProtection().then((current) => {
      if (mounted) setProtection(current);
    });
    const unsubscribe = subscribeStorageProtection(setProtection);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  if (protection === 'unsupported') return null;

  const protect = async () => {
    if (asking) return;
    setAsking(true);
    // Without an answer the texts are as unprotected as after a refusal, and the advice is the same.
    const granted = (await requestStorageProtection()) === 'protected';
    setAsking(false);
    setProtection(granted ? 'protected' : 'atRisk');
    setRefused(!granted);
    announce(t(granted ? 'dashboard.backup.storageProtected' : 'dashboard.backup.storageRefused'));
  };

  return (
    <div className="space-y-2" aria-busy={asking}>
      <p className="text-xs text-[var(--sc-text-muted)]">
        {protection === 'protected' && t('dashboard.backup.storageProtected')}
        {protection === 'atRisk' &&
          t(refused ? 'dashboard.backup.storageRefused' : 'dashboard.backup.storageAtRisk')}
      </p>
      {protection === 'atRisk' && (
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
