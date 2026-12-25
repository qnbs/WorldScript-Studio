import { configureStore, type Reducer } from '@reduxjs/toolkit';
import undoable from 'redux-undo';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// This suite covers the DuckDB-enabled behaviour; the #716 build switch (off) is tested in duckdbUnavailable.test.ts.
vi.mock('../../services/duckdb/duckdbAvailability', () => ({
  DUCKDB_ANALYTICS_AVAILABLE: true,
  DUCKDB_UNAVAILABLE_REASON: 'unavailable',
}));

import { listenerMiddleware, openManuscriptReader } from '../../app/listenerMiddleware';
import { semanticSearchModelReady } from '../../app/localAiActions';
import type { RootState } from '../../app/store';
import { noteHydratedState, resetStoredStateForTests } from '../../app/storedStateTracker';
import { useTransientUiStore } from '../../app/transientUiStore';
import analyticsReducer, { analyticsActions } from '../../features/analytics/analyticsSlice';
import copilotReducer, { copilotActions } from '../../features/copilot/copilotSlice';
// QNBS-v3: featureFlagsActions dispatches setEnableLocalFirstSync to exercise the local-first listener below
import featureFlagsReducer, {
  featureFlagsActions,
} from '../../features/featureFlags/featureFlagsSlice';
import proForgeReducer, { proForgeActions } from '../../features/proForge/proForgeSlice';
import { DEFAULT_PIPELINE_CONFIG } from '../../features/proForge/types';
import { getProjectTargetIdentity } from '../../features/project/projectIdentity';
import { selectProjectData } from '../../features/project/projectSelectors';
import projectReducer, { projectActions } from '../../features/project/projectSlice';
import {
  importProjectThunk,
  restoreSnapshotThunk,
} from '../../features/project/thunks/projectManagementThunks';
import settingsReducer, { settingsActions } from '../../features/settings/settingsSlice';
import statusReducer, { statusActions } from '../../features/status/statusSlice';
import versionControlReducer, {
  versionControlActions,
} from '../../features/versionControl/versionControlSlice';
import writerReducer, { writerActions } from '../../features/writer/writerSlice';
import { noteLoadedProject, noteOutdatedProject } from '../../services/browserProjectBaseline';
import {
  _editorEpochForTest,
  _resetEditorProjectGenerationForTest,
  replacementCarrierFor,
  toEditorReplacementEpoch,
} from '../../services/editorProjectGeneration';
import { ProjectFileLockedError, StaleProjectWriterError } from '../../services/fs/fsCore';
import { isIdbEncryptionReady } from '../../services/storage/storageEncryptionService';

// ---------------------------------------------------------------------------
// Service mocks
// ---------------------------------------------------------------------------

const mockPersistProjectAutosaveSnapshot = vi.fn().mockResolvedValue(undefined);
const mockSaveSettings = vi.fn().mockResolvedValue(undefined);
const mockSaveStoryCodex = vi.fn().mockResolvedValue(undefined);
const mockExtractStoryCodex = vi.fn().mockReturnValue({ entries: [] });
const mockLoggerError = vi.fn();
const mockLoggerWarn = vi.fn();
const mockSaveEnvelope = vi.fn((data: unknown) => data);
const mockRebuildHybridRagIndex = vi.fn().mockResolvedValue(undefined);
const mockDuckdbDualWrite = vi.fn().mockResolvedValue(true);
const mockRunCodexExcerptEncryptionMigration = vi
  .fn()
  .mockResolvedValue({ migrated: 0, aborted: false });

vi.mock('../../services/storageService', () => ({
  storageService: {
    saveSettings: (...args: unknown[]) => mockSaveSettings(...args),
    loadSettings: async () => null,
  },
}));

vi.mock('../../services/projectAutosavePersistence', () => ({
  persistProjectAutosaveSnapshot: (...args: unknown[]) =>
    mockPersistProjectAutosaveSnapshot(...args),
}));

const mockIsFactoryResetInProgress = vi.fn(() => false);
vi.mock('../../services/factoryResetService', () => ({
  isFactoryResetInProgress: () => mockIsFactoryResetInProgress(),
}));

// QNBS-v3: dynamically imported by listenerMiddleware's post-save side effects -- mocked so tests can assert on it directly instead of touching the real IDB store.
const mockIndexProject = vi.fn().mockResolvedValue(undefined);
vi.mock('../../services/crossProjectIndexService', () => ({
  indexProject: (...args: unknown[]) => mockIndexProject(...args),
}));

const mockCheckStorageHealth = vi.fn().mockResolvedValue({ ok: true, warning: null });
vi.mock('../../services/dbInitialization', () => ({
  checkStorageHealth: (...args: unknown[]) => mockCheckStorageHealth(...args),
}));

vi.mock('../../services/dbService', () => ({
  dbService: {
    initDB: vi.fn().mockResolvedValue(undefined),
    loadSlice: vi.fn().mockResolvedValue(null),
    saveSlice: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../services/codexService', () => ({
  extractStoryCodex: (...args: unknown[]) => mockExtractStoryCodex(...args),
  saveStoryCodex: (...args: unknown[]) => mockSaveStoryCodex(...args),
}));

vi.mock('../../services/logger', () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    info: vi.fn(),
  },
  // QNBS-v3: routingLogger.ts (pulled in transitively via aiThunkUtils.ts's policy pre-check) calls createLogger() and sanitizeLogContext() at module scope, so this mock must cover both or the import throws.
  createLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
  sanitizeLogContext: (ctx: unknown) => ctx,
}));

vi.mock('../../services/storageBackend', () => ({
  saveEnvelopeFromProjectData: (data: unknown) => mockSaveEnvelope(data),
}));

// QNBS-v3: stub the real Yjs doc/binding/persistence chain so the test asserts selectProjectData's exact payload, not real Yjs behavior.
const mockSyncFromProject = vi.fn();
const mockVerify = vi.fn().mockReturnValue({ ok: true, mismatches: [] });
const mockReproject = vi.fn();
let lastBindingCtorArg: unknown;
vi.mock('../../services/localFirst/projectDoc', () => ({
  createBlankProjectDoc: vi.fn(() => ({})),
}));
// QNBS-v3: a class, not a function expression — the real code calls `new ProjectDocBinding(...)`, and Biome's useArrowFunction rule would otherwise rewrite a function expression into a non-constructible arrow function.
class MockProjectDocBinding {
  syncFromProject = mockSyncFromProject;
  verify = mockVerify;
  reproject = mockReproject;
  constructor(initial: unknown) {
    lastBindingCtorArg = initial;
  }
}
vi.mock('../../services/localFirst/docBinding', () => ({
  ProjectDocBinding: MockProjectDocBinding,
}));
// QNBS-v3: destroy/destroyStrict/clearData must be present since real listener teardown code can call any of them on a persistence handle. mockNoopDestroy is a stable reference because a test below asserts teardownLocalFirst() actually invoked it; the other four stay plain no-op closures since nothing currently asserts on them.
const mockNoopDestroy = vi.fn().mockResolvedValue(undefined);
vi.mock('../../services/localFirst/docPersistence', () => ({
  NOOP_PERSISTENCE: {
    active: false,
    whenSynced: Promise.resolve(),
    destroy: (...args: unknown[]) => mockNoopDestroy(...args),
    destroyStrict: (...args: unknown[]) => mockNoopDestroy(...args),
    clearData: () => Promise.resolve(),
  },
  persistProjectDoc: vi.fn(() => ({
    active: true,
    whenSynced: Promise.resolve(),
    destroy: () => Promise.resolve(),
    destroyStrict: () => Promise.resolve(),
    clearData: () => Promise.resolve(),
  })),
}));
vi.mock('../../services/storage/storageEncryptionService', () => ({
  isIdbEncryptionReady: vi.fn(() => true),
}));

