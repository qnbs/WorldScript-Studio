import type { ProjectData } from '../features/project/projectSlice';
import type { ProjectSnapshot, Settings, StoryCodex, StoryProject } from '../types';

/** Metadata for binder binary assets (PDF, images, audio) stored outside Redux. */
export interface BinderAssetMeta {
  mimeType: string;
  originalFileName: string;
  byteSize: number;
}

export interface BinderAssetPayload {
  data: ArrayBuffer;
  meta: BinderAssetMeta;
}

/** Synchronous admission check evaluated at the backend's image-write point. */
export type ImageWriteAdmission = () => undefined;

// QNBS-v3: [Grund: shared delete authority / Impact: reject stale image removals / Kreativer Mehrwert: keep every backend on one admission contract]
/** Synchronous admission check evaluated at the backend's image-delete point. */
export type ImageDeleteAdmission = () => undefined;

// QNBS-v3: shared result keeps the affected identity and verified quarantine path explicit across backends.
/** Result of moving a corrupt desktop project out of the active project namespace. */
export interface ProjectQuarantineResult {
  projectId: string;
  path: string;
}

/** IndexedDB / filesystem key for binder blobs — stable delimiter avoids UUID clashes. */
export function makeBinderAssetStorageKey(projectId: string, assetId: string): string {
  const safeProject = projectId.replace(/[\s:]/g, '_').slice(0, 200);
  return `${safeProject}::${assetId}`;
}

/** Prefix for listing/deleting all binder assets of a project (`projectId::`). */
export function makeBinderAssetIdsPrefix(projectId: string): string {
  const safeProject = projectId.replace(/[\s:]/g, '_').slice(0, 200);
  return `${safeProject}::`;
}

// QNBS-v3: images were previously keyed only by entity id, so two stored projects sharing an id (e.g. import preserves ids verbatim) could overwrite each other's image -- project-qualify going forward, with a legacy-key read-through.
// QNBS-v3: whitespace/colon replacement plus truncation (as used for binder asset keys) is a display sanitizer, not injective -- "alpha beta" and "alpha:beta" both collapse to "alpha_beta", and IDs differing only past the 200-char cut also collide. Images hash the FULL projectId instead; the sanitized text is kept only as a human-readable prefix, never as the sole identity.
/** IndexedDB image key for a project-scoped image, collision-resistant across the full projectId. */
export async function makeImageStorageKey(projectId: string, entityId: string): Promise<string> {
  const digestBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(projectId));
  const digest = Array.from(new Uint8Array(digestBuffer), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
  const readablePrefix = projectId.replace(/[\s:]/g, '_').slice(0, 40);
  return `${readablePrefix}--${digest}::${entityId}`;
}

/**
 * Redux-undo / auto-save shape (not a flat `StoryProject` export).
 * Kept separate from `StoryProject` so call-sites can type auto-save without casts.
 */
export interface SaveProjectEnvelope {
  data?: ProjectData;
  present?: { data: ProjectData };
}

/**
 * Payload from auto-save / Redux (`{ data }` envelope) or a flat exported `StoryProject`.
 */
export type SaveProjectInput = StoryProject | SaveProjectEnvelope;

// QNBS-v3: restore carries pre-read project identity so filesystem ownership never comes from snapshot content.
/**
 * Current project state captured before snapshot I/O; filesystem backends inspect only identity markers.
 */
export type SnapshotRestoreTarget = ProjectData | StoryProject;

/** Auto-save from the current `ProjectData` (listener middleware) — returns a properly typed envelope. */
export function saveEnvelopeFromProjectData(data: ProjectData): SaveProjectEnvelope {
  return { data };
}

/** Single normalization path for filesystem / UI: flat `StoryProject` from any save input. */
export function normalizeSaveProjectInputToStoryProject(project: SaveProjectInput): StoryProject {
  if ('present' in project && project.present?.data) {
    return project.present.data as StoryProject;
  }
  if ('data' in project && project.data) {
    return project.data as StoryProject;
  }
  return project as StoryProject;
}

/**
 * Contract implemented by IndexedDB (`dbService`) and Tauri filesystem (`fileSystemService`).
 * Single source of truth — import from here, not from `storageService`, to avoid circular deps.
 */
// QNBS-v3 (#553 §2.8): STALE = another window moved the project past this editor's baseline (generation or incarnation); UNSUPPORTED = the backend cannot supply canonical text at all — never read as ABSENT.
export type CanonicalProjectRawResult =
  | { status: 'ABSENT' }
  | { status: 'CURRENT'; raw: string }
  | { status: 'REFUSED'; classification: string }
  | { status: 'STALE' }
  | { status: 'UNSUPPORTED' };

// QNBS-v3 (#553 a10): replacement = the editable project was replaced wholesale since storage last received it; write it as a fresh canonical document, never an edit of the predecessor's text.
export interface SaveProjectOptions {
  replacement?: boolean;
  /** The admitted text a restored project starts from; a replacement overlays the editor's edits onto it instead of writing a fresh document (#553 a5). */
  replacementRaw?: string;
}

/** A restore's admitted project and the exact canonical text it was admitted from (#553 a5). */
export interface RestoredSnapshot<Project = unknown> {
  project: Project;
  raw: string;
}

export interface StoredFileRef {
  readonly projectId: string;
}

export interface BinderAssetRef extends StoredFileRef {
  readonly assetId: string;
}

