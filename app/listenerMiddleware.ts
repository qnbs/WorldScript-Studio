import type { TypedStartListening } from '@reduxjs/toolkit';
import { createListenerMiddleware, isRejected } from '@reduxjs/toolkit';
import { analyticsActions } from '../features/analytics/analyticsSlice';
import { copilotActions } from '../features/copilot/copilotSlice';
// QNBS-v3: canonical selector — replaces a local type that misapplied the persisted-state shape to the live store
import { proForgeActions } from '../features/proForge/proForgeSlice';
import {
  getProjectTargetIdentity,
  isStaleProjectOperationError,
} from '../features/project/projectIdentity';
import { selectProjectData } from '../features/project/projectSelectors';
import type { ProjectData } from '../features/project/projectSlice';
import {
  importProjectThunk,
  restoreSnapshotThunk,
} from '../features/project/thunks/projectManagementThunks';
import { statusActions } from '../features/status/statusSlice';
import { writerActions } from '../features/writer/writerSlice';
import { DEFAULT_OPENROUTER_MODEL_ID } from '../services/ai/cloudModelCatalog';
import { ecoModeService } from '../services/ai/ecoModeService';
import { isProjectOutdated } from '../services/browserProjectBaseline';
import { extractStoryCodex, saveStoryCodex } from '../services/codexService';
import { checkStorageHealth } from '../services/dbInitialization';
import {
  loadCodexExcerptEncryptionMigration,
  loadDuckdbAnalytics,
  loadDuckdbMigration,
  loadLocalRagService,
  loadRagVectorMigration,
} from '../services/duckdb/duckdbListenerLoader';
import {
  bindReplacementCarrier,
  type EditorReplacementEpoch,
  noteEditorEpoch,
  toEditorReplacementEpoch,
} from '../services/editorProjectGeneration';
import { isFactoryResetInProgress } from '../services/factoryResetService';
import { ProjectFileLockedError, StaleProjectWriterError } from '../services/fs/fsCore';
import { logger } from '../services/logger';
import { persistProjectAutosaveSnapshot } from '../services/projectAutosavePersistence';
import { storageService } from '../services/storageService';
import type { Character, StorySection, World } from '../types';
import { isAnalyticsPersistenceAllowed } from './analyticsGate';
import { semanticSearchModelReady } from './localAiActions';
import {
  crossProjectIndexCoordinator,
  duckDbWriteCoordinator,
  projectPersistenceCoordinator,
  settingsPersistenceCoordinator,
} from './persistenceCoordinator';
import type { AppDispatch, RootState } from './store';
import { needsNoProjectWrite, noteProjectStored, noteSettingsStored } from './storedStateTracker';
import { appStoreRef } from './storeRef';
import { useTransientUiStore } from './transientUiStore';

export const listenerMiddleware = createListenerMiddleware();

// QNBS-v3: SEC — analytics persistence gate now lives in app/analyticsGate.ts so middleware AND
// components share the one enforcement point. Re-exported here for existing importers/tests.
export { isAnalyticsPersistenceAllowed };

// Listener categories in this file:
//   1. Auto-Save        — project data + version control → storageService: IDB, or files on desktop (debounced 1s, at most 5s apart)
//   2. Auto-Track       — Codex extraction (always-on; promoted from enableCodexAutoTracking flag)
//   3. RAG Index        — incremental re-embedding on manuscript edits (debounced 3s)
//   4. DuckDB Dual-Write — analytics tables updated on save (when enableDuckDbAnalytics)
//   5. Storage Health   — quota check before every save
//   6. Cross-Project    — search index updated on save (always-on; promoted from enableCrossProjectSearch flag)
//   7. WorkerBus v2     — init/shutdown pools on enableWorkerBusV2 flag change (Phase 2)
//   8. Rust Compute     — invalidate Rust availability cache on enableRustCompute toggle (Phase 2)
//   9. Desktop Notify   — native OS notification on ProForge stageCompleted (Phase 2 / T3)
//  10. AI State Invalidation — clear writer/copilot generation state on a project-incarnation
//      change (#713); this state is global Redux, unlike the local hook-state guards used
//      elsewhere, so it needs an explicit invalidation point independent of component lifecycle.
//
// All AI inference side effects (local/cloud) are intentionally NOT in this middleware —
// they belong in service-layer thunks (aiProviderService, localAiFacade) to keep the
// middleware focused on persistence and indexing. This invalidation listener is the one
// exception: it never initiates an AI call, only clears state a switch has made stale.

// QNBS-v3: Factory for the common debounce-listener pattern — predicate + delay + typed effect.
// Eliminates the RootState cast dance repeated across 3 auto-save / auto-track listeners.
type DebouncedEffectApi = {
  getState: () => RootState;
  getOriginalState: () => RootState;
  dispatch: AppDispatch;
  delay: (ms: number) => Promise<void>;
};

function editorEpochOf(state: RootState): EditorReplacementEpoch {
  return toEditorReplacementEpoch(state.project?.present?.generation);
}

function addDebouncedListener(
  predicate: (curr: RootState, prev: RootState) => boolean,
  delayMs: number,
  effect: (api: DebouncedEffectApi) => Promise<void>,
  maxWaitMs = Number.POSITIVE_INFINITY,
): void {
  // QNBS-v3 (#1349): when the pending burst began, so edits that never pause cannot postpone the effect forever.
  let burstStartedAt: number | undefined;
  listenerMiddleware.startListening({
    predicate: (_action, curr, prev) => predicate(curr as RootState, prev as RootState),
    effect: async (_action, listenerApi) => {
      // QNBS-v3: RTK requires getOriginalState to be called synchronously (before first await).
      const originalState = listenerApi.getOriginalState() as RootState;
      // QNBS-v3: True debounce — cancel any concurrent instances so only the last burst's
      // invocation runs after the delay window. Without this, 50 rapid dispatches produce 50 saves.
      listenerApi.cancelActiveListeners();
      burstStartedAt ??= performance.now();
      const leftMs = burstStartedAt + maxWaitMs - performance.now();
      await listenerApi.delay(Math.max(0, Math.min(delayMs, leftMs)));
      burstStartedAt = undefined;
      // QNBS-v3: a debounce armed just before a factory reset began still fires after it -- blocks a new project/settings/codex write from starting once resetInProgress flips; project autosave re-checks again immediately before its own enqueue() since checkStorageHealth() is an await this gate already passed once.
      if (isFactoryResetInProgress()) return;
      await effect({
        getState: () => listenerApi.getState() as RootState,
        getOriginalState: () => originalState,
        dispatch: listenerApi.dispatch as AppDispatch,
        delay: (ms) => listenerApi.delay(ms),
      });
    },
  });
}

