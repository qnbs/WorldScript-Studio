import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppearanceBodyClasses } from '../../../hooks/useAppearanceBodyClasses';
import type { Settings } from '../../../types';

// QNBS-v3: extracted from App.tsx — this suite proves the DOM-class/attribute sync for every branch (theme auto/dark/light, sepia color, matchMedia listener lifecycle, portal/writing-surface/accessibility toggles, colorblind attribute, locale dir) independently of the App component.

const baseAccessibility: Settings['accessibility'] = {
  highContrast: false,
  reducedMotion: false,
  reducedTransparency: false,
  largeText: false,
  screenReader: false,
  focusIndicators: false,
  colorBlindMode: 'none',
  presetId: 'custom',
  liveRegionVerbosity: 'normal',
  comfortableTargets: false,
};

type TestSettings = Pick<
  Settings,
  'theme' | 'appearancePreset' | 'writingSurfaceStyle' | 'accessibility'
>;

function buildSettings(overrides: Partial<TestSettings> = {}): TestSettings {
  return {
    theme: 'light',
    appearancePreset: 'default',
    writingSurfaceStyle: 'textured',
    accessibility: baseAccessibility,
    ...overrides,
  };
}

interface Props {
  s: TestSettings;
  portal: boolean;
  lang: 'en' | 'de' | 'ar';
  rtl: boolean;
  page?: boolean;
}

function renderWith(
  settings: TestSettings,
  isPortalActive = false,
  language: 'en' | 'de' | 'ar' = 'en',
  enableRtlLayout = false,
  isWritingPage = false,
) {
  return renderHook(
    ({ s, portal, lang, rtl, page = isWritingPage }: Props) =>
      useAppearanceBodyClasses({
        settings: s as unknown as Settings,
        screen: { currentView: page ? 'manuscript' : 'dashboard', isPortalActive: portal },
        language: lang,
        enableRtlLayout: rtl,
      }),
    {
      initialProps: {
        s: settings,
        portal: isPortalActive,
        lang: language,
        rtl: enableRtlLayout,
      } as Props,
    },
  );
}

// Stand-in for index.css and styles/atlas.css: the browser chrome takes its color from the stylesheet.
const SURFACES = `
  body { --sc-surface-base: #111322; }
  body.light-theme { --sc-surface-base: #eff2f7; }
  body.dark-theme.appearance-sepia { --sc-surface-base: #1c1308; }
  body.light-theme.appearance-sepia { --sc-surface-base: #efe6cf; }
  body.light-theme.writing-page { --sc-surface-base: #ffffff; }
`;

beforeEach(() => {
  document.body.className = '';
  document.documentElement.className = '';
  document.documentElement.removeAttribute('lang');
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('data-colorblind');
  document.body.removeAttribute('style');
  document.head.innerHTML = `<meta name="theme-color" content="#000000"><style>${SURFACES}</style>`;
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useAppearanceBodyClasses — theme', () => {
  it('applies dark-theme and the default dark theme-color for an explicit dark theme', () => {
    renderWith(buildSettings({ theme: 'dark' }));
    expect(document.body.classList.contains('dark-theme')).toBe(true);
    expect(document.body.classList.contains('light-theme')).toBe(false);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#111322',
    );
    expect(localStorage.getItem('worldscript-theme')).toBe('dark');
  });

  it('applies light-theme and the default light theme-color for an explicit light theme', () => {
    renderWith(buildSettings({ theme: 'light' }));
    expect(document.body.classList.contains('light-theme')).toBe(true);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#eff2f7',
    );
    expect(localStorage.getItem('worldscript-theme')).toBe('light');
  });

  it('uses the sepia-specific theme-color for dark and light sepia', () => {
    const { rerender } = renderWith(buildSettings({ theme: 'dark', appearancePreset: 'sepia' }));
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#1c1308',
    );

    rerender({
      s: buildSettings({ theme: 'light', appearancePreset: 'sepia' }),
      portal: false,
      lang: 'en',
      rtl: false,
    });
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#efe6cf',
    );
  });

  it('reads the system preference and reacts to a live matchMedia change for theme "auto"', () => {
    let changeHandler: ((e: MediaQueryListEvent) => void) | undefined;
    const removeEventListener = vi.fn();
    const addEventListener = vi.fn((event: string, handler: (e: MediaQueryListEvent) => void) => {
      if (event === 'change') changeHandler = handler;
    });
    // QNBS-v3: per-query lists like a real browser; the theme listener must not be confused with the prefers-contrast one.
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) =>
        query === '(prefers-color-scheme: dark)'
          ? { matches: true, addEventListener, removeEventListener }
          : { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() },
      ),
    );

    const { unmount } = renderWith(buildSettings({ theme: 'auto' }));
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(document.body.classList.contains('dark-theme')).toBe(true);

    changeHandler?.({ matches: false } as MediaQueryListEvent);
    expect(document.body.classList.contains('light-theme')).toBe(true);

    unmount();
    // QNBS-v3: asserts the SAME callback reference is removed, not merely "some function" — catches a class of leak where a differently-identitied handler is passed to removeEventListener.
    expect(removeEventListener).toHaveBeenCalledWith('change', changeHandler);
  });

  it('does not throw when the theme-color meta tag is absent', () => {
    document.head.innerHTML = '';
    expect(() => renderWith(buildSettings({ theme: 'dark' }))).not.toThrow();
  });
});

