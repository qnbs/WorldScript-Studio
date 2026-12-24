import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockInstallApp = vi.fn();
const mockDismissInstall = vi.fn();
const mockApplyUpdate = vi.fn();
const mockDismissUpdate = vi.fn();

const mockUsePWA = vi.fn(() => ({
  isOffline: false,
  isInstallable: false,
  isUpdateAvailable: false,
  installApp: mockInstallApp,
  dismissInstall: mockDismissInstall,
  applyUpdate: mockApplyUpdate,
  dismissUpdate: mockDismissUpdate,
}));

const { updateStatus } = vi.hoisted(() => ({ updateStatus: { current: 'idle' } }));
vi.mock('../../app/updateReload', () => ({
  getUpdateReloadStatus: () => updateStatus.current,
  subscribeUpdateReload: () => () => undefined,
}));
vi.mock('../../hooks/usePWA', () => ({
  usePWA: () => mockUsePWA(),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAUpdateToast,
} from '../../components/ui/PWAComponents';

beforeEach(() => {
  vi.clearAllMocks();
  mockUsePWA.mockReturnValue({
    isOffline: false,
    isInstallable: false,
    isUpdateAvailable: false,
    installApp: mockInstallApp,
    dismissInstall: mockDismissInstall,
    applyUpdate: mockApplyUpdate,
    dismissUpdate: mockDismissUpdate,
  });
});

// ---------------------------------------------------------------------------
// OfflineIndicator
// ---------------------------------------------------------------------------

describe('OfflineIndicator', () => {
  it('renders nothing when online', () => {
    const { container } = render(<OfflineIndicator />);
    expect(container.firstChild).toBeNull();
  });

  it('renders badge when offline', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: true,
      isInstallable: false,
      isUpdateAvailable: false,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<OfflineIndicator />);
    const status = screen.getByRole('status');
    expect(status).toBeTruthy();
    expect(status.className).toContain('z-[var(--sc-z-toast)]');
    expect(status.className).not.toContain('z-[9999]');
    expect(screen.getByText('pwa.offlineBadgeTitle')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// PWAInstallBanner
// ---------------------------------------------------------------------------

describe('PWAInstallBanner', () => {
  it('renders nothing when not installable', () => {
    const { container } = render(<PWAInstallBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders banner when installable', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: true,
      isUpdateAvailable: false,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAInstallBanner />);
    expect(screen.getByRole('banner')).toBeTruthy();
  });

  it('calls installApp when install button is clicked', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: true,
      isUpdateAvailable: false,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAInstallBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'pwa.install' }));
    expect(mockInstallApp).toHaveBeenCalledOnce();
  });

  it('calls dismissInstall when close button is clicked', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: true,
      isUpdateAvailable: false,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAInstallBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'pwa.closeBanner' }));
    expect(mockDismissInstall).toHaveBeenCalledOnce();
  });

  it('renders on a solid surface token, without backdrop-blur', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: true,
      isUpdateAvailable: false,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAInstallBanner />);
    const className = screen.getByRole('banner').className;
    expect(className).toContain('bg-[var(--sc-surface-raised)]');
    expect(className).toContain('z-[var(--sc-z-toast)]');
    expect(className).not.toContain('z-[9998]');
    expect(className).not.toContain('backdrop-blur');
  });
});

// ---------------------------------------------------------------------------
// PWAUpdateToast
// ---------------------------------------------------------------------------

describe('PWAUpdateToast', () => {
  it('renders nothing when no update available', () => {
    const { container } = render(<PWAUpdateToast />);
    expect(container.firstChild).toBeNull();
  });

  it('renders toast when update is available', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: false,
      isUpdateAvailable: true,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAUpdateToast />);
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it.each([
    ['otherTab', 'pwa.updateOtherTab', 'false', 2],
    ['updating', 'pwa.unstored.saving', 'true', 0],
  ])('tells the user why the update has not started: %s', (status, text, waiting, waysToClose) => {
    updateStatus.current = status;
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: false,
      isUpdateAvailable: true,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAUpdateToast />);
    updateStatus.current = 'idle';
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getAllByRole('button')[0]).toHaveAttribute('aria-disabled', waiting);
    expect(screen.getByRole('alert')).toHaveAttribute('aria-busy', waiting);
    // Nothing can be put off while the update is on its way.
    expect(screen.queryAllByRole('button', { name: /later|closeNotification/ })).toHaveLength(
      waysToClose,
    );
  });

  it('calls applyUpdate when update button is clicked', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: false,
      isUpdateAvailable: true,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAUpdateToast />);
    fireEvent.click(screen.getByRole('button', { name: 'pwa.updateNow' }));
    expect(mockApplyUpdate).toHaveBeenCalledOnce();
  });

  it('calls dismissUpdate when later button is clicked', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: false,
      isUpdateAvailable: true,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAUpdateToast />);
    fireEvent.click(screen.getByRole('button', { name: 'pwa.later' }));
    expect(mockDismissUpdate).toHaveBeenCalledOnce();
  });

  it('renders on a solid surface token, without backdrop-blur', () => {
    mockUsePWA.mockReturnValueOnce({
      isOffline: false,
      isInstallable: false,
      isUpdateAvailable: true,
      installApp: mockInstallApp,
      dismissInstall: mockDismissInstall,
      applyUpdate: mockApplyUpdate,
      dismissUpdate: mockDismissUpdate,
    });
    render(<PWAUpdateToast />);
    const className = screen.getByRole('alert').className;
    expect(className).toContain('bg-[var(--sc-surface-raised)]');
    expect(className).toContain('z-[var(--sc-z-toast)]');
    expect(className).not.toContain('z-[9999]');
    expect(className).not.toContain('backdrop-blur');
  });
});