// QNBS-v3: split from a single combined side-effects function -- CodeScene's hotspot gate flagged that one function too once it held both branches; each concern is simple alone.
async function runCrossProjectIndexUpdate(
  api: DebouncedEffectApi,
  presentData: ProjectData,
  enriched: ProjectData,
): Promise<void> {
  const projectId = presentData.id;
  if (!projectId) return;
  const { indexProject } = await import('../services/crossProjectIndexService');
  // QNBS-v3: reset may start during the dynamic import's own await -- re-checked here with zero await before registering, mirroring the project-autosave TOCTOU fix below.
  if (isFactoryResetInProgress()) return;
  // QNBS-v3: routed through its own coordinator (not awaited here) so wipeAllAppData()'s drain can still catch a reset starting while this write is in flight, without making a reset -- or the next project save -- wait on this non-critical write.
  void crossProjectIndexCoordinator.enqueue(() =>
    // QNBS-v3: SEC — a thunk lets the gate re-evaluate at indexProject's DuckDB write site (after its async IDB work) instead of a snapshot here, so a mid-window opt-out can't slip a stale mirror write through.
    indexProject(projectId, enriched, () => isAnalyticsPersistenceAllowed(api.getState())).catch(
      (err: unknown) => logger.warn('Cross-project index update failed (non-critical):', err),
    ),
  );
}

async function runDuckDbDualWrite(
  api: DebouncedEffectApi,
  presentData: ProjectData,
): Promise<void> {
  if (!isAnalyticsPersistenceAllowed(api.getState())) return;
  const projectId = presentData.id ?? 'default';
  const sections = presentData.manuscript.map((s, idx) => ({
    id: s.id,
    title: s.title,
    wordCount: (s.content?.match(/\S+/g) ?? []).length,
    status: s.status,
    position: idx,
    scene_start: s.sceneStart,
  }));
  const totalWordCount = sections.reduce((acc, s) => acc + s.wordCount, 0);
  const { duckdbDualWrite, withDuckDbRetry } = await loadDuckdbAnalytics();
  // QNBS-v3: reset may start during loadDuckdbAnalytics()'s own await -- re-checked here with zero await before registering, mirroring the project-autosave TOCTOU fix below.
  if (isFactoryResetInProgress()) return;
  // QNBS-v3: its own coordinator, not shared with crossProjectIndexCoordinator -- a shared single queue slot let one resource's write silently discard the other's still-pending write.
  void duckDbWriteCoordinator.enqueue(() =>
    withDuckDbRetry(() => {
      // QNBS-v3: SEC — re-checked at write time since the opt-out may have toggled during the async loadDuckdbAnalytics()/retry window, making the outer gate's snapshot stale.
      if (!isAnalyticsPersistenceAllowed(api.getState())) return Promise.resolve();
      return duckdbDualWrite(
        projectId,
        presentData.title,
        presentData.logline,
        totalWordCount,
        presentData.projectGoals?.totalWordCount,
        presentData.projectGoals?.targetDate,
        presentData.writingHistory ?? [],
        sections,
        // QNBS-v3 (#1438): the opt-out is re-checked at each statement's dispatch, not only before the first one.
        () => isAnalyticsPersistenceAllowed(api.getState()),
      ).then(() => undefined);
    }).catch((err: unknown) =>
      logger.warn('DuckDB dual-write failed after retries (non-critical):', err),
    ),
  );
}

// QNBS-v3: extracted out of the debounced project-save effect so CodeFactor's complexity gate on that already-large function doesn't keep climbing every time a cross-cutting concern (indexing, analytics) needs its own guard.
async function runPostProjectSaveSideEffects(
  api: DebouncedEffectApi,
  presentData: ProjectData,
  enriched: ProjectData,
): Promise<void> {
  // QNBS-v3: the IDB search index always updates on save (enableCrossProjectSearch is permanent core); the DuckDB mirror honours the same analytics-privacy gate as other DuckDB writes.
  await runCrossProjectIndexUpdate(api, presentData, enriched);
  await runDuckDbDualWrite(api, presentData);
}

type NotifyDispatch = (action: ReturnType<typeof statusActions.addNotification>) => unknown;

// QNBS-v3: kept outside the autosave listener so its own control flow stays flat; each failure cause gets its own truthful message.
async function notifyAutosaveProjectFailure(
  error: unknown,
  dispatch: NotifyDispatch,
): Promise<void> {
  if (error instanceof StaleProjectWriterError) {
    // The browser shows its own notice for this, with a way to keep the edits (#480).
    if (isProjectOutdated()) return;
    await notifyStaleWriterOnce(error, dispatch);
    return;
  }
  // QNBS-v3 (#553): distinct, truthful notification for lock contention — never auto-deletes anything; the recovery instruction requires closing other instances first. Does not promise an automatic retry: nothing currently schedules one, so the copy instead names the two things that do retry today (another edit, or Ctrl/Cmd+S). Deliberately hardcoded, matching this listener's own pre-existing (non-i18n) notification convention rather than AGENTS.md's i18n-system requirement — proper localization was attempted and reverted: it requires the same new key in all 19 locale sources, which alone saturates this PR's absolute file-count ceiling (see PR discussion). Tracked as an explicit, disclosed follow-up, not a hidden gap.
  if (error instanceof ProjectFileLockedError) {
    dispatch(
      statusActions.addNotification({
        type: 'error',
        title: 'Save Delayed',
        description:
          "Another WorldScript window seems to be saving this project right now. Keep editing, or press Ctrl/Cmd+S in a moment to retry. If this continues after closing any other WorldScript windows, the project's save lock may need to be removed manually.",
      }),
    );
    return;
  }
  dispatch(
    statusActions.addNotification({
      type: 'error',
      title: 'Auto-Save Failed',
      description: 'Your changes could not be saved to the local database.',
    }),
  );
}