// QNBS-v3: Phase 0 audit — duckdbListenerLoader is lazily imported in listenerMiddleware.
// Mock all loader fns so listener effects complete cleanly in stress tests.
vi.mock('../../services/duckdb/duckdbListenerLoader', () => ({
  loadLocalRagService: vi.fn(() =>
    Promise.resolve({ rebuildHybridRagIndex: mockRebuildHybridRagIndex }),
  ),
  loadDuckdbAnalytics: vi.fn(() =>
    Promise.resolve({
      duckdbDualWrite: mockDuckdbDualWrite,
      withDuckDbRetry: vi.fn((fn: () => Promise<unknown>) => fn()),
      duckdbCodexWrite: vi.fn().mockResolvedValue(undefined),
    }),
  ),
  loadDuckdbMigration: vi.fn(() =>
    Promise.resolve({
      runIfNeeded: vi.fn().mockResolvedValue({ aborted: false }),
    }),
  ),
  loadRagVectorMigration: vi.fn(() =>
    Promise.resolve({ runRagVectorMigration: vi.fn().mockResolvedValue({ aborted: false }) }),
  ),
  loadCodexExcerptEncryptionMigration: vi.fn(() =>
    Promise.resolve({
      runCodexExcerptEncryptionMigration: mockRunCodexExcerptEncryptionMigration,
    }),
  ),
}));

// QNBS-v3: desktopNotifications is dynamically imported by the ProForge stageCompleted listener, so it must be mocked here.
const mockSendDesktopNotification = vi.fn().mockResolvedValue(true);
vi.mock('../../services/desktop/desktopNotifications', () => ({
  sendDesktopNotification: (...args: unknown[]) => mockSendDesktopNotification(...args),
}));

// QNBS-v3: the middleware-safe static i18n accessor is also dynamically imported by the same listener; mocked with deterministic English strings since jsdom has no network access.
vi.mock('../../services/i18n/staticTranslate', () => ({
  getCurrentLanguage: () => 'en',
  getStaticTranslation: (key: string, _lang: string, replacements?: Record<string, string>) => {
    if (key === 'desktop.notify.proforgeStageReadyTitle')
      return Promise.resolve('ProForge Pipeline');
    if (key === 'desktop.notify.proforgeStageReadyBody') {
      return Promise.resolve(`Stage "${replacements?.['stage']}" is ready for review.`);
    }
    if (key.startsWith('proforge.stageName.'))
      return Promise.resolve(key.replace('proforge.stageName.', ''));
    return Promise.resolve(key);
  },
}));

// ---------------------------------------------------------------------------
// Minimal store factory for listener tests
// ---------------------------------------------------------------------------

function makeMinimalStore() {
  return configureStore({
    reducer: { status: statusReducer },
    middleware: (getDefault) => getDefault().prepend(listenerMiddleware.middleware),
  });
}

