/**
 * IdbProjectStore — Project / settings CRUD and state validation.
 * ENCRYPTION: AES-256-GCM via StorageEncryptionService when isIdbEncryptionReady() — else plaintext.
 * QNBS-v3: Extracted from dbService.ts. validateAndFixState is the canonical migration guard.
 *          Phase 2 B-1: encrypt/decrypt on every saveSlice / loadState call when key is active.
 */

import { observeProjectVersionClassificationFromObject } from '../../features/project/projectSchemaVersionShadow';
import type { ProjectData } from '../../features/project/projectSlice';
import { normalizeAccessibilitySettings } from '../../features/settings/accessibilitySchema';
import { getDefaultKeyboardShortcuts } from '../../features/settings/keyboardShortcutsDefaults';
// QNBS-v3 (#190): import defaults from the side-effect-free module — settingsSlice runs
// applyInitialTheme() at load, so importing it from this low-level storage layer would touch the
// DOM/theme on any storage import (and break non-DOM runtimes).
import {
  defaultDesktopSettings,
  defaultVoiceSettings,
} from '../../features/settings/settingsDefaults';
import type { OpenRouterSettings, Settings, StoryProject } from '../../types';
import {
  classifyPersistedCloudModel,
  DEFAULT_ANTHROPIC_MODEL_ID,
  DEFAULT_GEMINI_MODEL_ID,
  DEFAULT_GROK_MODEL_ID,
  DEFAULT_OPENAI_MODEL_ID,
  DEFAULT_OPENROUTER_MODEL_ID,
} from '../ai/cloudModelCatalog';
import { DEFAULT_WEBRTC_SIGNALING_URLS } from '../collaborationService';
import { APP_DATA_STORE } from '../dbConstants';
import { logger } from '../logger';
import { admitCanonicalProjectDocument } from '../projectDocument';
import { importedProjectJsonSchema } from '../projectImportSchema';
import type { CanonicalProjectRawResult, SaveProjectInput } from '../storageBackend';
import { hydrateThemeCustomization } from '../themeCustomizationMigration';
import { IdbAssetStore } from './idbAssetStore';
import { compressData, getUserFriendlyDbError, retryDb } from './idbCore';
import { idbProjectCanonicalAuthority } from './idbProjectCanonicalAuthority';
import { withProtectedWriteAdmission } from './protectedWriteAdmission';
import {
  assertIdbProtectedWriteAllowed,
  assertNoActiveEncryptionMigration,
  assertSecureStorageReadable,
  idbEncryptWithKey,
  idbReadSecure,
  resolveProtectedWriteKey,
} from './storageEncryptionService';

// ─── Exported for unit testing ────────────────────────────────────────────────

/**
 * QNBS-v3 (#818) one-time migration: "Local storage only" (stored default true) blocked cloud AI
 * next to the AI execution mode. The mode is now the single cloud authority, so a legacy local-only
 * choice becomes `aiMode: 'local'` (eco already blocks cloud). The legacy field stays stored
 * (preserve-first); the marker makes the user's later mode choice stick.
 */
function migrateLegacyLocalOnly(
  settings: Settings,
  incomingPrivacy: Partial<Settings['privacy']> | undefined,
): void {
  if (incomingPrivacy?.cloudAuthorityMigrated === true) return;
  const legacyLocalOnly = incomingPrivacy?.localStorageOnly !== false;
  if (legacyLocalOnly && (settings.aiMode === 'hybrid' || settings.aiMode === 'cloud')) {
    settings.aiMode = 'local';
  }
  settings.privacy.cloudAuthorityMigrated = true;
}

/**
 * Merges a raw (potentially incomplete) persisted settings object with safe defaults.
 * Exported so tests can verify migration behavior without opening IndexedDB.
 * QNBS-v3: Each sub-object is normalized separately to guard against absent fields
 * in IDB states saved by older app versions (pre-v1.8).
 */
