/**
 * Tests for components/settings/GeneralSections.tsx
 * QNBS-v3: Mocks SettingsViewContext + FeatureFlagsContext; tests language, theme, About.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import packageJson from '../../../package.json';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockHandleSettingChange, mockHandleLanguageChange, settingsRef } = vi.hoisted(() => ({
  mockHandleSettingChange: vi.fn(),
  mockHandleLanguageChange: vi.fn(),
  settingsRef: { current: {} as Record<string, unknown> },
}));

const defaultMockSettings = () => ({
  theme: 'dark',
  language: 'en',
  accessibility: { presetId: 'custom' },
  editorFont: 'serif',
  fontSize: 16,
  lineSpacing: 1.5,
  themeCustomization: { primaryColor: '#6366f1', accentColor: '#8b5cf6' },
  appearance: { preset: 'default' },
});

vi.mock('../../../contexts/SettingsViewContext', () => ({
  useSettingsViewContext: () => ({
    t: (k: string) => (k === 'settings.about.productName' ? 'WorldScript Studio' : k),
    language: 'en',
    handleLanguageChange: mockHandleLanguageChange,
    settings: { ...defaultMockSettings(), ...settingsRef.current },
    handleSettingChange: mockHandleSettingChange,
    handleResetSettings: vi.fn(),
  }),
}));

vi.mock('../../../contexts/FeatureFlagsContext', () => ({
  useFeatureFlags: () => ({ enableDebugMode: false }),
}));

const { h } = vi.hoisted(() => ({
  h: { isTauri: false, getAppVersion: vi.fn(async () => '9.9.9-test') },
}));

vi.mock('../../../services/tauriRuntime', () => ({
  isTauriRuntime: () => h.isTauri,
}));

vi.mock('../../../services/desktopPlatform', () => ({
  desktopPlatform: { diagnostics: { getAppVersion: () => h.getAppVersion() } },
}));

const { mockUsePWA } = vi.hoisted(() => ({
  mockUsePWA: vi.fn(() => ({
    isInstallable: false,
    isInstalled: false,
    isUpdateAvailable: false,
    isOffline: false,
    installApp: vi.fn(),
    dismissInstall: vi.fn(),
    applyUpdate: vi.fn(),
    dismissUpdate: vi.fn(),
    clearCache: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../../../hooks/usePWA', () => ({ usePWA: mockUsePWA }));

vi.mock('../../../services/storageService', () => ({
  storageService: {
    getStorageInfo: vi.fn().mockResolvedValue({ used: 1024, total: 10240, percent: 10 }),
  },
}));

vi.mock('../../../components/ui/LanguageSelector', () => ({
  LanguageSelector: vi.fn(
    ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
      <select value={value} onChange={(e) => onChange?.(e.target.value)}>
        <option value="en">English</option>
        <option value="de">German</option>
        <option value="fr">French</option>
        <option value="es">Spanish</option>
        <option value="it">Italian</option>
        <option value="ar">Arabic</option>
        <option value="he">Hebrew</option>
        <option value="ja">Japanese</option>
        <option value="zh">Chinese</option>
        <option value="pt">Portuguese</option>
        <option value="el">Greek</option>
      </select>
    ),
  ),
}));

vi.mock('../../../components/ui/Select', () => ({
  Select: vi.fn(
    ({
      value,
      onChange,
      options,
      groups,
      ariaLabel,
      ...rest
    }: {
      value: string;
      onChange: (v: string) => void;
      options?: Array<{ value: string; label: string; disabled?: boolean }>;
      groups?: Array<{
        label: string;
        options: Array<{ value: string; label: string; disabled?: boolean }>;
      }>;
      ariaLabel?: string;
      [key: string]: unknown;
    }) => (
      <select
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        aria-label={ariaLabel}
        {...rest}
      >
        {(options ?? groups?.flatMap((g) => g.options) ?? []).map(
          (opt: { value: string; label: string; disabled?: boolean }) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ),
        )}
      </select>
    ),
  ),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import {
  AboutSection,
  AppearanceSection,
  GeneralSection,
} from '../../../components/settings/GeneralSections';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GeneralSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the language title', () => {
    render(<GeneralSection />);
    expect(screen.getByText('settings.language.title')).toBeInTheDocument();
  });

  it('renders the language selector', () => {
    render(<GeneralSection />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('calls handleLanguageChange when language is changed', async () => {
    const user = userEvent.setup();
    render(<GeneralSection />);
    await user.selectOptions(screen.getByRole('combobox'), 'de');
    expect(mockHandleLanguageChange).toHaveBeenCalled();
  });
});

describe('AppearanceSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settingsRef.current = {};
  });

  // QNBS-v3: regression — pre-v1.8 settings had no themeCustomization; page must not crash.
  it('renders without crashing when themeCustomization is undefined', () => {
    settingsRef.current = { themeCustomization: undefined };
    expect(() => render(<AppearanceSection />)).not.toThrow();
    expect(screen.getByText('settings.appearance.customization')).toBeInTheDocument();
  });

  it('renders the appearance title', () => {
    render(<AppearanceSection />);
    expect(screen.getByText('settings.appearance.title')).toBeInTheDocument();
  });

  it('renders dark, light, auto theme buttons', () => {
    render(<AppearanceSection />);
    expect(screen.getByText('settings.theme.dark')).toBeInTheDocument();
    expect(screen.getByText('settings.theme.light')).toBeInTheDocument();
    expect(screen.getByText('settings.theme.auto')).toBeInTheDocument();
  });

  it('calls handleSettingChange when theme button is clicked', async () => {
    const user = userEvent.setup();
    render(<AppearanceSection />);
    await user.click(screen.getByText('settings.theme.light'));
    expect(mockHandleSettingChange).toHaveBeenCalledWith('theme', 'light');
  });

  it('offers a persistent plain writing-surface preference', async () => {
    const user = userEvent.setup();
    render(<AppearanceSection />);
    expect(screen.getByText('settings.appearance.writingSurface')).toBeInTheDocument();
    await user.click(screen.getByText('settings.appearance.writingSurfacePlain'));
    expect(mockHandleSettingChange).toHaveBeenCalledWith('writingSurfaceStyle', 'plain');
  });

  it('exposes the selected writing-surface option via aria-pressed', () => {
    settingsRef.current = { writingSurfaceStyle: 'plain' };
    render(<AppearanceSection />);
    expect(
      screen.getByRole('button', { name: 'settings.appearance.writingSurfaceTextured' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.getByRole('button', { name: 'settings.appearance.writingSurfacePlain' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('exposes the selected theme and palette via aria-pressed', () => {
    settingsRef.current = { theme: 'light', appearancePreset: 'sepia' };
    render(<AppearanceSection />);
    expect(screen.getByRole('button', { name: 'settings.theme.light' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'settings.theme.dark' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'settings.appearance.presetSepia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('ThemeCustomizationCard (#702)', () => {
  const emptyCustomization = {
    primaryColor: '',
    secondaryColor: '',
    accentColor: '',
    backgroundColor: '',
    textColor: '',
    customCss: '',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    settingsRef.current = { themeCustomization: { ...emptyCustomization } };
  });

  it('offers all five colors, each labelled and described, defaulting to the theme', () => {
    render(<AppearanceSection />);
    for (const key of [
      'primaryColor',
      'secondaryColor',
      'accentColor',
      'backgroundColor',
      'textColor',
    ]) {
      const input = screen.getByLabelText(`settings.appearance.${key}`);
      expect(input).toHaveAttribute('type', 'color');
      expect(input).toHaveAccessibleDescription(`settings.appearance.${key}Hint`);
    }
    expect(screen.getAllByText('settings.appearance.themeDefault')).toHaveLength(5);
    expect(screen.queryByText('settings.appearance.resetAllCustomization')).toBeNull();
  });

  it('stores a picked color without dropping the other fields', () => {
    render(<AppearanceSection />);
    fireEvent.change(screen.getByLabelText('settings.appearance.primaryColor'), {
      target: { value: '#1e3a8a' },
    });
    expect(mockHandleSettingChange).toHaveBeenCalledWith('themeCustomization', {
      ...emptyCustomization,
      primaryColor: '#1e3a8a',
    });
  });

  it('keeps a non-string stored CSS payload when a color changes (preserve-first)', () => {
    const payload = { legacy: true };
    settingsRef.current = { themeCustomization: { ...emptyCustomization, customCss: payload } };
    render(<AppearanceSection />);
    expect(screen.getByLabelText('settings.appearance.customCss')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('settings.appearance.primaryColor'), {
      target: { value: '#1e3a8a' },
    });
    expect(mockHandleSettingChange).toHaveBeenCalledWith(
      'themeCustomization',
      expect.objectContaining({ primaryColor: '#1e3a8a', customCss: payload }),
    );
  });

  it('resets a single color and everything back to the theme', async () => {
    const user = userEvent.setup();
    settingsRef.current = {
      themeCustomization: { ...emptyCustomization, accentColor: '#dda15e', customCss: '.a{}' },
    };
    render(<AppearanceSection />);
    await user.click(screen.getByRole('button', { name: 'settings.appearance.resetColorAria' }));
    expect(mockHandleSettingChange).toHaveBeenLastCalledWith('themeCustomization', {
      ...emptyCustomization,
      customCss: '.a{}',
    });
    await user.click(screen.getByText('settings.appearance.resetAllCustomization'));
    expect(mockHandleSettingChange).toHaveBeenLastCalledWith(
      'themeCustomization',
      emptyCustomization,
    );
  });

  it('warns when custom text and background fall below WCAG AA contrast', () => {
    settingsRef.current = {
      themeCustomization: {
        ...emptyCustomization,
        backgroundColor: '#777777',
        textColor: '#888888',
      },
    };
    render(<AppearanceSection />);
    expect(screen.getByRole('status')).toHaveTextContent('settings.appearance.contrastWarning');
  });

  it('does not warn for a readable custom pair', () => {
    settingsRef.current = {
      themeCustomization: {
        ...emptyCustomization,
        backgroundColor: '#ffffff',
        textColor: '#111111',
      },
    };
    render(<AppearanceSection />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('bounds the custom CSS editor and explains what is stripped', () => {
    render(<AppearanceSection />);
    const editor = screen.getByLabelText('settings.appearance.customCss');
    expect(editor).toHaveAttribute('maxLength', '20000');
    expect(editor).toHaveAccessibleDescription('settings.appearance.customCssHint');
  });
});

describe('AboutSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.isTauri = false;
    h.getAppVersion.mockResolvedValue('9.9.9-test');
  });

  it('renders the about title', async () => {
    render(<AboutSection />);
    expect(screen.getByText('settings.about.title')).toBeInTheDocument();
  });

  it('renders app version information', async () => {
    render(<AboutSection />);
    // QNBS-v3: assert the exact product display name so a regression (e.g. dropping "Studio"
    // or rendering a different label that still contains "WorldScript") fails the test.
    expect(screen.getByText('WorldScript Studio')).toBeInTheDocument();
    // QNBS-v3 (CodeAnt): also assert the app version actually renders, so a version regression
    // (e.g. packageJson.version no longer shown) fails this test as its name implies.
    expect(screen.getByText(packageJson.version, { exact: false })).toBeInTheDocument();
  });

  // QNBS-v3: regression guard for the Wave 1 migration — TauriVersionLine's desktop-runtime path must actually call desktopPlatform.diagnostics.getAppVersion(), not just the web no-op path above.
  it('renders the desktop Tauri version via desktopPlatform.diagnostics.getAppVersion() in a Tauri runtime', async () => {
    h.isTauri = true;
    render(<AboutSection />);
    expect(await screen.findByText(/9\.9\.9-test/)).toBeInTheDocument();
    expect(h.getAppVersion).toHaveBeenCalledTimes(1);
  });
});

// QNBS-v3: PWAInstallCard — added to GeneralSection for persistent install access.
describe('GeneralSection — PWAInstallCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.isTauri = false;
  });

  it('renders the PWA install title on web (non-Tauri)', () => {
    render(<GeneralSection />);
    expect(screen.getByText('settings.pwa.title')).toBeInTheDocument();
  });

  it('shows the install button when isInstallable is true', () => {
    mockUsePWA.mockReturnValueOnce({
      isInstallable: true,
      isInstalled: false,
      isUpdateAvailable: false,
      isOffline: false,
      installApp: vi.fn(),
      dismissInstall: vi.fn(),
      applyUpdate: vi.fn(),
      dismissUpdate: vi.fn(),
      clearCache: vi.fn().mockResolvedValue(undefined),
    });
    render(<GeneralSection />);
    expect(screen.getByText('settings.pwa.installBtn')).toBeInTheDocument();
  });

  it('shows installed status when isInstalled is true', () => {
    mockUsePWA.mockReturnValueOnce({
      isInstallable: false,
      isInstalled: true,
      isUpdateAvailable: false,
      isOffline: false,
      installApp: vi.fn(),
      dismissInstall: vi.fn(),
      applyUpdate: vi.fn(),
      dismissUpdate: vi.fn(),
      clearCache: vi.fn().mockResolvedValue(undefined),
    });
    render(<GeneralSection />);
    expect(screen.getByText('settings.pwa.installedTitle')).toBeInTheDocument();
  });

  it('shows browser install instructions when neither installable nor installed', () => {
    render(<GeneralSection />);
    expect(screen.getByText('settings.pwa.notAvailableTitle')).toBeInTheDocument();
  });

  it('offers a waiting update, also after its message was closed (#485)', () => {
    const applyUpdate = vi.fn();
    mockUsePWA.mockReturnValueOnce({
      isInstallable: false,
      isInstalled: true,
      isUpdateAvailable: true,
      isOffline: false,
      installApp: vi.fn(),
      dismissInstall: vi.fn(),
      applyUpdate,
      dismissUpdate: vi.fn(),
      clearCache: vi.fn().mockResolvedValue(undefined),
    });
    render(<GeneralSection />);
    fireEvent.click(screen.getByRole('button', { name: 'pwa.updateNow' }));
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });

  it('shows the clear cache button in all states', () => {
    render(<GeneralSection />);
    expect(screen.getByText('settings.pwa.clearCache')).toBeInTheDocument();
  });
});