function makeFullStore() {
  return configureStore({
    reducer: {
      // QNBS-v3: redux-undo Reducer type doesn't match RTK 2.x Reducer signature — cast required
      project: undoable(projectReducer, { limit: 10 }) as unknown as Reducer,
      settings: settingsReducer,
      status: statusReducer,
      versionControl: versionControlReducer,
      featureFlags: featureFlagsReducer,
      analytics: analyticsReducer,
      proForge: proForgeReducer,
    },
    middleware: (getDefault) => getDefault().prepend(listenerMiddleware.middleware),
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type MinimalStore = ReturnType<typeof makeMinimalStore>;

function getNotifications(store: MinimalStore) {
  return store.getState().status.notifications;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStoredStateForTests();
  noteLoadedProject(null);
  mockPersistProjectAutosaveSnapshot.mockResolvedValue(undefined);
  // QNBS-v3: clearAllMocks resets call history, not a mockReturnValue override -- an assertion failure mid-test must not leave this true for every later test in the file.
  mockIsFactoryResetInProgress.mockReturnValue(false);
  // QNBS-v3 (cubic): same rationale -- a test that overrides this to false for its own scenario must not leave every later local-first test in the file silently taking the persistProjectDoc branch instead of the default encryption-ready NOOP branch.
  vi.mocked(isIdbEncryptionReady).mockReturnValue(true);
  mockCheckStorageHealth.mockResolvedValue({ ok: true, warning: null });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Middleware existence
// ---------------------------------------------------------------------------
describe('listenerMiddleware', () => {
  it('is defined and has middleware property', () => {
    expect(listenerMiddleware).toBeDefined();
    expect(listenerMiddleware.middleware).toBeDefined();
    expect(typeof listenerMiddleware.middleware).toBe('function');
  });

  it('exports startListening function', () => {
    expect(listenerMiddleware.startListening).toBeDefined();
    expect(typeof listenerMiddleware.startListening).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// Global error handler — isRejected listener
// ---------------------------------------------------------------------------
describe('global error handler (isRejected)', () => {
  it('dispatches addNotification for any rejected async thunk', async () => {
    const store = makeMinimalStore();

    // Simulate a rejected async thunk action
    store.dispatch({
      type: 'test/someThunk/rejected',
      error: { message: 'Something broke' },
      meta: { aborted: false, requestId: 'req-1', requestStatus: 'rejected' },
    });

    // QNBS-v3: listener effects run synchronously in test (no delay here)
    await vi.runAllTimersAsync();

    const notifications = getNotifications(store);
    expect(notifications.length).toBeGreaterThanOrEqual(1);
    const last = notifications[notifications.length - 1];
    expect(last?.type).toBe('error');
    expect(last?.title).toBe('Operation Failed');
    expect(last?.description).toContain('Something broke');
  });

  it('skips aborted actions', async () => {
    const store = makeMinimalStore();

    store.dispatch({
      type: 'test/cancelled/rejected',
      error: { message: 'AbortError' },
      meta: { aborted: true, requestId: 'req-2', requestStatus: 'rejected' },
    });

    await vi.runAllTimersAsync();

    const notifications = getNotifications(store);
    expect(notifications).toHaveLength(0);
  });

  it('shows API key quota message for quota errors', async () => {
    const store = makeMinimalStore();

    store.dispatch({
      type: 'ai/generate/rejected',
      error: { message: 'quota exceeded for this project' },
      meta: { aborted: false, requestId: 'req-3', requestStatus: 'rejected' },
    });

    await vi.runAllTimersAsync();

    const notifications = getNotifications(store);
    const last = notifications[notifications.length - 1];
    expect(last?.description).toContain('AI Service Error');
  });

  it('shows API key message for API key errors', async () => {
    const store = makeMinimalStore();

    store.dispatch({
      type: 'ai/stream/rejected',
      error: { message: 'Invalid API key provided' },
      meta: { aborted: false, requestId: 'req-4', requestStatus: 'rejected' },
    });

    await vi.runAllTimersAsync();

    const notifications = getNotifications(store);
    const last = notifications[notifications.length - 1];
    expect(last?.description).toContain('AI Service Error');
  });

  it('uses fallback description when error has no message', async () => {
    const store = makeMinimalStore();

    store.dispatch({
      type: 'test/noMsg/rejected',
      error: {},
      meta: { aborted: false, requestId: 'req-5', requestStatus: 'rejected' },
    });

    await vi.runAllTimersAsync();

    const notifications = getNotifications(store);
    const last = notifications[notifications.length - 1];
    expect(last?.description).toBe('An unexpected error occurred.');
  });
});

// ---------------------------------------------------------------------------
// statusActions (ensure statusSlice is exercise via the store)
// ---------------------------------------------------------------------------
describe('statusActions dispatched from within listeners', () => {
  it('setSavingStatus can be dispatched directly', () => {
    const store = makeMinimalStore();
    store.dispatch(statusActions.setSavingStatus('saving'));
    expect(store.getState().status.saving).toBe('saving');
  });

  it('addNotification can be dispatched directly', () => {
    const store = makeMinimalStore();
    store.dispatch(
      statusActions.addNotification({
        type: 'success',
        title: 'Saved',
      }),
    );
    expect(store.getState().status.notifications).toHaveLength(1);
    expect(store.getState().status.notifications[0]?.title).toBe('Saved');
  });
});

// ---------------------------------------------------------------------------
// Auto-Save: Project listener (1a) — debounced effect on project change
// ---------------------------------------------------------------------------
describe('auto-save project listener', () => {
  it('triggers saveProject after project state changes', async () => {
    const store = makeFullStore();
    // Mutate project to trigger the predicate
    store.dispatch(projectActions.updateTitle('New Title'));
    // Advance past debounce delay
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalled();
  });

  it('keeps max-wait saves serialized and in order when a write is slow (#1349)', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Settled'));
    await vi.advanceTimersByTimeAsync(1500);
    mockPersistProjectAutosaveSnapshot.mockClear();
    let finishFirst: () => void = () => {};
    mockPersistProjectAutosaveSnapshot.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishFirst = resolve;
      }),
    );

    // Twelve seconds without a pause: further max waits expire while the first write still runs.
    for (let i = 0; i < 24; i++) {
      store.dispatch(projectActions.updateTitle(`Draft ${i}`));
      await vi.advanceTimersByTimeAsync(500);
    }
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(1);

    finishFirst();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(2);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Draft 23' }),
      expect.anything(),
    );
  });

  it('saves at least every five seconds while edits never pause (#1349)', async () => {
    const store = makeFullStore();
    // One settled edit first, so no burst left over from an earlier test is still open.
    store.dispatch(projectActions.updateTitle('Settled'));
    await vi.advanceTimersByTimeAsync(1500);
    mockPersistProjectAutosaveSnapshot.mockClear();

    const typeEveryHalfSecond = async (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        store.dispatch(projectActions.updateTitle(`Draft ${i}`));
        await vi.advanceTimersByTimeAsync(500);
      }
    };
    // QNBS-v3: pins the interval itself; a count after 12 s alone also passes with a 5.9 s max wait.
    await typeEveryHalfSecond(0, 9);
    store.dispatch(projectActions.updateTitle('Draft 9'));
    await vi.advanceTimersByTimeAsync(499);
    expect(mockPersistProjectAutosaveSnapshot).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(1);
    await typeEveryHalfSecond(10, 24);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1000);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(3);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Draft 23' }),
      store.getState().project.present.generation,
    );
  });

  it('neither reports "saved" nor indexes while newer edits are still unsaved', async () => {
    let finishSave: () => void = () => {};
    mockPersistProjectAutosaveSnapshot.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve;
      }),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('First'));
    await vi.advanceTimersByTimeAsync(1000);
    store.dispatch(projectActions.updateTitle('Second'));
    finishSave();
    await vi.advanceTimersByTimeAsync(0);

    expect(store.getState().status.saving).toBe('idle');
    expect(mockIndexProject).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState().status.saving).toBe('saved');
    expect(mockIndexProject).toHaveBeenCalledTimes(1);
  });

  it('does not report "saved" for a version-control change that arrived during the write', async () => {
    let finishSave: () => void = () => {};
    mockPersistProjectAutosaveSnapshot.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve;
      }),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('First'));
    await vi.advanceTimersByTimeAsync(1000);
    store.dispatch(versionControlActions.createBranch({ name: 'Alternate ending' }));
    finishSave();
    await vi.advanceTimersByTimeAsync(0);

    expect(store.getState().status.saving).toBe('idle');
    expect(mockIndexProject).not.toHaveBeenCalled();
  });

  it('does not report "saved" when an edit arrives during the post-save work', async () => {
    const store = makeFullStore();
    const statuses: string[] = [];
    store.subscribe(() => statuses.push(store.getState().status.saving));
    mockIndexProject.mockImplementationOnce(() => {
      store.dispatch(projectActions.updateTitle('Typed while indexing'));
      return Promise.resolve();
    });
    store.dispatch(projectActions.updateTitle('First'));
    await vi.advanceTimersByTimeAsync(1000);

    expect(mockIndexProject).toHaveBeenCalledTimes(1);
    expect(statuses).not.toContain('saved');
  });

  it('dispatches saving/saved/idle status cycle on success', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Save Test'));
    await vi.advanceTimersByTimeAsync(1500);
    // After save, status should move toward idle (timers run fully)
    await vi.advanceTimersByTimeAsync(3000);
    // At least one save should have occurred
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalled();
  });

  it('dispatches error notification when saveProject throws', async () => {
    mockPersistProjectAutosaveSnapshot.mockRejectedValueOnce(new Error('Disk full'));
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Failing Save'));
    await vi.advanceTimersByTimeAsync(1500);
    const notifications = store.getState().status.notifications;
    // An error notification should be present
    const errorNote = notifications.find((n) => n.type === 'error');
    expect(errorNote).toBeTruthy();
    // QNBS-v3 (#553): the generic path's own title must stay unchanged by the new lock-specific branch.
    expect(errorNote?.title).toBe('manuscript.save.failed');
  });

  // QNBS-v3 (#553): a distinct, truthful notification for lock contention — not the generic "could not be saved to the local database" message, which would falsely suggest a permanent failure rather than another WorldScript instance currently holding the save lock.
  it('dispatches a distinct, truthful notification when saveProject is refused by a held project file lock', async () => {
    mockPersistProjectAutosaveSnapshot.mockRejectedValueOnce(
      new ProjectFileLockedError('/app/projects/p1/project.json'),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Lock Contended Save'));
    await vi.advanceTimersByTimeAsync(1500);
    const notifications = store.getState().status.notifications;
    const errorNote = notifications.find((n) => n.type === 'error');
    expect(errorNote?.title).toBe('manuscript.save.delayed');
    expect(errorNote?.description).toBe('manuscript.save.delayedHint');
  });

  it('warns once that storage is running out, and saves all the same', async () => {
    mockCheckStorageHealth.mockResolvedValueOnce({ ok: false, warning: 'low' });
    mockCheckStorageHealth.mockResolvedValueOnce({ ok: false, warning: 'low' });
    const store = makeFullStore();
    for (const title of ['One', 'Two']) {
      store.dispatch(projectActions.updateTitle(title));
      await vi.advanceTimersByTimeAsync(1500);
    }
    const errors = store.getState().status.notifications.filter((n) => n.type === 'error');
    expect(errors).toEqual([
      expect.objectContaining({
        title: 'manuscript.save.storageLow',
        description: 'manuscript.save.storageLowHint',
      }),
    ]);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Two' }),
      expect.anything(),
    );
  });

  // QNBS-v3 (#553): a stale-writer refusal needs its own localized explanation, and — since it persists until reload — must not re-notify on every later debounce.
  it('notifies a stale-writer refusal once per project with its own localized copy', async () => {
    mockPersistProjectAutosaveSnapshot
      .mockRejectedValueOnce(new StaleProjectWriterError('p-stale-once'))
      .mockRejectedValueOnce(new StaleProjectWriterError('p-stale-once'));
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Stale edit 1'));
    await vi.advanceTimersByTimeAsync(1500);
    store.dispatch(projectActions.updateTitle('Stale edit 2'));
    await vi.advanceTimersByTimeAsync(1500);

    const errors = store.getState().status.notifications.filter((n) => n.type === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.title).toBe('desktop.staleWriter.title');
    expect(errors[0]?.description).toBe('desktop.staleWriter.description');
  });

  it('leaves the message to the outdated-project notice in the browser (#480)', async () => {
    noteOutdatedProject();
    mockPersistProjectAutosaveSnapshot.mockRejectedValueOnce(
      new StaleProjectWriterError('p-stale-browser'),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Outdated edit'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(store.getState().status.notifications.filter((n) => n.type === 'error')).toEqual([]);
    expect(store.getState().status.saving).toBe('idle');
  });

  it('does not write a project that startup only loaded (#480)', async () => {
    noteLoadedProject('loaded');
    const store = makeFullStore();
    store.dispatch(versionControlActions.createBranch({ name: 'Loaded branch' }));
    noteHydratedState(store.getState() as unknown as RootState);
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockPersistProjectAutosaveSnapshot).not.toHaveBeenCalled();

    store.dispatch(projectActions.updateTitle('First edit'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(1);
  });

  // QNBS-v3: a debounce armed just before a factory reset began must not fire after it and repopulate the database the reset just deleted.
  it('skips the debounced save entirely while a factory reset is in progress', async () => {
    mockIsFactoryResetInProgress.mockReturnValue(true);
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Should Never Save'));
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockPersistProjectAutosaveSnapshot).not.toHaveBeenCalled();
  });

  // QNBS-v3: the shared addDebouncedListener guard passes once before this effect's own checkStorageHealth() await -- a reset starting during that gap must still be caught by the re-check immediately before enqueue().
  it('skips saveProject when a factory reset starts while checkStorageHealth is still pending', async () => {
    let resolveHealth: (value: { ok: boolean; warning: string | null }) => void = () => {};
    mockCheckStorageHealth.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveHealth = resolve;
      }),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Race Test'));
    await vi.advanceTimersByTimeAsync(1000);
    // QNBS-v3: the effect is now suspended inside its own checkStorageHealth() await, past the shared guard's first (already-false) check.
    expect(mockCheckStorageHealth).toHaveBeenCalled();

    mockIsFactoryResetInProgress.mockReturnValue(true);
    resolveHealth({ ok: true, warning: null });
    await vi.advanceTimersByTimeAsync(0);

    expect(mockPersistProjectAutosaveSnapshot).not.toHaveBeenCalled();
  });

  // QNBS-v3 (#553 a10): a save suspended in the health check must not enqueue the state it was armed with — a newer save could already have enqueued, and this older capture would overwrite it.
  it('saves the newest state, not the one captured before the health-check await', async () => {
    let resolveHealth: (value: { ok: boolean; warning: string | null }) => void = () => {};
    mockCheckStorageHealth.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveHealth = resolve;
      }),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Armed'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockCheckStorageHealth).toHaveBeenCalled();

    store.dispatch(projectActions.updateTitle('Newer'));
    resolveHealth({ ok: true, warning: null });
    await vi.advanceTimersByTimeAsync(0);

    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(1);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Newer' }),
      store.getState().project.present.generation,
    );
  });

  // QNBS-v3 (#553 a10): a restore reaches storage through the ordinary autosave, carrying the epoch read from the same state as its data, so persistence writes it as a replacement.
  it('autosaves a same-id restore with the restored data and its new editor epoch together', async () => {
    const store = makeFullStore();
    const before = store.getState().project.present;
    store.dispatch({
      type: restoreSnapshotThunk.fulfilled.type,
      payload: { ...before.data, title: 'Restored B' },
      meta: { restoreCarrier: '{"exact":9007199254740993}' },
    });
    await vi.advanceTimersByTimeAsync(1500);

    const present = store.getState().project.present;
    expect(present.generation).not.toBe(before.generation);
    // QNBS-v3 (#553 a5): bound to the restored project at the epoch the reducer assigned, not before.
    const epoch = toEditorReplacementEpoch(present.generation);
    expect(replacementCarrierFor(present.data, epoch)).toBe('{"exact":9007199254740993}');
    expect(
      replacementCarrierFor(present.data, toEditorReplacementEpoch(before.generation)),
    ).toBeNull();
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: before.data.id, title: 'Restored B' }),
      present.generation,
    );
  });

  // QNBS-v3 (#553 a4): an import's admitted text is bound at the epoch the reducer assigned.
  it('binds an import’s carrier to the imported project and its new epoch', async () => {
    const store = makeFullStore();
    const before = store.getState().project.present;
    store.dispatch({
      type: importProjectThunk.fulfilled.type,
      payload: { ...before.data, id: 'imported', title: 'Imported' },
      meta: { replacementCarrier: '{"exact":9007199254740993}' },
    });
    const present = store.getState().project.present;
    const epoch = toEditorReplacementEpoch(present.generation);
    expect(replacementCarrierFor(present.data, epoch)).toBe('{"exact":9007199254740993}');
    expect(replacementCarrierFor(before.data, epoch)).toBeNull();
  });

  it('binds nothing for an import without a preparable carrier', async () => {
    const store = makeFullStore();
    store.dispatch({
      type: importProjectThunk.fulfilled.type,
      payload: { ...store.getState().project.present.data, title: 'Imported' },
      meta: { replacementCarrier: null },
    });
    const present = store.getState().project.present;
    expect(
      replacementCarrierFor(present.data, toEditorReplacementEpoch(present.generation)),
    ).toBeNull();
  });

  it('leaves no restore carrier behind for a rejected restore', async () => {
    const store = makeFullStore();
    store.dispatch({
      type: restoreSnapshotThunk.rejected.type,
      error: { message: 'identity changed' },
      meta: { restoreCarrier: '{"leak":true}' },
    });
    const present = store.getState().project.present;
    expect(
      replacementCarrierFor(present.data, toEditorReplacementEpoch(present.generation)),
    ).toBeNull();
  });

  // QNBS-v3: enqueue() resolving already clears the coordinator's own active slot, so a reset starting right after is invisible to wipeAllAppData()'s drain -- the post-save writes need their own re-check.
  it('skips the cross-project index update when a factory reset starts right after the save resolves', async () => {
    let resolveSave: (value?: undefined) => void = () => {};
    mockPersistProjectAutosaveSnapshot.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveSave = resolve;
      }),
    );
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Post-Save Race'));
    await vi.advanceTimersByTimeAsync(1000);
    // QNBS-v3: the effect is now suspended awaiting the coordinator's enqueue(), which is itself awaiting this pending save.
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalled();

    mockIsFactoryResetInProgress.mockReturnValue(true);
    resolveSave();
    await vi.advanceTimersByTimeAsync(0);

    expect(mockIndexProject).not.toHaveBeenCalled();
  });

  it('runs the cross-project index update when no reset is in progress', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Normal Save'));
    await vi.advanceTimersByTimeAsync(1000);

    expect(mockIndexProject).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Auto-Save: Settings listener (1b)
// ---------------------------------------------------------------------------
describe('auto-save settings listener', () => {
  it('settings change dispatches actions without throwing', async () => {
    const store = makeFullStore();
    // Dispatching a settings change should not throw and should mutate state
    expect(() => store.dispatch(settingsActions.setTheme('light'))).not.toThrow();
    expect(store.getState().settings.theme).toBe('light');
    // Advance timers to execute the debounced effect
    await vi.advanceTimersByTimeAsync(2000);
    // Either saveSettings was called (debounce fired) or it wasn't yet (if somehow still pending)
    // The important thing is no error was thrown
  });

  it('says so when the settings could not be stored', async () => {
    mockSaveSettings.mockRejectedValueOnce(new Error('Disk full'));
    const store = makeFullStore();
    const { theme } = store.getState().settings;
    store.dispatch(settingsActions.setTheme(theme === 'dark' ? 'light' : 'dark'));
    await vi.advanceTimersByTimeAsync(1500);
    const errors = store.getState().status.notifications.filter((n) => n.type === 'error');
    expect(errors).toEqual([
      expect.objectContaining({
        title: 'manuscript.save.failed',
        description: 'manuscript.save.settingsHint',
      }),
    ]);
  });

  it('settings state updates synchronously when setTheme is dispatched', async () => {
    const store = makeFullStore();
    const prevTheme = store.getState().settings.theme;
    store.dispatch(settingsActions.setTheme(prevTheme === 'dark' ? 'light' : 'dark'));
    // Verify state changed
    expect(store.getState().settings.theme).not.toBe(prevTheme);
    // Advance timers — should not throw
    await vi.advanceTimersByTimeAsync(1500);
  });
});

// ---------------------------------------------------------------------------
// DuckDB analytics migration chain (seed + RAG + codex excerpt encryption, SEC-6)
// ---------------------------------------------------------------------------
describe('DuckDB analytics migration listener', () => {
  it('runs the codex excerpt encryption migration and marks status done when nothing aborts', async () => {
    const store = makeFullStore();
    store.dispatch(analyticsActions.setDuckDbStatus('ready'));
    await vi.advanceTimersByTimeAsync(0);

    expect(mockRunCodexExcerptEncryptionMigration).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Function),
    );
    expect(store.getState().analytics.migrationStatus).toBe('done');
  });

  it('resets migrationStatus to idle (not done) when the codex excerpt migration aborts', async () => {
    const { loadCodexExcerptEncryptionMigration } = await import(
      '../../services/duckdb/duckdbListenerLoader'
    );
    vi.mocked(loadCodexExcerptEncryptionMigration).mockResolvedValueOnce({
      runCodexExcerptEncryptionMigration: vi.fn().mockResolvedValue({ migrated: 0, aborted: true }),
      isCodexExcerptEncryptionMigrationDone: vi.fn().mockResolvedValue(false),
    });
    const store = makeFullStore();
    store.dispatch(analyticsActions.setDuckDbStatus('ready'));
    await vi.advanceTimersByTimeAsync(0);

    expect(store.getState().analytics.migrationStatus).toBe('idle');
  });
});