// --- 1a. Auto-Save: Project ---
const PROJECT_AUTOSAVE_MAX_WAIT_MS = 5000;
// QNBS-v3 (#553): projects this window has already told the user about a stale-writer refusal for; the refusal only clears on reload, which also resets this module state.
const staleWriterNotifiedProjects = new Set<string>();

// QNBS-v3 (#553): permanent until this window reloads, so every later debounce would fail the same way — notify once per project instead of on every edit.
async function notifyStaleWriterOnce(
  error: StaleProjectWriterError,
  dispatch: NotifyDispatch,
): Promise<void> {
  if (staleWriterNotifiedProjects.has(error.projectId)) return;
  staleWriterNotifiedProjects.add(error.projectId);
  const { getStaticTranslation, getCurrentLanguage } = await import(
    '../services/i18n/staticTranslate'
  );
  const lang = getCurrentLanguage();
  const [title, description] = await Promise.all([
    getStaticTranslation('desktop.staleWriter.title', lang),
    getStaticTranslation('desktop.staleWriter.description', lang),
  ]);
  dispatch(statusActions.addNotification({ type: 'error', title, description }));
}
// QNBS-v3: the state autosave writes; it arms the save and tells whether newer edits have overtaken one.
const persistedFields = (state: RootState): unknown[] => [
  state.project?.present,
  state.versionControl?.snapshots,
  state.versionControl?.branches,
  state.versionControl?.currentBranchId,
];

function persistedProjectChanged(curr: RootState, prev: RootState): boolean {
  const before = persistedFields(prev);
  return persistedFields(curr).some((value, index) => value !== before[index]);
}

addDebouncedListener(
  persistedProjectChanged,
  1000,
  async (api) => {
    if (!persistedProjectChanged(api.getState(), api.getOriginalState())) return;

    api.dispatch(statusActions.setSavingStatus('saving'));

    // QNBS-v3: Proactive storage health check before every save — warn early if quota is tight.
    try {
      const health = await checkStorageHealth();
      if (!health.ok && health.warning) {
        api.dispatch(
          statusActions.addNotification({
            type: 'error',
            title: 'Storage Nearly Full',
            description: health.warning,
          }),
        );
      }
    } catch {
      /* non-critical — don't block save if health check itself fails */
    }

    // QNBS-v3 (#553 a10): read after the health-check await, so data and editor epoch are the newest state and a newer save that enqueued meanwhile cannot be overwritten by this older capture.
    const state = api.getState();
    try {
      // QNBS-v3: RootState already infers state.project.present.data as ProjectData — no cast, no null-guard needed
      const presentData = selectProjectData(state);

      const enriched: ProjectData = {
        ...presentData,
        persistedVersionControl: {
          branches: state.versionControl.branches,
          snapshots: state.versionControl.snapshots,
          currentBranchId: state.versionControl.currentBranchId,
        },
      };

      // QNBS-v3: re-checked here, not just at the top of addDebouncedListener -- checkStorageHealth() above is an await this shared guard already passed before, so a reset started during that gap would otherwise still reach enqueue() unblocked. No await sits between this check and enqueue() itself, so nothing can interleave between them.
      if (isFactoryResetInProgress()) {
        // QNBS-v3: this bails out after setSavingStatus('saving') above -- a reset that then fails and never reloads would otherwise leave the indicator spinning forever.
        api.dispatch(statusActions.setSavingStatus('idle'));
        return;
      }
      // QNBS-v3 (#332): skip stale indexing after a newer project snapshot supersedes this save.
      const editorEpoch = editorEpochOf(state);
      const projectSaveResult = await projectPersistenceCoordinator.enqueue(async () => {
        if (needsNoProjectWrite(state)) return;
        await persistProjectAutosaveSnapshot(enriched, editorEpoch);
        noteProjectStored(state);
      });
      if (projectSaveResult.superseded) return;
      // QNBS-v3 (#1349): newer edits are indexed by their own save; "idle" claims nothing and cannot stick.
      if (!persistedProjectChanged(api.getState(), state)) {
        await runPostProjectSaveSideEffects(api, presentData, enriched);
      }
      if (persistedProjectChanged(api.getState(), state)) {
        api.dispatch(statusActions.setSavingStatus('idle'));
        return;
      }

      api.dispatch(statusActions.setSavingStatus('saved'));
      await api.delay(2000);
      if (api.getState().status.saving === 'saved') {
        api.dispatch(statusActions.setSavingStatus('idle'));
      }
    } catch (error) {
      // QNBS-v3: TaskAbortError = a newer debounce cycle cancelled us AFTER the save already
      // succeeded (at the api.delay(2000) cleanup step). The data is safe — just reset status.
      if ((error as { name?: string }).name === 'TaskAbortError') {
        api.dispatch(statusActions.setSavingStatus('idle'));
        return;
      }
      logger.error('Auto-save (project) failed:', error);
      await notifyAutosaveProjectFailure(error, (action) => api.dispatch(action));
      api.dispatch(statusActions.setSavingStatus('idle'));
    }
  },
  PROJECT_AUTOSAVE_MAX_WAIT_MS,
);

// --- 1b. Auto-Save: Settings ---
addDebouncedListener(
  (curr, prev) => curr.settings !== prev.settings,
  1000,
  async (api) => {
    const state = api.getState();
    if (state.settings === api.getOriginalState().settings) return;

    try {
      // QNBS-v3 (#332): serialize settings autosaves with visibility and quit flushes.
      await settingsPersistenceCoordinator.enqueue(async () => {
        await storageService.saveSettings(state.settings);
        noteSettingsStored(state.settings);
      });
    } catch (error) {
      logger.error('Auto-save (settings) failed:', error);
      // QNBS-v3: Mirror the project auto-save toast so the user knows settings weren't persisted.
      api.dispatch(
        statusActions.addNotification({
          type: 'error',
          title: 'Auto-Save Failed',
          description: 'Settings could not be saved to the local database.',
        }),
      );
    }
  },
);

