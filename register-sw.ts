import { reloadForUpdate, updateWhenStored, watchTyping } from './app/updateReload';
import { logger as appLogger } from './services/logger';

// ============================================================
// WorldScript Studio — Service Worker Registration v3.0
// Features:
//   • Update detection + explicit user-triggered skipWaiting
//   • beforeinstallprompt capture  → window.worldScriptPWA
//   • appinstalled tracking
//   • Periodic background sync registration
//   • Custom events: sw-update-available, sw-installed
// ============================================================

export interface PWAInstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    worldScriptPWA: {
      deferredInstallPrompt: PWAInstallEvent | null;
      isInstalled: boolean;
      swRegistration: ServiceWorkerRegistration | null;
      /** Applies the version that is installed and waiting; null when none is. */
      pendingUpdate: (() => void) | null;
      installApp: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
      checkForUpdate: () => Promise<void>;
      clearCache: () => Promise<void>;
      getSWVersion: () => void;
    };
  }
}

// ── Global PWA state object ───────────────────────────────────
window.worldScriptPWA = {
  deferredInstallPrompt: null,
  isInstalled: false,
  swRegistration: null,
  pendingUpdate: null,

  async installApp() {
    const prompt = window.worldScriptPWA.deferredInstallPrompt;
    if (!prompt) return 'unavailable';
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.worldScriptPWA.deferredInstallPrompt = null;
    return outcome;
  },

  async checkForUpdate() {
    const reg = window.worldScriptPWA.swRegistration;
    if (reg) await reg.update();
  },

  async clearCache() {
    const controller = navigator.serviceWorker.controller;
    if (controller) controller.postMessage({ type: 'CLEAR_CACHE' });
  },

  getSWVersion() {
    const controller = navigator.serviceWorker.controller;
    if (controller) controller.postMessage({ type: 'GET_VERSION' });
  },
};

// ── Capture install prompt before browser auto-dismisses it ──
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.worldScriptPWA.deferredInstallPrompt = e as PWAInstallEvent;
  window.dispatchEvent(new CustomEvent('sw-installable', { detail: { installable: true } }));
});

window.addEventListener('appinstalled', () => {
  window.worldScriptPWA.isInstalled = true;
  window.worldScriptPWA.deferredInstallPrompt = null;
  window.dispatchEvent(new CustomEvent('sw-installed'));
  appLogger.info('[PWA] App installed successfully');
});

navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
  const { type } = event.data || {};
  if (type === 'CACHE_CLEARED') {
    window.dispatchEvent(new CustomEvent('sw-cache-cleared'));
  }
  if (type === 'SW_VERSION') {
    window.dispatchEvent(new CustomEvent('sw-version', { detail: event.data }));
  }
  if (type === 'TRIGGER_AUTOSAVE') {
    window.dispatchEvent(new CustomEvent('sw-trigger-autosave'));
  }
});