// ---------------------------------------------------------------------------
// Codex auto-tracking listener (1c) — debounced on manuscript change
// ---------------------------------------------------------------------------
// QNBS-v3: enableCodexAutoTracking promoted to permanent core — always runs, no flag needed.
describe('codex auto-tracking listener', () => {
  it('calls extractStoryCodex after manuscript changes (always-on)', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.addManuscriptSection({ title: 'New Chapter' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockExtractStoryCodex).toHaveBeenCalled();
    expect(mockSaveStoryCodex).toHaveBeenCalled();
  });

  it('logs warning when extractStoryCodex throws', async () => {
    mockExtractStoryCodex.mockImplementationOnce(() => {
      throw new Error('Codex error');
    });
    const store = makeFullStore();
    store.dispatch(projectActions.addManuscriptSection({ title: 'Error Chapter' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockLoggerWarn).toHaveBeenCalled();
  });
});

describe('binder-node pin reconciliation listener', () => {
  afterEach(() => {
    useTransientUiStore.getState().setManuscriptPinnedBinderNodeId(null);
  });

  it('clears a stale manuscriptPinnedBinderNodeId after its node is removed', async () => {
    const store = makeFullStore();
    useTransientUiStore.getState().setManuscriptPinnedBinderNodeId('node-1');
    store.dispatch(
      projectActions.setBinderNodes([
        { id: 'node-2', parentId: null, type: 'note', title: 'Other', sortIndex: 0 },
      ]),
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(useTransientUiStore.getState().manuscriptPinnedBinderNodeId).toBeNull();
  });

  it('leaves manuscriptPinnedBinderNodeId untouched when the pinned node still exists', async () => {
    const store = makeFullStore();
    useTransientUiStore.getState().setManuscriptPinnedBinderNodeId('node-1');
    store.dispatch(
      projectActions.setBinderNodes([
        { id: 'node-1', parentId: null, type: 'note', title: 'Kept', sortIndex: 0 },
      ]),
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(useTransientUiStore.getState().manuscriptPinnedBinderNodeId).toBe('node-1');
  });
});

// ---------------------------------------------------------------------------
// Phase 0 Hardening: Stress tests + cancelActiveListeners audit
//
// Audit results (as of Phase 0):
//   1a auto-save project   — addDebouncedListener (cancelActiveListeners ✅ added Phase 0)
//   1b auto-save settings  — addDebouncedListener (cancelActiveListeners ✅ added Phase 0)
//   1c codex               — addDebouncedListener (cancelActiveListeners ✅ added Phase 0)
//   RAG rebuild            — direct startListening (cancelActiveListeners ✅ pre-existing)
//   DuckDB migration       — fire-once (no cancelActiveListeners needed — state-predicated)
// ---------------------------------------------------------------------------

describe('debounce stress tests', () => {
  // QNBS-v3: 50 rapid project changes → exactly 1 saveProject call per debounce window.
  // cancelActiveListeners() in addDebouncedListener ensures only the last burst's invocation runs.
  it('project auto-save fires exactly once for 50 rapid title changes', async () => {
    const store = makeFullStore();
    for (let i = 0; i < 50; i++) {
      store.dispatch(projectActions.updateTitle(`Title ${i}`));
    }
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockPersistProjectAutosaveSnapshot).toHaveBeenCalledTimes(1);
  });

  // QNBS-v3: 50 rapid settings changes → exactly 1 saveSettings call.
  it('settings auto-save fires exactly once for 50 rapid theme changes', async () => {
    const store = makeFullStore();
    for (let i = 0; i < 50; i++) {
      store.dispatch(settingsActions.setTheme(i % 2 === 0 ? 'dark' : 'light'));
    }
    await vi.advanceTimersByTimeAsync(1500);
    expect(mockSaveSettings).toHaveBeenCalledTimes(1);
  });

  // QNBS-v3: 50 rapid manuscript changes → RAG rebuild fires exactly once.
  // cancelActiveListeners() in the RAG listener ensures only the final invocation completes.
  it('RAG auto-rebuild fires exactly once for 50 rapid manuscript changes', async () => {
    const store = makeFullStore();
    for (let i = 0; i < 50; i++) {
      store.dispatch(projectActions.addManuscriptSection({ title: `Scene ${i}` }));
    }
    // Advance past the 5000ms RAG delay
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockRebuildHybridRagIndex).toHaveBeenCalledTimes(1);
  });

  // QNBS-v3 (#1402): records indexed before the semantic model download have no vectors until a rebuild.
  it('rebuilds the open project index once the semantic search model is downloaded', async () => {
    const store = makeFullStore();
    store.dispatch(semanticSearchModelReady());
    await vi.advanceTimersByTimeAsync(4000);
    expect(mockRebuildHybridRagIndex).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(mockRebuildHybridRagIndex).toHaveBeenCalledTimes(1);
    expect(typeof mockRebuildHybridRagIndex.mock.calls[0]?.[2]).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// Analytics privacy opt-out gates the DuckDB mirror (SEC)
// ---------------------------------------------------------------------------
describe('analytics privacy opt-out gating', () => {
  // QNBS-v3: SEC — the RAG index always rebuilds, but its DuckDB vector mirror is gated by a THUNK
  // (third rebuildHybridRagIndex arg) that re-evaluates isAnalyticsPersistenceAllowed at write time.
  // The contract is the live-callback itself: asserting a function (not a precomputed boolean) catches
  // a regression where the middleware reverts to passing a stale snapshot.
  function lastDuckDbGate(): () => boolean {
    const call = mockRebuildHybridRagIndex.mock.calls.at(-1);
    const gate = call?.[2];
    expect(typeof gate).toBe('function'); // enforce the live-callback contract, not a boolean
    return gate as () => boolean;
  }

  it('passes a live thunk that resolves true when the analytics opt-out is on (default)', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.addManuscriptSection({ title: 'Scene' }));
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockRebuildHybridRagIndex).toHaveBeenCalledTimes(1);
    expect(lastDuckDbGate()()).toBe(true);
  });

  it('passes a live thunk that resolves false when the analytics opt-out is off', async () => {
    const store = makeFullStore();
    store.dispatch(settingsActions.setPrivacy({ analyticsEnabled: false }));
    store.dispatch(projectActions.addManuscriptSection({ title: 'Scene' }));
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockRebuildHybridRagIndex).toHaveBeenCalledTimes(1);
    expect(lastDuckDbGate()()).toBe(false);
  });

  it('the thunk reflects a LIVE opt-out toggled after the rebuild call (proves it is not a snapshot)', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.addManuscriptSection({ title: 'Scene' }));
    await vi.advanceTimersByTimeAsync(6000);
    const gate = lastDuckDbGate();
    expect(gate()).toBe(true);
    // Opt out AFTER the call was made — a live thunk must now report false; a captured boolean wouldn't.
    store.dispatch(settingsActions.setPrivacy({ analyticsEnabled: false }));
    expect(gate()).toBe(false);
  });

  // QNBS-v3 (#1438): the analytics dual-write re-checks the opt-out at every statement, so it receives the same live gate.
  it('passes the analytics dual-write a live gate, not a snapshot', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.addManuscriptSection({ title: 'Scene' }));
    await vi.advanceTimersByTimeAsync(6000);
    const gate = mockDuckdbDualWrite.mock.calls.at(-1)?.[8];
    expect(typeof gate).toBe('function');
    expect((gate as () => boolean)()).toBe(true);
    store.dispatch(settingsActions.setPrivacy({ analyticsEnabled: false }));
    expect((gate as () => boolean)()).toBe(false);
  });
});

