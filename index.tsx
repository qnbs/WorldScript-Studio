import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import App from './App';
import { remindOfBackup } from './app/backupReminderNotice';
import { watchOtherTab } from './app/otherTab';
import { flushPersistedState } from './app/persistedStateFlush';
import { type AppDispatch, appStoreRef, type RootState, setupStore } from './app/store';
import { noteHydratedState } from './app/storedStateTracker';
import { watchUnstoredEdits } from './app/unstoredEditsLock';
import { IdbUnlockModal } from './components/settings/IdbUnlockModal';
import { trackInputModality } from './components/ui/inputModality';
import { I18nProvider } from './contexts/I18nContext';
import { versionControlActions } from './features/versionControl/versionControlSlice';
import { DEFAULT_OPENROUTER_MODEL_ID } from './services/ai/cloudModelCatalog';
import {
  hydrateStoredProject,
  loadPersistedRootState,
  loadSafeOpenRootState,
  shouldAllowInitialMetadataSeed,
} from './services/appBootstrap';
import {
  CRITICAL_STARTUP_KEY,
  CRITICAL_STARTUP_MESSAGE,
  canShowStartupError,
  renderStartupNotice,
  SLOW_START_KEY,
  SLOW_START_MESSAGE,
  startBootWatchdog,
} from './services/bootStatus';
import { initializeStorage } from './services/dbInitialization';
import { logger } from './services/logger';
import {
  renderProjectInitializationFailure,
  renderStorageInitializationFailure,
} from './services/startupRecovery';
import { enterSafeSession } from './services/startupSafeSession';
import { IdbStorageLockedError } from './services/storage/storageEncryptionService';
/* ── Self-hosted fonts (@fontsource) ── */
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/merriweather/300.css';
import '@fontsource/merriweather/400-italic.css';
import '@fontsource/merriweather/400.css';
import '@fontsource/merriweather/700.css';
/* QNBS-v3: RTL beta fonts — Inter/Merriweather lack Arabic/Hebrew glyphs; Noto provides them.
   Naskh is the traditional Arabic book face, used for the manuscript editor surface in RTL. */
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/500.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-arabic/500.css';
import '@fontsource/noto-sans-arabic/700.css';
import '@fontsource/noto-sans-hebrew/400.css';
import '@fontsource/noto-sans-hebrew/500.css';
import '@fontsource/noto-sans-hebrew/700.css';
/* QNBS-v3: CJK (ja/zh) + Greek (el) self-hosted, replacing a broken Google Fonts CDN request (`Noto+Sans+GR` doesn't exist there, so the combined request 400'd and silently dropped JP/KR too). */
import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/500.css';
import '@fontsource/noto-sans-jp/700.css';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/500.css';
import '@fontsource/noto-sans-kr/700.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/500.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/noto-sans/greek-400.css';
import '@fontsource/noto-sans/greek-500.css';
import '@fontsource/noto-sans/greek-700.css';

import './index.css';
import './register-sw';

// QNBS-v3: Disable Aurora on low-end hardware (≤4 logical CPUs) to prevent GPU/battery drain;
// prefers-reduced-data handled in CSS. Moved out of an inline <script> in index.html (ADR-0013) —
// a same-origin module keeps `script-src` minimal (no 'unsafe-inline', no hash to maintain).
// Placed as the first statement after imports so it runs before any Aurora CSS can paint.
if (navigator.hardwareConcurrency <= 4) {
  document.documentElement.classList.add('aurora-disabled');
}

// SPA redirect handler for GitHub Pages
(() => {
  const url = new URL(window.location.href);
  const redirectPath = url.searchParams.get('p');

  if (redirectPath) {
    // Entferne Query-Parameter und navigiere zur richtigen Route
    const cleanPath = decodeURIComponent(redirectPath);
    const base = import.meta.env.BASE_URL || '/';
    const targetPath = cleanPath.startsWith('/') ? cleanPath.slice(1) : cleanPath;

    window.history.replaceState(null, '', base + targetPath);
  }
})();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}
// QNBS-v3 (#1393 rule): record touch vs mouse/keyboard from the start, so lazily loaded panels opened by a tap skip the keyboard.
trackInputModality();
const root = ReactDOM.createRoot(rootElement);

// QNBS-v3: Render a last-resort recovery screen when React never mounts (#root still empty).
// Covers both synchronous module-evaluation errors AND unhandled promise rejections from the
// async bootstrap IIFE — the latter was previously uncaught, so a rejecting initializeStorage()
// or a prod-only bundle ReferenceError (e.g. zod DCE) produced a *silent* blank screen.
function renderStartupError(message: string) {
  const rootEl = document.getElementById('root');
  if (!rootEl || !canShowStartupError(rootEl)) return;
  void renderStartupNotice(rootEl, {
    message: CRITICAL_STARTUP_MESSAGE,
    messageKey: CRITICAL_STARTUP_KEY,
    detail: String(message),
  });
}

// QNBS-v3: a boot that hangs (e.g. an IndexedDB open that never settles) would otherwise leave only the static boot shell; surface it visibly and in the console.
startBootWatchdog(rootElement, () => {
  logger.error('Startup has not completed after the slow-start limit; the app never mounted.');
  void renderStartupNotice(rootElement, {
    message: SLOW_START_MESSAGE,
    messageKey: SLOW_START_KEY,
  });
});