// QNBS-v3: Detect the Tauri desktop runtime. Tauri injects these globals before page scripts run,
// so they are reliably present by the time `load` fires. The PWA Service Worker must NEVER run in
// the Tauri WebView: Tauri already serves all assets locally (offline-first), and a SW there
// hijacks navigations and can render "<APP_NAME> ist offline." when its cache is empty.
const isTauriEnvironment = (): boolean => {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return (
    '__TAURI_INTERNALS__' in w ||
    '__TAURI__' in w ||
    '__TAURI_METADATA__' in w ||
    (typeof navigator !== 'undefined' && / Tauri\//.test(navigator.userAgent ?? ''))
  );
};

// QNBS-v3: mirrors public/sw.js's isWorldScriptOwnedCache — duplicated since sw.js is a classic (non-module) script.
const OWNED_CACHE_NAME_RE =
  /^worldscript-(?:static|dynamic|images)-v\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;

export const isWorldScriptOwnedCacheName = (name: string): boolean =>
  OWNED_CACHE_NAME_RE.test(name);

// QNBS-v3: a live Service Worker API snapshot cannot always tell "a registration exists because THIS is a concurrent first-ever install in progress" apart from "a registration exists because an ALREADY-ACTIVATED worker is transitioning to a newer version" — both read identically (no controller, active.state 'activating'). Only history (has a worker for this exact scope EVER reached 'activated' before) resolves that ambiguity, which a live check alone cannot see.
function priorInstallFlagKey(swUrl: string): string {
  // QNBS-v3: keyed by the exact sw.js URL, not just an origin-wide key — a shared origin (e.g. GitHub Pages) can host an unrelated app's own service worker at a different scope, and its history must never count as evidence for this app's own prior install.
  return `worldscript-sw-installed:${swUrl}`;
}

function readPriorInstallFlag(swUrl: string): boolean {
  try {
    return localStorage.getItem(priorInstallFlagKey(swUrl)) === '1';
  } catch {
    return false; // storage inaccessible (private mode etc.) — fall back to the live-API heuristic below
  }
}

function writePriorInstallFlag(swUrl: string): void {
  try {
    localStorage.setItem(priorInstallFlagKey(swUrl), '1');
  } catch {
    // non-critical — worst case, a future load falls back to the live-API heuristic again
  }
}

// QNBS-v3: extracted to keep registerServiceWorker's own cyclomatic complexity bounded — encapsulates the first-install-vs-update classification and its one-shot consumption/guard state.
function setupControllerChangeReloadHandler(swUrl: string): {
  refineFirstInstallClassification: (
    priorRegistration: ServiceWorkerRegistration | undefined,
  ) => void;
} {
  // QNBS-v3: scoped to this app's own script URL — an unrelated worker at a broader scope on a shared origin (e.g. GitHub Pages) must never be mistaken for a prior WorldScript install. Residual gap tracked separately: a second tab still loading during another tab's shared first-ever install can see this already true before this load-handler runs at all — narrow, self-healing (the persistent flag below closes it permanently after that one occurrence), not release-blocking.
  const hadOwnControllerAtLoad = navigator.serviceWorker.controller?.scriptURL === swUrl;
  const hasPersistentInstallRecord = readPriorInstallFlag(swUrl);
  // QNBS-v3: this positive live evidence must be backfilled to the persistent record now, not only once a future controllerchange happens to fire in some later session — otherwise a returning visitor who never sees an update in this session stays unrecorded, and a later force-refresh landing mid-transition (controller null, active only 'activating') would wrongly read as a first install with no history to override it.
  if (hadOwnControllerAtLoad) writePriorInstallFlag(swUrl);
  // QNBS-v3: the persistent flag alone already proves a prior install beyond any live-API ambiguity — classification is final immediately, no need to wait for (or be misled by) getRegistration()'s momentary snapshot.
  let isClassificationReady = hadOwnControllerAtLoad || hasPersistentInstallRecord;
  let isUnconsumedFirstInstallClaim = !isClassificationReady;
  // QNBS-v3: only the visible tab flushes — a hidden tab's stale write could race a fresher one (residual multi-window gap: #518).
  let refreshing = false;
  let reloadPendingWhileHidden = false;
  // QNBS-v3: a controllerchange firing before classification is ready (e.g. another tab's genuine update completing while this tab's getRegistration() is still pending) must be queued, not guessed at — guessing is exactly what produced several of the narrower races this mechanism went through.
  let pendingControllerChangeCount = 0;

  const handleControllerChange = () => {
    if (refreshing) return;
    writePriorInstallFlag(swUrl);
    // QNBS-v3: a first-ever install's activate→clients.claim() also fires controllerchange on the page that just loaded, but there is no prior version's stale bundle to reload away from — reloading here was an undocumented side effect of a check meant only for genuine updates. One-shot: a second controllerchange on this same page load is by definition a later real update superseding an already-claimed controller, so it must still reload.
    if (isUnconsumedFirstInstallClaim) {
      isUnconsumedFirstInstallClaim = false;
      appLogger.info('[SW] First-ever activation claimed this page — no reload needed.');
      return;
    }
    if (document.visibilityState !== 'visible') {
      reloadPendingWhileHidden = true;
      return;
    }
    refreshing = true;
    void reloadForUpdate('save');
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // QNBS-v3: navigator.serviceWorker's controllerchange fires for ANY controller change on this page, including a foreign, broader-scoped worker's own claim on a shared origin — verifying the resulting controller is actually this app's own worker before queuing or handling it prevents a foreign claim from consuming the one-shot exemption or writing this app's persistent install record.
    if (navigator.serviceWorker.controller?.scriptURL !== swUrl) return;
    if (!isClassificationReady) {
      pendingControllerChangeCount++;
      return;
    }
    handleControllerChange();
  });
  document.addEventListener('visibilitychange', () => {
    if (reloadPendingWhileHidden && document.visibilityState === 'visible' && !refreshing) {
      refreshing = true;
      // QNBS-v3 (#518): no save here — writing this tab's copy unasked could overwrite a newer one from another tab; if the hide-time save failed, the tab stays and says so.
      void reloadForUpdate('confirm');
    }
  });

  return {
    refineFirstInstallClassification: (priorRegistration) => {
      if (isClassificationReady) return;
      // QNBS-v3: scoped to this app's own script URL — see hadOwnControllerAtLoad's identical rationale above.
      const isOwnActivatedRegistration =
        priorRegistration?.active?.scriptURL === swUrl &&
        priorRegistration.active.state === 'activated';
      // QNBS-v3: same backfill rationale as hadOwnControllerAtLoad above — a force-refreshed returning visitor with no controllerchange due this session must not lose this positive evidence for future sessions.
      if (isOwnActivatedRegistration) writePriorInstallFlag(swUrl);
      isUnconsumedFirstInstallClaim = !isOwnActivatedRegistration;
      isClassificationReady = true;
      while (pendingControllerChangeCount > 0 && !refreshing) {
        pendingControllerChangeCount--;
        handleControllerChange();
      }
    },
  };
}

