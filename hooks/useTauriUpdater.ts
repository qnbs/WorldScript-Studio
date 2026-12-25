import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppSelector } from '../app/hooks';
import { sendDesktopNotification } from '../services/desktop/desktopNotifications';
import {
  installUpdate,
  isInstalling,
  quitAfterUpdate,
  resultOfInstall,
  type UpdateResult,
} from '../services/desktop/installUpdate';
import { desktopPlatform } from '../services/desktopPlatform';
import { isTauriRuntime } from '../services/tauriRuntime';
import { useTranslation } from './useTranslation';

export type TauriUpdateInfo = {
  version: string;
  currentVersion: string;
  available: boolean;
};

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Installing an update and quitting after it; both end in a result that the settings page explains. */
function useInstall() {
  const [installing, setInstalling] = useState(isInstalling);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpdateResult | null>(resultOfInstall);

  const run = useCallback(async (action: () => Promise<UpdateResult | null>) => {
    if (!isTauriRuntime()) return;
    setInstalling(true);
    setError(null);
    setResult(null);
    try {
      setResult(await action());
    } catch (e) {
      setResult(resultOfInstall());
      setError(textOf(e));
    } finally {
      setInstalling(false);
    }
  }, []);

  useEffect(() => {
    if (isInstalling()) {
      void run(installUpdate);
      return;
    }
    // It can also end between the first drawing and here.
    setInstalling(false);
    setResult(resultOfInstall());
  }, [run]);

  return {
    installing,
    error,
    result,
    installUpdate: () => run(installUpdate),
    quit: () => run(quitAfterUpdate),
  };
}

export function useTauriUpdater(options?: { autoCheck?: boolean }) {
  const autoCheck = options?.autoCheck ?? false;
  const { t } = useTranslation();
  // QNBS-v3: read via a ref so translation-bundle reloads don't change checkForUpdate's identity and retrigger the autoCheck mount effect.
  const tRef = useRef(t);
  // QNBS-v3: sync in an effect, not during render, so a discarded render can't leak a stale translator into the ref.
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  // QNBS-v3 (T3): gate the "update ready" native notification behind the opt-in desktop setting.
  const desktopNotificationsEnabled = useAppSelector(
    (state) => state.settings.desktop?.desktopNotifications ?? false,
  );
  const [update, setUpdate] = useState<TauriUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const install = useInstall();
  // QNBS-v3: last version a notification was sent for, so repeated checks don't re-notify.
  const lastNotifiedVersionRef = useRef<string | null>(null);

  const checkForUpdate = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setChecking(true);
    setCheckError(null);
    try {
      // QNBS-v3: routes through desktopPlatform.updater instead of the direct @tauri-apps/plugin-updater/api-app imports it replaced
      const currentVersion = (await desktopPlatform.updater.getAppVersion()) ?? '';
      const result = await desktopPlatform.updater.check();
      if (result) {
        setUpdate({
          version: result.version,
          currentVersion,
          available: true,
        });
        if (desktopNotificationsEnabled && lastNotifiedVersionRef.current !== result.version) {
          // QNBS-v3: gate and deduplicate localized update-ready notifications.
          await sendDesktopNotification(
            tRef.current('desktop.notify.updateReadyTitle'),
            tRef.current('desktop.notify.updateReadyBody', { version: result.version }),
          );
          lastNotifiedVersionRef.current = result.version;
        }
      } else {
        setUpdate({ version: currentVersion, currentVersion, available: false });
      }
    } catch (e) {
      setCheckError(textOf(e));
      setUpdate(null);
    } finally {
      setChecking(false);
    }
    // QNBS-v3: re-check notification-dedup state when the notification preference changes.
  }, [desktopNotificationsEnabled]);

  useEffect(() => {
    const isUnderway = isInstalling() || resultOfInstall() !== null;
    if (autoCheck && !isUnderway) void checkForUpdate();
  }, [autoCheck, checkForUpdate]);

  return {
    isDesktop: isTauriRuntime(),
    update,
    checking,
    checkForUpdate,
    ...install,
    error: install.error ?? checkError,
  };
}