// --- 1c. Codex Auto-Tracking ---
addDebouncedListener(
  (curr, prev) =>
    curr.project?.present?.data?.manuscript !== prev.project?.present?.data?.manuscript,
  1200,
  async (api) => {
    const state = api.getState();
    // QNBS-v3: enableCodexAutoTracking promoted to permanent core — Codex always auto-tracks.
    const project = state.project.present?.data;
    if (!project) return;

    const projectId = project.id || 'default';
    const characters = Object.values(project.characters.entities).filter(Boolean) as Character[];
    const worlds = Object.values(project.worlds.entities).filter(Boolean) as World[];

    const binderResearchSections: StorySection[] = (project.binderNodes ?? [])
      .filter(
        (n) =>
          (n.type === 'note' || n.type === 'text') &&
          typeof n.content === 'string' &&
          n.content.trim(),
      )
      .map((n) => ({
        id: `binder-${n.id}`,
        title: `Research: ${n.title}`,
        content: n.content ?? '',
      }));

    try {
      const codex = extractStoryCodex(
        projectId,
        project.manuscript,
        characters,
        worlds,
        { advanced: state.featureFlags?.enableStoryBibleAdvanced ?? false },
        binderResearchSections,
      );
      // QNBS-v3: unlike project/settings, this write isn't drained by wipeAllAppData() before deletion -- accepted, since Codex is a regenerable index derived from the manuscript, not primary data whose staleness affects which boot screen the app shows.
      await saveStoryCodex(codex);

      // QNBS-v3: SEC — re-read live state at the gate (not the pre-await snapshot) so toggling the
      // Analytics opt-out off during codex extraction/save is honoured for the DuckDB write.
      if (isAnalyticsPersistenceAllowed(api.getState())) {
        const entities = codex.entities.map((e) => ({
          id: e.id,
          name: e.name,
          type: e.type,
          mentionCount: e.mentionCount,
          mentions: e.mentions.map((m) => ({ sectionId: m.sectionId, excerpt: m.excerpt })),
        }));
        const { duckdbCodexWrite, withDuckDbRetry } = await loadDuckdbAnalytics();
        void withDuckDbRetry(() => {
          // QNBS-v3: SEC — re-check at write time; opt-out may have toggled during the async
          // loadDuckdbAnalytics()/retry window (incl. between retry attempts).
          if (!isAnalyticsPersistenceAllowed(api.getState())) return Promise.resolve();
          return duckdbCodexWrite(projectId, entities);
        }).catch((err: unknown) =>
          logger.warn('DuckDB codex write failed after retries (non-critical):', err),
        );
      }
    } catch (error) {
      logger.warn('Story Codex auto-tracking failed:', error);
    }
  },
);

listenerMiddleware.startListening({
  matcher: isRejected,
  effect: (action, listenerApi) => {
    // QNBS-v3: [Grund: expected stale rejection / Impact: suppress false failure notifications / Kreativer Mehrwert: keep project switches quiet]
    if (action.meta.aborted || isStaleProjectOperationRejection(action)) return;

    let errorDescription = action.error?.message ?? 'An unexpected error occurred.';
    if (errorDescription.includes('quota') || errorDescription.includes('API key')) {
      errorDescription = 'AI Service Error: Please check your API key and quota.';
    }

    listenerApi.dispatch(
      statusActions.addNotification({
        type: 'error',
        title: 'Operation Failed',
        description: errorDescription,
      }),
    );
  },
});

function isStaleProjectOperationRejection(action: { error?: unknown }): boolean {
  return isStaleProjectOperationError(action.error);
}

/** Reads the open manuscript while the project the caller started with is still open; null after a switch or reload (#1350). */
export function openManuscriptReader(
  getState: () => RootState,
  projectTarget: string | null,
): () => StorySection[] | null {
  return () => {
    const present = getState().project.present;
    // QNBS-v3 (#1350): a legacy project without an ID or directory has a null identity, and it still migrates (as 'default').
    if (getProjectTargetIdentity(present) !== projectTarget) return null;
    return present?.data?.manuscript ?? null;
  };
}

listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = currentState as RootState;
    const prev = previousState as RootState;
    // QNBS-v3: SEC — the seed migration may only run when analytics persistence is allowed (flag +
    // privacy opt-out). It fires when EITHER DuckDB just became ready OR the user just opted back in
    // while DuckDB is already ready — so a user who starts opted-out and later enables analytics still
    // gets the one-time historical backfill (no reload required). 'error' is retryable too so a
    // transient DuckDB failure recovers on the next ready/opt-in transition (not stuck until reload).
    const status = curr.analytics?.migrationStatus;
    const eligible =
      isAnalyticsPersistenceAllowed(curr) &&
      curr.analytics?.duckDbStatus === 'ready' &&
      (status === 'idle' || status === 'error');
    if (!eligible) return false;
    const duckDbJustReady = prev.analytics?.duckDbStatus !== 'ready';
    const analyticsJustEnabled = !isAnalyticsPersistenceAllowed(prev);
    return duckDbJustReady || analyticsJustEnabled;
  },
  effect: async (_action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    const project = state.project.present?.data;
    if (!project) return;

    // QNBS-v3: SEC — defence in depth; the predicate already requires the combined gate, but re-check
    // here in case state changed between predicate and effect. DuckDB still initialises (the hook gates
    // on the flag); no analytics rows are written while the Privacy opt-out is off.
    if (!isAnalyticsPersistenceAllowed(state)) return;

    const projectTarget = getProjectTargetIdentity(state.project.present);
    listenerApi.dispatch(analyticsActions.setMigrationStatus('running'));
    try {
      // QNBS-v3: SEC — pass a live gate thunk so the long-running migrations re-check the analytics
      // opt-out at each DuckDB write step and abort (without marking done) if it flips off mid-run.
      const gate = () => isAnalyticsPersistenceAllowed(listenerApi.getState() as RootState);
      const { runIfNeeded } = await loadDuckdbMigration();
      const seedResult = await runIfNeeded(project, gate);
      const projectId = project.id || 'default';
      const { runRagVectorMigration } = await loadRagVectorMigration();
      // QNBS-v3 (#1350): the migration reads the manuscript when its rebuild starts, not this effect's snapshot, and only while the same project is open.
      const ragResult = await runRagVectorMigration(
        projectId,
        openManuscriptReader(listenerApi.getState as () => RootState, projectTarget),
        gate,
      );
      // QNBS-v3: SEC-6 — re-encrypts any pre-existing plaintext codex_mentions.excerpt rows once an
      // IDB encryption key is unlocked. Reports aborted:false (not a failure) when encryption isn't
      // active this session — see codexExcerptEncryptionMigration.ts's doc comment for why that must
      // not block the other migrations' 'done' status.
      const { runCodexExcerptEncryptionMigration } = await loadCodexExcerptEncryptionMigration();
      const codexEncResult = await runCodexExcerptEncryptionMigration(projectId, gate);
      // QNBS-v3: SEC — if any migration aborted because analytics was opted out mid-run, do NOT mark
      // it 'done' (no markers were written). Reset to 'idle' so re-enabling analytics re-triggers the
      // backfill (the predicate re-fires on analyticsEnabled→true while DuckDB is ready + status idle).
      if (seedResult.aborted || ragResult.aborted || codexEncResult.aborted) {
        listenerApi.dispatch(analyticsActions.setMigrationStatus('idle'));
        return;
      }
      listenerApi.dispatch(analyticsActions.setMigrationStatus('done'));
      listenerApi.dispatch(analyticsActions.setLastSyncAt(new Date().toISOString()));
    } catch (err) {
      listenerApi.dispatch(
        analyticsActions.setMigrationError(err instanceof Error ? err.message : String(err)),
      );
    }
  },
});

