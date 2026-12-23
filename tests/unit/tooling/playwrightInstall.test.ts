// @vitest-environment node
// QNBS-v3: a third-party apt source answering 403 (packages.microsoft.com, CI/CD run 49861811976) must not fail a Playwright job.
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  name?: string;
  run?: string;
  'timeout-minutes'?: number;
}

const SCRIPT = 'scripts/ci/playwright-install.sh';
const WORKFLOW_DIR = '.github/workflows';
const HELPER_CALL = /^bash scripts\/ci\/playwright-install\.sh(?: [a-z][a-z-]*)+$/;

const playwrightSteps = readdirSync(WORKFLOW_DIR)
  .filter((file) => /\.ya?ml$/.test(file))
  .flatMap((file) => {
    const workflow = parse(readFileSync(join(WORKFLOW_DIR, file), 'utf8')) as {
      jobs?: Record<string, { steps?: Step[] }>;
    };
    return Object.values(workflow.jobs ?? {}).flatMap((job) =>
      (job.steps ?? []).map((step) => ({ file, step })),
    );
  })
  .filter(({ step }) => /playwright(-install\.sh| install)/.test(String(step.run ?? '')));

// Stand-ins for the runner commands; `grep`, `mv` and `seq` stay real. The fake pnpm fails its first FAKE_FAILS calls.
const FAKES: Record<string, string> = {
  sudo: '#!/bin/sh\nexec "$@"\n',
  sleep: '#!/bin/sh\necho "sleep $*" >> "$FAKE_CALLS"\n',
  pnpm: [
    '#!/bin/sh',
    'echo "pnpm $*" >> "$FAKE_CALLS"',
    'count=$(grep -c "^pnpm " "$FAKE_CALLS")',
    'if [ "$count" -le "$FAKE_FAILS" ]; then echo "E: Failed to fetch (fake)" >&2; exit 1; fi',
    '',
  ].join('\n'),
};

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function runHelper(options: { fails?: number; args?: string[] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'playwright-install-'));
  roots.push(root);
  const bin = join(root, 'bin');
  const sources = join(root, 'apt', 'sources.list.d');
  mkdirSync(bin);
  mkdirSync(sources, { recursive: true });
  for (const [name, body] of Object.entries(FAKES)) {
    writeFileSync(join(bin, name), body);
    chmodSync(join(bin, name), 0o755);
  }
  writeFileSync(
    join(sources, 'microsoft-prod.list'),
    'deb [arch=amd64] https://packages.microsoft.com/ubuntu/26.04/prod resolute main\n',
  );
  writeFileSync(
    join(sources, 'microsoft-prod.sources'),
    'Types: deb\nURIs: https://packages.microsoft.com/ubuntu/26.04/prod\n',
  );
  writeFileSync(
    join(sources, 'ubuntu.sources'),
    'Types: deb\nURIs: http://archive.ubuntu.com/ubuntu\n',
  );
  const calls = join(root, 'calls.log');
  writeFileSync(calls, '');
  const result = spawnSync('bash', [SCRIPT, ...(options.args ?? ['chromium'])], {
    encoding: 'utf8',
    timeout: 20_000,
    killSignal: 'SIGKILL',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env['PATH'] ?? ''}`,
      APT_INSTALL_ETC: join(root, 'apt'),
      FAKE_CALLS: calls,
      FAKE_FAILS: String(options.fails ?? 0),
    },
  });
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    calls: readFileSync(calls, 'utf8').split('\n').filter(Boolean),
    sources: readdirSync(sources).sort(),
    exists: (name: string) => existsSync(join(sources, name)),
  };
}

describe('Playwright installs in the workflows', () => {
  it('run through the helper with a step timeout of at most 15 minutes', () => {
    // At least the known call sites must be found, so the scan cannot pass vacuously.
    expect(playwrightSteps.length).toBeGreaterThanOrEqual(7);
    expect(new Set(playwrightSteps.map(({ file }) => file))).toEqual(
      new Set(['ci.yml', 'storybook-debug.yml', 'verify.yml', 'voice-nightly.yml']),
    );
    for (const { file, step } of playwrightSteps) {
      const label = `${file}: ${step.name}`;
      expect(String(step.run).trim(), label).toMatch(HELPER_CALL);
      expect(step['timeout-minutes'], label).toBeLessThanOrEqual(15);
    }
  });
});

describe('playwright-install.sh', () => {
  it('sets aside only the packages.microsoft.com sources, then installs once when it succeeds', () => {
    const run = runHelper();
    expect(run.status).toBe(0);
    expect(run.sources).toEqual([
      'microsoft-prod.list.disabled',
      'microsoft-prod.sources.disabled',
      'ubuntu.sources',
    ]);
    expect(run.calls).toEqual(['pnpm exec playwright install --with-deps chromium']);
  });

  it('retries a failed install with a growing pause and succeeds on the third attempt', () => {
    const run = runHelper({ fails: 2, args: ['chromium-headless-shell'] });
    expect(run.status).toBe(0);
    expect(run.calls).toEqual([
      'pnpm exec playwright install --with-deps chromium-headless-shell',
      'sleep 20',
      'pnpm exec playwright install --with-deps chromium-headless-shell',
      'sleep 40',
      'pnpm exec playwright install --with-deps chromium-headless-shell',
    ]);
    expect(run.output).toContain('attempt 1 of 3 failed; retrying in 20s');
  });

  it('fails the step with an error after three failed attempts, without a pause after the last', () => {
    const run = runHelper({ fails: 99 });
    expect(run.status).toBe(1);
    expect(run.calls.filter((c) => c.startsWith('pnpm '))).toHaveLength(3);
    expect(run.calls.at(-1)).toMatch(/^pnpm /);
    expect(run.output).toContain('::error::Playwright install failed after 3 attempts');
  });

  it('refuses to run without a browser', () => {
    const run = runHelper({ args: [] });
    expect(run.status).toBe(2);
    expect(run.calls).toEqual([]);
    expect(run.exists('microsoft-prod.list')).toBe(true);
  });
});
