import type { ChangeEvent, FC, FormEvent } from 'react';
import { useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import type { ProjectData } from '../../features/project/projectSlice';
import { importProjectThunk } from '../../features/project/thunks/projectManagementThunks';
import { isUntouchedProject } from '../../features/project/untouchedProject';
import { statusActions } from '../../features/status/statusSlice';
import { useTranslation } from '../../hooks/useTranslation';
import { bootstrapTextsInEveryLanguage } from '../../services/i18nBootstrap';
import {
  decryptLibraryZipBlob,
  LibraryBackupError,
  type LibraryBackupPayload,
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

const STARTER_TEXTS = {
  titles: bootstrapTextsInEveryLanguage('initialProject.title'),
  loglines: bootstrapTextsInEveryLanguage('initialProject.logline'),
  chapters: bootstrapTextsInEveryLanguage('initialProject.chapter1'),
};

/** The project in the editor, or null when nobody has worked in it yet. */
function useOpenProject(): ProjectData | null {
  const project = useAppSelector((s) => s.project?.present?.data);
  if (!project) return null;
  return isUntouchedProject(project, STARTER_TEXTS) ? null : project;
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
    <label className="flex items-start gap-3 p-3 min-h-touch rounded-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] cursor-pointer">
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

function openErrorKey(error: unknown): string {
  return OPEN_ERROR_KEYS[error instanceof LibraryBackupError ? error.reason : 'not-a-backup'];
}

interface OpenedBackup {
  payload: LibraryBackupPayload;
  projects: RestorableProject[];
}

function useLibraryRestore(openProject: ProjectData | null, onRestored: () => void) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [backup, setBackup] = useState<OpenedBackup | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [notKept, setNotKept] = useState(false);
  const [busy, setBusy] = useState(false);

  const start = (next: File | null) => {
    setFile(next);
    setPassphrase('');
    setBackup(null);
    setSelected(null);
    setErrorKey(null);
    setNotKept(false);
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

  const openBackup = (chosen: File) =>
    run(async () => {
      const payload = await decryptLibraryZipBlob(chosen, passphrase.trim());
      const projects = listRestorableProjects(payload);
      setBackup({ payload, projects });
      setSelected(projects.find((project) => project.readable)?.index ?? null);
    }, openErrorKey);

  const announce = (skipped: number) => {
    const [type, body] =
      skipped > 0 ? (['info', 'partlyBody'] as const) : (['success', 'successBody'] as const);
    dispatch(
      statusActions.addNotification({
        type,
        title: t(`${KEY}.successTitle`),
        description: t(`${KEY}.${body}`, { skipped }),
      }),
    );
  };

  const restoreErrorKey = (error: unknown): string => {
    if (!(error instanceof OpenProjectNotKeptError)) return `${KEY}.errorRestore`;
    setNotKept(true);
    return `${KEY}.errorNotKept`;
  };

  const restore = (payload: LibraryBackupPayload, index: number) =>
    run(async () => {
      const kept = notKept ? null : openProject;
      const { skipped } = await restoreLibraryProject({
        payload,
        index,
        keepOpen: kept && {
          project: kept,
          label: t(`${KEY}.keptVersionName`, { title: kept.title }),
        },
        importFile: (project) => dispatch(importProjectThunk(project)).unwrap(),
      });
      announce(skipped);
      onRestored();
      start(null);
    }, restoreErrorKey);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!backup && file) await openBackup(file);
    if (backup && selected !== null) await restore(backup.payload, selected);
  };

  return {
    file,
    passphrase,
    setPassphrase,
    projects: backup?.projects ?? null,
    selected,
    setSelected,
    errorKey,
    notKept,
    busy,
    start,
    submit,
  };
}

type RestoreFlow = ReturnType<typeof useLibraryRestore>;

const PassphraseStep: FC<{ flow: RestoreFlow }> = ({ flow }) => {
  const { t } = useTranslation();
  return (
    <>
      <p className="text-sm break-all text-[var(--sc-text-secondary)]">{flow.file?.name}</p>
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
        value={flow.passphrase}
        onChange={(event) => flow.setPassphrase(event.target.value)}
        className="w-full"
      />
    </>
  );
};

interface ProjectStepProps {
  flow: RestoreFlow;
  projects: RestorableProject[];
  openTitle: string | undefined;
}

const ProjectStep: FC<ProjectStepProps> = ({ flow, projects, openTitle }) => {
  const { t } = useTranslation();
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-[var(--sc-text-secondary)]">
          {t(`${KEY}.chooseProject`)}
        </legend>
        {projects.map((project) => (
          <ProjectChoice
            key={project.index}
            project={project}
            selected={flow.selected === project.index}
            onSelect={() => flow.setSelected(project.index)}
          />
        ))}
      </fieldset>
      {openTitle !== undefined && (
        <p className="text-sm text-[var(--sc-text-secondary)]">
          {t(`${KEY}.replaceHint`, { title: openTitle })}
        </p>
      )}
    </>
  );
};

function submitLabel({ busy, projects, notKept }: RestoreFlow): string {
  if (busy) return 'busy';
  if (!projects) return 'open';
  return notKept ? 'restoreAnyway' : 'restore';
}

function isReady({ projects, selected, passphrase }: RestoreFlow): boolean {
  return projects ? selected !== null : passphrase.trim() !== '';
}

const StepButtons: FC<{ flow: RestoreFlow }> = ({ flow }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-2">
      <Button type="button" variant="ghost" disabled={flow.busy} onClick={() => flow.start(null)}>
        {t('settings.data.libraryExport.cancel')}
      </Button>
      <Button type="submit" aria-busy={flow.busy} disabled={flow.busy || !isReady(flow)}>
        {t(`${KEY}.${submitLabel(flow)}`)}
      </Button>
    </div>
  );
};

interface LibraryRestoreDialogProps {
  /** The restore adds versions, so lists of them have to be read again. */
  onRestored: () => void;
}

export const LibraryRestoreDialog: FC<LibraryRestoreDialogProps> = ({ onRestored }) => {
  const { t } = useTranslation();
  const openProject = useOpenProject();
  const flow = useLibraryRestore(openProject, onRestored);
  const fileRef = useRef<HTMLInputElement>(null);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    flow.start(event.target.files?.[0] ?? null);
    event.target.value = '';
  };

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
        isOpen={flow.file !== null}
        onClose={() => {
          if (!flow.busy) flow.start(null);
        }}
        title={t(`${KEY}.title`)}
      >
        <form className="space-y-4" onSubmit={(event) => void flow.submit(event)}>
          {flow.projects ? (
            <ProjectStep
              flow={flow}
              projects={flow.projects}
              openTitle={flow.notKept ? undefined : openProject?.title}
            />
          ) : (
            <PassphraseStep flow={flow} />
          )}
          {flow.errorKey && (
            <p role="alert" className="text-sm text-[var(--sc-danger-fg)]">
              {t(flow.errorKey)}
            </p>
          )}
          <StepButtons flow={flow} />
        </form>
      </Modal>
    </div>
  );
};