listenerMiddleware.startListening({
  predicate: (action, currentState, previousState) => {
    // QNBS-v3 (#1402): records indexed before the model download have no vectors; a confirmed download rebuilds them.
    if (semanticSearchModelReady.match(action)) return true;
    const curr = currentState as RootState;
    const prev = previousState as RootState;
    return curr.project?.present?.data?.manuscript !== prev.project?.present?.data?.manuscript;
  },
  effect: async (_action, listenerApi) => {
    listenerApi.cancelActiveListeners();
    await listenerApi.delay(5000);

    const state = listenerApi.getState() as RootState;
    const project = state.project.present?.data;
    if (!project) return;

    const projectId = project.id || 'default';
    try {
      const { rebuildHybridRagIndex } = await loadLocalRagService();
      // QNBS-v3: SEC — the local RAG index always rebuilds (retrieval keeps working); only its DuckDB
      // vector mirror is analytics persistence. Pass a thunk so the gate is re-checked at write time
      // (after the async embedding loop), honouring an opt-out toggled during the rebuild.
      await rebuildHybridRagIndex(projectId, project.manuscript, () =>
        isAnalyticsPersistenceAllowed(listenerApi.getState() as RootState),
      );
    } catch (err) {
      logger.warn('RAG auto-rebuild failed (non-critical):', err);
    }
  },
});

// QNBS-v3 (#713): writer/copilot keep generation state in global Redux (not a local hook ref like Manuscript view's guards), so it survives a view unmount/remount across a project switch.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = currentState as RootState;
    const prev = previousState as RootState;
    // QNBS-v3: optional chaining -- a global singleton shared by every store using this middleware, including minimal test stores that don't register a project reducer at all.
    // QNBS-v3 (#713): also fires on a bare generation bump -- two different id-less project replacements both resolve to identity null, which the identity comparison alone can't tell apart (fail-closed).
    return (
      getProjectTargetIdentity(curr.project?.present) !==
        getProjectTargetIdentity(prev.project?.present) ||
      curr.project?.present?.generation !== prev.project?.present?.generation
    );
  },
  effect: (_action, listenerApi) => {
    if (
      (listenerApi.getState() as RootState).project?.present?.generation !==
      (listenerApi.getOriginalState() as RootState).project?.present?.generation
    ) {
      noteEditorEpoch(editorEpochOf(listenerApi.getState() as RootState));
    }
    listenerApi.dispatch(writerActions.invalidateForProjectChange());
    listenerApi.dispatch(copilotActions.invalidateForProjectChange());
    // QNBS-v3 (#713): a mid-pipeline HITL review run is scoped to the manuscript it was generated against -- clearing it here (belt) is the primary defense; submitReview's own origin-identity check (suspenders) covers the race window before this listener fires.
    listenerApi.dispatch(proForgeActions.invalidateForProjectChange());
  },
});

// QNBS-v3: B4 — Adaptive AI engine activation listener.
// On flag enable: set window flag + generate device profile.
// On flag disable: release GPU resources + invalidate cached profile.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = (currentState as RootState).featureFlags;
    const prev = (previousState as RootState).featureFlags;
    return curr?.enableAdaptiveAiEngine === true && prev?.enableAdaptiveAiEngine !== true;
  },
  effect: async () => {
    // QNBS-v3: guard for SSR / worker contexts where window is not defined
    if (typeof window !== 'undefined') {
      window.__worldscript_adaptive_ai__ = true;
    }
    try {
      const { generateDeviceProfile } = await import('../services/ai/localAiDeviceProfiler');
      await generateDeviceProfile();
      logger.info('Adaptive AI engine enabled — device profile generated');
    } catch (err) {
      logger.warn('Adaptive AI device profile generation failed', err);
    }
  },
});

listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = (currentState as RootState).featureFlags;
    const prev = (previousState as RootState).featureFlags;
    return curr?.enableAdaptiveAiEngine !== true && prev?.enableAdaptiveAiEngine === true;
  },
  effect: async () => {
    // QNBS-v3: guard for SSR / worker contexts where window is not defined
    if (typeof window !== 'undefined') {
      window.__worldscript_adaptive_ai__ = false;
    }
    try {
      const [aiCore, profiler] = await Promise.all([
        import('@domain/ai-core'),
        import('../services/ai/localAiDeviceProfiler'),
      ]);
      aiCore.releaseAllWebLlmEngines();
      // QNBS-v3: releaseAllOnnxSessions is async — must await to ensure GPU session cleanup
      //          completes before the engine is re-enabled (avoids dangling WASM handles)
      await aiCore.releaseAllOnnxSessions();
      profiler.invalidateDeviceProfile();
      logger.info('Adaptive AI engine disabled — GPU resources released');
    } catch (err) {
      logger.warn('Adaptive AI cleanup failed', err);
    }
  },
});

