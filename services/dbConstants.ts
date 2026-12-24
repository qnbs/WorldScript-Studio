/** Shared IndexedDB names and store identifiers — keep in sync with upgrade paths in `dbService.ts`. */

// QNBS-v3: pre-release rebrand — no shipped installs / no existing users, so there is no legacy
// storycraft-* database to migrate from. `worldscript-*` are the canonical names going forward;
// the LEGACY_DB_NAME path simply no-ops (it never finds a pre-dual-DB database).
export const LEGACY_DB_NAME = 'worldscript-db';

export const STATE_DB_NAME = 'worldscript-state-db';
export const DATA_DB_NAME = 'worldscript-data-db';

/**
 * Current schema version for both state and data DBs.
 *
 * Rule for raising it (#485): only add stores or indexes, never rename or remove what an older version reads. The browser then refuses the database to older versions, which can then only reload.
 */
// QNBS-v3: v8 — projects-index-store for Cross-Project-Search v2; backwards-compatible addStore migration.
export const DB_VERSION = 8;

/** Privacy-preserving project index for cross-project search — no manuscript plaintext stored. */
export const PROJECTS_INDEX_STORE = 'projects-index-store';

export const APP_DATA_STORE = 'app-data-store';
export const SNAPSHOTS_STORE = 'snapshots-store';
export const IMAGES_STORE = 'images-store';
export const RAG_VECTORS_STORE = 'rag-vectors-store';
export const CODEX_STORE = 'codex-store';
/** Binary binder assets keyed by `makeBinderAssetStorageKey(projectId, assetId)`. */
export const BINDER_ASSETS_STORE = 'binder-assets-store';

/** Written to `APP_DATA_STORE` after a successful legacy → dual-DB copy (idempotency). */
export const LEGACY_DB_MIGRATION_MARKER_KEY = '__legacy_worldscript_db_migrated__';

// QNBS-v3: a legacy (pre-project-qualification) image key carries no recorded owner; this claims the WHOLE legacy image namespace for whichever project first consults it, and every later project checks against that claim instead of guessing.
export const LEGACY_IMAGE_OWNER_KEY = '__legacy_image_owner_project_id__';