export function normalizePersistedSettings(incoming: Record<string, unknown>): Settings {
  const validSettings = {
    theme: 'dark',
    // QNBS-v3: must match settingsSlice.ts's initialState.appearancePreset — the two are the same product default and must never silently disagree about what "no persisted preference" means.
    appearancePreset: 'default',
    writingSurfaceStyle: 'plain',
    // QNBS-v3: aiMode added in v1.22 — backfill for older persisted settings that lack the field.
    aiMode: 'hybrid',
    editorFont: 'serif',
    fontSize: 16,
    lineSpacing: 1.6,
    aiCreativity: 'Balanced',
    paragraphSpacing: 1,
    indentFirstLine: false,
    ...incoming,
  } as Settings;

  // QNBS-v3: fantasy/romance presets removed in v1.22 — migrate any legacy stored value to the current default.
  if (!['default', 'sepia'].includes(validSettings.appearancePreset)) {
    validSettings.appearancePreset = 'default';
  }
  // QNBS-v3 (#701): preserve-first — an unknown (e.g. newer-client) writing surface stays stored; the runtime renders anything but 'textured' as plain.

  validSettings.accessibility = normalizeAccessibilitySettings(incoming['accessibility']);
  // QNBS-v3 (#702): preserve-first — the stored record (even a malformed one) round-trips; the runtime only applies its normalized view.
  validSettings.themeCustomization = hydrateThemeCustomization(
    incoming['themeCustomization'],
  ) as Settings['themeCustomization'];

  const incomingPrivacy = incoming['privacy'] as Partial<Settings['privacy']> | undefined;
  // QNBS-v3: SEC — analytics default ON (local-only metadata, never leaves device), gated by
  // isAnalyticsPersistenceAllowed; persisted user choice overrides the default via the spread.
  validSettings.privacy = {
    analyticsEnabled: true,
    ...incomingPrivacy,
  };
  // QNBS-v3: SEC one-time migration — before the gate shipped, analyticsEnabled was cosmetic and
  // analytics persistence was controlled solely by enableDuckDbAnalytics (default on). Legacy persisted
  // settings therefore hold a meaningless analyticsEnabled (default false). On the FIRST load after this
  // upgrade, reset it to the new default (ON) to PRESERVE prior behavior; the marker then ensures every
  // subsequent load respects the user's real choice (so a future genuine opt-out is never re-flipped).
  if (incomingPrivacy?.analyticsGateMigrated !== true) {
    validSettings.privacy.analyticsEnabled = true;
  }
  validSettings.privacy.analyticsGateMigrated = true;
  migrateLegacyLocalOnly(validSettings, incomingPrivacy);

  const incomingCollab = incoming['collaboration'] as
    | Partial<Settings['collaboration']>
    | undefined;
  validSettings.collaboration = {
    webrtcSignalingUrls: [...DEFAULT_WEBRTC_SIGNALING_URLS],
    ...(incomingCollab ?? {}),
  };
  if (
    !validSettings.collaboration.webrtcSignalingUrls ||
    validSettings.collaboration.webrtcSignalingUrls.length === 0
  ) {
    validSettings.collaboration.webrtcSignalingUrls = [...DEFAULT_WEBRTC_SIGNALING_URLS];
  }

  validSettings.integrations = {
    languageToolEnabled: false,
    languageToolBaseUrl: 'http://localhost:8010',
    ...(incoming['integrations'] as Partial<Settings['integrations']> | undefined),
  };

  const advancedAiDefaults: Settings['advancedAi'] = {
    model: DEFAULT_GEMINI_MODEL_ID,
    provider: 'gemini',
    temperature: 0.7,
    maxTokens: 4096,
    ollamaBaseUrl: 'http://localhost:11434',
    localBackendPreset: 'ollama_default',
    openAiCompatibleBaseUrl: '',
    openAiSiteUrl: '',
    openAiSiteTitle: 'WorldScript Studio',
    hybridFallbackEnabled: false,
    hybridFallbackChain: [],
    ragMode: 'hybrid',
  };
  validSettings.advancedAi = {
    ...advancedAiDefaults,
    ...(incoming['advancedAi'] as Partial<Settings['advancedAi']> | undefined),
  };
  // QNBS-v3: apply explicit catalog migrations while preserving custom OpenAI-compatible and
  // OpenRouter model IDs; unknown direct-provider values fail closed to that provider's default.
  const persistedModel = classifyPersistedCloudModel(
    validSettings.advancedAi.provider,
    validSettings.advancedAi.model,
    validSettings.advancedAi.openAiCompatibleBaseUrl,
  );
  if (persistedModel.replacementModel !== undefined) {
    validSettings.advancedAi.model =
      persistedModel.replacementModel as Settings['advancedAi']['model'];
  } else if (persistedModel.status === 'unknown-stored-value') {
    if (validSettings.advancedAi.provider === 'gemini') {
      validSettings.advancedAi.model = DEFAULT_GEMINI_MODEL_ID;
    } else if (validSettings.advancedAi.provider === 'anthropic') {
      validSettings.advancedAi.model = DEFAULT_ANTHROPIC_MODEL_ID;
    } else if (validSettings.advancedAi.provider === 'openai') {
      validSettings.advancedAi.model = DEFAULT_OPENAI_MODEL_ID;
    } else if (validSettings.advancedAi.provider === 'grok') {
      validSettings.advancedAi.model = DEFAULT_GROK_MODEL_ID;
    } else if (validSettings.advancedAi.provider === 'openrouter') {
      validSettings.advancedAi.model =
        DEFAULT_OPENROUTER_MODEL_ID as Settings['advancedAi']['model'];
    }
  }

  if (!Array.isArray(validSettings.keyboardShortcuts)) {
    validSettings.keyboardShortcuts = getDefaultKeyboardShortcuts();
  }
  if (!Array.isArray(validSettings.writingGoals)) {
    validSettings.writingGoals = [
      { type: 'words', target: 2000, period: 'daily', enabled: false },
      { type: 'time', target: 120, period: 'daily', enabled: false },
    ] as Settings['writingGoals'];
  }
  if (!validSettings.voice || typeof validSettings.voice !== 'object') {
    validSettings.voice = { ...defaultVoiceSettings };
  }
  // QNBS-v3 (T2/#190, T3): backfill the desktop group AND coerce each flag to a strict boolean —
  // imported/corrupted settings can carry a truthy non-boolean (e.g. the string "false"), which would
  // make close-to-tray / native notifications behave incorrectly.
  if (!validSettings.desktop || typeof validSettings.desktop !== 'object') {
    validSettings.desktop = { ...defaultDesktopSettings };
  } else {
    validSettings.desktop = {
      minimizeToTray: validSettings.desktop.minimizeToTray === true,
      desktopNotifications: validSettings.desktop.desktopNotifications === true,
    };
  }
  // QNBS-v3: rebuild (never trust-cast) openRouter every time — discards any legacy/imported apiKey (the real key lives only in the dedicated per-provider key store) and guarantees enabled/preferredModel are always present, even for a credentials-only legacy object like `{ apiKey: "..." }`.
  const incomingOpenRouter =
    validSettings.openRouter && typeof validSettings.openRouter === 'object'
      ? (validSettings.openRouter as unknown as Record<string, unknown>)
      : {};
  const rebuiltOpenRouter: OpenRouterSettings = {
    enabled: incomingOpenRouter['enabled'] === true,
    preferredModel:
      typeof incomingOpenRouter['preferredModel'] === 'string' &&
      incomingOpenRouter['preferredModel'].trim().length > 0
        ? incomingOpenRouter['preferredModel']
        : DEFAULT_OPENROUTER_MODEL_ID,
  };
  validSettings.openRouter = rebuiltOpenRouter;

  return validSettings;
}