export interface StorageBackend {
  saveProject(project: SaveProjectInput, options?: SaveProjectOptions): Promise<void>;
  loadProject(projectId: string): Promise<StoryProject | null>;
  /** QNBS-v3: editable desktop admission must reject readable legacy projections before Redux hydration. */
  loadProjectForEditing?(projectId: string): Promise<StoryProject | null>;
  /** QNBS-v3 (#553 §2.8): one coherent read of a stored project's canonical text, by its storage key (listProjects). */
  loadCanonicalProjectRaw(projectId: string): Promise<CanonicalProjectRawResult>;
  /** QNBS-v3 (#553 §2.8): the canonical text behind the editor's open project, resolved to its real storage source and refused as STALE when another window moved past this editor's baseline. */
  loadEditorExportCarrier(projectId: string | undefined): Promise<CanonicalProjectRawResult>;
  listProjects(): Promise<string[]>;
  deleteProject(projectId: string): Promise<void>;
  /** QNBS-v3 (#332): optional — only the multi-project Tauri filesystem backend implements this; IndexedDB's single-project contract has no "which one" ambiguity to resolve. */
  getActiveProjectId?(): Promise<string | null>;
  // QNBS-v3: optional recovery keeps the filesystem-only quarantine contract out of IndexedDB.
  quarantineProject?(projectId: string): Promise<ProjectQuarantineResult>;

  // QNBS-v3: projectId is trailing/optional (defaults to 'default' at each implementer) so call sites that predate project-qualification keep compiling unchanged -- only call sites that need real qualification pass it explicitly.
  saveImage(
    id: string,
    base64Data: string,
    projectId?: string,
    writeAdmission?: ImageWriteAdmission,
  ): Promise<void>;
  getImage(id: string, projectId?: string): Promise<string | null>;
  // QNBS-v3: qualified-only variants for transaction/rollback callers -- unlike getImage/deleteImage, these never consult the legacy fallback, never claim/touch legacy ownership, and never swallow a read/delete failure to null/success. A rollback needs to know the exact pre-mutation state of the exact key it is about to overwrite, not the UI-friendly merged view.
  getQualifiedImage(id: string, projectId?: string): Promise<string | null>;
  deleteQualifiedImage(id: string, projectId?: string): Promise<void>;

  saveSettings(settings: Settings): Promise<void>;
  loadSettings(): Promise<Settings | null>;

  saveGeminiApiKey(apiKey: string): Promise<void>;
  getGeminiApiKey(): Promise<string | null>;
  clearGeminiApiKey(): Promise<void>;

  saveApiKey(provider: string, apiKey: string): Promise<void>;
  getApiKey(provider: string): Promise<string | null>;
  clearApiKey(provider: string): Promise<void>;

  /** Snapshot IDs: numeric (Date.now / IDB auto-increment). */
  saveSnapshot(snapshotLabel: string, data: unknown): Promise<number>;
  /** QNBS-v3 (#553 §2.8): stores the canonical project text; a text-storing backend keeps it byte-for-byte. */
  saveSnapshotText(snapshotLabel: string, projectJson: string): Promise<number>;
  getSnapshotData(snapshotId: number): Promise<unknown>;
  /** QNBS-v3 (#553 a11): a text-storing backend returns the snapshot's stored text byte-for-byte (null when absent); others omit this and their structured value is the carrier. */
  getSnapshotText?(snapshotId: number): Promise<string | null>;
  // QNBS-v3: filesystem restore validates this pre-read target; other backends retain their existing snapshot semantics.
  restoreSnapshot?(
    snapshotId: number,
    currentProject: SnapshotRestoreTarget,
  ): Promise<RestoredSnapshot>;
  listSnapshots(): Promise<ProjectSnapshot[]>;
  deleteSnapshot(snapshotId: number): Promise<void>;

  deleteImage(
    id: string,
    projectId?: string,
    deleteAdmission?: ImageDeleteAdmission,
  ): Promise<void>;

  hasSavedData(): Promise<boolean>;

  saveStoryCodex(codex: StoryCodex): Promise<void>;
  getStoryCodex(projectId: string): Promise<StoryCodex | null>;
  /** Present where `getStoryCodex` also answers null for a codex it cannot read; this one throws then. */
  getStoryCodexStrict?(owner: StoredFileRef): Promise<StoryCodex | null>;
  deleteStoryCodex(projectId: string): Promise<void>;

  saveRagVectors(projectId: string, vectors: unknown[]): Promise<void>;
  getRagVectors(projectId: string): Promise<unknown[]>;
  deleteRagVectors(projectId: string): Promise<void>;

  /** Large binder files (research PDFs, images); Redux keeps only asset IDs. */
  saveBinderAsset(
    projectId: string,
    assetId: string,
    data: ArrayBuffer,
    meta: BinderAssetMeta,
  ): Promise<void>;
  getBinderAsset(projectId: string, assetId: string): Promise<BinderAssetPayload | null>;
  /** Present where `getBinderAsset` also answers null for a file it cannot read; this one throws then. */
  getBinderAssetStrict?(file: BinderAssetRef): Promise<BinderAssetPayload | null>;
  deleteBinderAsset(projectId: string, assetId: string): Promise<void>;
  listBinderAssetIds(projectId: string): Promise<string[]>;
  deleteAllBinderAssetsForProject(projectId: string): Promise<void>;
}
