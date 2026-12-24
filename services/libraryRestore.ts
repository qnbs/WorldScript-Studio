/**
 * Puts one project of an encrypted library backup back into the app (#1525).
 *
 * The project gets a new id, so nothing stored under its old one is overwritten. Research files,
 * versions and the codex are written first; the editor switches to the project last.
 */
import type { ProjectData } from '../features/project/projectSlice';
import type { StoryCodex } from '../types';
import {
  base64ToBytes,
  type LibraryBackupPayload,
  type LibraryProjectBundle,
  type LibrarySnapshotEntry,
  missingPictures,
  type StoredStoryProject,
} from './libraryBackupService';
import { logger } from './logger';
import { loadCanonicalEgressRaw } from './projectCanonicalEgress';
import { stripTopLevelObjectKeys } from './projectDocument';
import {
  commitOwnedProjectEdit,
  computeProjectSourceGeneration,
  type EntityCollectionEdit,
} from './projectDocumentWriteback';
import { parseImportedProjectDocument } from './projectImportSchema';
import { getSafeSessionProjectId } from './startupSafeSession';
import { storageService } from './storageService';

export interface RestorableProject {
  /** Position in the backup; two projects can carry the same id. */
  index: number;
  title: string;
  chapters: number;
  words: number;
  versions: number;
  researchFiles: number;
  pictures: number;
  /** Pictures the project shows but the backup does not hold (backups made before #1525). */
  missingPictures: number;
  /** False when the project could not be read while the backup was made. */
  readable: boolean;
}

export interface RestoreResult {
  /** Versions, research files and codex data that could not be restored. The text always is. */
  skipped: number;
}

/** The open project could not be kept as a version. Nothing was changed. */
export class OpenProjectNotKeptError extends Error {
  constructor(options: ErrorOptions) {
    super('The open project could not be kept as a version.', options);
    this.name = 'OpenProjectNotKeptError';
  }
}

function countWords(project: StoredStoryProject | null): number {
  return (project?.manuscript ?? []).reduce(
    (sum, { content }) => sum + (content?.split(/\s+/).filter(Boolean).length ?? 0),
    0,
  );
}

function snapshotText({ data, dataRaw }: LibrarySnapshotEntry): string | null {
  if (typeof dataRaw === 'string') return dataRaw;
  return data === null || data === undefined ? null : JSON.stringify(data);
}

// QNBS-v3: the desktop app stores the versions of all projects together, so the id inside a version decides; with a single project every version is its own.
function versionsOf(
  payload: LibraryBackupPayload,
  bundle: LibraryProjectBundle,
): LibrarySnapshotEntry[] {
  if (payload.projects.length === 1) return payload.snapshots;
  const ids = new Set([bundle.projectId, bundle.project?.id]);
  return payload.snapshots.filter(({ data }) => ids.has((data as { id?: string } | null)?.id));
}

/** What the restore dialog lists. */
export function listRestorableProjects(payload: LibraryBackupPayload): RestorableProject[] {
  return payload.projects.map((bundle, index) => {
    return {
      index,
      title: bundle.project?.title ?? bundle.projectId,
      chapters: bundle.project?.manuscript?.length ?? 0,
      words: countWords(bundle.project),
      versions: versionsOf(payload, bundle).length,
      researchFiles: bundle.binderAssets.length,
      pictures: bundle.images?.length ?? 0,
      missingPictures: missingPictures(bundle),
      readable: bundle.projectRaw !== null,
    };
  });
}

/** The same project text under another id; every other token stays exactly as it was. */
function withProjectId(raw: string, id: string): string {
  const rest = stripTopLevelObjectKeys(raw, new Set(['id']));
  if (rest === null) throw new Error('The project text in the backup is not readable.');
  const members = rest.slice(rest.indexOf('{') + 1);
  const separator = members.trimStart().startsWith('}') ? '' : ',';
  return `{"id":${JSON.stringify(id)}${separator}${members}`;
}

interface Illustrated {
  id: string;
  hasAvatar?: boolean;
  hasAmbianceImage?: boolean;
}

function pictureEdit(
  owners: Illustrated[],
  field: string,
  pictures: Map<string, string>,
): EntityCollectionEdit {
  const upsert: { id: string }[] = [];
  for (const { id } of owners) {
    const data = pictures.get(id);
    if (data === undefined) continue;
    // QNBS-v3: a character and a world may share an id but then also share the one stored picture; the import accepts it only once.
    pictures.delete(id);
    upsert.push({ id, [field]: data });
  }
  return { upsert, preserveExistingFields: true };
}

function entityList(collection: unknown): Illustrated[] {
  if (Array.isArray(collection)) return collection;
  return Object.values((collection as { entities?: Record<string, Illustrated> })?.entities ?? {});
}

