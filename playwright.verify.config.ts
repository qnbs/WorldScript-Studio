import { defineConfig, devices } from '@playwright/test';

// QNBS-v3: the map colors for #1583, in the widths and themes the redesign is measured against. verify/ branch only.
const desktop = devices['Desktop Chrome'];
const phone = devices['Pixel 5'];
type Look = [
  name: string,
  width: number,
  scheme: 'light' | 'dark',
  locale: string,
  extraClass?: string,
  inventory?: boolean,
];
const LOOKS: Look[] = [
  ['1280-light-de', 1280, 'light', 'de'],
  ['1280-dark-de', 1280, 'dark', 'de'],
  ['1280-sepia-de', 1280, 'light', 'de', 'appearance-sepia'],
  ['1280-contrast-de', 1280, 'dark', 'de', 'accessibility-high-contrast'],
  ['1280-light-ar', 1280, 'light', 'ar'],
  ['768-light-de', 768, 'light', 'de'],
  ['390-light-de', 390, 'light', 'de'],
  ['390-dark-de', 390, 'dark', 'de'],
];

export default defineConfig({
  testDir: './tests/e2e/verify',
  testMatch: 'today.spec.ts',
  retries: 0,
  workers: 3,
  timeout: 600_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/verify',
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3000/WorldScript-Studio',
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: LOOKS.map(([name, width, colorScheme, locale, extraClass, inventory]) => ({
    name,
    metadata: { extraClass, inventory },
    use: {
      ...(width < 768 ? phone : desktop),
      viewport: { width, height: width < 768 ? 844 : width === 768 ? 1024 : 800 },
      deviceScaleFactor: width < 768 ? 2 : 1,
      colorScheme,
      locale,
    },
  })),
  webServer: {
    command: 'pnpm run dev -- --host 127.0.0.1 --port 3000',
    url: 'http://127.0.0.1:3000',
    timeout: 120_000,
  },
});
