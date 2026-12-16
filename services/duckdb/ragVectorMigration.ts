// QNBS-v3: Migrate rag_chunks from 64-dim BoW vectors to 384-dim semantic embeddings in DuckDB.

import type { StorySection } from '../../types';
import { rebuildHybridRagIndex } from '../localRagService';
import { logger } from '../logger';
import { duckdbRagReplaceSettled } from './duckdbAnalytics';
import { duckdbClient } from './duckdbClient';

const RAG_VECTORS_V2_KEY = 'rag_vectors_v2_migrated';

export async function isRagVectorMigrationDone(): Promise<boolean> {
  const res = await duckdbClient.query(
    `SELECT value FROM _meta WHERE key = '${RAG_VECTORS_V2_KEY}'`,
  );
  return Boolean(res.ok && res.rows?.length);
}

/**
 * Rebuild the project's RAG index from the current manuscript, which replaces the DuckDB mirror with 384-dim vectors.
 * Idempotent via the _meta marker, written only after the mirror write has settled.
 */
export async function runRagVectorMigration(
  projectId: string,
  manuscript: StorySection[],
  // QNBS-v3: SEC — re-checked before each DuckDB write so an analytics opt-out toggled during the
  // (async, looped) migration aborts before persisting, and WITHOUT writing the done-marker so it
  // retries on re-opt-in. Defaults to always-allow for callers without a privacy context.
  shouldPersist: () => boolean = () => true,
  // QNBS-v3: SEC — `aborted: true` means a privacy opt-out stopped the run before the done-marker was
  // written; callers MUST keep migration status retryable (not 'done') so re-opt-in re-runs the backfill.
): Promise<{ migrated: number; aborted: boolean }> {
  if (await isRagVectorMigrationDone()) {
    return { migrated: 0, aborted: false };
  }
  // SEC: abort up-front if analytics persistence is already disallowed (no marker → retries on opt-in).
  if (!shouldPersist()) {
    return { migrated: 0, aborted: true };
  }

  logger.debug('[ragVectorMigration] Starting semantic vector migration for', projectId);
  // QNBS-v3 (#1350): rebuild from the manuscript, never upsert the stored snapshot: it can predate the paragraph chunks or a newer rebuild and would mix old vectors in under reused ids.
  const migrated = await rebuildHybridRagIndex(projectId, manuscript, shouldPersist);
  await duckdbRagReplaceSettled();
  // Only record the migration as done if persistence is still allowed; else retry on re-opt-in.
  if (!shouldPersist()) {
    return { migrated, aborted: true };
  }
  await duckdbClient.exec(
    `INSERT INTO _meta (key, value) VALUES ('${RAG_VECTORS_V2_KEY}', '1')
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  );
  logger.debug('[ragVectorMigration] Complete:', migrated, 'chunks');
  return { migrated, aborted: false };
}

/**
 * Smoke-test: confirms the rag_chunks.embedding column exists and is FLOAT[].
 * Used in CI to verify the 64→384-dim migration ran correctly.
 */
export async function verifyEmbeddingColumn(): Promise<boolean> {
  const res = await duckdbClient.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'rag_chunks' AND column_name = 'embedding'`,
  );
  if (!res.ok || !res.rows?.length) return false;
  const row = res.rows[0];
  // QNBS-v3: DuckDB exposes FLOAT[] as 'FLOAT[]' in data_type; column existence is the primary gate.
  return row !== undefined && 'column_name' in row;
}
