import type { ChangeEvent, FC } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { selectAllCharacters, selectAllWorlds } from '../../features/project/projectSelectors';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { statusActions } from '../../features/status/statusSlice';
import { useTranslation } from '../../hooks/useTranslation';
import { downloadCanonicalProjectExport } from '../../services/projectCanonicalEgress';
import { storageService } from '../../services/storageService';
import type { ProjectSnapshot, StoryProject, View } from '../../types';
import { Button } from '../ui/Button';
import { Card, CardContent, CardHeader } from '../ui/Card';
import { BackupStatus } from './BackupStatus';

export const SETTINGS_CATEGORY_STORAGE_KEY = 'worldscript-settings-category';

export interface BackupQuickActionsCardProps {
  onNavigate: (view: View) => void;
}

const LatestSnapshot: FC<{ snapshot: ProjectSnapshot | null }> = ({ snapshot }) => {
  const { t } = useTranslation();
  if (!snapshot) return null;
  return (
    <p className="text-xs text-[var(--sc-text-muted)]">
      {t('dashboard.backup.latestSnapshot', {
        name: snapshot.name || t('dashboard.backup.unnamedSnapshot'),
        date: new Date(snapshot.date).toLocaleString(),
      })}
    </p>
  );
};

export const BackupQuickActionsCard: FC<BackupQuickActionsCardProps> = ({ onNavigate }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const project = useAppSelector((s) => s.project?.present?.data ?? null);
  const characters = useAppSelector(selectAllCharacters);
  const worlds = useAppSelector(selectAllWorlds);
  const importRef = useRef<HTMLInputElement>(null);
  const [latestSnapshot, setLatestSnapshot] = useState<ProjectSnapshot | null>(null);

  const refreshSnapshots = useCallback(async () => {
    const snaps = await storageService.listSnapshots();
    const sorted = [...snaps].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
    setLatestSnapshot(sorted[0] ?? null);
  }, []);

  useEffect(() => {
    void refreshSnapshots();
  }, [refreshSnapshots]);

  const handleExport = useCallback(async () => {
    if (!project) return;
    await downloadCanonicalProjectExport(
      project.id,
      { ...project, characters, worlds } as StoryProject,
      () =>
        dispatch(statusActions.addNotification({ type: 'error', title: t('export.exportFailed') })),
    );
  }, [project, characters, worlds, dispatch, t]);

  const handleImport = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const result = await dispatch(importProjectThunk(file));
      if (importProjectThunk.fulfilled.match(result)) {
        dispatch(
          statusActions.addNotification({
            type: 'success',
            title: t('settings.data.importSuccess'),
          }),
        );
      } else {
        dispatch(
          statusActions.addNotification({
            type: 'error',
            title: t('settings.data.importError'),
          }),
        );
      }
      event.target.value = '';
    },
    [dispatch, t],
  );

  const openBackupSettings = useCallback(() => {
    try {
      sessionStorage.setItem(SETTINGS_CATEGORY_STORAGE_KEY, 'backup');
    } catch {
      /* ignore */
    }
    onNavigate('settings');
  }, [onNavigate]);

  return (
    <Card className="animate-in" style={{ '--index': 6 } as React.CSSProperties}>
      <CardHeader>
        <h2 className="text-xs font-bold uppercase tracking-widest text-[var(--sc-text-muted)]">
          {t('dashboard.backup.title')}
        </h2>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-[var(--sc-text-secondary)]">{t('dashboard.backup.hint')}</p>
        <LatestSnapshot snapshot={latestSnapshot} />
        <BackupStatus projectId={project?.id} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={handleExport}>
            {t('dashboard.backup.exportJson')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => importRef.current?.click()}
          >
            {t('dashboard.backup.importJson')}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={openBackupSettings}>
            {t('dashboard.backup.openSettings')}
          </Button>
        </div>
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-hidden
          onChange={(e) => void handleImport(e)}
        />
      </CardContent>
    </Card>
  );
};
