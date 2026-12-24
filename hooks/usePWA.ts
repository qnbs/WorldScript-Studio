import { useCallback, useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../contexts/LiveRegionContext';
import { useTranslation } from './useTranslation';

// ──────────────────────────────────────────────────────────────
// usePWA — Reactive hook for Progressive Web App state
//
// Exposes:
//   isInstallable    — beforeinstallprompt captured; can show banner
//   isInstalled      — running as installed PWA (standalone)
//   isUpdateAvailable — new SW waiting; can show update toast
//   isOffline        — navigator.onLine === false
//   installApp()     — trigger install prompt
//   dismissInstall() — hide install banner for this session
//   applyUpdate()    — activate the waiting version; the page then stores and reloads
//   dismissUpdate()  — hide update toast without reloading
//   clearCache()     — wipe all SW caches (settings nuclear option)
// ──────────────────────────────────────────────────────────────

interface UsePWAReturn {
  isInstallable: boolean;
  isInstalled: boolean;
  isUpdateAvailable: boolean;
  isOffline: boolean;
  installApp: () => Promise<void>;
  dismissInstall: () => void;
  applyUpdate: () => void;
  dismissUpdate: () => void;
  clearCache: () => Promise<void>;
}

type WaitingUpdate = Pick<UsePWAReturn, 'isUpdateAvailable' | 'applyUpdate' | 'dismissUpdate'>;

/** The new version that is installed and waits for the user. */
function useWaitingUpdate(): WaitingUpdate {
  const [apply, setApply] = useState<(() => void) | null>(null);

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent).detail as { applyUpdate: () => void };
      setApply(() => detail.applyUpdate);
    };
    const onActivating = () => setApply(null);
    window.addEventListener('sw-update-available', onUpdate);
    window.addEventListener('sw-update-activating', onActivating);
    // QNBS-v3 (#485): the event may have fired before this component mounted.
    setApply(() => window.worldScriptPWA?.pendingUpdate ?? null);

    return () => {
      window.removeEventListener('sw-update-available', onUpdate);
      window.removeEventListener('sw-update-activating', onActivating);
    };
  }, []);

  const applyUpdate = useCallback(() => apply?.(), [apply]);
  const dismissUpdate = useCallback(() => setApply(null), []);
  return { isUpdateAvailable: apply !== null, applyUpdate, dismissUpdate };
}

export function usePWA(): UsePWAReturn {
  const { t } = useTranslation();
  const announce = useAnnounce();
  const [isInstallable, setIsInstallable] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const { isUpdateAvailable, applyUpdate, dismissUpdate } = useWaitingUpdate();
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  // QNBS-v3: Track previous offline state so the announcement fires only on genuine transitions, not on initial mount.
  const prevOfflineRef = useRef(isOffline);

  // QNBS-v3: Announce online/offline transitions via LiveRegion so screen reader users are informed without a visual toast.
  useEffect(() => {
    if (prevOfflineRef.current === isOffline) return;
    prevOfflineRef.current = isOffline;
    if (isOffline) {
      announce(t('pwa.wentOffline'), 'assertive');
    } else {
      announce(t('pwa.backOnline'));
    }
  }, [isOffline, announce, t]);

  useEffect(() => {
    // ── Online / offline ───────────────────────────────────────
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // ── Install prompt available ───────────────────────────────
    const onInstallable = () => setIsInstallable(true);
    window.addEventListener('sw-installable', onInstallable);

    // ── App successfully installed ─────────────────────────────
    const onInstalled = () => {
      setIsInstalled(true);
      setIsInstallable(false);
    };
    window.addEventListener('sw-installed', onInstalled);

    // ── Sync initial installed state from global object ────────
    if (window.worldScriptPWA?.isInstalled) {
      setIsInstalled(true);
    }
    // Also check via matchMedia (catches already-installed before hook mounts)
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      // @ts-expect-error iOS Safari
      window.navigator.standalone === true
    ) {
      setIsInstalled(true);
    }
    if (window.worldScriptPWA?.deferredInstallPrompt) {
      setIsInstallable(true);
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('sw-installable', onInstallable);
      window.removeEventListener('sw-installed', onInstalled);
    };
  }, []);

  const installApp = useCallback(async () => {
    if (!window.worldScriptPWA) return;
    const outcome = await window.worldScriptPWA.installApp();
    if (outcome === 'accepted') {
      setIsInstallable(false);
      setIsInstalled(true);
    }
  }, []);

  const dismissInstall = useCallback(() => {
    setIsInstallable(false);
    // Remember dismissal for this session
    try {
      sessionStorage.setItem('pwa-install-dismissed', '1');
    } catch {
      /* Storage unavailable */
    }
  }, []);

  const clearCache = useCallback(async () => {
    await window.worldScriptPWA?.clearCache();
  }, []);

  // Don't show install banner if already dismissed this session
  let installDismissed = false;
  try {
    installDismissed = sessionStorage.getItem('pwa-install-dismissed') === '1';
  } catch {
    /* Storage unavailable */
  }

  return {
    isInstallable: isInstallable && !installDismissed && !isInstalled,
    isInstalled,
    isUpdateAvailable,
    isOffline,
    installApp,
    dismissInstall,
    applyUpdate,
    dismissUpdate,
    clearCache,
  };
}
