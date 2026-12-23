import { defineConfig, devices } from '@playwright/test';

// Evidence only (#1323, #332): the manuscript scaling scenario against the production web build served by
// `vite preview` (base /WorldScript-Studio/, as on GitHub Pages), one worker, no retries, never part of the
// routine E2E run (the spec skips itself without PERF_WORDS).
const viewport = { width: 1600, height: 1000 };

export default defineConfig({
  testDir: '.',
  testMatch: process.env['STARTUP_LABEL']
    ? 'paste-isolation.spec.ts'
    : 'manuscript-scaling.spec.ts',
  timeout: 60 * 60_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173/WorldScript-Studio/',
    actionTimeout: 0,
    navigationTimeout: 180_000,
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
  webServer: {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
    // Playwright starts the server in the config's own directory by default; the build is at the repo root.
    cwd: '../../..',
    url: 'http://127.0.0.1:4173/WorldScript-Studio/',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