// QNBS-v3: extracted from registerServiceWorker to keep that function's own nesting flat — self-contained teardown, only ever called from the isTauriEnvironment() branch.
async function teardownServiceWorkerInTauri(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((reg) => reg.unregister()));
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.filter(isWorldScriptOwnedCacheName).map((k) => caches.delete(k)));
    }
    appLogger.info('[SW] Tauri runtime — service worker disabled; any prior registration removed.');
  } catch (error) {
    appLogger.warn('[SW] Tauri service-worker teardown failed (non-fatal):', error);
  }
}

const ASK_AGAIN_MS = 2_000;

/**
 * Asks the waiting version to start until `signal` ends the attempt. Chromium can lose one request, and
 * then nothing would ever happen (#478). A later request could start it while another tab has unstored edits.
 */
function askToStart(worker: ServiceWorker, signal: AbortSignal): () => void {
  const ask = () => worker.postMessage({ type: 'SKIP_WAITING' });
  const timer = setInterval(ask, ASK_AGAIN_MS);
  const stop = () => clearInterval(timer);
  signal.addEventListener('abort', stop);
  ask();
  return stop;
}

// QNBS-v3 (#485): a new version waits until the user applies it here or every tab is closed. The pending update is kept on window.worldScriptPWA, because the message may mount after the event.
function setupUpdateAvailableNotifications(registration: ServiceWorkerRegistration): void {
  const announceUpdateAvailable = (worker: ServiceWorker) => {
    const start = (signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        const stopAsking = askToStart(worker, signal);
        worker.addEventListener('statechange', () => {
          stopAsking();
          // Not at `activating`: that can still fail, and then the time limit has to end the wait.
          if (worker.state === 'activated') resolve();
        });
      });
    const showMessage = () =>
      window.dispatchEvent(new CustomEvent('sw-update-available', { detail: { applyUpdate } }));
    const applyUpdate = () => {
      void updateWhenStored(start);
      // Started from Settings after "Later": the message returns, because it tells what the update waits for.
      showMessage();
    };
    window.worldScriptPWA.pendingUpdate = applyUpdate;
    showMessage();
  };

  // Any tab can apply the update, so every tab withdraws its message when that happens.
  const withdrawUpdate = () => {
    window.worldScriptPWA.pendingUpdate = null;
    window.dispatchEvent(new CustomEvent('sw-update-activating'));
  };

  const followedWorkers = new WeakSet<ServiceWorker>();
  const followWorker = (worker: ServiceWorker | null) => {
    if (!worker || followedWorkers.has(worker)) return;
    followedWorkers.add(worker);
    const report = () => {
      // Not the controller: a force-refreshed tab has none, but the update still waits (#485).
      if (worker.state === 'installed' && registration.active) {
        announceUpdateAvailable(worker);
      }
      if (worker.state === 'activating') withdrawUpdate();
    };
    worker.addEventListener('statechange', report);
    report();
  };

  registration.addEventListener('updatefound', () => followWorker(registration.installing));
  // The browser may have found the update before this listener existed, or in an earlier visit.
  followWorker(registration.installing);
  followWorker(registration.waiting);
}