// ─── Database structures ───────────────────────────────────────────────────────

// Define structure of state stored in DB
interface PersistedProjectState {
  // Redux-undo shape for present state, or full undoable envelope
  data?: ProjectData; // Flattened structure often saved
  present?: { data: ProjectData }; // Structure if full slice saved
}

interface PersistedState {
  project?: PersistedProjectState;
  settings?: Settings;
}

// QNBS-v3: extracted so validateAndFixState's own branching stays low - this owns only the "what should be observed" selection for an already-known-present raw IDB project value.
function selectIdbProjectObservationTarget(project: unknown): unknown {
  const projectRecord =
    typeof project === 'object' && project !== null
      ? (project as PersistedProjectState)
      : undefined;
  // QNBS-v3: a record with its own schemaVersion is self-describing - classify it directly, before guessing it's a Redux envelope, so a flat FUTURE/CURRENT document that also happens to carry a data/present field is never misread via that field instead of its own header.
  if (projectRecord && Object.hasOwn(projectRecord, 'schemaVersion')) {
    return projectRecord;
  }
  const rawData = projectRecord
    ? projectRecord.present
      ? projectRecord.present.data
      : projectRecord.data
    : undefined;
  return rawData === undefined ? project : rawData;
}

function storedProjectIdOf(raw: string): string | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const id =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)['id'] : undefined;
    // An empty id is id-less, like the importer's `projectDataJson.id || …` treats it.
    return typeof id === 'string' && id !== '' ? id : null;
  } catch {
    return null;
  }
}
export class IdbProjectStore extends IdbAssetStore {
  // Helper to validate state structure and fix common issues
  private validateAndFixState(project: unknown, settings: unknown): PersistedState | undefined {
    // QNBS-v3: project !== undefined (not truthiness) distinguishes an absent IDB record from a present-but-falsy one, so a corrupted top-level project record is observed instead of silently treated as absent.
    if (project !== undefined) {
      observeProjectVersionClassificationFromObject(
        selectIdbProjectObservationTarget(project),
        'idb-project-load',
      );
    }

    // If project is missing but we have settings, return partial to allow new user flow
    // QNBS-v3 (#553 a9): only an absent record (undefined) means "no project" — a stored null/0/"" is a present project startup must refuse, not a new-user blank boot.
    if (project === undefined && !settings) return undefined;

    const validProject = project !== undefined ? (project as PersistedProjectState) : undefined;

    // Ensure Project Structure consistency
    if (validProject) {
      const rawData = validProject.present ? validProject.present.data : validProject.data;
      // QNBS-v3 (#553 a9): only a project object gets defaults — anything else is passed through unchanged so startup refuses it as a project, instead of crashing here and being mistaken for a whole-database failure.
      if (typeof rawData === 'object' && rawData !== null && !Array.isArray(rawData)) {
        // Ensure projectGoals exists
        if (!rawData.projectGoals) {
          rawData.projectGoals = { totalWordCount: 50000, targetDate: null };
        }
        // Ensure writingHistory exists
        if (!rawData.writingHistory) {
          rawData.writingHistory = [];
        }
      }
    }

    // Ensure settings has defaults if missing keys
    // QNBS-v3: Delegates to normalizePersistedSettings — exported for unit testing.
    const validSettings: Settings | undefined = settings
      ? normalizePersistedSettings(settings as Record<string, unknown>)
      : undefined;

    const result: PersistedState = {};
    if (validProject !== undefined) result.project = validProject;
    if (validSettings) result.settings = validSettings;
    return result;
  }

