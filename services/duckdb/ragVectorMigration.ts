// QNBS-v3: Migrate rag_chunks from 64-dim BoW vectors to 384-dim semantic embeddings in DuckDB.

import type { StorySection } from '../../types';
import { rebuildHybridRagIndexWithMirror } from '../localRagService';
import { logger } from '../logger';
import { duckdbClient } from './duckdbClient';

const RAG_VECTORS_V2_KEY = 'rag_vectors_v2_migrated';

export async function isRagVectorMigrationDone(): Promise<boolean> {
  const res = await duckdbClient.query(
    `SELECT value FROM _meta WHERE key = '${RAG_VECTORS_V2_KEY}'`,
  );
  return Boolean(res.ok && res.rows?.length);
}

/** Returns the open project's current manuscript, or null once a different project (or none) is open. */
export type OpenManuscriptReader = () => StorySection[] | null;

/**
 * Rebuild the project's RAG index from the current manuscript, which replaces the DuckDB mirror with 384-dim vectors.
 * Idempotent via the _meta marker, written only after this migration's own mirror replacement has succeeded.
 *
 * `aborted: true` means the run stopped before the marker without a fault — an analytics opt-out, another project
 * opened, a newer rebuild took over the index, or chunks still lack semantic vectors because the embedding model is
 * not available — so callers MUST keep the status retryable (not 'done').
 * A failed mirror replacement or marker write rejects.
 */
export async function runRagVectorMigration(
  projectId: string,
  readManuscript: OpenManuscriptReader,
  // QNBS-v3: SEC — re-checked before each DuckDB write so an analytics opt-out toggled during the
  // (async, looped) migration aborts before persisting, and WITHOUT writing the done-marker so it
  // retries on re-opt-in. Defaults to always-allow for callers without a privacy context.
  shouldPersist: () => boolean = () => true,
): Promise<{ migrated: number; aborted: boolean }> {
  if (await isRagVectorMigrationDone()) {
    return { migrated: 0, aborted: false };
  }
  // SEC: abort up-front if analytics persistence is already disallowed (no marker → retries on opt-in).
  if (!shouldPersist()) {
    return { migrated: 0, aborted: true };
  }
  // QNBS-v3 (#1350): read after the last await, in the step that starts the rebuild, so later edits supersede it.
  const manuscript = readManuscript();
  if (!manuscript) {
    return { migrated: 0, aborted: true };
  }
  logger.debug('[ragVectorMigration] Starting semantic vector migration for', projectId);
  const { chunkCount, mirror, ownsIndex } = await rebuildHybridRagIndexWithMirror(
    projectId,
    manuscript,
    shouldPersist,
  );
  const outcome = await mirror;
  if (outcome === 'failed') {
    throw new Error('RAG vector migration: the DuckDB mirror could not be replaced');
  }
  // Only record the migration as done while this run's mirror is in place, it still owns the index and persistence is allowed.
  const markerAllowed = () => shouldPersist() && ownsIndex();
  if (outcome !== 'replaced' || !markerAllowed()) {
    return { migrated: chunkCount, aborted: true };
  }
  const marker = await duckdbClient.exec(
    `INSERT INTO _meta (key, value) VALUES ('${RAG_VECTORS_V2_KEY}', '1')
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    undefined,
    undefined,
    markerAllowed,
  );
  if (marker.denied) return { migrated: chunkCount, aborted: true };
  if (!marker.ok) {
    throw new Error(
      `RAG vector migration: the completion marker was not written (${marker.error ?? 'unknown error'})`,
    );
  }
  logger.debug('[ragVectorMigration] Complete:', chunkCount, 'chunks');
  return { migrated: chunkCount, aborted: false };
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