// QNBS-v3: extracted from registerServiceWorker to keep that function's own nesting flat — self-contained, best-effort, non-critical on any failure.
async function registerPeriodicBackgroundSync(
  registration: ServiceWorkerRegistration,
): Promise<void> {
  if (!('periodicSync' in registration)) return;
  try {
    const status = await navigator.permissions.query({
      // @ts-expect-error — periodicSync not in TS lib yet
      name: 'periodic-background-sync',
    });
    if (status.state === 'granted') {
      // @ts-expect-error — periodicSync not in TS lib yet
      await registration.periodicSync.register('worldscript-refresh', {
        minInterval: 24 * 60 * 60 * 1000, // once per day
      });
    }
  } catch {
    // Periodic sync not available; non-critical
  }
}

// ── Core registration ─────────────────────────────────────────
const registerServiceWorker = async (): Promise<void> => {
  // QNBS-v3: In Tauri, never register — and proactively tear down any SW + caches a prior build
  // installed, so already-broken desktop installs self-heal on the first launch that boots the app.
  if (isTauriEnvironment()) {
    await teardownServiceWorkerInTauri();
    return;
  }

  if (!('serviceWorker' in navigator)) {
    appLogger.warn('[SW] Service Workers not supported in this browser.');
    return;
  }

  // QNBS-v3: hoisted above the try so the outer catch can still finalize classification if register() itself also fails — otherwise a compound getRegistration()+register() failure would leave it stuck pending forever, queuing every future controllerchange with nothing left to ever drain the queue.
  let refineFirstInstallClassification:
    | ((priorRegistration: ServiceWorkerRegistration | undefined) => void)
    | undefined;
  try {
    const basePath = import.meta.env.BASE_URL || '/';
    // QNBS-v3: ServiceWorker.scriptURL is always a fully resolved absolute URL per spec (e.g. https://host/path/sw.js), never a relative path — comparing it against an unresolved relative swUrl would never match in a real browser, silently breaking every returning visitor's classification. register() itself resolves a relative scriptURL internally, so passing the already-absolute form here works identically for it too.
    const swUrl = new URL(`${basePath}sw.js`, window.location.href).href;

    ({ refineFirstInstallClassification } = setupControllerChangeReloadHandler(swUrl));
    // QNBS-v3: scoped to basePath, not the document-URL default — on a shared origin, the no-arg lookup can match a broader, unrelated worker's registration instead of this app's own.
    let priorRegistration: ServiceWorkerRegistration | undefined;
    let didGetRegistrationFail = false;
    try {
      priorRegistration = await navigator.serviceWorker.getRegistration(basePath);
    } catch {
      // QNBS-v3: a lookup failure must not abort registration entirely, but finalizing classification on zero evidence here would be worse than deferring it — register() below is idempotent and returns the definitive current registration regardless, so classification is recovered from that instead once it resolves.
      didGetRegistrationFail = true;
    }
    if (!didGetRegistrationFail) {
      refineFirstInstallClassification(priorRegistration);
    }

    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: basePath,
      updateViaCache: 'none', // always fetch new SW from network
    });

    if (didGetRegistrationFail) {
      // QNBS-v3: recovers classification from register()'s own result when the earlier lookup failed — an already-'activated' own worker here proves a genuine prior install exactly like a successful getRegistration() would have shown; a no-op if classification is somehow already finalized.
      refineFirstInstallClassification(registration);
    }

    window.worldScriptPWA.swRegistration = registration;
    appLogger.info('[SW] Registered, scope:', registration.scope);

    setupUpdateAvailableNotifications(registration);
    await registerPeriodicBackgroundSync(registration);

    // ── Detect standalone / installed mode ────────────────────
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      // @ts-expect-error — iOS Safari proprietary
      window.navigator.standalone === true
    ) {
      window.worldScriptPWA.isInstalled = true;
    }
  } catch (error) {
    appLogger.error('[SW] Registration failed:', error);
    // QNBS-v3: safe terminal fallback for the one path above that never finalizes classification on its own — getRegistration() rejecting AND register() rejecting. No-op (via the internal isClassificationReady guard) if classification already finalized normally before this ran.
    refineFirstInstallClassification?.(undefined);
  }
};

if (typeof window !== 'undefined') {
  watchTyping();
  window.addEventListener('load', registerServiceWorker);
}

export { registerServiceWorker };