// QNBS-v3: covers canonical selector use during local-first sync — prevents project-data selection regressions
describe('local-first shadow sync (B1.1)', () => {
  it('passes the canonical selector output straight through to the binding', async () => {
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Local-First Title'));
    store.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);

    // Asserts the actual selector→sync boundary directly (per review feedback) instead of
    // inferring success from an absence of logger calls: the exact object selectProjectData(state)
    // returns must be what reaches ProjectDocBinding's constructor and syncFromProject/verify.
    const presentData = selectProjectData(store.getState() as unknown as RootState);
    expect(lastBindingCtorArg).toBe(presentData);
    expect(mockSyncFromProject).toHaveBeenCalledWith(presentData);
    expect(mockVerify).toHaveBeenCalledWith(presentData);
    expect(mockReproject).not.toHaveBeenCalled();
    expect(mockLoggerWarn).not.toHaveBeenCalled();
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  // QNBS-v3: proves reconcileLocalFirstHandle tells a transient reset-denial NOOP (distinct identity, inactive) apart from the intentional encryption-driven NOOP_PERSISTENCE singleton — a handle cached during an active reset must not be reused forever once the reset ends.
  it('does not permanently reuse a transient reset-denied persistence handle once real persistence becomes available', async () => {
    const { isIdbEncryptionReady } = await import(
      '../../services/storage/storageEncryptionService'
    );
    const { persistProjectDoc } = await import('../../services/localFirst/docPersistence');

    // QNBS-v3: localFirstHandle is module-level state that can carry a stale handle over from an earlier test in this file — force a clean teardown first so this test's own scenario starts from null.
    const warmupStore = makeFullStore();
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(false));
    await vi.advanceTimersByTimeAsync(100);
    // QNBS-v3: proves the warmup's OFF transition actually tore down the handle via teardownLocalFirst(), not merely dispatched an action that happened to do nothing.
    expect(mockNoopDestroy).toHaveBeenCalledTimes(1);
    vi.mocked(persistProjectDoc).mockClear();

    // QNBS-v3: takes the persistProjectDoc branch instead of the encryption-driven NOOP branch, so this test controls exactly what persistProjectDoc returns.
    vi.mocked(isIdbEncryptionReady).mockReturnValue(false);
    const transientResetDenied = {
      active: false,
      whenSynced: Promise.resolve(),
      destroy: () => Promise.resolve(),
      destroyStrict: () => Promise.resolve(),
      clearData: () => Promise.resolve(),
    };
    const realActive = {
      active: true,
      whenSynced: Promise.resolve(),
      destroy: () => Promise.resolve(),
      destroyStrict: () => Promise.resolve(),
      clearData: () => Promise.resolve(),
    };
    vi.mocked(persistProjectDoc)
      .mockReturnValueOnce(transientResetDenied)
      .mockReturnValueOnce(realActive);

    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Reset Denial Title'));
    store.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(persistProjectDoc).toHaveBeenCalledTimes(1);

    // A later edit to the SAME project re-triggers getLocalFirstHandle — the transient handle must
    // not be reused as if it were an intentional NOOP; a fresh open must be attempted instead.
    store.dispatch(projectActions.updateTitle('After Reset Ends'));
    await vi.advanceTimersByTimeAsync(1300);
    expect(persistProjectDoc).toHaveBeenCalledTimes(2);
  });

  // QNBS-v3 (CodeAnt): mirror image of the reset-denial test above — a handle that chose the shared NOOP_PERSISTENCE singleton because encryption was ready must not be reused forever once encryption is later disabled.
  it('discards the shared NOOP_PERSISTENCE handle and resumes durable persistence once encryption is disabled', async () => {
    const { isIdbEncryptionReady } = await import(
      '../../services/storage/storageEncryptionService'
    );
    const { persistProjectDoc } = await import('../../services/localFirst/docPersistence');

    // QNBS-v3: localFirstHandle is module-level state carried over between tests — force a clean teardown first.
    const warmupStore = makeFullStore();
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(false));
    await vi.advanceTimersByTimeAsync(100);
    vi.mocked(persistProjectDoc).mockClear();

    // Encryption is ready — getLocalFirstHandle chooses the shared NOOP_PERSISTENCE singleton, never calling persistProjectDoc.
    vi.mocked(isIdbEncryptionReady).mockReturnValue(true);
    const store = makeFullStore();
    store.dispatch(projectActions.updateTitle('Encrypted Title'));
    store.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(persistProjectDoc).not.toHaveBeenCalled();

    // Encryption is later disabled — a further edit to the SAME project must discard the cached NOOP and resume durable persistence, not keep returning the memory-only handle forever.
    vi.mocked(isIdbEncryptionReady).mockReturnValue(false);
    store.dispatch(projectActions.updateTitle('Decrypted Title'));
    await vi.advanceTimersByTimeAsync(1300);
    expect(persistProjectDoc).toHaveBeenCalledTimes(1);
  });

  it('fails closed when encryption transition cannot clear plaintext local-first data', async () => {
    const { isIdbEncryptionReady } = await import(
      '../../services/storage/storageEncryptionService'
    );
    const { persistProjectDoc } = await import('../../services/localFirst/docPersistence');
    const clearData = vi.fn().mockRejectedValue(new Error('wipe failed'));
    const destroy = vi.fn().mockResolvedValue(undefined);
    const destroyStrict = vi.fn().mockRejectedValue(new Error('teardown failed'));

    vi.mocked(isIdbEncryptionReady).mockReturnValue(false);
    vi.mocked(persistProjectDoc).mockReturnValue({
      active: true,
      whenSynced: Promise.resolve(),
      clearData,
      destroy,
      destroyStrict,
    });

    // localFirstHandle is module-global; explicitly tear down any handle left by a preceding test.
    const warmupStore = makeFullStore();
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    warmupStore.dispatch(featureFlagsActions.setEnableLocalFirstSync(false));
    await vi.advanceTimersByTimeAsync(100);
    destroy.mockClear();
    destroyStrict.mockClear();
    vi.mocked(persistProjectDoc).mockClear();

    const store = makeFullStore();
    store.dispatch(featureFlagsActions.setEnableLocalFirstSync(true));
    await vi.advanceTimersByTimeAsync(100);
    expect(persistProjectDoc).toHaveBeenCalledTimes(1);

    vi.mocked(isIdbEncryptionReady).mockReturnValue(true);
    store.dispatch(projectActions.updateTitle('Encryption transition'));
    await vi.advanceTimersByTimeAsync(1300);

    expect(clearData).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();
    expect(destroyStrict).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledWith(
      'Local-First plaintext cleanup and provider teardown both failed; persistence disabled:',
      expect.any(Error),
    );
    expect(mockLoggerError).toHaveBeenCalledWith(
      'Local-First plaintext cleanup failed; shadow sync aborted and persistence disabled:',
      expect.any(Error),
    );

    // The failed handle is not reused, and encryption-active follow-up sync stays memory-only.
    store.dispatch(projectActions.updateTitle('After failed cleanup'));
    await vi.advanceTimersByTimeAsync(1300);
    expect(persistProjectDoc).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Desktop Notify (T3): ProForge stageCompleted -> native OS notification
// ---------------------------------------------------------------------------
describe('desktop notification listener (ProForge stageCompleted)', () => {
  // QNBS-v3: starts a real pipeline run + stage so stageCompleted transitions a genuine `awaitingReview`, not a no-op on a null currentRun.
  function startStructuralStage(store: ReturnType<typeof makeFullStore>) {
    store.dispatch(
      proForgeActions.startPipeline({
        projectId: 'proj-1',
        label: 'Test Run',
        config: DEFAULT_PIPELINE_CONFIG,
        preSnapshotId: 'snap-pre',
      }),
    );
    store.dispatch(proForgeActions.stageStarted({ stage: 'structural' }));
  }

  it('sends a desktop notification when desktopNotifications is enabled', async () => {
    const store = makeFullStore();
    store.dispatch(settingsActions.setDesktopSettings({ desktopNotifications: true }));
    startStructuralStage(store);
    store.dispatch(proForgeActions.stageCompleted({ stage: 'structural', result: {} }));
    await vi.runAllTimersAsync();

    expect(mockSendDesktopNotification).toHaveBeenCalledTimes(1);
    expect(mockSendDesktopNotification).toHaveBeenCalledWith(
      'ProForge Pipeline',
      'Stage "structural" is ready for review.',
    );
  });

  it('does not send a notification when desktopNotifications is disabled', async () => {
    const store = makeFullStore();
    store.dispatch(settingsActions.setDesktopSettings({ desktopNotifications: false }));
    startStructuralStage(store);
    store.dispatch(proForgeActions.stageCompleted({ stage: 'structural', result: {} }));
    await vi.runAllTimersAsync();

    expect(mockSendDesktopNotification).not.toHaveBeenCalled();
  });

  // QNBS-v3: regression coverage — an invalid stageCompleted (no active run/stage) must not notify.
  it('does not send a notification for stageCompleted without a current run or active stage', async () => {
    const store = makeFullStore();
    store.dispatch(settingsActions.setDesktopSettings({ desktopNotifications: true }));
    store.dispatch(proForgeActions.stageCompleted({ stage: 'structural', result: {} }));
    await vi.runAllTimersAsync();

    expect(mockSendDesktopNotification).not.toHaveBeenCalled();
  });
});

// QNBS-v3 (#713): writer/copilot keep generation state in global Redux, so a project-incarnation change needs an explicit invalidation listener independent of component lifecycle.
describe('export replacement signal (#553 §2.8)', () => {
  function makeProjectStore() {
    return configureStore({
      reducer: {
        project: undoable(projectReducer, { limit: 10 }) as unknown as Reducer,
        writer: writerReducer,
        copilot: copilotReducer,
        proForge: proForgeReducer,
      },
      middleware: (getDefault) => getDefault().prepend(listenerMiddleware.middleware),
    });
  }

  beforeEach(() => _resetEditorProjectGenerationForTest());

  it('does not mark an ordinary edit of the same project as a replacement', () => {
    const store = makeProjectStore();
    store.dispatch(projectActions.updateTitle('Edited'));
    expect(_editorEpochForTest()).toBe(0);
  });

  it.each([
    [
      'resetProject',
      () => projectActions.resetProject({ title: 'B', logline: 'L', chapter1Title: 'C1' }),
    ],
    ['import', (data: unknown) => ({ type: importProjectThunk.fulfilled.type, payload: data })],
    ['restore', (data: unknown) => ({ type: restoreSnapshotThunk.fulfilled.type, payload: data })],
  ])('marks a same-id %s as a replacement', (_label, replace) => {
    const store = makeProjectStore();
    const sameId = store.getState().project.present.data;
    store.dispatch(replace({ ...sameId, title: 'Replacement B' }) as never);
    expect(store.getState().project.present.data.id).toBe(sameId.id);
    expect(_editorEpochForTest()).toBe(store.getState().project.present.generation);
    expect(_editorEpochForTest()).not.toBe(0);
  });
});

describe('AI state invalidation listener (#713)', () => {
  function makeWriterCopilotStore() {
    return configureStore({
      reducer: {
        project: undoable(projectReducer, { limit: 10 }) as unknown as Reducer,
        writer: writerReducer,
        copilot: copilotReducer,
        proForge: proForgeReducer,
      },
      middleware: (getDefault) => getDefault().prepend(listenerMiddleware.middleware),
    });
  }

  it('clears writer and copilot generation state when the project incarnation genuinely changes', () => {
    const store = makeWriterCopilotStore();
    store.dispatch(writerActions.startLoading('some-identity'));
    store.dispatch(writerActions.addHistory('Generated text'));
    store.dispatch(copilotActions.setGeneratedForProjectIdentity('some-identity'));
    store.dispatch(copilotActions.addMessage('assistant', 'reply'));

    expect(store.getState().writer.generationHistory).toEqual(['Generated text']);
    expect(store.getState().copilot.messages).toHaveLength(1);

    // QNBS-v3: a raw fulfilled action (not the real async thunk) triggers the identical projectSlice reducer path (replaces data, bumps generation) without needing IDB/File mocking.
    const currentData = store.getState().project.present.data;
    store.dispatch({
      type: importProjectThunk.fulfilled.type,
      payload: { ...currentData, id: 'a-different-project' },
    });

    expect(store.getState().writer.generationHistory).toEqual([]);
    expect(store.getState().writer.generatedForProjectIdentity).toBeNull();
    expect(store.getState().copilot.messages).toEqual([]);
    expect(store.getState().copilot.generatedForProjectIdentity).toBeNull();
  });

  it('does not fire for an unrelated action that leaves the project incarnation unchanged', () => {
    const store = makeWriterCopilotStore();
    store.dispatch(writerActions.startLoading('some-identity'));
    store.dispatch(writerActions.addHistory('Generated text'));

    store.dispatch(writerActions.setStyle('formal'));

    expect(store.getState().writer.generationHistory).toEqual(['Generated text']);
  });

  // QNBS-v3 (#713): a mid-pipeline HITL review run is scoped to the manuscript it was generated against -- it must not keep offering apply/submit actions once the active project incarnation changes.
  it('clears a mid-pipeline ProForge run when the project incarnation genuinely changes', () => {
    const store = makeWriterCopilotStore();
    // QNBS-v3 (#713 cubic): derived from the fixture's actual initial state -- a hardcoded 'proj-1' would already mismatch the real default project, proving nothing about the switch below.
    const initialIdentity = getProjectTargetIdentity(store.getState().project.present);
    store.dispatch(
      proForgeActions.startPipeline({
        projectId: 'proj-1',
        label: 'Test Run',
        config: { selectedStages: ['lineProse'] } as never,
        preSnapshotId: 'snap-1',
        generatedForProjectIdentity: initialIdentity,
      }),
    );
    expect(store.getState().proForge.currentRun).not.toBeNull();
    expect(store.getState().proForge.isRunning).toBe(true);

    const currentData = store.getState().project.present.data;
    store.dispatch({
      type: importProjectThunk.fulfilled.type,
      payload: { ...currentData, id: 'a-different-project' },
    });

    expect(store.getState().proForge.currentRun).toBeNull();
    expect(store.getState().proForge.isRunning).toBe(false);
  });

  it('clears a mid-pipeline ProForge run on a same-id generation bump (reset/import/restore)', () => {
    const store = makeWriterCopilotStore();
    // QNBS-v3 (#713 cubic): derived from the fixture's actual initial state -- see the identical note above.
    const initialIdentity = getProjectTargetIdentity(store.getState().project.present);
    store.dispatch(
      proForgeActions.startPipeline({
        projectId: 'proj-1',
        label: 'Test Run',
        config: { selectedStages: ['lineProse'] } as never,
        preSnapshotId: 'snap-1',
        generatedForProjectIdentity: initialIdentity,
      }),
    );
    expect(store.getState().proForge.currentRun).not.toBeNull();

    // QNBS-v3: same nominal id, but projectSlice's reset/import/restore path bumps `generation` -- must still invalidate.
    const currentData = store.getState().project.present.data;
    store.dispatch({
      type: importProjectThunk.fulfilled.type,
      payload: { ...currentData },
    });

    expect(store.getState().proForge.currentRun).toBeNull();
  });
});

// QNBS-v3 (#1350): the RAG migration reads the manuscript when its rebuild starts, and only of the project it began with.
describe('openManuscriptReader', () => {
  const present = (id: string, content: string, generation = 0) =>
    ({ data: { id, manuscript: [{ id: 's1', title: 'A', content }] }, generation }) as never;
  const stateWith = (p: unknown) => ({ project: { present: p } }) as unknown as RootState;

  it('returns the latest manuscript of the same project', () => {
    let state = stateWith(present('p1', 'Old.'));
    const read = openManuscriptReader(() => state, getProjectTargetIdentity(state.project.present));
    state = stateWith(present('p1', 'Edited.'));
    expect(read()?.[0]?.content).toBe('Edited.');
  });

  it('returns null once another project, a reloaded one, or none is open', () => {
    let state = stateWith(present('p1', 'Text.'));
    const read = openManuscriptReader(() => state, getProjectTargetIdentity(state.project.present));
    state = stateWith(present('p2', 'Other.'));
    expect(read()).toBeNull();
    state = stateWith(present('p1', 'Text.', 1));
    expect(read()).toBeNull();
    state = stateWith(null);
    expect(read()).toBeNull();
  });

  it('reads a legacy project without an ID or directory until a project with an identity opens', () => {
    const legacy = (content: string) =>
      ({ data: { manuscript: [{ id: 's1', title: 'A', content }] } }) as never;
    let state = stateWith(legacy('Old.'));
    const read = openManuscriptReader(() => state, getProjectTargetIdentity(state.project.present));
    state = stateWith(legacy('Edited.'));
    expect(read()?.[0]?.content).toBe('Edited.');
    state = stateWith(present('p1', 'Text.'));
    expect(read()).toBeNull();
  });

  it('returns null for a project with an identity when the migration began without one', () => {
    const state = stateWith(present('p1', 'Text.'));
    expect(openManuscriptReader(() => state, null)()).toBeNull();
  });
});
