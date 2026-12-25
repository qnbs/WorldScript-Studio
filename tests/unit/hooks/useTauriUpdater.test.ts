/** Tests for hooks/useTauriUpdater.ts */
// QNBS-v3: Wave 1 — mocks isTauriRuntime + services/desktopPlatform's updater facet, not @tauri-apps/plugin-updater/api-app directly.

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

let mockIsTauri = false;
let mockDesktopNotificationsEnabled = false;

vi.mock('../../../services/tauriRuntime', () => ({
  isTauriRuntime: () => mockIsTauri,
}));

vi.mock('../../../app/hooks', () => ({
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      settings: { desktop: { desktopNotifications: mockDesktopNotificationsEnabled } },
    }),
}));

// QNBS-v3: `t` must be referentially stable across renders (mirrors the real I18nContext
// contract) — checkForUpdate's useCallback depends on it, so a fresh function identity on
// every call would retrigger the autoCheck mount effect in an infinite loop.
const stableT = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: stableT, language: 'en' }),
}));

const mockSendDesktopNotification = vi.fn().mockResolvedValue(true);
vi.mock('../../../services/desktop/desktopNotifications', () => ({
  sendDesktopNotification: (...args: unknown[]) => mockSendDesktopNotification(...args),
}));

const mockGetVersion = vi.fn().mockResolvedValue('1.0.0');
const mockCheck = vi.fn();
const mockDownload = vi.fn().mockResolvedValue(undefined);
const mockInstall = vi.fn().mockResolvedValue(undefined);
const mockRelaunch = vi.fn().mockResolvedValue(undefined);
const mockQuit = vi.fn().mockResolvedValue(undefined);
const mockSave = vi.fn().mockResolvedValue(undefined);

vi.mock('../../../app/persistedStateFlush', () => ({ flushPersistedState: () => mockSave() }));
vi.mock('../../../app/storeRef', () => ({ appStoreRef: { current: { getState: () => ({}) } } }));

vi.mock('../../../services/desktop/installUpdate', async (original) => {
  const real = await original<typeof import('../../../services/desktop/installUpdate')>();
  return {
    ...real,
    isInstalling: vi.fn(real.isInstalling),
    resultOfInstall: vi.fn(real.resultOfInstall),
  };
});