/**
 * QNBS-v3: Issue 5 — On cold-start the listener only fires on flag OFF→ON transitions.
 * If enableAdaptiveAiEngine is already true in localStorage/persisted state, set the
 * window gate immediately so localAiFacade uses the adaptive path from the first call.
 */
export function initAdaptiveAiOnStartup(enabled: boolean): void {
  if (!enabled) return;
  if (typeof window !== 'undefined') {
    window.__worldscript_adaptive_ai__ = true;
  }
  // Profile generation is handled by useAdaptiveAi on first mount
  logger.info('Adaptive AI engine: window gate set on cold start');
}

// QNBS-v3: Phase 2 — WorkerBus v2 activation listener.
// ON: lazily initialize WorkerBus and register worker pools.
// OFF: terminate all pools and free worker threads.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = (currentState as RootState).featureFlags;
    const prev = (previousState as RootState).featureFlags;
    return curr?.enableWorkerBusV2 === true && prev?.enableWorkerBusV2 !== true;
  },
  effect: async () => {
    try {
      const { initWorkerBus } = await import('../services/workerBusManager');
      await initWorkerBus();
      logger.info('WorkerBus v2 enabled via feature flag');
    } catch (err) {
      logger.warn('WorkerBus v2 init on flag enable failed', err);
    }
  },
});

listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = (currentState as RootState).featureFlags;
    const prev = (previousState as RootState).featureFlags;
    return curr?.enableWorkerBusV2 !== true && prev?.enableWorkerBusV2 === true;
  },
  effect: async () => {
    try {
      const { shutdownWorkerBus } = await import('../services/workerBusManager');
      await shutdownWorkerBus();
      logger.info('WorkerBus v2 shut down via feature flag');
    } catch (err) {
      logger.warn('WorkerBus v2 shutdown on flag disable failed', err);
    }
  },
});

// QNBS-v3: Phase 2 — Rust Compute flag listener.
// Invalidates the Rust availability cache so the next routeTask() call re-pings the
// Rust TaskSupervisor instead of serving a stale cached result.
listenerMiddleware.startListening({
  predicate: (_action, currentState, previousState) => {
    const curr = (currentState as RootState).featureFlags;
    const prev = (previousState as RootState).featureFlags;
    return curr?.enableRustCompute !== prev?.enableRustCompute;
  },
  effect: async () => {
    try {
      const { invalidateRustAvailabilityCache } = await import('../services/hybridRouter');
      invalidateRustAvailabilityCache();
      logger.info('Rust compute flag changed — availability cache invalidated');
    } catch (err) {
      logger.warn('Rust availability cache invalidation failed', err);
    }
  },
});

// QNBS-v3: Native "ProForge stage ready for review" notification — the user may have tabbed away during a long-running pipeline stage.
listenerMiddleware.startListening({
  actionCreator: proForgeActions.stageCompleted,
  effect: async (action, listenerApi) => {
    // QNBS-v3: capture the original (pre-effect) state synchronously before any await, per this file's listener state-capture contract.
    const originalState = listenerApi.getOriginalState() as RootState;
    if (!originalState.settings.desktop?.desktopNotifications) return;
    // QNBS-v3: the reducer no-ops when there's no matching run/stage — mirror that here so an invalid action never notifies.
    const stateAfter = listenerApi.getState() as RootState;
    const stageResult = stateAfter.proForge.currentRun?.stages.find(
      (s) => s.stage === action.payload.stage,
    );
    if (stageResult?.status !== 'awaitingReview') return;
    try {
      const [{ sendDesktopNotification }, { getStaticTranslation, getCurrentLanguage }] =
        await Promise.all([
          import('../services/desktop/desktopNotifications'),
          import('../services/i18n/staticTranslate'),
        ]);
      const lang = getCurrentLanguage();
      const stageLabel = await getStaticTranslation(
        `proforge.stageName.${action.payload.stage}`,
        lang,
      );
      const [title, body] = await Promise.all([
        getStaticTranslation('desktop.notify.proforgeStageReadyTitle', lang),
        getStaticTranslation('desktop.notify.proforgeStageReadyBody', lang, {
          stage: stageLabel,
        }),
      ]);
      await sendDesktopNotification(title, body);
    } catch (err) {
      logger.warn('ProForge desktop notification failed', err);
    }
  },
});

/**
 * QNBS-v3: Phase 2 — Cold-start WorkerBus v2 init. Mirrors initAdaptiveAiOnStartup:
 * listeners only fire on transitions, so if the flag was already true in persisted state
 * we must initialize synchronously on startup before the first task can be enqueued.
 */
export async function initWorkerBusOnStartup(enabled: boolean): Promise<void> {
  // QNBS-v3 (#721): runs before the flag check, because records stored while the bus was on keep their text after it is turned off.
  void import('@domain/worker-bus')
    .then(({ redactStoredDeadLetters }) => redactStoredDeadLetters())
    .catch((err) => logger.warn('Dead-letter redaction could not start', err));
  if (!enabled) return;
  try {
    const { initWorkerBus } = await import('../services/workerBusManager');
    await initWorkerBus();
    logger.info('WorkerBus v2: pools initialized on cold start');
  } catch (err) {
    logger.warn('WorkerBus v2 cold-start init failed', err);
  }
}

// QNBS-v3: Reconcile transient UI state after project mutations/undo/redo.
// When binderNodes change (e.g. section deleted then undone), the pinned node ID
// in Zustand may point to a node that no longer exists. Clear it to avoid stale references.
listenerMiddleware.startListening({
  predicate: (_action, curr, prev) => {
    const currNodes = (curr as RootState).project?.present?.data?.binderNodes;
    const prevNodes = (prev as RootState).project?.present?.data?.binderNodes;
    return currNodes !== prevNodes;
  },
  effect: async (_action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    // QNBS-v3: static import — transientUiStore is already statically imported by many components
    // (BinderPanel, ExportView, etc.), so the prior dynamic import() never actually code-split it;
    // Rolldown flagged it as dead weight with no chunking benefit.
    const { manuscriptPinnedBinderNodeId, setManuscriptPinnedBinderNodeId } =
      useTransientUiStore.getState();
    if (!manuscriptPinnedBinderNodeId) return;

    const nodes = state.project?.present?.data?.binderNodes ?? [];
    const stillExists = nodes.some((n) => n.id === manuscriptPinnedBinderNodeId);
    if (!stillExists) {
      setManuscriptPinnedBinderNodeId(null);
      logger.info(
        'Reconcile: cleared manuscriptPinnedBinderNodeId — node no longer exists after project change',
      );
    }
  },
});

