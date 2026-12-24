/**
 * Full-library backup: aggregates StorageBackend data into one AES-GCM encrypted archive (ZIP wrapper).
 * API keys are never included — only non-secret Settings from loadSettings().
 */
import JSZip from 'jszip';
import type { Settings, StoryProject } from '../types';
import { noteProjectExported } from './backupReminder';
import { ProjectLoadError } from './fs/projectFsStore';
import { logger } from './logger';
import { toPortableProjectRaw, toPortableSnapshotRaw } from './projectCanonicalEgress';
import type { BinderAssetPayload } from './storageBackend';
import { storageService } from './storageService';

export const LIBRARY_BACKUP_FORMAT = 'worldscript-library-v1' as const;
// QNBS-v3: 600k matches OWASP 2024 minimum for PBKDF2-HMAC-SHA-256.
const PBKDF2_ITERATIONS = 600_000;

/** A stored project; `StoryProject` itself does not name the id storage adds. */
export type StoredStoryProject = StoryProject & { id?: string | undefined };

export interface LibraryProjectBundle {
  projectId: string;
  /** Readable parsed view (portable: local metadata removed). A parse cannot hold integers beyond Number.MAX_SAFE_INTEGER exactly; `projectRaw` is the exact copy. */
  project: StoredStoryProject | null;
  /** QNBS-v3 (#553 §2.8): the stored canonical text of the last saved generation, portable — authoritative for any restore; null when the project could not be read. Unsaved editor changes are not included. */
  projectRaw: string | null;
  storyCodex: unknown;
  ragVectors: unknown[];
  binderAssets: Array<{
    assetId: string;
    meta: BinderAssetPayload['meta'];
    /** base64 of raw bytes */
    dataBase64: string;
  }>;
  /** Character and world pictures as the image store returns them. Absent in archives written before #1525. */
  images?: LibraryImageEntry[];
}

export interface LibraryImageEntry {
  /** Id of the character or world the picture belongs to. */
  id: string;
  data: string;
}

export interface LibraryBackupPayload {
  format: typeof LIBRARY_BACKUP_FORMAT;
  exportedAt: string;
  storageBackend: 'indexeddb' | 'filesystem';
  settings: Settings | null;
  projects: LibraryProjectBundle[];
  snapshots: LibrarySnapshotEntry[];
}

export interface LibrarySnapshotEntry {
  id: number;
  date: string;
  name: string;
  wordCount: number;
  /** Readable parsed view of `dataRaw` (portable); null when the snapshot could not be exported. */
  data: unknown;
  /**
   * QNBS-v3 (#553 a11): the snapshot's portable stored carrier — exact text on the filesystem, the
   * stored structured value in IndexedDB; authoritative over `data`. Absent in archives written
   * before it existed: those carry only `data`, which is never promoted to a raw carrier.
   */
  dataRaw?: string | null;
}

// QNBS-v3 (#553 a11): one unreadable or unadmittable historical snapshot is recorded as not exported instead of aborting the whole library backup.
async function collectSnapshotEntry(
  snapshot: Omit<LibrarySnapshotEntry, 'data' | 'dataRaw'>,
): Promise<LibrarySnapshotEntry> {
  try {
    const storedRaw = await storageService.getSnapshotText(snapshot.id);
    const dataRaw = storedRaw === null ? null : toPortableSnapshotRaw(storedRaw);
    return { ...snapshot, data: dataRaw === null ? null : JSON.parse(dataRaw), dataRaw };
  } catch (error) {
    logger.warn('collectLibraryBackupPayload: skipping unexportable snapshot', {
      snapshotId: snapshot.id,
      error: String(error),
    });
    return { ...snapshot, data: null, dataRaw: null };
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/** QNBS-v3: TS 6 / SubtleCrypto erwartet ArrayBuffer-backed Views — Kopie statt SharedArrayBuffer-Randfälle. */
function copyToFixedBuffer(src: Uint8Array): Uint8Array<ArrayBuffer> {
  const dst = new Uint8Array(src.byteLength);
  dst.set(src);
  return dst;
}

async function deriveAesGcmKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: copyToFixedBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** QNBS-v3: Testbarer Kern — gleiche Parameter wie ZIP-Export (Passphrase bleibt nur beim Nutzer). */
export async function encryptLibraryInnerBytes(
  plaintext: Uint8Array,
  passphrase: string,
): Promise<{ salt: Uint8Array; iv: Uint8Array; ciphertext: Uint8Array }> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);
  const key = await deriveAesGcmKey(passphrase, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: copyToFixedBuffer(iv) },
    key,
    copyToFixedBuffer(plaintext),
  );
  return { salt, iv, ciphertext: new Uint8Array(cipherBuf) };
}