  async saveSlice(
    sliceName: 'project' | 'settings',
    data: PersistedProjectState | Settings,
  ): Promise<void> {
    return withProtectedWriteAdmission(async () => {
      // QNBS-v3: Resolve the write key AND encrypt BEFORE opening the store — awaiting
      //          idbEncryptWithKey after getObjectStore would yield the event loop while the
      //          transaction is open, letting IDB auto-commit it before store.put runs
      //          (TransactionInactiveError); resolving the key first also removes the Lock-Session
      //          race, since the payload decision no longer depends on state read after an await.
      const writeKey = await resolveProtectedWriteKey();
      // QNBS-v3: Plaintext is allowed only when encryption was never configured for this library.
      const payload = writeKey ? await idbEncryptWithKey(writeKey, data) : compressData(data);
      // QNBS-v3: only the migration guard is re-checked here — resolveProtectedWriteKey() already made its own lock check atomically with the key snapshot, so re-running that too would wrongly reject an already-safely-encrypted write if the session locks mid-write.
      await assertNoActiveEncryptionMigration();
      const store = await this.getObjectStore(APP_DATA_STORE, 'readwrite');
      return new Promise<void>((resolve, reject) => {
        const request = store.put(payload, sliceName);
        const transaction = store.transaction;
        // QNBS-v3: resolve on transaction commit, not request success — onsuccess fires before the write is durable, which now matters since a caller can immediately reload.
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () =>
          reject(transaction.error ?? new Error('IDB transaction aborted'));
      });
    });
  }