// QNBS-v3: Sync AI execution mode from Redux settings into both routing singletons.
// aiModeService drives provider routing; ecoModeService drives voice/adaptive-AI/GPU consumers.
// Both must stay in lock-step to prevent silent eco-mode divergence (G3 bridge).
listenerMiddleware.startListening({
  predicate: (_action, curr, prev) => {
    return (curr as RootState).settings?.aiMode !== (prev as RootState).settings?.aiMode;
  },
  effect: async (_action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    const mode = state.settings?.aiMode ?? 'hybrid';
    const { setActiveAiMode } = await import('../services/ai/aiModeService');
    setActiveAiMode(mode);
    // QNBS-v3: Bridge eco mode — keeps voice/adaptive-AI/GpuMetricsPanel consumers in sync.
    // Static import (unlike aiModeService above): ecoModeService is already statically imported
    // elsewhere (GpuMetricsPanel, useAdaptiveAi, useVoice), so its own dynamic import() never
    // actually code-split it — Rolldown flagged it as dead weight with no chunking benefit.
    ecoModeService.setAiModeEco(mode === 'eco');
  },
});

// QNBS-v3: Sync OpenRouter config into aiModeService when enabled flag or preferred model changes.
listenerMiddleware.startListening({
  predicate: (_action, curr, prev) => {
    const c = (curr as RootState).settings?.openRouter;
    const p = (prev as RootState).settings?.openRouter;
    return c?.enabled !== p?.enabled || c?.preferredModel !== p?.preferredModel;
  },
  effect: async (_action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    const or = state.settings?.openRouter;
    const { setOpenRouterConfig } = await import('../services/ai/aiModeService');
    setOpenRouterConfig(or?.enabled ?? false, or?.preferredModel ?? DEFAULT_OPENROUTER_MODEL_ID);
  },
});

// QNBS-v3: B1.1 — Local-First shadow sync (ADR-0008). When enableLocalFirstSync is on, mirror the
// authoritative Redux project into a per-project Yjs doc (+ y-indexeddb). Redux stays the source of
// truth: on any read-verify drift we self-heal via full re-projection and only log (never surface to
// the user). All local-first modules are dynamically imported so they stay out of the main bundle.
type LocalFirstHandle = {
  projectId: string;
  binding: import('../services/localFirst/docBinding').ProjectDocBinding;
  persistence: import('../services/localFirst/docPersistence').DocPersistence;
};
let localFirstHandle: LocalFirstHandle | null = null;

class LocalFirstPlaintextCleanupError extends Error {
  constructor(readonly cause: unknown) {
    super('Local-First plaintext cleanup failed during encryption transition');
    this.name = 'LocalFirstPlaintextCleanupError';
  }
}

// QNBS-v3 (CodeAnt): serialize all handle create/teardown so an overlapping sync run and an
// enable/disable run can't race on the shared module-global and leave the wrong handle active.
let localFirstLock: Promise<void> = Promise.resolve();
function withLocalFirstLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = localFirstLock.then(fn, fn);
  localFirstLock = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// QNBS-v3: extracted so getLocalFirstHandle's own body doesn't absorb this classification/teardown complexity (CodeScene hotspot). Mutates the module-level localFirstHandle directly; returns the still-valid handle to reuse, or null once any stale/mismatched handle has been torn down and cleared.
async function reconcileLocalFirstHandle(
  projectId: string,
  isIdbEncryptionReady: () => boolean,
  noopPersistence: LocalFirstHandle['persistence'],
): Promise<LocalFirstHandle | null> {
  if (!localFirstHandle) return null;
  if (localFirstHandle.projectId !== projectId) {
    // Project switched — tear down the previous handle before creating a new one.
    await localFirstHandle.persistence.destroy().catch(() => undefined);
    localFirstHandle = null;
    return null;
  }
  // QNBS-v3 (CodeAnt): the persistence backend is chosen at handle creation — if at-rest encryption became active after a plaintext-persisting handle was made, tear it down (wiping the plaintext already written) so no further plaintext is persisted.
  if (isIdbEncryptionReady() && localFirstHandle.persistence.active) {
    const handle = localFirstHandle;
    try {
      await handle.persistence.clearData();
    } catch (error) {
      // QNBS-v3: a failed plaintext wipe must abort this sync and force the encryption-active NOOP path instead of silently treating remanence as removed.
      let teardownFailed = false;
      let teardownError: unknown;
      try {
        await handle.persistence.destroyStrict();
      } catch (error) {
        teardownFailed = true;
        teardownError = error;
      }
      // QNBS-v3: use the strict teardown boundary before dropping the cached handle, so a failed provider detach is observable instead of leaving an untracked persistence instance behind.
      localFirstHandle = null;
      if (teardownFailed) {
        logger.error(
          'Local-First plaintext cleanup and provider teardown both failed; persistence disabled:',
          teardownError,
        );
      }
      throw new LocalFirstPlaintextCleanupError(error);
    }
    await handle.persistence.destroy().catch(() => undefined);
    localFirstHandle = null;
    return null;
  }
  // QNBS-v3: a dead reference, not an intentional NOOP — recreate rather than return a handle writes would silently go nowhere through.
  if (localFirstHandle.persistence !== noopPersistence && !localFirstHandle.persistence.active) {
    localFirstHandle = null;
    return null;
  }
  // QNBS-v3 (CodeAnt): mirror image of the case above — if encryption was ready when this handle chose NOOP and has since been disabled, discard it too, or local-first sync stays memory-only forever after a disable.
  if (!isIdbEncryptionReady() && localFirstHandle.persistence === noopPersistence) {
    localFirstHandle = null;
    return null;
  }
  return localFirstHandle;
}