export async function decryptLibraryInnerBytes(
  ciphertext: Uint8Array,
  passphrase: string,
  salt: Uint8Array,
  iv: Uint8Array,
): Promise<Uint8Array> {
  const key = await deriveAesGcmKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: copyToFixedBuffer(iv) },
    key,
    copyToFixedBuffer(ciphertext),
  );
  return new Uint8Array(plain);
}

function entitiesOf(collection: unknown): Record<string, unknown>[] {
  if (typeof collection !== 'object' || collection === null) return [];
  const list = Array.isArray(collection)
    ? collection
    : Object.values((collection as { entities?: object }).entities ?? {});
  return list.filter((entity) => typeof entity === 'object' && entity !== null);
}

/** Ids of the characters and worlds a project marks as having a picture. */
export function illustratedEntityIds(project: StoredStoryProject | null): string[] {
  const ids = [
    ...entitiesOf(project?.characters).filter((c) => c['hasAvatar'] === true),
    ...entitiesOf(project?.worlds).filter((w) => w['hasAmbianceImage'] === true),
  ].map((entity) => entity['id']);
  return [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
}

interface ProjectSource {
  projectId: string;
  project: StoredStoryProject | null;
  isOnlyProject: boolean;
}

// QNBS-v3: a desktop project folder can be named differently from the id inside the project, and pictures may lie under either; these reads never change who owns a picture.
async function findOwnImage(id: string, source: ProjectSource): Promise<string | null> {
  for (const namespace of new Set([source.projectId, source.project?.id || source.projectId])) {
    const data = await storageService.getQualifiedImage(id, namespace);
    if (data) return data;
  }
  return null;
}

// QNBS-v3: reading a picture from before project namespaces claims all of them for the asking id, so only the project open in the app may ask, under the id the app itself uses. Without a note which one is open, that is certain only for a single project.
async function findSharedImage(id: string, source: ProjectSource): Promise<string | null> {
  const { projectId, isOnlyProject } = source;
  const active = await storageService.getActiveProjectId();
  if (active === null ? !isOnlyProject : active !== projectId) return null;
  const opened = (await storageService.loadProject(projectId)) as StoredStoryProject | null;
  return storageService.getImage(id, opened?.id || 'default');
}

// QNBS-v3: an unreadable picture must not keep the text out of the backup, so it is left out here and reported through missingPictures.
async function collectImages(source: ProjectSource): Promise<LibraryImageEntry[]> {
  const images: LibraryImageEntry[] = [];
  for (const id of illustratedEntityIds(source.project)) {
    try {
      const data = (await findOwnImage(id, source)) ?? (await findSharedImage(id, source));
      if (data) images.push({ id, data });
    } catch (error) {
      logger.warn('library backup: unreadable picture', { id, error: String(error) });
    }
  }
  return images;
}

/** Pictures a project shows but its backup does not hold. */
export function missingPictures({ project, images }: LibraryProjectBundle): number {
  return illustratedEntityIds(project).length - (images?.length ?? 0);
}

async function collectBinderAssets(
  projectId: string,
  onAsset: (count: number) => void,
): Promise<LibraryProjectBundle['binderAssets']> {
  const binderAssets: LibraryProjectBundle['binderAssets'] = [];
  let count = 0;
  for (const assetId of await storageService.listBinderAssetIds(projectId)) {
    const payload = await storageService.getBinderAsset(projectId, assetId);
    if (payload) {
      const dataBase64 = bytesToBase64(new Uint8Array(payload.data));
      binderAssets.push({ assetId, meta: payload.meta, dataBase64 });
    }
    onAsset(++count);
  }
  return binderAssets;
}

export async function collectLibraryBackupPayload(
  onProgress?: (phase: string, done: number, total: number) => void,
): Promise<LibraryBackupPayload> {
  const storageBackend = await storageService.getStorageBackendKind();
  const projectIds = await storageService.listProjects();
  const projects: LibraryProjectBundle[] = [];
  let done = 0;
  const total = Math.max(1, projectIds.length * 3 + 2);

  onProgress?.('list', 0, total);

  for (const projectId of projectIds) {
    // QNBS-v3 (DA-01): loadProject now throws on corrupt/unreadable data rather than returning null — one bad project must not abort the whole backup.
    // QNBS-v3 (#553 §2.8): ONE read per project — the readable entry is parsed from the same portable text, so the two can never describe different generations.
    let projectRaw: string | null;
    try {
      const storedRaw = await storageService.loadCanonicalProjectRaw(projectId);
      projectRaw = storedRaw === null ? null : toPortableProjectRaw(storedRaw);
    } catch (error) {
      // QNBS-v3 (codex P1): only the expected corruption/I-O case is swallowed — an unexpected bug must still surface, not be silently absorbed as "skip this project".
      if (!(error instanceof ProjectLoadError)) throw error;
      // QNBS-v3: an unsupported project must make the backup fail visibly instead of producing an incomplete archive.
      if (error.reason === 'unsupported-version') throw error;
      logger.warn('collectLibraryBackupPayload: skipping unreadable project', {
        projectId,
        reason: error.reason,
        error: error.message,
      });
      projectRaw = null;
    }
    const project = projectRaw === null ? null : (JSON.parse(projectRaw) as StoredStoryProject);
    const codex = await storageService.getStoryCodex(projectId);
    const ragVectors = await storageService.getRagVectors(projectId);
    const doneBefore = done;
    const binderAssets = await collectBinderAssets(projectId, (count) =>
      onProgress?.(`binder:${projectId}`, doneBefore + count, total),
    );
    projects.push({
      projectId,
      project,
      projectRaw,
      storyCodex: codex,
      ragVectors,
      binderAssets,
      images: await collectImages({ projectId, project, isOnlyProject: projectIds.length === 1 }),
    });
    done += 3;
    onProgress?.('project', done, total);
  }

  const settings = await storageService.loadSettings();
  done++;
  onProgress?.('settings', done, total);

  const snaps = await storageService.listSnapshots();
  const snapshots: LibrarySnapshotEntry[] = [];
  for (const s of snaps) {
    snapshots.push(
      await collectSnapshotEntry({ id: s.id, date: s.date, name: s.name, wordCount: s.wordCount }),
    );
  }
  done++;
  onProgress?.('snapshots', done, total);

  return {
    format: LIBRARY_BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    storageBackend,
    settings,
    projects,
    snapshots,
  };
}

export interface EncryptedLibraryZipMeta {
  format: typeof LIBRARY_BACKUP_FORMAT;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  cipher: 'AES-GCM-256';
}

/** Builds a .zip with META.json + vault.bin (encrypted inner DEFLATE archive). */
export async function buildEncryptedLibraryZipBlob(
  passphrase: string,
  onProgress?: (phase: string, done: number, total: number) => void,
  onMissingPictures?: (count: number) => void,
): Promise<Blob> {
  const readAt = Date.now();
  const payload = await collectLibraryBackupPayload(onProgress);
  const innerZip = new JSZip();
  // QNBS-v3: Klartext-JSON als String — JSZip schreibt UTF-8 zuverlässiger als rohes Uint8Array in dieser Version.
  innerZip.file('payload.json', JSON.stringify(payload));
  const innerBytes = await innerZip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const { salt, iv, ciphertext } = await encryptLibraryInnerBytes(innerBytes, passphrase);

  const meta: EncryptedLibraryZipMeta = {
    format: LIBRARY_BACKUP_FORMAT,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    cipher: 'AES-GCM-256',
  };

  const outer = new JSZip();
  outer.file('META.json', JSON.stringify(meta, null, 2));
  outer.file('vault.bin', ciphertext);

  const archive = await outer.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });
  // QNBS-v3: an unreadable project is in the archive without its text, so it is not backed up.
  for (const { projectId, projectRaw } of payload.projects) {
    if (projectRaw !== null) noteProjectExported(projectId, readAt);
  }
  const missing = payload.projects.reduce((sum, bundle) => sum + missingPictures(bundle), 0);
  if (missing > 0) onMissingPictures?.(missing);
  return archive;
}

