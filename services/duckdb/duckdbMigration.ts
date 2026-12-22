// QNBS-v3: One-time IDB→DuckDB seed job. Reads project state, inserts plaintext analytics rows.
//          Sensitive columns (content, backstory, etc.) are NOT migrated in P1 — deferred to P2.
//          Idempotent: writes _meta marker on success; re-runs if marker absent.
//          runMigrationWithRollback: deletes partial inserts on failure so state stays consistent.

import { logger } from '../logger';
import { duckdbDualWrite } from './duckdbAnalytics';
import { duckdbClient } from './duckdbClient';
import { DUCK_DB_SCHEMA_VERSION } from './duckdbSchema';

// QNBS-v3: Dry-run skips all DuckDB writes; set VITE_DUCKDB_MIGRATION_DRY_RUN=1 for testing.
const DRY_RUN = import.meta.env['VITE_DUCKDB_MIGRATION_DRY_RUN'] === '1';

const MIGRATION_MARKER_KEY = `schema_v${DUCK_DB_SCHEMA_VERSION}_migrated`;

export interface MigratableProjectData {
  id?: string | undefined;
  title: string;
  logline: string;
  projectGoals?: { totalWordCount: number; targetDate: string | null } | undefined;
  writingHistory?: { date: string; words: number }[] | undefined;
  manuscript: {
    id: string;
    title: string;
    content?: string | undefined;
    status?: string | undefined;
  }[];
}

function countWords(text: string | undefined): number {
  if (!text) return 0;
  return (text.match(/\S+/g) ?? []).length;
}

function escapeSqlLiteral(value: string): string {
  return value.replace(/'/g, "''");
}

/** Check whether the migration has already run for this schema version. */
export async function isMigrated(): Promise<boolean> {
  const res = await duckdbClient.query(
    `SELECT value FROM _meta WHERE key = '${MIGRATION_MARKER_KEY}'`,
  );
  return Boolean(res.ok && res.rows?.length);
}

/**
 * Run the one-time seed migration if the marker is absent.
 * Safe to call multiple times — no-ops if already done.
 */
export async function runIfNeeded(
  project: MigratableProjectData,
  // QNBS-v3: SEC — re-checked right before the DuckDB writes so an analytics opt-out toggled during
  // the (async) migration aborts before any row is written. Defaults to always-allow for callers that
  // have no privacy context (the gate is enforced by the middleware that schedules the migration).
  shouldPersist: () => boolean = () => true,
  // QNBS-v3: SEC — `aborted: true` means the run did NOT complete + write the done-marker (a privacy
  // opt-out stopped it mid-run, or dry-run); the caller MUST keep migration status retryable so a later
  // ready/opt-in transition re-runs the seed. `aborted: false` ⇒ genuinely complete (or already done).
): Promise<{ aborted: boolean }> {
  if (await isMigrated()) return { aborted: false };

  const projectId = project.id ?? 'default';
  logger.debug('[duckdbMigration] Starting P1 seed migration for project', projectId);

  try {
    const sections = project.manuscript.map((s, idx) => ({
      id: s.id,
      title: s.title,
      wordCount: countWords(s.content),
      status: s.status,
      position: idx,
    }));

    const totalWordCount = sections.reduce((acc, s) => acc + s.wordCount, 0);

    // QNBS-v3: SEC — final gate check at the write site. If analytics was opted out during the async
    // setup, abort WITHOUT writing the migration marker so the seed retries cleanly on re-opt-in.
    if (!shouldPersist()) {
      logger.debug('[duckdbMigration] Seed migration skipped — analytics opt-out');
      return { aborted: true };
    }

    if (!DRY_RUN) {
      const written = await duckdbDualWrite(
        projectId,
        project.title,
        project.logline,
        totalWordCount,
        project.projectGoals?.totalWordCount,
        project.projectGoals?.targetDate,
        project.writingHistory ?? [],
        sections,
        shouldPersist,
      );
      // QNBS-v3 (#1438): an opt-out between statements leaves the seed incomplete, so no marker; re-opt-in retries it.
      if (!written) {
        logger.debug(
          '[duckdbMigration] Seed migration stopped — analytics opt-out during the writes',
        );
        return { aborted: true };
      }

      // Write migration marker — only after all inserts succeed, still gated by shouldPersist.
      const markerRes = await duckdbClient.exec(
        `INSERT INTO _meta (key, value) VALUES ('${MIGRATION_MARKER_KEY}', '${DUCK_DB_SCHEMA_VERSION}')
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        undefined,
        undefined,
        shouldPersist,
      );
      if (markerRes.denied) {
        logger.debug(
          '[duckdbMigration] Seed migration marker skipped — analytics opt-out before marker dispatch',
        );
        return { aborted: true };
      }
      if (!markerRes.ok) {
        throw new Error(`DuckDB migration marker write failed: ${markerRes.error ?? 'unknown'}`);
      }
    } else {
      // QNBS-v3: SEC — dry-run persists nothing and writes no marker → report as not-completed so the
      // caller keeps migration status retryable rather than marking it 'done'.
      logger.debug('[duckdbMigration] DRY_RUN — skipping DuckDB writes');
      return { aborted: true };
    }

    logger.debug('[duckdbMigration] Seed migration complete');
    return { aborted: false };
  } catch (err) {
    logger.warn('[duckdbMigration] Seed migration failed (non-fatal):', err);
    // Marker NOT written → will retry on next app load
    throw err;
  }
}

/**
 * Run the seed migration with rollback: on failure, deletes any rows written for this project
 * so the tables stay consistent. The _meta marker is never written on failure, so the next
 * app load retries cleanly.
 */
export async function runMigrationWithRollback(
  project: MigratableProjectData,
  // QNBS-v3: SEC — gate callback threaded to the seed write site (see runIfNeeded).
  shouldPersist: () => boolean = () => true,
): Promise<{ aborted: boolean }> {
  if (await isMigrated()) return { aborted: false };

  const projectId = project.id ?? 'default';
  logger.debug('[duckdbMigration] Starting migration with rollback for project', projectId);

  if (DRY_RUN) {
    // QNBS-v3: SEC — dry-run writes nothing and no marker, so report it as NOT completed (aborted) so
    // callers keep migration status retryable instead of marking it 'done'.
    logger.debug('[duckdbMigration] DRY_RUN — skipping migration');
    return { aborted: true };
  }

  try {
    return await runIfNeeded(project, shouldPersist);
  } catch (err) {
    // QNBS-v3 (#1438): delete child rows (sections references projects.project_id) before projects, using escaped project_id and the real tables duckdbDualWrite populates.
    const escapedProjectId = escapeSqlLiteral(projectId);
    try {
      const res = await duckdbClient.exec(
        `DELETE FROM sections WHERE project_id = '${escapedProjectId}';
         DELETE FROM writing_history WHERE project_id = '${escapedProjectId}';
         DELETE FROM projects WHERE project_id = '${escapedProjectId}';
         DELETE FROM _meta WHERE key = '${MIGRATION_MARKER_KEY}'`,
      );
      // The client reports a failed statement in its result instead of throwing.
      if (!res.ok) throw new Error(res.error ?? 'unknown');
      logger.debug('[duckdbMigration] Rollback complete for project', projectId);
    } catch (rollbackErr) {
      logger.warn('[duckdbMigration] Rollback failed (non-fatal):', rollbackErr);
    }
    throw err;
  }
}