function getLocalFirstHandle(project: ProjectData): Promise<LocalFirstHandle> {
  return withLocalFirstLock(async () => {
    const projectId = project.id ?? 'default';
    const { isIdbEncryptionReady } = await import('../services/storage/storageEncryptionService');
    const [
      { createBlankProjectDoc },
      { ProjectDocBinding },
      { persistProjectDoc, NOOP_PERSISTENCE },
    ] = await Promise.all([
      import('../services/localFirst/projectDoc'),
      import('../services/localFirst/docBinding'),
      import('../services/localFirst/docPersistence'),
    ]);
    const reused = await reconcileLocalFirstHandle(
      projectId,
      isIdbEncryptionReady,
      NOOP_PERSISTENCE,
    );
    if (reused) return reused;
    const doc = createBlankProjectDoc();
    // QNBS-v3 (CodeAnt): never write a PLAINTEXT shadow copy to y-indexeddb when at-rest encryption
    // is active — the local-first doc is not encrypted yet. Keep it in-memory only so the privacy
    // guarantee holds; shadow-sync still validates against Redux (SoT).
    const persistence = isIdbEncryptionReady()
      ? NOOP_PERSISTENCE
      : persistProjectDoc(projectId, doc);
    await persistence.whenSynced; // load any persisted state first …
    const binding = new ProjectDocBinding(project, doc); // … then project Redux over it (SoT wins)
    localFirstHandle = { projectId, binding, persistence };
    return localFirstHandle;
  });
}

function teardownLocalFirst(): Promise<void> {
  return withLocalFirstLock(async () => {
    const handle = localFirstHandle;
    localFirstHandle = null;
    if (handle) await handle.persistence.destroy().catch(() => undefined);
  });
}

// Shared shadow-sync run — used by both the debounced edit listener and the OFF→ON enable listener.
// `stillEnabled` is re-evaluated AFTER the async handle init so a sync that was in flight when the
// user disabled the flag aborts instead of resurrecting a torn-down binding.
async function runLocalFirstShadowSync(
  state: RootState,
  stillEnabled: () => boolean,
): Promise<void> {
  if (state.featureFlags?.enableLocalFirstSync !== true) return;
  // QNBS-v3: same canonical selector as the autosave listener — one source of truth for project data
  const presentData = selectProjectData(state);
  try {
    const handle = await getLocalFirstHandle(presentData);
    // QNBS-v3 (CodeAnt): flag may have flipped off during the await — re-check before mutating.
    if (!stillEnabled()) return;
    handle.binding.syncFromProject(presentData);
    const result = handle.binding.verify(presentData);
    if (!result.ok) {
      // Shadow phase: never affect the user. Log a count (no ids/content → no PII) and self-heal.
      logger.warn('Local-First shadow drift — self-healing via re-projection', {
        mismatchCount: result.mismatches.length,
      });
      handle.binding.reproject(presentData);
    }
  } catch (err) {
    if (err instanceof LocalFirstPlaintextCleanupError) {
      logger.error(
        'Local-First plaintext cleanup failed; shadow sync aborted and persistence disabled:',
        err.cause,
      );
      return;
    }
    logger.warn('Local-First shadow sync failed (non-critical):', err);
  }
}

addDebouncedListener(
  (curr, prev) =>
    curr.featureFlags?.enableLocalFirstSync === true &&
    curr.project?.present !== prev.project?.present,
  1200,
  async (api) => {
    await runLocalFirstShadowSync(
      api.getState(),
      () => api.getState().featureFlags?.enableLocalFirstSync === true,
    );
  },
);

// QNBS-v3 (CodeAnt): OFF→ON must perform an immediate initial projection — otherwise the shadow doc
// stays uninitialized until the user happens to make another edit.
listenerMiddleware.startListening({
  predicate: (_action, curr, prev) =>
    (curr as RootState).featureFlags?.enableLocalFirstSync === true &&
    (prev as RootState).featureFlags?.enableLocalFirstSync !== true,
  effect: async (_action, listenerApi) => {
    await runLocalFirstShadowSync(
      listenerApi.getState() as RootState,
      () => (listenerApi.getState() as RootState).featureFlags?.enableLocalFirstSync === true,
    );
  },
});

// Tear down the shadow binding when the flag is turned off.
listenerMiddleware.startListening({
  predicate: (_action, curr, prev) =>
    (curr as RootState).featureFlags?.enableLocalFirstSync !== true &&
    (prev as RootState).featureFlags?.enableLocalFirstSync === true,
  effect: async () => {
    await teardownLocalFirst();
    logger.info('Local-First shadow sync disabled — binding torn down');
  },
});

// QNBS-v3 (CodeAnt): cold-start init — when enableLocalFirstSync is already true in persisted state,
// neither the edit listener nor the OFF→ON listener fires, so the shadow doc would stay uninitialized
// until the next edit. Call this once on mount (App.tsx) to run an initial projection + verify.
export async function initLocalFirstSyncOnStartup(enabled: boolean): Promise<void> {
  if (!enabled) return;
  const store = appStoreRef.current;
  if (!store) return;
  await runLocalFirstShadowSync(
    store.getState(),
    () => store.getState().featureFlags?.enableLocalFirstSync === true,
  );
}

export const startAppListening = listenerMiddleware.startListening as TypedStartListening<
  RootState,
  AppDispatch
>;

// QNBS-v3 (#553 a5): runs after the reducer assigned the restore's editor epoch, so the admitted snapshot text is bound to exactly the project and epoch it produced — never earlier, and never for a restore that was discarded.
listenerMiddleware.startListening({
  actionCreator: restoreSnapshotThunk.fulfilled,
  effect: (action, listenerApi) => {
    const state = listenerApi.getState() as RootState;
    bindReplacementCarrier(
      state.project?.present?.data,
      editorEpochOf(state),
      action.meta.restoreCarrier,
    );
  },
});

// QNBS-v3 (#553 a4): same boundary for an import — bound after the reducer assigned the imported project's epoch, never for a failed import; without a preparable carrier the first save stays the fresh document (#839).
listenerMiddleware.startListening({
  actionCreator: importProjectThunk.fulfilled,
  effect: (action, listenerApi) => {
    const carrier = action.meta.replacementCarrier;
    if (carrier === null) return;
    const state = listenerApi.getState() as RootState;
    bindReplacementCarrier(state.project?.present?.data, editorEpochOf(state), carrier);
  },
});
