import { createLogger } from './logger';

// QNBS-v3: a backup is a copy outside this app, so snapshots do not count. Times only, no text; each entry belongs to one project.
interface BackupEntry {
  exportedAt?: number;
  /** First stored edit that no export contains yet. */
  editedSince?: number;
  lastEditedAt?: number;
  remindedAt?: number;
}

export interface BackupStatus {
  exportedAt: number | null;
  overdue: boolean;
}

export const BACKUP_LOG_KEY = 'worldscript-backup-log';
export const BACKUP_INTERVAL_MS = 14 * 24 * 60 * 60 * 1000;

const log = createLogger('backup-reminder');
const listeners = new Set<() => void>();

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

function readLog(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(BACKUP_LOG_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function readEntry(projectId: string): BackupEntry {
  const entries = readLog();
  const stored = Object.hasOwn(entries, projectId) ? entries[projectId] : null;
  if (typeof stored !== 'object' || stored === null) return {};
  return Object.fromEntries(Object.entries(stored).filter(([, time]) => isTime(time)));
}

function writeEntry(projectId: string, entry: BackupEntry): boolean {
  try {
    localStorage.setItem(BACKUP_LOG_KEY, JSON.stringify({ ...readLog(), [projectId]: entry }));
  } catch (error) {
    // QNBS-v3: the reminder is a convenience; it must never make a save or an export fail.
    log.debug('backup log not written', { error: String(error) });
    return false;
  }
  for (const listener of listeners) listener();
  return true;
}

/** Call after an edit reached storage. */
export function noteProjectEdited(projectId: string | undefined, now = Date.now()): void {
  if (!projectId) return;
  const entry = readEntry(projectId);
  writeEntry(projectId, { ...entry, editedSince: entry.editedSince ?? now, lastEditedAt: now });
}

/**
 * Call when a file with the whole project was handed to the user. `readAt` is when reading the project began: an edit stored after that may be missing in the file, so it still counts as not exported.
 */
export function noteProjectExported(
  projectId: string | undefined,
  readAt = Date.now(),
  now = Date.now(),
): void {
  if (!projectId) return;
  const { lastEditedAt } = readEntry(projectId);
  const missed = lastEditedAt !== undefined && lastEditedAt > readAt;
  writeEntry(projectId, {
    exportedAt: now,
    ...(missed ? { editedSince: lastEditedAt, lastEditedAt } : {}),
  });
}

export function getBackupStatus(projectId: string | undefined, now = Date.now()): BackupStatus {
  const entry = projectId ? readEntry(projectId) : {};
  return {
    exportedAt: entry.exportedAt ?? null,
    overdue: entry.editedSince !== undefined && now - entry.editedSince >= BACKUP_INTERVAL_MS,
  };
}

/** True at most once per interval, so the reminder stays quiet. */
export function takeBackupReminder(projectId: string | undefined, now = Date.now()): boolean {
  if (!projectId || !getBackupStatus(projectId, now).overdue) return false;
  const entry = readEntry(projectId);
  if (entry.remindedAt !== undefined && now - entry.remindedAt < BACKUP_INTERVAL_MS) return false;
  // QNBS-v3: without a stored time the reminder would come back at every start, so then it stays away.
  return writeEntry(projectId, { ...entry, remindedAt: now });
}

export function subscribeBackupLog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