window.addEventListener('error', (event) => {
  renderStartupError(event.message);
});

// QNBS-v3: async-bootstrap rejections fire 'unhandledrejection', NOT 'error' — without this a
// rejected initializeStorage()/loadState() or any prod bundle crash blanks the page silently.
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const message =
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : String(reason);
  renderStartupError(message);
});

// QNBS-v3: named (not an anonymous IIFE) so a locked-storage catch below can retry the full boot
// sequence after the user unlocks, without a page reload — a reload would lose the in-memory key.
async function bootApp(): Promise<void> {
  const initResult = await initializeStorage();
  if (!initResult.success) {
    logger.error('StorageBackend: initializeStorage failed:', initResult.error);
    await renderStorageInitializationFailure(root, initResult.cause);
    return;
  }

  await mountApp();
}

// QNBS-v3: split from bootApp so Safe Open can continue startup without re-initializing storage; a refused project ID means "open the shell without it", never "load it another way".
async function mountApp(safeOpenRefusedProjectId?: string): Promise<void> {
  const isSafeOpen = safeOpenRefusedProjectId !== undefined;
  try {
    // QNBS-v3: the write fence must exist before any store, autosave listener, or flush can run; Safe Open reads settings only and starts portal-first because no project holds write authority yet.
    if (isSafeOpen) enterSafeSession(safeOpenRefusedProjectId);
    const preloadedState = isSafeOpen
      ? await loadSafeOpenRootState()
      : await loadPersistedRootState();

    const isNewUser = isSafeOpen || !preloadedState;

    // --- CRITICAL HYDRATION LOGIC ---
    // The middleware saves only the 'present' state to save space/time.
    // However, redux-undo expects { past: [], present: ..., future: [] }.
    // We must manually reconstruct the undo envelope if we loaded flat data.
    // QNBS-v3 (#553 a9): a stored project (present, even if falsy) is hydrated or refused — never replaced by a blank project that could save over it.
    hydrateStoredProject(preloadedState);
    // --------------------------------

    // QNBS-v3: derive metadata seeding from the normalized persisted-project boundary, not the broader first-run flag.
    const allowInitialMetadataSeed = shouldAllowInitialMetadataSeed(preloadedState);

    const store = setupStore(preloadedState);
    appStoreRef.current = store as unknown as { getState(): RootState; dispatch: AppDispatch };

    // QNBS-v3: Seed aiModeService + OpenRouter config from persisted settings immediately after
    // store hydration. The listenerMiddleware listeners only fire on Redux state *changes* —
    // without this seed, singletons stay at defaults until the user changes a setting (G1 cold-start fix).
    const persistedAiMode = (store.getState() as RootState).settings?.aiMode ?? 'hybrid';
    const persistedOpenRouter = (store.getState() as RootState).settings?.openRouter;
    void import('./services/ai/aiModeService').then(({ setActiveAiMode, setOpenRouterConfig }) => {
      setActiveAiMode(persistedAiMode);
      setOpenRouterConfig(
        persistedOpenRouter?.enabled ?? false,
        persistedOpenRouter?.preferredModel ?? DEFAULT_OPENROUTER_MODEL_ID,
      );
    });

    // QNBS-v3: RootState cast — configureStore mit PersistedRootState ergibt sonst zu breites getState().
    const pdata = (store.getState() as RootState).project.present?.data;
    if (pdata?.persistedVersionControl?.branches?.length) {
      store.dispatch(versionControlActions.hydrateFromPersisted(pdata.persistedVersionControl));
    }

    // QNBS-v3 (#518): the page starts from stored data, so an app update may reload it until something changes.
    noteHydratedState(store.getState() as RootState);
    void remindOfBackup(appStoreRef.current);
    watchUnstoredEdits(store as unknown as Parameters<typeof watchUnstoredEdits>[0]);

    // QNBS-v3: visibilitychange-Flush reduziert Datenverlust, wenn Tabs abrupt in den Hintergrund wechseln.
    const flushOnHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      flushPersistedState(store.getState() as RootState).catch((error) => {
        logger.warn('Best-effort visibilitychange flush failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    };
    document.addEventListener('visibilitychange', flushOnHidden);

    root.render(
      <React.StrictMode>
        <Provider store={store}>
          <App isNewUser={isNewUser} allowInitialMetadataSeed={allowInitialMetadataSeed} />
        </Provider>
      </React.StrictMode>,
    );
  } catch (error) {
    if (error instanceof IdbStorageLockedError) {
      // QNBS-v3: loadState() throws when at-rest encryption is configured but not yet unlocked in
      // this tab — App never mounts in that case, so its own unlock-prompt effect never runs and
      // the user previously saw only the destructive "reset database" screen. Render a standalone
      // unlock prompt (no Redux store needed — IdbUnlockModal only needs i18n) and retry the full
      // boot in place on success, since the freshly-unlocked key lives in this same JS context.
      root.render(
        <React.StrictMode>
          <I18nProvider>
            <IdbUnlockModal onUnlocked={() => void bootApp()} />
          </I18nProvider>
        </React.StrictMode>,
      );
      return;
    }
    await renderProjectInitializationFailure(root, error, {
      onSafeOpen: (refusedProjectId) => mountApp(refusedProjectId),
    });
  }
}

void bootApp();
// QNBS-v3 (#480): once per page; bootApp can run again after unlocking.
watchOtherTab();