vi.mock('../../../services/desktopPlatform', () => ({
  desktopPlatform: {
    updater: {
      getAppVersion: (...args: unknown[]) => mockGetVersion(...args),
      check: (...args: unknown[]) => mockCheck(...args),
      relaunch: (...args: unknown[]) => mockRelaunch(...args),
    },
    lifecycle: { quit: () => mockQuit() },
  },
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { useTauriUpdater } from '../../../hooks/useTauriUpdater';
import {
  forgetInstallForTests,
  isInstalling,
  resultOfInstall,
} from '../../../services/desktop/installUpdate';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useTauriUpdater', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    forgetInstallForTests();
    mockGetVersion.mockResolvedValue('1.0.0');
    mockIsTauri = false;
    mockDesktopNotificationsEnabled = false;
  });

  it('returns isDesktop=false when not in Tauri', () => {
    const { result } = renderHook(() => useTauriUpdater());
    expect(result.current.isDesktop).toBe(false);
  });

  it('returns isDesktop=true when in Tauri', () => {
    mockIsTauri = true;
    const { result } = renderHook(() => useTauriUpdater());
    expect(result.current.isDesktop).toBe(true);
  });

  it('initial state: update=null, checking=false, installing=false, error=null', () => {
    const { result } = renderHook(() => useTauriUpdater());
    expect(result.current.update).toBeNull();
    expect(result.current.checking).toBe(false);
    expect(result.current.installing).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('checkForUpdate does nothing when not in Tauri', async () => {
    mockIsTauri = false;
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.checkForUpdate();
    });
    expect(mockGetVersion).not.toHaveBeenCalled();
    expect(result.current.update).toBeNull();
  });

  it('sets update.available=true when check returns a pending update', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce({
      version: '2.0.0',
      download: mockDownload,
      install: mockInstall,
    });
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.checkForUpdate();
    });
    expect(result.current.update).toEqual({
      version: '2.0.0',
      currentVersion: '1.0.0',
      available: true,
    });
    expect(result.current.checking).toBe(false);
  });

  it('sets update.available=false when no update is available', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.checkForUpdate();
    });
    expect(result.current.update?.available).toBe(false);
    expect(result.current.update?.version).toBe('1.0.0');
  });

  it('sets error when checkForUpdate throws', async () => {
    mockIsTauri = true;
    mockCheck.mockRejectedValueOnce(new Error('Network error'));
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.checkForUpdate();
    });
    expect(result.current.error).toBe('Network error');
    expect(result.current.update).toBeNull();
  });

  it('installUpdate does nothing when not in Tauri', async () => {
    mockIsTauri = false;
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.installUpdate();
    });
    expect(mockRelaunch).not.toHaveBeenCalled();
  });

  it('downloads + relaunches when installUpdate finds a pending update', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce({
      version: '2.0.0',
      download: mockDownload,
      install: mockInstall,
    });
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.installUpdate();
    });
    expect(mockInstall).toHaveBeenCalled();
    expect(result.current.result).toBe('installed');
    expect(mockRelaunch).toHaveBeenCalled();
  });

  it('sets installing=false after successful install', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce({
      version: '2.0.0',
      download: mockDownload,
      install: mockInstall,
    });
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.installUpdate();
    });
    expect(result.current.installing).toBe(false);
  });

  it.each([
    ['an error', new Error('Install fail')],
    ['a plain text, as the desktop side sends it', 'Install fail'],
  ])('sets error when installUpdate throws %s', async (_name, failure) => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce({
      version: '2.0.0',
      download: mockDownload,
      install: vi.fn().mockRejectedValueOnce(failure),
    });
    const { result } = renderHook(() => useTauriUpdater());
    await act(async () => {
      await result.current.installUpdate();
    });
    expect(result.current.error).toBe('Install fail');
  });

  it('joins an installation that is still running when the settings are opened again', async () => {
    mockIsTauri = true;
    let finish = () => {};
    mockDownload.mockReturnValueOnce(
      new Promise<void>((done) => {
        finish = done;
      }),
    );
    mockCheck.mockResolvedValue({ version: '2.0.0', download: mockDownload, install: mockInstall });
    const first = renderHook(() => useTauriUpdater({ autoCheck: true }));
    act(() => void first.result.current.installUpdate());
    first.unmount();
    const second = renderHook(() => useTauriUpdater({ autoCheck: true }));
    expect(second.result.current.installing).toBe(true);
    await vi.waitFor(() => expect(mockDownload).toHaveBeenCalled());
    await act(async () => finish());
    await vi.waitFor(() => expect(second.result.current.result).toBe('installed'));
    expect(mockDownload).toHaveBeenCalledOnce();
    expect(second.result.current.installing).toBe(false);
  });

  it('shows the result of an installation that ends while the settings are opening', () => {
    mockIsTauri = true;
    vi.mocked(isInstalling).mockReturnValueOnce(true);
    vi.mocked(resultOfInstall).mockReturnValueOnce(null).mockReturnValueOnce('installed');
    const { result } = renderHook(() => useTauriUpdater());
    expect(result.current.installing).toBe(false);
    expect(result.current.result).toBe('installed');
  });

  it('keeps an installed update in mind when the settings are opened again', async () => {
    mockIsTauri = true;
    mockRelaunch.mockRejectedValueOnce('Command plugin:process|restart not allowed by ACL');
    mockCheck.mockResolvedValue({ version: '2.0.0', download: mockDownload, install: mockInstall });
    const first = renderHook(() => useTauriUpdater({ autoCheck: true }));
    await act(async () => {
      await first.result.current.installUpdate();
    });
    expect(first.result.current.error).toBeNull();
    first.unmount();
    mockCheck.mockClear();
    const second = renderHook(() => useTauriUpdater({ autoCheck: true }));
    expect(second.result.current.result).toBe('installed');
    expect(mockCheck).not.toHaveBeenCalled();
    await act(async () => {
      await second.result.current.quit();
    });
    expect(mockQuit).toHaveBeenCalledOnce();
  });

  it('checks again by itself after an installation that stopped at unsaved work', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValue({ version: '2.0.0', download: mockDownload, install: mockInstall });
    mockSave.mockRejectedValueOnce(new Error('disk full'));
    const first = renderHook(() => useTauriUpdater());
    await act(() => first.result.current.installUpdate());
    first.unmount();
    mockCheck.mockClear();

    const { result } = renderHook(() => useTauriUpdater({ autoCheck: true }));
    await vi.waitFor(() => expect(result.current.update?.available).toBe(true));
    expect(mockCheck).toHaveBeenCalledOnce();
    expect(result.current.result).toBe('unsaved');
    expect(mockInstall).not.toHaveBeenCalled();
  });

  it('does not call checkForUpdate on mount when autoCheck=false', () => {
    mockIsTauri = true;
    renderHook(() => useTauriUpdater({ autoCheck: false }));
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it('calls checkForUpdate on mount when autoCheck=true and in Tauri', async () => {
    mockIsTauri = true;
    mockCheck.mockResolvedValueOnce(null);
    await act(async () => {
      renderHook(() => useTauriUpdater({ autoCheck: true }));
      await Promise.resolve();
    });
    expect(mockCheck).toHaveBeenCalled();
  });

  describe('desktop notification gating (QNBS-v3 T3)', () => {
    it('sends a notification with the update version when a pending update is found and the setting is enabled', async () => {
      mockIsTauri = true;
      mockDesktopNotificationsEnabled = true;
      mockCheck.mockResolvedValueOnce({
        version: '2.0.0',
        download: mockDownload,
        install: mockInstall,
      });
      const { result } = renderHook(() => useTauriUpdater());
      await act(async () => {
        await result.current.checkForUpdate();
      });
      expect(mockSendDesktopNotification).toHaveBeenCalledWith(
        'desktop.notify.updateReadyTitle',
        expect.stringContaining('desktop.notify.updateReadyBody'),
      );
      expect(mockSendDesktopNotification).toHaveBeenCalledWith(
        'desktop.notify.updateReadyTitle',
        expect.stringContaining('2.0.0'),
      );
    });

    // QNBS-v3: regression coverage — repeated checks for the same pending version must not re-notify.
    it('does not re-send a notification for the same version on a second check', async () => {
      mockIsTauri = true;
      mockDesktopNotificationsEnabled = true;
      mockCheck.mockResolvedValue({
        version: '2.0.0',
        download: mockDownload,
        install: mockInstall,
      });
      const { result } = renderHook(() => useTauriUpdater());
      await act(async () => {
        await result.current.checkForUpdate();
      });
      await act(async () => {
        await result.current.checkForUpdate();
      });
      expect(mockSendDesktopNotification).toHaveBeenCalledTimes(1);
    });

    it('does not send a notification when the setting is disabled', async () => {
      mockIsTauri = true;
      mockDesktopNotificationsEnabled = false;
      mockCheck.mockResolvedValueOnce({
        version: '2.0.0',
        download: mockDownload,
        install: mockInstall,
      });
      const { result } = renderHook(() => useTauriUpdater());
      await act(async () => {
        await result.current.checkForUpdate();
      });
      expect(mockSendDesktopNotification).not.toHaveBeenCalled();
    });

    it('does not send a notification when no update is available', async () => {
      mockIsTauri = true;
      mockDesktopNotificationsEnabled = true;
      mockCheck.mockResolvedValueOnce(null);
      const { result } = renderHook(() => useTauriUpdater());
      await act(async () => {
        await result.current.checkForUpdate();
      });
      expect(mockSendDesktopNotification).not.toHaveBeenCalled();
    });
  });
});
