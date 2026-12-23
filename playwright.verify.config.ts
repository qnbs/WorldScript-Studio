import { defineConfig, devices } from '@playwright/test';

// QNBS-v3: walks one flow in every presentation a writer can meet: German and English, light and dark, phone and desktop. See .agents/skills/verify/SKILL.md.
const DEVICES = { desktop: devices['Desktop Chrome'], phone: devices['Pixel 5'] };

export default defineConfig({
  testDir: './tests/e2e/verify',
  forbidOnly: true,
  // No retries: a flow that works only sometimes is a finding.
  retries: 0,
  workers: 2,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/verify',
  reporter: [['list'], ['html', { outputFolder: 'tests/e2e/html-report', open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:3000/WorldScript-Studio', trace: 'retain-on-failure' },
  projects: Object.entries(DEVICES).flatMap(([device, preset]) =>
    (['light', 'dark'] as const).flatMap((colorScheme) =>
      ['de', 'en'].map((locale) => ({
        name: `${device}-${colorScheme}-${locale}`,
        use: { ...preset, colorScheme, locale },
      })),
    ),
  ),
  webServer: {
    command: 'pnpm run dev -- --host 127.0.0.1 --port 3000',
    url: 'http://127.0.0.1:3000',
    timeout: 120_000,
  },
});