/** The project as an import file: new id, pictures inline, where the import moves them to storage. */
function buildImportFile(bundle: LibraryProjectBundle, id: string): File {
  if (bundle.projectRaw === null) throw new Error('The backup holds no text for this project.');
  const { project, raw } = parseImportedProjectDocument(withProjectId(bundle.projectRaw, id));
  const pictures = new Map((bundle.images ?? []).map((image) => [image.id, image.data]));
  if (pictures.size === 0) return new File([raw], 'restore.json');
  const result = commitOwnedProjectEdit({
    expectedGeneration: computeProjectSourceGeneration(raw),
    currentRaw: raw,
    edit: {
      collections: {
        characters: pictureEdit(
          entityList(project.characters).filter((c) => c.hasAvatar),
          'avatarBase64',
          pictures,
        ),
        worlds: pictureEdit(
          entityList(project.worlds).filter((w) => w.hasAmbianceImage),
          'ambianceImageBase64',
          pictures,
        ),
      },
    },
  });
  if (result.status !== 'COMMITTED') throw new Error(`Pictures not accepted: ${result.status}`);
  return new File([result.raw], 'restore.json');
}

/** Collects how to undo each write, so a failed restore leaves nothing behind. */
class RestoreWrites {
  skipped = 0;
  private readonly undo: (() => Promise<void>)[] = [];

  onRollBack(undo: () => Promise<void>): void {
    this.undo.push(undo);
  }

  // QNBS-v3: a damaged version or research file must not keep the writer from the text, so it is counted and reported instead.
  async attempt(what: string, write: () => Promise<() => Promise<void>>): Promise<void> {
    try {
      this.onRollBack(await write());
    } catch (error) {
      this.skipped++;
      logger.warn('library restore: skipped a part', { what, error: String(error) });
    }
  }

  async rollBack(): Promise<void> {
    for (const undo of this.undo) {
      await undo().catch((error: unknown) =>
        logger.error('library restore: clean-up failed', { error: String(error) }),
      );
    }
  }
}

async function writeCompanions(
  writes: RestoreWrites,
  bundle: LibraryProjectBundle,
  id: string,
): Promise<void> {
  for (const { assetId, meta, dataBase64 } of bundle.binderAssets) {
    await writes.attempt('research file', async () => {
      const { buffer } = base64ToBytes(dataBase64);
      // QNBS-v3: a safe session has one id for every restore, so an earlier restore may already hold this file; undoing brings it back.
      const before = await storageService.getBinderAsset(id, assetId);
      await storageService.saveBinderAsset(id, assetId, buffer as ArrayBuffer, meta);
      return () =>
        before
          ? storageService.saveBinderAsset(id, assetId, before.data, before.meta)
          : storageService.deleteBinderAsset(id, assetId);
    });
  }
  if (bundle.storyCodex) {
    await writes.attempt('codex', async () => {
      const before = await storageService.getStoryCodex(id);
      await storageService.saveStoryCodex({ ...(bundle.storyCodex as StoryCodex), projectId: id });
      return () =>
        before ? storageService.saveStoryCodex(before) : storageService.deleteStoryCodex(id);
    });
  }
}

async function writeVersion(
  writes: RestoreWrites,
  version: LibrarySnapshotEntry,
  id: string,
): Promise<void> {
  await writes.attempt('version', async () => {
    const text = snapshotText(version);
    if (text === null) throw new Error('The backup holds no text for this version.');
    // QNBS-v3: storage stamps the current date, so the original one moves into the name.
    const label = `${version.name} (${new Date(version.date).toLocaleString()})`;
    const snapshotId = await storageService.saveSnapshotText(label, withProjectId(text, id));
    return () => storageService.deleteSnapshot(snapshotId);
  });
}

export interface RestoreRequest {
  payload: LibraryBackupPayload;
  index: number;
  /** The project in the editor, kept as a version of the restored one; null skips that. */
  keepOpen: { project: ProjectData | StoredStoryProject; label: string } | null;
  /** Opens an import file in the editor and rejects when it is refused. */
  importFile: (file: File) => Promise<unknown>;
}

async function keepOpenProject(
  keepOpen: NonNullable<RestoreRequest['keepOpen']>,
  id: string,
): Promise<number> {
  try {
    const raw = await loadCanonicalEgressRaw(keepOpen.project.id, keepOpen.project);
    return await storageService.saveSnapshotText(keepOpen.label, withProjectId(raw, id));
  } catch (error) {
    throw new OpenProjectNotKeptError({ cause: error });
  }
}

export async function restoreLibraryProject(request: RestoreRequest): Promise<RestoreResult> {
  const { payload, index, keepOpen, importFile } = request;
  const bundle = payload.projects[index];
  if (!bundle) throw new Error('The project is not in the backup.');
  // QNBS-v3: a safe session may write only under its own identity.
  const id = getSafeSessionProjectId() ?? crypto.randomUUID();
  const file = buildImportFile(bundle, id);
  const writes = new RestoreWrites();
  try {
    // QNBS-v3: the backup lists the newest version first; writing the oldest first keeps that order.
    for (const version of [...versionsOf(payload, bundle)].reverse()) {
      await writeVersion(writes, version, id);
    }
    if (keepOpen) {
      const kept = await keepOpenProject(keepOpen, id);
      writes.onRollBack(() => storageService.deleteSnapshot(kept));
    }
    await writeCompanions(writes, bundle, id);
    await importFile(file);
  } catch (error) {
    await writes.rollBack();
    throw error;
  }
  return { skipped: writes.skipped };
}