export type LibraryBackupErrorReason = 'not-a-backup' | 'newer-version' | 'wrong-password';

export class LibraryBackupError extends Error {
  constructor(public readonly reason: LibraryBackupErrorReason) {
    super(`The library backup could not be opened: ${reason}`);
    this.name = 'LibraryBackupError';
  }
}

async function readBackupContainer(
  blob: Blob,
): Promise<{ meta: Partial<EncryptedLibraryZipMeta>; ciphertext: Uint8Array }> {
  try {
    const outer = await JSZip.loadAsync(blob);
    const meta: unknown = JSON.parse((await outer.file('META.json')?.async('string')) ?? 'null');
    const ciphertext = await outer.file('vault.bin')?.async('uint8array');
    if (typeof meta === 'object' && meta !== null && ciphertext) return { meta, ciphertext };
  } catch {
    // QNBS-v3: a file that is no readable ZIP is reported like a ZIP without our two entries.
  }
  throw new LibraryBackupError('not-a-backup');
}

const READABLE_FORMAT = {
  format: LIBRARY_BACKUP_FORMAT,
  kdf: 'PBKDF2-SHA256',
  iterations: PBKDF2_ITERATIONS,
  cipher: 'AES-GCM-256',
} satisfies Partial<EncryptedLibraryZipMeta>;