describe('useAppearanceBodyClasses — presentation toggles', () => {
  it('toggles appearance-sepia only for the sepia preset', () => {
    const { rerender } = renderWith(buildSettings({ appearancePreset: 'sepia' }));
    expect(document.body.classList.contains('appearance-sepia')).toBe(true);
    rerender({
      s: buildSettings({ appearancePreset: 'default' }),
      portal: false,
      lang: 'en',
      rtl: false,
    });
    expect(document.body.classList.contains('appearance-sepia')).toBe(false);
  });

  it('toggles portal-active from isPortalActive', () => {
    renderWith(buildSettings(), true);
    expect(document.body.classList.contains('portal-active')).toBe(true);
  });

  it('removes portal-active on unmount so a later mount never inherits stale decoration', () => {
    const { unmount } = renderWith(buildSettings(), true);
    expect(document.body.classList.contains('portal-active')).toBe(true);
    unmount();
    expect(document.body.classList.contains('portal-active')).toBe(false);
  });

  it('renders every style except textured as the plain surface', () => {
    const { rerender } = renderWith(buildSettings({ writingSurfaceStyle: 'plain' }));
    expect(document.body.classList.contains('writing-surface-plain')).toBe(true);
    const future = 'paper' as Settings['writingSurfaceStyle'];
    rerender({
      s: buildSettings({ writingSurfaceStyle: future }),
      portal: false,
      lang: 'en',
      rtl: false,
    });
    expect(document.body.classList.contains('writing-surface-plain')).toBe(true);
    rerender({
      s: buildSettings({ writingSurfaceStyle: 'textured' }),
      portal: false,
      lang: 'en',
      rtl: false,
    });
    expect(document.body.classList.contains('writing-surface-plain')).toBe(false);
  });
});

describe('useAppearanceBodyClasses — accessibility', () => {
  it('toggles high-contrast, reduced-motion, and reduced-transparency independently', () => {
    renderWith(
      buildSettings({
        accessibility: {
          ...baseAccessibility,
          highContrast: true,
          reducedMotion: true,
          reducedTransparency: true,
        },
      }),
    );
    expect(document.body.classList.contains('accessibility-high-contrast')).toBe(true);
    expect(document.body.classList.contains('worldscript-reduced-motion')).toBe(true);
    expect(document.body.classList.contains('worldscript-reduced-transparency')).toBe(true);
  });

  it('applies the motor/screen-reader cluster onto documentElement and body', () => {
    renderWith(
      buildSettings({
        accessibility: {
          ...baseAccessibility,
          largeText: true,
          screenReader: true,
          focusIndicators: true,
          comfortableTargets: true,
        },
      }),
    );
    expect(document.documentElement.classList.contains('worldscript-large-text')).toBe(true);
    expect(document.body.classList.contains('worldscript-screen-reader')).toBe(true);
    expect(document.body.classList.contains('worldscript-focus-indicators')).toBe(true);
    expect(document.body.classList.contains('accessibility-comfortable-targets')).toBe(true);
  });

  it('sets data-colorblind for a real mode and removes it for "none"', () => {
    const { rerender } = renderWith(
      buildSettings({ accessibility: { ...baseAccessibility, colorBlindMode: 'protanopia' } }),
    );
    expect(document.documentElement.getAttribute('data-colorblind')).toBe('protanopia');

    rerender({
      s: buildSettings({ accessibility: { ...baseAccessibility, colorBlindMode: 'none' } }),
      portal: false,
      lang: 'en',
      rtl: false,
    });
    expect(document.documentElement.hasAttribute('data-colorblind')).toBe(false);
  });
});

