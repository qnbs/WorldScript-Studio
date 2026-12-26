import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: 'web-update.spec.ts',
  workers: 1,
  retries: 0,
  outputDir: '../../../evidence-out',
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], serviceWorkers: 'allow', trace: 'retain-on-failure' },
});
