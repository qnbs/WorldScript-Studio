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

export interface LibraryProjectBundle {
  projectId: string;
  /** Readable parsed view (portable: local metadata removed). A parse cannot hold integers beyond Number.MAX_SAFE_INTEGER exactly; `projectRaw` is the exact copy. */
  project: StoryProject | null;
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

function base64ToBytes(b64: string): Uint8Array {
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
    const project = projectRaw === null ? null : (JSON.parse(projectRaw) as StoryProject);
    const codex = await storageService.getStoryCodex(projectId);
    const ragVectors = await storageService.getRagVectors(projectId);
    const binderIds = await storageService.listBinderAssetIds(projectId);
    const binderAssets: LibraryProjectBundle['binderAssets'] = [];
    let bi = 0;
    for (const assetId of binderIds) {
      const payload = await storageService.getBinderAsset(projectId, assetId);
      if (payload) {
        binderAssets.push({
          assetId,
          meta: payload.meta,
          dataBase64: bytesToBase64(new Uint8Array(payload.data)),
        });
      }
      bi++;
      onProgress?.(`binder:${projectId}`, done + bi, total);
    }
    projects.push({
      projectId,
      project,
      projectRaw,
      storyCodex: codex,
      ragVectors,
      binderAssets,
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
  return archive;
}

/** Decode encrypted export for tests / future importer (does not restore into IDB). */
export async function decryptLibraryZipBlob(
  blob: Blob,
  passphrase: string,
): Promise<LibraryBackupPayload> {
  const outer = await JSZip.loadAsync(blob);
  const metaFile = outer.file('META.json');
  const vaultFile = outer.file('vault.bin');
  if (!metaFile || !vaultFile) {
    throw new Error('Invalid WorldScript library backup: missing META.json or vault.bin');
  }
  const meta = JSON.parse(await metaFile.async('string')) as EncryptedLibraryZipMeta;
  const ciphertext = await vaultFile.async('uint8array');
  const salt = base64ToBytes(meta.saltBase64);
  const iv = base64ToBytes(meta.ivBase64);
  const plain = await decryptLibraryInnerBytes(ciphertext, passphrase, salt, iv);
  const innerZip = await JSZip.loadAsync(plain);
  const payloadEntry = innerZip.file('payload.json');
  if (!payloadEntry) throw new Error('Invalid inner archive');
  const txt = await payloadEntry.async('string');
  return JSON.parse(txt) as LibraryBackupPayload;
}
