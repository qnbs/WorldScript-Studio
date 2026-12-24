import type { RootState } from '../app/store';
import type { ProjectData } from '../features/project/projectSlice';
import { noteProjectExported } from './backupReminder';
import { buildInitialCanonicalRaw } from './projectAutosaveCanonicalWriter';
import { toPortableProjectRaw } from './projectCanonicalEgress';

// QNBS-v3 (#518): copies come from memory alone. The regular export reads the stored project first, which is exactly what may be failing here, and nothing may be loaded on demand because the old version's files can be gone.

export function buildManuscriptText(project: ProjectData): string {
  const sections = project.manuscript.map((section) =>
    [section.title, section.content].filter(Boolean).join('\n\n'),
  );
  return `${[project.title, ...sections].filter(Boolean).join('\n\n\n')}\n`;
}

export function buildProjectCopy(state: RootState): string {
  const { branches, snapshots, currentBranchId } = state.versionControl;
  return toPortableProjectRaw(
    buildInitialCanonicalRaw({
      ...state.project.present.data,
      persistedVersionControl: { branches, snapshots, currentBranchId },
    }),
  );
}

const fileName = (title: string, suffix: string): string =>
  `${title.replace(/[\s\\/:*?"<>|]+/g, '_').slice(0, 80) || 'WorldScript'}_${suffix}`;

function download(content: string, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // QNBS-v3: some browsers read the blob only after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadManuscriptText(state: RootState): void {
  const project = state.project.present.data;
  download(
    buildManuscriptText(project),
    'text/plain;charset=utf-8',
    fileName(project.title, 'text.txt'),
  );
}

export function downloadProjectCopy(state: RootState): void {
  const project = state.project.present.data;
  download(buildProjectCopy(state), 'application/json', fileName(project.title, 'backup.json'));
  noteProjectExported(project.id);
}