function assertReadableFormat(meta: Partial<EncryptedLibraryZipMeta>): void {
  if (typeof meta.format !== 'string' || !meta.format.startsWith('worldscript-library-')) {
    throw new LibraryBackupError('not-a-backup');
  }
  const known = Object.entries(READABLE_FORMAT).every(
    ([key, value]) => meta[key as keyof EncryptedLibraryZipMeta] === value,
  );
  if (!known) throw new LibraryBackupError('newer-version');
}

function isLibraryPayload(value: unknown): value is LibraryBackupPayload {
  const { format, projects, snapshots } = (value ?? {}) as Partial<LibraryBackupPayload>;
  if (format !== LIBRARY_BACKUP_FORMAT || !Array.isArray(snapshots)) return false;
  return Array.isArray(projects) && projects.every((p) => Array.isArray(p?.binderAssets));
}

async function readPayload(plain: Uint8Array): Promise<LibraryBackupPayload> {
  try {
    const innerZip = await JSZip.loadAsync(plain);
    const payload: unknown = JSON.parse(
      (await innerZip.file('payload.json')?.async('string')) ?? 'null',
    );
    if (isLibraryPayload(payload)) return payload;
  } catch {
    // QNBS-v3: a decrypted archive that cannot be read is reported like one with the wrong content.
  }
  throw new LibraryBackupError('not-a-backup');
}

/** Opens an encrypted library backup. Reads only; `libraryRestore.ts` puts a project back. */
export async function decryptLibraryZipBlob(
  blob: Blob,
  passphrase: string,
): Promise<LibraryBackupPayload> {
  const { meta, ciphertext } = await readBackupContainer(blob);
  assertReadableFormat(meta);
  let plain: Uint8Array;
  try {
    const salt = base64ToBytes(meta.saltBase64 ?? '');
    const iv = base64ToBytes(meta.ivBase64 ?? '');
    plain = await decryptLibraryInnerBytes(ciphertext, passphrase, salt, iv);
  } catch {
    // QNBS-v3: AES-GCM cannot tell a wrong password from a changed file, so the message names both.
    throw new LibraryBackupError('wrong-password');
  }
  return readPayload(plain);
}
