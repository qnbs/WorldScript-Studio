// QNBS-v3: Typed query helpers for the DuckDB-WASM analytics layer.
//          Most queries operate on plaintext columns only. Exception (SEC-6): codex_mentions.excerpt
//          holds literal manuscript prose, so duckdbCodexWrite encrypts it into excerpt_enc (AES-256-GCM,
//          via duckdbEncryption.ts) whenever IDB at-rest encryption is active; see
//          codexExcerptEncryptionMigration.ts for the one-time backfill of pre-existing plaintext rows.

import { computeStreak } from '../../features/progressTracker/progressTrackerSlice';
import { isIdbEncryptionReady } from '../storage/storageEncryptionService';
import { type DuckDbAdmit, duckdbClient } from './duckdbClient';
import { encryptDuckDbData } from './duckdbEncryption';

export interface DailyProgressRow {
  project_id: string;
  date: string;
  words: number;
  rolling_7day_avg: number;
}

export interface WeeklyProgressRow {
  project_id: string;
  week_start: string;
  weekly_words: number;
}

export interface SceneOverlapRow {
  section_a: string;
  section_b: string;
  project_id: string;
  scene_start_a: string;
  scene_start_b: string;
}

export interface SceneOverlapWithTitlesRow {
  section_a: string;
  section_b: string;
  title_a: string;
  title_b: string;
}

export interface RagSimilarityRow {
  chunk_id: string;
  section_id: string;
  chunk_index: number;
  score: number;
}

export interface CharacterCoOccurrenceRow {
  character_a: string;
  character_b: string;
  project_id: string;
  shared_sections: number;
}

export interface CrossProjectSearchRow {
  project_id: string;
  title: string;
  logline: string;
  manuscript_word_count: number;
  character_names: string[];
  last_indexed: string;
  score: number;
}

/**
 * Retry wrapper for idempotent DuckDB operations (ON CONFLICT DO UPDATE is safe to replay).
 * Exponential backoff with jitter: 1 s + jitter, 2 s + jitter, then throws.
 */
export async function withDuckDbRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        const jitter = Math.floor(Math.random() * 150) + 50;
        await new Promise<void>((r) => setTimeout(r, 1000 * 2 ** (attempt - 1) + jitter));
      }
    }
  }
  throw lastErr;
}

