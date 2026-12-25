import type { FC } from 'react';
import { useTauriUpdater } from '../../hooks/useTauriUpdater';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/Card';
import { Spinner } from '../ui/Spinner';

type Updater = ReturnType<typeof useTauriUpdater>;

/** Which version is there, as long as none is waiting for the next start. */
const VersionLine: FC<Pick<Updater, 'update' | 'checking'>> = ({ update, checking }) => {
  const { t } = useTranslation();
  if (update?.available) {
    return (
      <p className="text-sm text-[var(--sc-text-secondary)]">
        {t('settings.tauri.updateAvailable', {
          current: update.currentVersion,
          next: update.version,
        })}
      </p>
    );
  }
  if (checking || !update) return null;
  return <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.tauri.upToDate')}</p>;
};

const UpdateButtons: FC<{ updater: Updater }> = ({ updater }) => {
  const { t } = useTranslation();
  const { update, checking, installing, checkForUpdate, installUpdate } = updater;
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={checking || installing}
        onClick={() => void checkForUpdate()}
      >
        {t('settings.tauri.checkAgain')}
      </Button>
      {update?.available && (
        <Button
          type="button"
          variant="primary"
          size="sm"
          disabled={installing}
          onClick={() => void installUpdate()}
        >
          {t(installing ? 'settings.tauri.installing' : 'settings.tauri.install')}
        </Button>
      )}
    </>
  );
};

export const TauriUpdaterBanner: FC = () => {
  const { t } = useTranslation();
  const updater = useTauriUpdater({ autoCheck: true });
  const { isDesktop, checking, installing, error, result, quit } = updater;

  if (!isDesktop) return null;

  const isInstalled = result === 'installed' || result === 'installedUnsaved';
  const notSaved = result === 'unsaved' || result === 'installedUnsaved';
  const problem = notSaved ? t(`settings.tauri.${result}`) : error;

  return (
    <Card className="border-[var(--sc-border-strong)]">
      <CardContent className="py-4 space-y-2">
        <p className="text-sm font-medium text-[var(--sc-text-primary)]">
          {t('settings.tauri.updaterTitle')}
        </p>
        {checking && <Spinner className="w-5 h-5" />}
        {/* QNBS-v3: pre-rendered with minHeight so role="alert" fires on NVDA/JAWS; text-[--sc-danger-fg] for theme compliance */}
        <p
          role="alert"
          className="text-xs text-[var(--sc-danger-fg)]"
          style={{ minHeight: '1rem' }}
        >
          {problem}
        </p>
        <p role="status" className="text-sm text-[var(--sc-text-primary)]">
          {result === 'installed' && t('settings.tauri.installed')}
        </p>
        {!isInstalled && <VersionLine {...updater} />}
        <div className="flex flex-wrap gap-2">
          {isInstalled ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={installing}
              onClick={() => void quit()}
            >
              {t('desktop.tray.quit')}
            </Button>
          ) : (
            <UpdateButtons updater={updater} />
          )}
        </div>
      </CardContent>
    </Card>
  );
};
