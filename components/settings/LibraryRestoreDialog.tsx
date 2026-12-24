import type { ChangeEvent, FC } from 'react';
import { useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { selectAllCharacters, selectAllWorlds } from '../../features/project/projectSelectors';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { statusActions } from '../../features/status/statusSlice';
import { useTranslation } from '../../hooks/useTranslation';
import {
  decryptLibraryZipBlob,
  LibraryBackupError,
  type LibraryBackupPayload,
  type StoredStoryProject,
} from '../../services/libraryBackupService';
import {
  listRestorableProjects,
  OpenProjectNotKeptError,
  type RestorableProject,
  restoreLibraryProject,
} from '../../services/libraryRestore';
import { logger } from '../../services/logger';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

const KEY = 'settings.data.libraryRestore';

const OPEN_ERROR_KEYS = {
  'not-a-backup': `${KEY}.errorNotABackup`,
  'newer-version': `${KEY}.errorNewerVersion`,
  'wrong-password': `${KEY}.errorPassword`,
} as const;

/** The project in the editor, or null when it holds nothing worth keeping. */
function useOpenProject(): StoredStoryProject | null {
  const project = useAppSelector((s) => s.project?.present?.data ?? null);
  const characters = useAppSelector(selectAllCharacters);
  const worlds = useAppSelector(selectAllWorlds);
  if (!project) return null;
  const hasText = project.manuscript.some((section) => section.content?.trim());
  if (!hasText && characters.length + worlds.length === 0) return null;
  return { ...project, characters, worlds } as StoredStoryProject;
}

interface ProjectChoiceProps {
  project: RestorableProject;
  selected: boolean;
  onSelect: () => void;
}

const ProjectChoice: FC<ProjectChoiceProps> = ({ project, selected, onSelect }) => {
  const { t } = useTranslation();
  const { chapters, words, versions, researchFiles, pictures } = project;
  return (
    <label className="flex items-start gap-3 p-3 min-h-11 rounded-lg border border-[var(--sc-border-subtle)] bg-[var(--glass-bg)] cursor-pointer">
      <input
        type="radio"
        name="library-restore-project"
        className="mt-1"
        checked={selected}
        disabled={!project.readable}
        onChange={onSelect}
      />
      <span className="min-w-0 space-y-1">
        <span className="block font-semibold break-words text-[var(--sc-text-primary)]">
          {project.title}
        </span>
        <span className="block text-sm text-[var(--sc-text-secondary)]">
          {project.readable
            ? t(`${KEY}.contents`, { chapters, words, versions, researchFiles, pictures })
            : t(`${KEY}.unreadable`)}
        </span>
        {project.readable && project.missingPictures > 0 && (
          <span className="block text-sm text-[var(--sc-text-secondary)]">
            {t(`${KEY}.missingPictures`, { missing: project.missingPictures })}
          </span>
        )}
      </span>
    </label>
  );
};

export const LibraryRestoreDialog: FC = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const openProject = useOpenProject();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [payload, setPayload] = useState<LibraryBackupPayload | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [notKept, setNotKept] = useState(false);
  const [busy, setBusy] = useState(false);

  const projects = payload ? listRestorableProjects(payload) : [];

  const close = () => {
    setFile(null);
    setPassphrase('');
    setPayload(null);
    setSelected(null);
    setErrorKey(null);
    setNotKept(false);
  };

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    close();
    setFile(event.target.files?.[0] ?? null);
    event.target.value = '';
  };

  const run = async (step: () => Promise<void>, errorKeyOf: (error: unknown) => string) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await step();
    } catch (error) {
      logger.warn('library restore step failed', { error: String(error) });
      setErrorKey(errorKeyOf(error));
    } finally {
      setBusy(false);
    }
  };

  const openBackup = () =>
    run(
      async () => {
        if (!file) return;
        const opened = await decryptLibraryZipBlob(file, passphrase.trim());
        setPayload(opened);
        setSelected(listRestorableProjects(opened).find((p) => p.readable)?.index ?? null);
      },
      (error) =>
        error instanceof LibraryBackupError
          ? OPEN_ERROR_KEYS[error.reason]
          : `${KEY}.errorNotABackup`,
    );

  const restore = () =>
    run(
      async () => {
        if (!payload || selected === null) return;
        const { skipped } = await restoreLibraryProject({
          payload,
          index: selected,
          keepOpen:
            openProject && !notKept
              ? {
                  project: openProject,
                  label: t(`${KEY}.keptVersionName`, { title: openProject.title }),
                }
              : null,
          importFile: (project) => dispatch(importProjectThunk(project)).unwrap(),
        });
        dispatch(
          statusActions.addNotification({
            type: skipped > 0 ? 'info' : 'success',
            title: t(`${KEY}.successTitle`),
            description: t(skipped > 0 ? `${KEY}.partlyBody` : `${KEY}.successBody`, { skipped }),
          }),
        );
        close();
      },
      (error) => {
        if (!(error instanceof OpenProjectNotKeptError)) return `${KEY}.errorRestore`;
        setNotKept(true);
        return `${KEY}.errorNotKept`;
      },
    );

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--sc-text-secondary)]">{t(`${KEY}.description`)}</p>
      <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
        {t(`${KEY}.button`)}
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        aria-label={t(`${KEY}.button`)}
        onChange={chooseFile}
      />
      <Modal
        isOpen={file !== null}
        onClose={() => {
          if (!busy) close();
        }}
        title={t(`${KEY}.title`)}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void (payload ? restore() : openBackup());
          }}
        >
          {payload ? (
            <>
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-[var(--sc-text-secondary)]">
                  {t(`${KEY}.chooseProject`)}
                </legend>
                {projects.map((project) => (
                  <ProjectChoice
                    key={project.index}
                    project={project}
                    selected={selected === project.index}
                    onSelect={() => setSelected(project.index)}
                  />
                ))}
              </fieldset>
              {openProject && (
                <p className="text-sm text-[var(--sc-text-secondary)]">
                  {t(`${KEY}.replaceHint`, { title: openProject.title })}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm break-all text-[var(--sc-text-secondary)]">{file?.name}</p>
              <label
                htmlFor="library-restore-passphrase"
                className="block text-sm font-medium text-[var(--sc-text-secondary)]"
              >
                {t('settings.data.libraryExport.passphraseLabel')}
              </label>
              <Input
                id="library-restore-passphrase"
                type="password"
                autoComplete="current-password"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                className="w-full"
              />
            </>
          )}
          {errorKey && (
            <p role="alert" className="text-sm text-[var(--sc-danger-fg)]">
              {t(errorKey)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>
              {t('settings.data.libraryExport.cancel')}
            </Button>
            <Button
              type="submit"
              aria-busy={busy}
              disabled={busy || (payload ? selected === null : !passphrase.trim())}
            >
              {t(
                `${KEY}.${busy ? 'busy' : payload ? (notKept ? 'restoreAnyway' : 'restore') : 'open'}`,
              )}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