describe('useAppearanceBodyClasses — locale', () => {
  it('sets lang and ltr dir for a non-RTL locale', () => {
    renderWith(buildSettings(), false, 'en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('sets rtl dir for a genuinely RTL locale', () => {
    renderWith(buildSettings(), false, 'ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('forces rtl when enableRtlLayout overrides a non-RTL locale', () => {
    renderWith(buildSettings(), false, 'en', true);
    expect(document.documentElement.dir).toBe('rtl');
  });
});

describe('theme customization (#702)', () => {
  const custom = (overrides: Partial<Settings['themeCustomization']>) =>
    ({
      ...buildSettings(),
      themeCustomization: {
        primaryColor: '',
        secondaryColor: '',
        accentColor: '',
        backgroundColor: '',
        textColor: '',
        customCss: '',
        ...overrides,
      },
    }) as unknown as TestSettings;

  afterEach(() => {
    document.body.removeAttribute('style');
    document.body.removeAttribute('data-custom-highlight');
    document.getElementById('worldscript-user-css')?.remove();
  });

  it('applies custom colors as body-level design tokens and removes them on reset', () => {
    const { rerender } = renderWith(
      custom({ primaryColor: '#1e3a8a', backgroundColor: '#fefae0' }),
    );
    expect(document.body.style.getPropertyValue('--sc-accent')).toBe('#1e3a8a');
    expect(document.body.style.getPropertyValue('--sc-bg')).toBe('#fefae0');
    rerender({ s: custom({}), portal: false, lang: 'en', rtl: false });
    expect(document.body.style.getPropertyValue('--sc-accent')).toBe('');
    expect(document.body.style.getPropertyValue('--sc-bg')).toBe('');
  });

  it('applies an explicit color even when it equals a former default', () => {
    renderWith(custom({ primaryColor: '#3b82f6' }));
    expect(document.body.style.getPropertyValue('--sc-accent')).toBe('#3b82f6');
  });

  it('pauses custom colors for the OS-level prefers-contrast: more', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === '(prefers-contrast: more)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      renderWith(custom({ primaryColor: '#1e3a8a', backgroundColor: '#eff2f7' }));
      expect(document.body.style.getPropertyValue('--sc-accent')).toBe('');
      expect(document.body.style.getPropertyValue('--sc-border-focus')).toBe('');
    } finally {
      window.matchMedia = original;
    }
  });

  it('pauses custom colors for high contrast but keeps the user stylesheet', () => {
    renderWith({
      ...custom({
        primaryColor: '#eff2f7',
        backgroundColor: '#eff2f7',
        accentColor: '#dda15e',
        customCss: '.p { color: red; }',
      }),
      accessibility: { ...baseAccessibility, highContrast: true },
    });
    expect(document.body.hasAttribute('data-custom-highlight')).toBe(false);
    expect(document.body.style.getPropertyValue('--sc-accent')).toBe('');
    expect(document.body.style.getPropertyValue('--sc-surface-base')).toBe('');
    expect(document.getElementById('worldscript-user-css')?.textContent).toContain('.p');
  });

  it('marks the body for the custom highlight rule only when an accent color is set', () => {
    const { rerender } = renderWith(custom({ accentColor: '#dda15e' }));
    expect(document.body.hasAttribute('data-custom-highlight')).toBe(true);
    rerender({ s: custom({}), portal: false, lang: 'en', rtl: false });
    expect(document.body.hasAttribute('data-custom-highlight')).toBe(false);
  });

  it('manages one sanitized user stylesheet and removes it when the CSS is cleared', () => {
    const { rerender } = renderWith(
      custom({ customCss: '@import url(https://x.example/a.css); .p { color: red; }' }),
    );
    const style = document.getElementById('worldscript-user-css');
    expect(style?.textContent).toContain('.p { color: red; }');
    expect(style?.textContent).not.toContain('@import');
    rerender({ s: custom({ customCss: '' }), portal: false, lang: 'en', rtl: false });
    expect(document.getElementById('worldscript-user-css')).toBeNull();
  });

  it('writes a custom background into every theme-color tag', () => {
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
    const dark = document.head.appendChild(document.createElement('meta'));
    dark.setAttribute('name', 'theme-color');
    dark.setAttribute('media', '(prefers-color-scheme: dark)');
    const light = document.head.appendChild(document.createElement('meta'));
    light.setAttribute('name', 'theme-color');
    light.setAttribute('media', '(prefers-color-scheme: light)');
    renderWith(custom({ backgroundColor: '#fefae0' }));
    expect(dark.getAttribute('content')).toBe('#fefae0');
    expect(light.getAttribute('content')).toBe('#fefae0');
    dark.remove();
    light.remove();
  });

  it('restores the theme chrome color when the custom background is cleared', () => {
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
    const meta = document.head.appendChild(document.createElement('meta'));
    meta.setAttribute('name', 'theme-color');
    const { rerender } = renderWith({ ...custom({ backgroundColor: '#fefae0' }), theme: 'light' });
    expect(meta.getAttribute('content')).toBe('#fefae0');
    rerender({ s: { ...custom({}), theme: 'light' }, portal: false, lang: 'en', rtl: false });
    expect(meta.getAttribute('content')).toBe('#eff2f7');
    meta.remove();
  });
});

describe('useAppearanceBodyClasses — approved manuscript view', () => {
  const chromeColor = () =>
    document.querySelector('meta[name="theme-color"]')?.getAttribute('content');

  it('keeps its own colors while it is open and gives them back on leaving', () => {
    const s = buildSettings({ theme: 'light' });
    const { rerender } = renderWith(s, false, 'en', false, true);
    expect(document.body.classList.contains('writing-page')).toBe(true);
    expect(chromeColor()).toBe('#ffffff');

    rerender({ s, portal: false, lang: 'en', rtl: false, page: false });
    expect(document.body.classList.contains('writing-page')).toBe(false);
    expect(chromeColor()).toBe('#eff2f7');
  });

  it('does not claim the welcome screen when the manuscript was the last view', () => {
    renderWith(buildSettings({ theme: 'dark' }), true, 'en', false, true);
    expect(document.body.classList.contains('writing-page')).toBe(false);
    expect(chromeColor()).toBe('#111322');
  });
});