  async saveProject(data: SaveProjectInput): Promise<void> {
    // QNBS-v3: autoSnapshotInFlight prevents a saveProject() call arriving before the first snapshot's success callback runs from starting a duplicate concurrent snapshot.
    if (
      !this.autoSnapshotInFlight &&
      Date.now() - this.lastAutoSnapshotTime > this.AUTO_SNAPSHOT_INTERVAL
    ) {
      // data may arrive as a Redux-undo envelope (PersistedProjectState) or plain StoryProject
      const persisted = data as PersistedProjectState;
      const projectData = persisted.present ? persisted.present.data : persisted.data;
      if (projectData?.manuscript) {
        // QNBS-v3: Only commit the timestamp after a successful snapshot — an unhandled rejection here previously suppressed the next automatic snapshot for a full interval even though none was actually taken.
        const snapshotTime = Date.now();
        this.autoSnapshotInFlight = true;
        // Fire and forget snapshot to not block UI
        this.createSnapshot(projectData)
          .then(() => {
            this.lastAutoSnapshotTime = snapshotTime;
            return this.pruneAutoSnapshots();
          })
          .catch((error: unknown) => {
            logger.warn('Automatic snapshot failed', { error: String(error) });
          })
          .finally(() => {
            this.autoSnapshotInFlight = false;
          });
      }
    }
    // QNBS-v3: retryDb guards against transient IDB errors (QuotaExceeded, AbortError, etc.).
    return retryDb(() => this.saveSlice('project', data as PersistedProjectState));
  }

  async saveSettings(data: Settings): Promise<void> {
    // QNBS-v3: retryDb guards against transient IDB errors on the settings save path.
    return retryDb(() => this.saveSlice('settings', data));
  }

  /** `onProjectRead` gets the stored project record before defaults are added to it. */
  async loadState(
    onProjectRead: (record: unknown) => void = () => undefined,
  ): Promise<PersistedState | undefined> {
    return retryDb(async () => {
      await assertSecureStorageReadable();
      const store = await this.getObjectStore(APP_DATA_STORE, 'readonly');
      const projectRequest = store.get('project');
      const settingsRequest = store.get('settings');

      return new Promise<PersistedState | undefined>((resolve, reject) => {
        let project: unknown;
        let settings: unknown;
        let completed = 0;

        const onComplete = () => {
          if (++completed === 2) {
            const validated = this.validateAndFixState(project, settings);
            resolve(validated);
          }
        };

        // QNBS-v3: IDBRequest.onsuccess is not awaited by the browser — an async handler whose
        //          promise rejects (e.g. idbReadSecure throwing IdbStorageLockedError) becomes an
        //          unhandled rejection instead of reaching this Promise's reject, leaving startup
        //          hydration pending forever instead of surfacing the locked-storage error.
        projectRequest.onsuccess = () => {
          const raw = projectRequest.result;
          // QNBS-v3: Decrypt encrypted blobs; fall back to decompressData for legacy plaintext.
          //          idbReadSecure throws a clear error if encrypted data is found without a key.
          idbReadSecure(raw)
            .then((value) => {
              onProjectRead(value);
              project = value;
              onComplete();
            })
            .catch(reject);
        };
        settingsRequest.onsuccess = () => {
          const raw = settingsRequest.result;
          idbReadSecure(raw)
            .then((value) => {
              settings = value;
              onComplete();
            })
            .catch(reject);
        };

        projectRequest.onerror = () => reject(projectRequest.error);
        settingsRequest.onerror = () => reject(settingsRequest.error);
      });
    });
  }