/** Escape single-quotes in a SQL string literal. */
function esc(s: string): string {
  return s.replace(/'/g, "''");
}

/** Execute SQL or throw — enables withDuckDbRetry to detect partial write failures. */
/** Run a statement; with `admit`, resolves false when that live gate was closed at dispatch (#1350). Throws when DuckDB fails. */
async function execOrThrow(
  sql: string,
  params?: readonly unknown[],
  admit?: DuckDbAdmit,
): Promise<boolean> {
  const res = await duckdbClient.exec(sql, params, undefined, admit);
  if (res.denied) return false;
  if (!res.ok) throw new Error(`DuckDB exec failed: ${res.error ?? 'unknown'}`);
  return true;
}

/** Convert a number/Float32Array vector to a DuckDB FLOAT[] literal. */
function vecToSqlLiteral(vec: Float32Array | number[]): string {
  return `[${Array.from(vec)
    .map((v) => v.toFixed(8))
    .join(',')}]::FLOAT[]`;
}

export async function queryDailyProgress(
  projectId: string,
  days = 30,
  signal?: AbortSignal,
): Promise<DailyProgressRow[]> {
  const res = await duckdbClient.query(
    `SELECT project_id, date::TEXT AS date, words, COALESCE(rolling_7day_avg, 0) AS rolling_7day_avg
     FROM v_daily_progress
     WHERE project_id = '${esc(projectId)}'
       AND date >= (CURRENT_DATE - INTERVAL '${days} days')
     ORDER BY date ASC`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as DailyProgressRow[]) : [];
}

export async function queryWeeklyProgress(
  projectId: string,
  weeks = 12,
  signal?: AbortSignal,
): Promise<WeeklyProgressRow[]> {
  const res = await duckdbClient.query(
    `SELECT project_id, week_start::TEXT AS week_start, weekly_words
     FROM v_weekly_progress
     WHERE project_id = '${esc(projectId)}'
       AND week_start >= (CURRENT_DATE - INTERVAL '${weeks} weeks')
     ORDER BY week_start ASC`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as WeeklyProgressRow[]) : [];
}

export async function queryStreak(
  projectId: string,
  signal?: AbortSignal,
): Promise<{ current: number; longest: number }> {
  const res = await duckdbClient.query(
    `SELECT date::TEXT AS date, words
     FROM writing_history
     WHERE project_id = '${esc(projectId)}'
     ORDER BY date ASC`,
    undefined,
    signal,
  );
  if (!res.ok || !res.rows?.length) return { current: 0, longest: 0 };
  // QNBS-v3: Reuse the authoritative computeStreak logic instead of reimplementing.
  return computeStreak(res.rows as { date: string; words: number }[]);
}

export async function querySceneOverlaps(
  projectId: string,
  signal?: AbortSignal,
): Promise<SceneOverlapRow[]> {
  const res = await duckdbClient.query(
    `SELECT section_a, section_b, project_id, scene_start_a, scene_start_b
     FROM v_scene_overlap
     WHERE project_id = '${esc(projectId)}'`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as SceneOverlapRow[]) : [];
}

/** Scene overlaps enriched with section titles via LEFT JOIN — used by evaluateSceneTimelineDuckDb. */
export async function querySceneOverlapsWithTitles(
  projectId: string,
  limit = 32,
  signal?: AbortSignal,
): Promise<SceneOverlapWithTitlesRow[]> {
  const res = await duckdbClient.query(
    `SELECT v.section_a, v.section_b,
            COALESCE(sa.title, v.section_a) AS title_a,
            COALESCE(sb.title, v.section_b) AS title_b
     FROM v_scene_overlap v
     LEFT JOIN sections sa ON sa.section_id = v.section_a
     LEFT JOIN sections sb ON sb.section_id = v.section_b
     WHERE v.project_id = '${esc(projectId)}'
     LIMIT ${limit}`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as SceneOverlapWithTitlesRow[]) : [];
}

/** Vector similarity search over rag_chunks using DuckDB list_dot_product — P2. */
export async function queryRagSimilarity(
  projectId: string,
  queryVector: Float32Array | number[],
  topK = 5,
  signal?: AbortSignal,
): Promise<RagSimilarityRow[]> {
  const vecLiteral = vecToSqlLiteral(queryVector);
  const res = await duckdbClient.query(
    `SELECT chunk_id, section_id, chunk_index,
            list_dot_product(COALESCE(embedding, vector), ${vecLiteral}) AS score
     FROM rag_chunks
     WHERE project_id = '${esc(projectId)}'
       AND (embedding IS NOT NULL OR vector IS NOT NULL)
     ORDER BY score DESC
     LIMIT ${topK}`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as RagSimilarityRow[]) : [];
}

/** Character co-occurrence via v_character_cooccurrence — P3. */
export async function queryCharacterCoOccurrence(
  projectId: string,
  signal?: AbortSignal,
): Promise<CharacterCoOccurrenceRow[]> {
  const res = await duckdbClient.query(
    `SELECT character_a, character_b, project_id, shared_sections
     FROM v_character_cooccurrence
     WHERE project_id = '${esc(projectId)}'
     ORDER BY shared_sections DESC`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as CharacterCoOccurrenceRow[]) : [];
}

/** Semantic cross-project search via list_dot_product on cross_project_index — P3. */
export async function queryCrossProjectSearch(
  queryVector: Float32Array | number[],
  topK = 5,
  signal?: AbortSignal,
): Promise<CrossProjectSearchRow[]> {
  const vecLiteral = vecToSqlLiteral(queryVector);
  const res = await duckdbClient.query(
    `SELECT project_id, title, logline, manuscript_word_count, character_names,
            last_indexed::TEXT AS last_indexed,
            list_dot_product(embedding_vector, ${vecLiteral}) AS score
     FROM cross_project_index
     WHERE embedding_vector IS NOT NULL
     ORDER BY score DESC
     LIMIT ${topK}`,
    undefined,
    signal,
  );
  return res.ok ? (res.rows as unknown as CrossProjectSearchRow[]) : [];
}

/** A manuscript section as the analytics mirror stores it. */
export interface DuckdbSectionWrite {
  id: string;
  title: string;
  wordCount: number;
  status?: string | undefined;
  position: number;
  // QNBS-v3: scene_start populated for v_scene_overlap; absent for pre-P3 callers.
  scene_start?: string | undefined;
}

/** Rows per sections upsert statement (#1438): N sections take ceil(N / 200) worker round trips instead of N. */
export const SECTION_UPSERT_BATCH_SIZE = 200;

/** The project and timestamp every row of one dual-write shares. */
export interface SectionUpsertContext {
  projectId: string;
  now: string;
}

function sectionValuesRow({ projectId, now }: SectionUpsertContext, s: DuckdbSectionWrite): string {
  return `('${esc(s.id)}', '${esc(projectId)}', '${esc(s.title)}',
         ${s.wordCount}, '${esc(s.status ?? 'draft')}', ${s.position},
         ${s.scene_start ? `'${esc(s.scene_start)}'` : 'NULL'}, '${now}')`;
}

/**
 * The sections upsert statements, at most SECTION_UPSERT_BATCH_SIZE rows each (#1438). Given one key twice in a
 * statement, DuckDB-WASM 1.32 silently keeps the first row, while the former one-statement-per-section loop left the
 * last one stored; so a repeated section id keeps only its last occurrence.
 */
export function sectionUpsertStatements(
  context: SectionUpsertContext,
  sections: readonly DuckdbSectionWrite[],
): string[] {
  const latest = new Map<string, DuckdbSectionWrite>();
  for (const s of sections) {
    latest.delete(s.id);
    latest.set(s.id, s);
  }
  const rows = [...latest.values()].map((s) => sectionValuesRow(context, s));
  const statements: string[] = [];
  for (let i = 0; i < rows.length; i += SECTION_UPSERT_BATCH_SIZE) {
    statements.push(
      `INSERT INTO sections (section_id, project_id, title, word_count, status, position, scene_start, indexed_at)
       VALUES ${rows.slice(i, i + SECTION_UPSERT_BATCH_SIZE).join(',\n         ')}
       ON CONFLICT (section_id) DO UPDATE SET
         title = EXCLUDED.title,
         word_count = EXCLUDED.word_count, status = EXCLUDED.status,
         position = EXCLUDED.position, scene_start = EXCLUDED.scene_start,
         indexed_at = EXCLUDED.indexed_at`,
    );
  }
  return statements;
}

/**
 * Upsert project metadata, writing history and section rows (non-sensitive plaintext only). `isAllowed` is re-checked
 * at every statement's dispatch; resolves false when it closed first, so nothing after that statement was written.
 */
export async function duckdbDualWrite(
  projectId: string,
  title: string,
  logline: string,
  totalWordCount: number,
  targetWordCount: number | undefined,
  targetDate: string | null | undefined,
  writingHistory: { date: string; words: number }[],
  sections: DuckdbSectionWrite[],
  isAllowed: () => boolean = () => true,
): Promise<boolean> {
  const now = new Date().toISOString();

  // Upsert project row
  const projectWritten = await execOrThrow(
    `INSERT INTO projects (project_id, title, logline, total_word_count, target_word_count, target_date, updated_at)
     VALUES ('${esc(projectId)}', '${esc(title)}', '${esc(logline)}', ${totalWordCount},
       ${targetWordCount ?? 'NULL'}, ${targetDate ? `'${esc(targetDate)}'` : 'NULL'}, '${now}')
     ON CONFLICT (project_id) DO UPDATE SET
       title = EXCLUDED.title, logline = EXCLUDED.logline,
       total_word_count = EXCLUDED.total_word_count,
       target_word_count = EXCLUDED.target_word_count,
       target_date = EXCLUDED.target_date,
       updated_at = EXCLUDED.updated_at`,
    undefined,
    isAllowed,
  );
  if (!projectWritten) return false;

  // Upsert writing_history rows
  if (writingHistory.length > 0) {
    const vals = writingHistory
      .map((h) => `('${esc(projectId)}', '${esc(h.date)}', ${h.words})`)
      .join(',');
    const historyWritten = await execOrThrow(
      `INSERT INTO writing_history (project_id, date, words) VALUES ${vals}
       ON CONFLICT (project_id, date) DO UPDATE SET words = EXCLUDED.words`,
      undefined,
      isAllowed,
    );
    if (!historyWritten) return false;
  }

  // Upsert section word counts + scene_start for timeline overlap view
  for (const sql of sectionUpsertStatements({ projectId, now }, sections)) {
    if (!(await execOrThrow(sql, undefined, isAllowed))) return false;
  }
  return true;
}

export interface DuckdbRagChunkWrite {
  id: string;
  sectionId: string;
  chunkIndex: number;
  /** 384-dim semantic embedding (preferred for similarity) */
  embedding: number[] | Float32Array;
  /** Legacy 64-dim BoW — optional, kept for backward compat */
  vector?: number[] | undefined;
}

// QNBS-v3 (#1350): replacements run one at a time, so two rebuilds cannot interleave their upserts and deletes.
let ragReplaceQueue: Promise<unknown> = Promise.resolve();

/** How a RAG mirror replacement ended: `denied` means the gate closed first and the stale rows were kept (#1350). */
export type RagReplaceOutcome = 'replaced' | 'denied';

/**
 * Replace a project's RAG chunk vectors with exactly `chunks` (#1350).
 * Upserts first, then drops the project's rows whose chunk no longer exists, so a reader never sees an
 * empty mirror; an empty `chunks` clears the project. Rejects when a DuckDB statement fails; the queue
 * still runs the next replacement.
 */
export function duckdbRagReplace(
  projectId: string,
  chunks: DuckdbRagChunkWrite[],
  isAllowed: () => boolean = () => true,
): Promise<RagReplaceOutcome> {
  const run = ragReplaceQueue.then(() => replaceRagChunks(projectId, chunks, isAllowed));
  ragReplaceQueue = run.catch(() => undefined);
  return run;
}

async function replaceRagChunks(
  projectId: string,
  chunks: DuckdbRagChunkWrite[],
  isAllowed: () => boolean,
): Promise<RagReplaceOutcome> {
  // SEC: a replacement may wait behind earlier ones, so the privacy gate is re-read when it runs and before every write.
  if (!isAllowed()) return 'denied';
  if (!(await duckdbRagWrite(projectId, chunks, isAllowed))) return 'denied';
  // SEC: the gate can close during the last insert, and the prune is a write as well.
  if (!isAllowed()) return 'denied';
  const keep = chunks.map((c) => `'${esc(c.id)}'`).join(', ');
  const stale = keep ? ` AND chunk_id NOT IN (${keep})` : '';
  const prune = `DELETE FROM rag_chunks WHERE project_id = '${esc(projectId)}'${stale}`;
  return (await execOrThrow(prune, undefined, isAllowed)) ? 'replaced' : 'denied';
}

/** Upsert RAG chunk vectors (text stays in IDB; semantic embedding in DuckDB) — P2. */
export async function duckdbRagWrite(
  projectId: string,
  chunks: DuckdbRagChunkWrite[],
  isAllowed: () => boolean = () => true,
): Promise<boolean> {
  const now = new Date().toISOString();
  for (const c of chunks) {
    if (!isAllowed()) return false;
    const embLiteral = vecToSqlLiteral(c.embedding);
    const bowLiteral = c.vector && c.vector.length > 0 ? vecToSqlLiteral(c.vector) : 'NULL';
    const upsert = `INSERT INTO rag_chunks (chunk_id, project_id, section_id, chunk_index, vector, embedding, indexed_at)
       VALUES ('${esc(c.id)}', '${esc(projectId)}', '${esc(c.sectionId)}', ${c.chunkIndex},
         ${bowLiteral}, ${embLiteral}, '${now}')
       ON CONFLICT (chunk_id) DO UPDATE SET
         vector = EXCLUDED.vector,
         embedding = EXCLUDED.embedding,
         indexed_at = EXCLUDED.indexed_at`;
    if (!(await execOrThrow(upsert, undefined, isAllowed))) return false;
  }
  return true;
}

/** Upsert cross-project index entry (metadata + optional embedding) — P3. */
export async function duckdbCrossProjectWrite(entry: {
  projectId: string;
  title: string;
  logline: string;
  manuscriptWordCount: number;
  characterNames: string[];
  embeddingVector?: Float32Array | number[] | undefined;
}): Promise<void> {
  const now = new Date().toISOString();
  const vecLiteral = entry.embeddingVector ? vecToSqlLiteral(entry.embeddingVector) : 'NULL';
  const charNamesLiteral =
    entry.characterNames.length > 0
      ? `['${entry.characterNames.map((n) => esc(n)).join("','")}']`
      : '[]::VARCHAR[]';
  await execOrThrow(
    `INSERT INTO cross_project_index
       (project_id, title, logline, manuscript_word_count, character_names, embedding_vector, last_indexed)
     VALUES ('${esc(entry.projectId)}', '${esc(entry.title)}', '${esc(entry.logline)}',
       ${entry.manuscriptWordCount}, ${charNamesLiteral}, ${vecLiteral}, '${now}')
     ON CONFLICT (project_id) DO UPDATE SET
       title = EXCLUDED.title, logline = EXCLUDED.logline,
       manuscript_word_count = EXCLUDED.manuscript_word_count,
       character_names = EXCLUDED.character_names,
       embedding_vector = COALESCE(EXCLUDED.embedding_vector, cross_project_index.embedding_vector),
       last_indexed = EXCLUDED.last_indexed`,
  );
}

/** Upsert codex entities and their section mentions (names/types only — no content) — P3. */
export async function duckdbCodexWrite(
  projectId: string,
  entities: {
    id: string;
    name: string;
    type: string;
    mentionCount: number;
    mentions: { sectionId: string; excerpt: string }[];
  }[],
): Promise<void> {
  if (entities.length === 0) return;
  for (const e of entities) {
    await execOrThrow(
      `INSERT INTO codex_entities (entity_id, project_id, name, entity_type, mention_count)
       VALUES ('${esc(e.id)}', '${esc(projectId)}', '${esc(e.name)}', '${esc(e.type)}', ${e.mentionCount})
       ON CONFLICT (entity_id, project_id) DO UPDATE SET
         name = EXCLUDED.name, entity_type = EXCLUDED.entity_type,
         mention_count = EXCLUDED.mention_count`,
    );
    for (const m of e.mentions) {
      // QNBS-v3: SEC-6 — codex_mentions.excerpt is the one analytics column holding literal
      // manuscript prose. When IDB at-rest encryption is active, encrypt it into excerpt_enc
      // (AES-256-GCM via duckdbEncryption.ts) and null the plaintext column instead; otherwise
      // keep today's plaintext behaviour unchanged.
      const encrypted = isIdbEncryptionReady();
      const excerptSql = encrypted ? 'NULL' : `'${esc(m.excerpt)}'`;
      const params = encrypted ? [await encryptDuckDbData(m.excerpt)] : [];
      // QNBS-v3: SEC-6 — COALESCE preserves any existing ciphertext (and keeps excerpt NULL) so a
      // write made while encryption is unavailable this session can never downgrade an already-
      // encrypted row back to plaintext.
      await execOrThrow(
        `INSERT INTO codex_mentions (entity_id, project_id, section_id, excerpt, excerpt_enc)
         VALUES ('${esc(e.id)}', '${esc(projectId)}', '${esc(m.sectionId)}', ${excerptSql}, ${encrypted ? '?' : 'NULL'})
         ON CONFLICT (entity_id, project_id, section_id) DO UPDATE SET
           excerpt_enc = COALESCE(EXCLUDED.excerpt_enc, codex_mentions.excerpt_enc),
           excerpt = CASE
             WHEN COALESCE(EXCLUDED.excerpt_enc, codex_mentions.excerpt_enc) IS NOT NULL THEN NULL
             ELSE EXCLUDED.excerpt
           END`,
        params,
      );
    }
  }
}