  async hasSavedData(): Promise<boolean> {
    try {
      const store = await this.getObjectStore(APP_DATA_STORE, 'readonly');
      const request = store.count();
      return new Promise((resolve) => {
        request.onsuccess = () => {
          resolve(request.result > 0);
        };
        request.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  }

  // --- StorageBackend: per-project methods (browser = single-project mode) ---

  async loadSettings(): Promise<Settings | null> {
    // QNBS-v3 (#480): read alone; every settings save reads first and must not decode the whole project for that.
    return retryDb(async () => {
      await assertSecureStorageReadable();
      const store = await this.getObjectStore(APP_DATA_STORE, 'readonly');
      const raw = await new Promise<unknown>((resolve, reject) => {
        const request = store.get('settings');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const settings = await idbReadSecure(raw);
      return settings ? normalizePersistedSettings(settings as Record<string, unknown>) : null;
    });
  }

  async loadProject(projectId: string): Promise<StoryProject | null> {
    const state = await this.loadState();
    if (!state?.project) return null;
    const raw = state.project.present ? state.project.present.data : state.project.data;
    if (!raw) return null;
    // In browser mode there is exactly one active project; return it if the ID matches
    // (or if no ID is set yet, return it for any query — single-project behaviour).
    if (raw.id && raw.id !== projectId) return null;
    return raw as unknown as StoryProject;
  }

  // QNBS-v3 (#553 §2.8): IndexedDB stores a structured value, not text — the authority refuses unsafe integer literals at commit and only yields text that round-trips exactly, so this is the full stored content with no lexical precision left to lose. Admitted the same way import admits a file: full schema validation, and an in-memory LEGACY_TO_V1 stamp (never written back) so a pre-version record still exports.
  async loadCanonicalProjectRaw(projectId: string): Promise<CanonicalProjectRawResult> {
    const { admission, decodedRaw } =
      await idbProjectCanonicalAuthority.loadCanonicalProjectEgress();
    if (admission.status === 'ABSENT') return { status: 'ABSENT' };
    if (admission.status === 'GENERATION_CONTRADICTION') {
      return { status: 'REFUSED', classification: admission.classification };
    }
    const verdict =
      decodedRaw === null
        ? null
        : admitCanonicalProjectDocument(decodedRaw, importedProjectJsonSchema);
    if (!verdict?.canonical) {
      return {
        status: 'REFUSED',
        classification: verdict?.source.classification ?? 'MALFORMED',
      };
    }
    const storedId = storedProjectIdOf(verdict.canonical.raw);
    if (storedId !== null && storedId !== projectId) return { status: 'ABSENT' };
    return { status: 'CURRENT', raw: verdict.canonical.raw };
  }

  // QNBS-v3 (#553 §2.8): IndexedDB holds exactly one project and no per-window editing baseline (multi-tab authority is #480), so the editor's carrier is that record when its id matches.
  async loadEditorExportCarrier(projectId: string | undefined): Promise<CanonicalProjectRawResult> {
    return this.loadCanonicalProjectRaw(projectId ?? '');
  }

  async listProjects(): Promise<string[]> {
    const state = await this.loadState();
    if (!state?.project) return [];
    const raw = state.project.present ? state.project.present.data : state.project.data;
    if (!raw) return [];
    return [raw.id ?? 'browser-project'];
  }

  async deleteProject(projectId: string): Promise<void> {
    // QNBS-v3: one outer admission spans guard+cascade+delete; calls the cascade's unadmitted core since nesting the same lock name can deadlock behind a queued exclusive migration request.
    return withProtectedWriteAdmission(() =>
      retryDb(async () => {
        await assertIdbProtectedWriteAllowed();
        await this.deleteAllBinderAssetsForProjectUnadmitted(projectId);
        // QNBS-v3: re-checked immediately before the final mutation — the cascade above took real async time under the same admission hold, and a Lock Session (not a migration, which admission already excludes) could still fire during it.
        await assertIdbProtectedWriteAllowed();
        const store = await this.getObjectStore(APP_DATA_STORE, 'readwrite');
        return new Promise<void>((resolve, reject) => {
          const req = store.delete('project');
          req.onsuccess = () => resolve();
          req.onerror = () => reject(getUserFriendlyDbError(req.error));
        });
      }),
    );
  }
}
