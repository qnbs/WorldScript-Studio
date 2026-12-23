// @vitest-environment node
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EVALUATOR_PATHS, VERIFIER_PATH } from '../../scripts/check-protected-transitions.mjs';
import {
  extractJobBlock,
  extractJobIf,
  extractJobNames,
  extractLocalPathDependencies,
  extractNeeds,
  extractRustClassifiers,
  extractStepBlock,
  resolveDependencyPrefix,
} from '../utils/workflowPolicyParsers';

const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const workflowPath = fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url));
const tauriWorkflowPath = fileURLToPath(
  new URL('../../.github/workflows/tauri-build.yml', import.meta.url),
);
const setupActionPath = fileURLToPath(
  new URL('../../.github/actions/setup/action.yml', import.meta.url),
);
const cloudflareWorkflowPath = fileURLToPath(
  new URL('../../.github/workflows/deploy-cloudflare-pages.yml.disabled', import.meta.url),
);
const scheduledSecurityWorkflowPath = fileURLToPath(
  new URL('../../.github/workflows/security-scheduled.yml', import.meta.url),
);
const reviewerTrustWorkflowPath = fileURLToPath(
  new URL('../../.github/workflows/reviewer-governance-trust.yml', import.meta.url),
);
const expr = (expression: string) => `\${{ ${expression} }}`;
const tauriManifestPath = fileURLToPath(new URL('../../src-tauri/Cargo.toml', import.meta.url));
const workflowSource = readFileSync(workflowPath, 'utf8');
const tauriWorkflowSource = readFileSync(tauriWorkflowPath, 'utf8');
const setupActionSource = readFileSync(setupActionPath, 'utf8');
const cloudflareWorkflowSource = readFileSync(cloudflareWorkflowPath, 'utf8');
const scheduledSecurityWorkflowSource = readFileSync(scheduledSecurityWorkflowPath, 'utf8');
const reviewerTrustWorkflowSource = readFileSync(reviewerTrustWorkflowPath, 'utf8');

function namedStepIndex(jobBlock: string, name: string): number {
  return jobBlock.split('\n').indexOf(`      - name: ${name}`);
}

// QNBS-v3: follow relative ESM imports so a new evaluator dependency fails this test until it is locked too.
function evaluatorImportClosure(entry: string): string[] {
  const seen = new Set<string>();
  const pending = [entry];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    const source = readFileSync(`${repositoryRoot}${current}`, 'utf8');
    for (const [, specifier = ''] of source.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(?\s*)["'](\.[^"']+)["']/g,
    )) {
      pending.push(posix.normalize(posix.join(posix.dirname(current), specifier)));
    }
  }
  return [...seen];
}

// QNBS-v3: a lock line counts only when nothing before it leaves an if/loop/case/function/subshell open and it is not chained onto another command.
function isTopLevelShellCommand(lines: readonly string[], index: number): boolean {
  let depth = 0;
  for (const line of lines.slice(0, index)) {
    if (/^(?:if|for|while|until|case)\b/.exec(line) !== null || /[{(]$/.exec(line) !== null)
      depth += 1;
    if (/^(?:fi|done|esac)\b/.exec(line) !== null || /^[})]/.exec(line) !== null) depth -= 1;
  }
  const previous = lines.slice(0, index).findLast((line) => line.length > 0) ?? '';
  const chained =
    /(?:\\|&&|\|\||\|)$/.exec(previous) !== null ||
    /^(?:&&|\|\||\|)/.exec(lines[index] ?? '') !== null;
  return depth === 0 && !chained;
}

// QNBS-v3: bind node-version-file to the pnpm/setup step; a file-wide match can pass while v3 still installs Node from .nvmrc.
function pnpmSetupUsesBlock(source: string): string {
  const marker = '- uses: pnpm/setup@';
  const start = source.indexOf(marker);
  const nextStep = source.slice(start + marker.length).search(/\n[ \t]*- (?:uses|name|id):/);
  return start >= 0 && nextStep > 0 ? source.slice(start, start + marker.length + nextStep) : '';
}

const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'),
) as {
  packageManager: string;
};
const tauriManifestSource = readFileSync(tauriManifestPath, 'utf8');

// QNBS-v3: Keep CI path and deployment authority policy executable against the real workflow files.
describe('CI workflow policy', () => {
  // QNBS-v3: this workflow is protected; an empty transition manifest refuses a pin change until a base-owned predecessor admits the exact bytes.
  it('keeps the reviewer trust workflow on the admitted pnpm/setup pin', () => {
    const pnpmStep = pnpmSetupUsesBlock(reviewerTrustWorkflowSource);
    expect(pnpmStep).toContain('pnpm/setup@fa36a5ef7dcdefc3a7cb25655c122e00cf6e636e # v3.1.2');
    expect(pnpmStep).toContain('install: false');
    expect(pnpmStep).toContain('node-version-file: false');
    expect(pnpmStep).not.toContain('runtime:');
    // QNBS-v3: a `version` input breaks this required check whenever the base packageManager pin moves.
    expect(pnpmStep).not.toContain('version:');
  });

  it('keeps the reviewer trust guard base-owned and data-only', () => {
    expect(reviewerTrustWorkflowSource).toContain('pull_request_target:');
    expect(reviewerTrustWorkflowSource).toContain('edited');
    expect(reviewerTrustWorkflowSource).toContain('git archive');
    expect(reviewerTrustWorkflowSource).toContain('git ls-tree');
    expect(reviewerTrustWorkflowSource).toContain('120000');
    expect(reviewerTrustWorkflowSource).toContain('REVIEWER_CONFIG_ROOT="$PR_ROOT"');
    expect(reviewerTrustWorkflowSource).toContain('REVIEWER_DEPENDENCY_ROOT="$GITHUB_WORKSPACE"');
    expect(reviewerTrustWorkflowSource).not.toContain('pull_request:');
    expect(reviewerTrustWorkflowSource).not.toContain('pull-requests: write');
  });

  // QNBS-v3: trusted roots stay under the top-level literal lock; the evaluator graph is guarded by an unconditional top-level call to the base-owned verifier whose protected set equals the real import closure.
  it('locks trusted roots and routes the evaluator graph through the base-owned verifier', () => {
    const runStart = reviewerTrustWorkflowSource.indexOf('set -euo pipefail');
    const runLines = reviewerTrustWorkflowSource
      .slice(runStart)
      .split('\n')
      .map((line) => line.trim());
    const lockPattern =
      /^git diff --quiet "\$PR_BASE_SHA" "\$PR_HEAD_SHA" -- (scripts\/\S+(?: scripts\/\S+)*) \|\| exit 1$/;
    const lockedPaths = runLines.flatMap((line, index) => {
      const paths = lockPattern.exec(line)?.[1]?.split(' ') ?? [];
      if (paths.length > 0) expect(isTopLevelShellCommand(runLines, index), line).toBe(true);
      return paths;
    });
    expect(new Set(lockedPaths)).toEqual(
      new Set(['scripts/check-reviewer-config.mjs', 'scripts/workflow-policy-check.mjs']),
    );
    const verifierCall = `node "$GITHUB_WORKSPACE/${VERIFIER_PATH}" "$PR_BASE_SHA" "$PR_HEAD_SHA"`;
    const verifierIndex = runLines.indexOf(verifierCall);
    expect(verifierIndex).toBeGreaterThan(0);
    expect(runLines.filter((line) => line.includes(VERIFIER_PATH))).toEqual([verifierCall]);
    expect(isTopLevelShellCommand(runLines, verifierIndex)).toBe(true);
    expect(new Set(EVALUATOR_PATHS)).toEqual(
      new Set(evaluatorImportClosure('scripts/check-merge-admission.mjs')),
    );
    expect(reviewerTrustWorkflowSource).not.toMatch(/\(\)\s*\{/);
    expect(reviewerTrustWorkflowSource).not.toMatch(/PR_NUMBER"?\s*=\s*"\d+"/);
    for (const bypassInput of ['PR_TITLE', 'PR_HEAD_REF', 'PR_HEAD_REPO', 'EXPECTED_']) {
      expect(reviewerTrustWorkflowSource).not.toContain(bypassInput);
    }
  });

  it('grades PRs only with the trusted base workflow-policy checker, never a PR-copy fallback', () => {
    const gate = extractStepBlock(
      extractJobBlock(workflowSource, 'workflow-policy'),
      'Workflow-policy structural gate (permissions, needs graph, action pins)',
    );
    const lines = gate.split('\n').map((line) => line.trim());
    const prBranch = lines.indexOf('if [ "$GITHUB_EVENT_NAME" = "pull_request" ]; then');
    const elseBranch = lines.indexOf('else');
    expect(lines).toContain('set -euo pipefail');
    expect(prBranch).toBeGreaterThan(0);
    expect(lines.slice(prBranch + 1, elseBranch)).toEqual([
      'WORKFLOW_POLICY_ROOT="$' + '{{ github.workspace }}" \\',
      'node "$TRUSTED_BASE_WORKSPACE/scripts/workflow-policy-check.mjs"',
    ]);
    expect(lines.filter((line) => line.startsWith('if '))).toHaveLength(1);
    expect(gate).not.toContain('TRUSTED_BASE_WORKSPACE:-');
    expect(gate).not.toContain('introducing transition');
  });

  // QNBS-v3: the first package-manager binary must be patched and explicit before repository caching/install.
  it('bootstraps the exact secure pnpm before setup-node cache or install', () => {
    const expectedVersion = packageJson.packageManager.replace('pnpm@', '');
    const pnpmStep = pnpmSetupUsesBlock(setupActionSource);
    const actionIndex = setupActionSource.indexOf('pnpm/setup@');
    const nodeIndex = setupActionSource.indexOf('actions/setup-node@');
    expect(pnpmStep).toContain('pnpm/setup@fa36a5ef7dcdefc3a7cb25655c122e00cf6e636e # v3.1.2');
    expect(pnpmStep).toContain('node-version-file: false');
    expect(pnpmStep).toContain('install: false');
    expect(pnpmStep).toContain(`version: ${expectedVersion}`);
    expect(pnpmStep).not.toContain('actions/setup-node@');
    expect(actionIndex).toBeGreaterThanOrEqual(0);
    expect(actionIndex).toBeLessThan(nodeIndex);
    expect(setupActionSource).not.toContain('corepack enable');
    // QNBS-v3: retired bootstrap must not silently reappear alongside the new one.
    expect(setupActionSource).not.toContain('pnpm/action-setup@');
    // QNBS-v3: install:false keeps the explicit "pnpm install --frozen-lockfile" step as the sole install call and its failure attribution.
    expect(setupActionSource).toContain('install: false');
    const setupToolchainIndex = setupActionSource.indexOf(
      'export npm_config_user_agent="pnpm/$(pnpm --version)"',
    );
    const setupInstallIndex = setupActionSource.indexOf('pnpm install --frozen-lockfile');
    expect(setupToolchainIndex).toBeGreaterThanOrEqual(0);
    expect(setupToolchainIndex).toBeLessThan(setupInstallIndex);

    const cloudflareToolchainIndex = cloudflareWorkflowSource.indexOf(
      'export npm_config_user_agent="pnpm/$(pnpm --version)"',
    );
    const cloudflareInstallIndex = cloudflareWorkflowSource.indexOf(
      'pnpm install --frozen-lockfile',
    );
    expect(cloudflareToolchainIndex).toBeGreaterThanOrEqual(0);
    expect(cloudflareToolchainIndex).toBeLessThan(cloudflareInstallIndex);
  });
  // QNBS-v3: this job predates the trust boundary it validates, so it duplicates the composite's pnpm bootstrap instead of using it — verify that duplicate independently.
  it('bootstraps the exact secure pnpm in the workflow-policy job itself, before the gate it validates', () => {
    const expectedVersion = packageJson.packageManager.replace('pnpm@', '');
    const policyBlock = extractJobBlock(workflowSource, 'workflow-policy');
    const pnpmStep = pnpmSetupUsesBlock(policyBlock);
    const actionIndex = policyBlock.indexOf('pnpm/setup@');
    const nodeIndex = policyBlock.indexOf('actions/setup-node@');
    expect(pnpmStep).toContain('pnpm/setup@fa36a5ef7dcdefc3a7cb25655c122e00cf6e636e # v3.1.2');
    expect(pnpmStep).toContain('node-version-file: false');
    expect(pnpmStep).toContain(`version: ${expectedVersion}`);
    expect(pnpmStep).toContain('install: false');
    expect(pnpmStep).not.toContain('actions/setup-node@');
    expect(actionIndex).toBeGreaterThanOrEqual(0);
    expect(actionIndex).toBeLessThan(nodeIndex);
    expect(policyBlock).not.toContain('pnpm/action-setup@');
    expect(policyBlock).not.toContain('corepack enable');
    // QNBS-v3: the pnpm/setup swap must not weaken this job's no-lifecycle-scripts install hardening.
    expect(policyBlock).toContain(
      'pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile',
    );
  });
  // QNBS-v3: preserve first-attempt Vitest failures as visible CI evidence instead of masking flakes with retries.
  it('runs Vitest once so first-attempt failures cannot be hidden by retry', () => {
    const vitestRun = workflowSource.match(/run:\s*pnpm exec vitest run[^\n]*/)?.[0];
    expect(vitestRun).toBeDefined();
    expect(vitestRun).not.toContain('--retry');
  });

  // QNBS-v3: keep the shared CSP generator drift check in the authoritative cloud quality gate.
  it('runs the CSP generator drift check in the cloud quality gate', () => {
    expect(workflowSource).toContain('run: pnpm run csp:verify');
  });

  it('covers every local Tauri path dependency with the Tauri classifier', () => {
    const { tauri } = extractRustClassifiers(workflowSource);
    for (const dependencyPath of extractLocalPathDependencies(tauriManifestSource)) {
      const prefix = resolveDependencyPrefix(dependencyPath, tauriManifestPath, repositoryRoot);
      expect(
        tauri.test(`${prefix}__local_dependency_probe__`),
        `Tauri path dependency ${dependencyPath} resolves to ${prefix}, but ${workflowPath} does not classify that prefix`,
      ).toBe(true);
    }
  });

  it('classifies the representative changed-file sets correctly', () => {
    const { tauri, crates } = extractRustClassifiers(workflowSource);
    const cases = [
      ['src-tauri/src/lib.rs', true, false],
      ['crates/worldscript-project/src/validate.rs', true, true],
      ['crates/worldscript-project/Cargo.toml', true, true],
      ['crates/Cargo.lock', true, true],
      ['.github/workflows/ci.yml', true, true],
      ['components/App.tsx', false, false],
    ] as const;

    for (const [filePath, expectedTauri, expectedCrates] of cases) {
      expect(tauri.test(filePath), `${filePath} Tauri classification`).toBe(expectedTauri);
      expect(crates.test(filePath), `${filePath} Core classification`).toBe(expectedCrates);
    }
  });

  it('keeps deployment transitively downstream of ci-success', () => {
    const needsByJob = new Map(
      extractJobNames(workflowSource).map((jobName) => [
        jobName,
        extractNeeds(workflowSource, jobName),
      ]),
    );
    const visited = new Set<string>();
    const visit = (jobName: string): void => {
      if (visited.has(jobName)) return;
      visited.add(jobName);
      for (const dependency of needsByJob.get(jobName) ?? []) visit(dependency);
    };

    visit('deploy');
    expect(visited).toContain('ci-success');
  });

  // QNBS-v3 (#522): deploy's default success() gate inherits skip-propagation from pr-size/rust-tauri/core-rust being legitimately skipped on push, even though ci-success itself computed 'success' — always() overrides that and makes ci-success.result the real gate.
  it('gates deploy on ci-success.result explicitly via always()+!cancelled(), not implicit success()', () => {
    const deployBlock = extractJobBlock(workflowSource, 'deploy');
    const deployIf = extractJobIf(deployBlock);
    expect(extractNeeds(workflowSource, 'deploy')).toEqual(['ci-success']);
    // QNBS-v3 (#522): main push has pr-size/rust-tauri/core-rust legitimately skipped and ci-success == success — deploy must still be eligible, not silently skipped by GHA's default chain propagation.
    expect(deployIf).toContain('always()');
    expect(deployIf).toContain('!cancelled()');
    expect(deployIf).toMatch(/github\.ref == 'refs\/heads\/main'/);
    expect(deployIf).toMatch(/github\.event_name != 'pull_request'/);
    expect(deployIf).toMatch(/needs\.ci-success\.result == 'success'/);
    expect(deployIf).toMatch(
      /always\(\)[\s\S]+!cancelled\(\)[\s\S]+github\.ref == 'refs\/heads\/main'[\s\S]+github\.event_name != 'pull_request'[\s\S]+needs\.ci-success\.result == 'success'/,
    );
  });

  // QNBS-v3: Keep every unconditional CI job explicitly required or advisory so deploy cannot false-green.
  it('keeps required and advisory job authority explicit', () => {
    const ciSuccessBlock = extractJobBlock(workflowSource, 'ci-success');
    expect(ciSuccessBlock).toContain(
      'Every unconditional job is either required here or explicitly advisory',
    );
    expect(extractNeeds(workflowSource, 'ci-success')).toEqual([
      'workflow-policy',
      'pr-size',
      'security',
      'signatures',
      'quality',
      'changes',
      'rust-tauri',
      'core-rust',
      'secure-store-platform',
      'build',
      'e2e',
      'browser-quality',
    ]);
    expect(ciSuccessBlock).toMatch(/\$\{\{\s*needs\.signatures\.result\s*\}\}/);
    expect(ciSuccessBlock).toMatch(/\$\{\{\s*needs\.browser-quality\.result\s*\}\}/);
    // R-15 platform evidence gates like core-rust: success required, skipped only when crates/ is untouched.
    expect(ciSuccessBlock).toMatch(
      /needs\.secure-store-platform\.result \}\}" != "success" \] && \[ "\$\{\{ needs\.secure-store-platform\.result \}\}" != "skipped" \]/,
    );

    for (const jobName of ['e2e-deep', 'storybook']) {
      const jobBlock = extractJobBlock(workflowSource, jobName);
      expect(jobBlock).toMatch(/^ {4}continue-on-error: true$/m);
    }
  });

  // QNBS-v3: Keep unchanged-main vulnerability detection isolated, least-privilege, and fail-closed.
  it('keeps the scheduled OSV scan deterministic and actionable', () => {
    const scheduledJob = extractJobBlock(scheduledSecurityWorkflowSource, 'scheduled-osv');
    const scanStep = extractStepBlock(scheduledJob, 'Scan dependency lockfiles');
    const summaryStep = extractStepBlock(scheduledJob, 'Summarize OSV findings');
    const enforcementStep = extractStepBlock(scheduledJob, 'Enforce scheduled OSV result');

    expect(scheduledSecurityWorkflowSource).toMatch(
      /^on:\n {2}schedule:\n {4}- cron: '17 3 \* \* \*'\n {2}workflow_dispatch:\s*$/m,
    );
    expect(scheduledSecurityWorkflowSource).toMatch(/^permissions:\n {2}contents: read\s*$/m);
    expect(scheduledSecurityWorkflowSource).toContain(
      'concurrency:\n  group: scheduled-security-scan\n  cancel-in-progress: true',
    );
    expect(scheduledSecurityWorkflowSource).not.toMatch(/^\s*security-events:\s*write\s*$/m);
    expect(scanStep).toContain('id: osv');
    expect(scanStep).toContain('continue-on-error: true');
    // QNBS-v3: anchor the pin to the step-level `uses:` key; raw text would also match a comment or a nested scalar.
    expect(scanStep).toMatch(
      /^ {8}uses: google\/osv-scanner-action\/osv-scanner-action@b1d267aea5211fa648d9d442fa64b90dbdcbdd36 # v2\.7\.0$/m,
    );
    for (const lockfile of ['pnpm-lock.yaml', 'src-tauri/Cargo.lock', 'crates/Cargo.lock']) {
      expect(scanStep).toContain(`--lockfile=${lockfile}`);
    }
    expect(scanStep).toContain('--config=src-tauri/osv-scanner.toml');
    expect(scanStep).toContain('--format=json');
    expect(scanStep).toContain('--output-file=osv-results.json');
    expect(summaryStep).toContain('GITHUB_STEP_SUMMARY');
    expect(summaryStep).toContain('process.env.GITHUB_WORKSPACE');
    expect(enforcementStep).toContain('SCANNER_OUTCOME');
    expect(enforcementStep).toMatch(
      /if \[ "\$SCANNER_OUTCOME" != "success" \]; then[\s\S]+?exit 1\n\s+fi/,
    );
    expect(enforcementStep).toMatch(
      /if \[ ! -s "\$GITHUB_WORKSPACE\/osv-results\.json" \]; then[\s\S]+?exit 1\n\s+fi/,
    );
  });
});

// QNBS-v3: keep desktop publication causally downstream of independently verified annotated tags.
describe('Tauri release workflow policy', () => {
  it('runs the signature verifier only for real version-tag pushes with read-only access', () => {
    const verifier = extractJobBlock(tauriWorkflowSource, 'verify-release-tag');
    expect(verifier).toMatch(
      /^ {4}if: >-\n {6}\$\{\{ github\.event_name == 'push' && github\.ref_type == 'tag' && startsWith\(github\.ref, 'refs\/tags\/v'\) \}\}$/m,
    );
    // QNBS-v3 (#1206): the verifier runs from a pinned protected-main checkout, never from the tag under verification.
    expect(verifier).toContain('path: trusted-verifier');
    expect(verifier).toContain('working-directory: trusted-verifier');
    expect(verifier).toMatch(
      /verified-tag-sha: \$\{\{ steps\.verify\.outputs\.verified-tag-sha \}\}/,
    );
    expect(verifier).toContain('scripts/signing/verify-github-signatures.mjs');
    expect(verifier).toMatch(/^ {4}permissions:\n {6}contents: read\s*$/m);
    expect(verifier).not.toContain('workflow_dispatch');
  });

  it('requires successful tag verification before tagged bundles, while allowing manual builds', () => {
    const bundle = extractJobBlock(tauriWorkflowSource, 'bundle');
    expect(extractNeeds(tauriWorkflowSource, 'bundle')).toEqual([
      'verify-release-tag',
      'parity-preflight',
    ]);
    expect(bundle).toContain('always()');
    expect(bundle).toContain('!cancelled()');
    expect(bundle).toMatch(/github\.event_name == 'workflow_dispatch'/);
    expect(bundle).toMatch(/needs\.verify-release-tag\.result == 'success'/);
    // QNBS-v3 (#1206): a tagged build also needs the verified tag target to equal the event SHA before signing secrets are used.
    expect(bundle).toMatch(
      /needs\.verify-release-tag\.result == 'success'\s*&&\s*needs\.verify-release-tag\.outputs\.verified-tag-sha == github\.sha/,
    );
    expect(bundle).toMatch(
      /always\(\)\s*&&\s*!cancelled\(\)[\s\S]+github\.event_name == 'workflow_dispatch'[\s\S]+needs\.verify-release-tag\.result == 'success'/,
    );
    expect(bundle).toContain('Skip updater signing for workflow_dispatch test builds');
  });

  it('requires the plugin parity preflight to pass before bundling, and never runs it against an unverified tag', () => {
    const bundle = extractJobBlock(tauriWorkflowSource, 'bundle');
    const preflight = extractJobBlock(tauriWorkflowSource, 'parity-preflight');
    // bundle requires both gates independently, with parity-preflight's success required
    // structurally BEFORE the workflow_dispatch/tag OR branch — not nested inside it, where an
    // OR would let a manual build bypass the parity check entirely.
    expect(extractJobIf(bundle)).toMatch(
      /always\(\)\s*&&\s*!cancelled\(\)\s*&&\s*needs\.parity-preflight\.result == 'success'\s*&&\s*\([\s\S]+github\.event_name == 'workflow_dispatch'[\s\S]+needs\.verify-release-tag\.result == 'success'/,
    );
    // parity-preflight itself never checks out/runs against a tag that failed signature
    // verification — it depends on verify-release-tag, with the manual-build exception
    // structurally OR'd (not AND'd, which would also skip it on every manual dispatch build).
    expect(extractNeeds(tauriWorkflowSource, 'parity-preflight')).toEqual(['verify-release-tag']);
    expect(extractJobIf(preflight)).toMatch(
      /always\(\)\s*&&\s*!cancelled\(\)\s*&&\s*\(\s*github\.event_name == 'workflow_dispatch'\s*\|\|\s*needs\.verify-release-tag\.result == 'success'/,
    );
    expect(preflight).toContain('scripts/check-tauri-plugin-versions.mjs');
    expect(preflight).not.toContain('pnpm install');
    expect(preflight).toMatch(/^ {4}permissions:\n {6}contents: read\s*$/m);
  });

  it('limits the updater-key preflight to workflow_dispatch on exact protected main and verifies both signature directions', () => {
    const preflight = extractJobBlock(tauriWorkflowSource, 'updater-signing-preflight');
    expect(extractJobIf(preflight).trim()).toBe(
      `\${{ github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' }}`,
    );
    expect(preflight).toContain(`ref: ${expr('github.sha')}`);
    expect(preflight).toMatch(/^ {4}permissions:\n {6}contents: read\s*$/m);
    expect(preflight).toContain(
      `TAURI_SIGNING_PRIVATE_KEY: ${expr('secrets.TAURI_SIGNING_PRIVATE_KEY')}`,
    );
    expect(preflight).toContain(
      `TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${expr('secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD')}`,
    );
    const signer = extractStepBlock(
      preflight,
      'Sign and cryptographically verify the configured updater key',
    );
    expect(
      signer
        .split('\n')
        .filter((line) =>
          /^ {10}cargo run --locked --manifest-path src-tauri\/Cargo\.toml --example verify-updater-artifact -- "\$PROBE" "\$PROBE\.sig"(?: |$)/.test(
            line,
          ),
        ),
    ).toEqual([
      '          cargo run --locked --manifest-path src-tauri/Cargo.toml --example verify-updater-artifact -- "$PROBE" "$PROBE.sig"',
      '          cargo run --locked --manifest-path src-tauri/Cargo.toml --example verify-updater-artifact -- "$PROBE" "$PROBE.sig" --expect-failure --tamper',
      '          cargo run --locked --manifest-path src-tauri/Cargo.toml --example verify-updater-artifact -- "$PROBE" "$PROBE.sig" --expect-failure --wrong-key',
    ]);
    expect(preflight).not.toContain('upload-artifact');
    expect(preflight).not.toContain('contents: write');
  });

  it('cryptographically verifies every tagged platform bundle sidecar before artifact upload', () => {
    const bundle = extractJobBlock(tauriWorkflowSource, 'bundle');
    const verificationStart = bundle.indexOf(
      'name: Cryptographically verify signed bundle artifacts',
    );
    const uploadStart = bundle.indexOf('name: Upload bundle directory');
    const verification = bundle.slice(verificationStart, uploadStart);
    const versionToken = '$' + '{VERSION}';

    expect(verificationStart).toBeGreaterThan(-1);
    expect(uploadStart).toBeGreaterThan(verificationStart);
    expect(verification).toContain("github.event_name == 'push'");
    expect(verification).toContain("github.ref_type == 'tag'");
    expect(verification).toContain('--example verify-updater-artifact');
    expect(verification).toContain('local dotted_name="$' + '{name// /.}"');
    expect(verification).toContain('-name "$name" -o -name "$dotted_name"');
    expect(verification).toContain(`WorldScript Studio_${versionToken}_amd64.deb`);
    expect(verification).toContain(`WorldScript Studio-${versionToken}-1.x86_64.rpm`);
    expect(verification).toContain(`WorldScript Studio_${versionToken}_amd64.AppImage`);
    expect(verification).toContain(`WorldScript Studio_${versionToken}_x64-setup.exe`);
    expect(verification).toContain(`WorldScript Studio_${versionToken}_x64_en-US.msi`);
    expect(verification).toContain('WorldScript Studio.app.tar.gz');
  });

  it('fails closed on missing upload files and validates a complete draft before public release', () => {
    const bundle = extractJobBlock(tauriWorkflowSource, 'bundle');
    const release = extractJobBlock(tauriWorkflowSource, 'release');
    const publish = extractStepBlock(release, 'Publish the verified complete draft');
    expect(bundle).toContain('if-no-files-found: error');
    expect(release).toContain('release-assets-guard.mjs assets');
    expect(release).toContain('release-assets-guard.mjs generate');
    expect(release).toContain('release-assets-guard.mjs validate');
    expect(release).toContain('draft: true');
    expect(release).toContain('id: stage_release');
    expect(release).toContain('steps.stage_release.outputs.id');
    expect(release).toContain('overwrite_files: true');
    expect(release).toContain('release-assets-guard.mjs remote');
    expect(release).toContain('merge-multiple: false');
    expect(release).toContain('gh api --method PATCH');
    const publishedTagGuard = extractStepBlock(release, 'Refuse to overwrite a published release');
    expect(publishedTagGuard).toContain('/releases?per_page=100');
    expect(publishedTagGuard).toContain(
      'a published release already exists for this tag; refusing overwrite',
    );
    const releaseStepIndexes = [
      namedStepIndex(release, 'Generate and validate every signed updater manifest entry'),
      namedStepIndex(release, 'Refuse to overwrite a published release'),
      namedStepIndex(release, 'Stage GitHub Release as a draft'),
      namedStepIndex(
        release,
        'Verify the complete uploaded draft asset inventory and SHA-256 digests',
      ),
      namedStepIndex(release, 'Publish the verified complete draft'),
      namedStepIndex(release, 'Verify published release state and final asset inventory'),
    ];
    expect(releaseStepIndexes.every((index) => index >= 0)).toBe(true);
    expect(releaseStepIndexes).toEqual([...releaseStepIndexes].sort((left, right) => left - right));
    const publishLines = publish.split('\n').map((line) => line.trimStart());
    const assetFetchIndex = publishLines.findIndex((line) =>
      line.startsWith('gh api --paginate --jq'),
    );
    expect(assetFetchIndex).toBeGreaterThanOrEqual(0);
    expect(publishLines[assetFetchIndex + 1]).toContain(
      '/releases/$RELEASE_ID/assets?per_page=100',
    );
    expect(publishLines[assetFetchIndex + 1]).toContain(
      '$RUNNER_TEMP/prepublish-release-assets.tsv',
    );
    const prepublishIndexes = [
      assetFetchIndex,
      publishLines.findIndex((line) =>
        line.startsWith('node scripts/release-assets-guard.mjs remote'),
      ),
      publishLines.findIndex((line) => line.startsWith('gh api --method PATCH')),
    ];
    expect(prepublishIndexes.every((index) => index >= 0)).toBe(true);
    expect(prepublishIndexes).toEqual([...prepublishIndexes].sort((left, right) => left - right));
    expect(publish).toContain('/releases/$RELEASE_ID/assets?per_page=100');
    expect(release).not.toContain('/releases/tags/$TAG');
    expect(release).not.toContain('gh release upload');
  });

  it('keeps release publication tag-only and downstream of bundle output', () => {
    const release = extractJobBlock(tauriWorkflowSource, 'release');
    expect(extractNeeds(tauriWorkflowSource, 'release')).toEqual([
      'bundle',
      'security-audit',
      'verify-release-tag',
      'container-precheck',
    ]);
    // QNBS-v3 (#911, #1206, #1219): protected tag push, verifier proof for the event SHA, the exact-commit container precheck AND an exact-SHA security audit success; tests/unit/tooling/releaseSecurityGate.test.ts covers the weakened variants.
    expect(release).toMatch(
      /^ {4}if: >-\n {6}\$\{\{ github\.event_name == 'push' && github\.ref_type == 'tag' && startsWith\(github\.ref, 'refs\/tags\/v'\) && needs\.verify-release-tag\.result == 'success' && needs\.verify-release-tag\.outputs\.verified-tag-sha == github\.sha && needs\.container-precheck\.result == 'success' && needs\.container-precheck\.outputs\.prechecked-sha == github\.sha && needs\.security-audit\.result == 'success' && needs\.security-audit\.outputs\.audited-sha == github\.sha \}\}$/m,
    );
    expect(release).not.toContain('workflow_dispatch');
    expect(release).toContain('body_path: release-notes.md');
    expect(release).toContain('generate_release_notes: false');
    expect(release).toContain('Check out the exact audited commit');
    expect(release).not.toMatch(/ref: \$\{\{ github\.ref \}\}/);
    expect(release).toContain('Release notes claim #332 or #341 closure');
    expect(release).toContain('index($0, "## [" version "] — ")');
    expect(release).not.toContain('2026-08-23');
  });

  it('preserves the authoritative CI Success status gate', () => {
    const ciSuccess = extractJobBlock(workflowSource, 'ci-success');
    expect(ciSuccess).toContain('✅ CI Success');
    expect(workflowSource).toContain('name: ✅ CI Success');
  });

  // QNBS-v3: codecov/test-results-action is deprecated upstream in favor of the main codecov-action; guard against it creeping back in.
  it('never uses the deprecated codecov/test-results-action', () => {
    expect(workflowSource).not.toContain('test-results-action');
  });

  // QNBS-v3: one upload per test suite (unit x1 source occurrence covers both matrix legs, e2e, e2e-deep, storybook, vrt) — a sixth occurrence would mean an untracked/duplicate upload.
  it('publishes test analytics for every suite with report_type: test_results, disable_search, and !cancelled()', () => {
    const reportTypeCount = (workflowSource.match(/report_type: test_results/g) ?? []).length;
    expect(reportTypeCount).toBe(5);
    const disableSearchCount = (workflowSource.match(/disable_search: true/g) ?? []).length;
    expect(disableSearchCount).toBe(reportTypeCount);
    // QNBS-v3: a real test failure must still upload — default success() would hide it.
    const cancelledGuardCount = (
      workflowSource.match(/if: \$\{\{ !cancelled\(\) \}\}\n\s+uses: codecov\/codecov-action/g) ??
      []
    ).length;
    expect(cancelledGuardCount).toBe(reportTypeCount);
  });

  // QNBS-v3: the aggregate count above cannot tell five correct uploads from five miswired duplicates of one suite — assert each suite's own exact upload.
  it.each([
    {
      job: 'quality',
      step: 'Publish unit test results to Codecov',
      files: 'reports/junit.xml',
      flags: `unit-node\${{ matrix.node-version }}`,
      name: `unit-node\${{ matrix.node-version }}`,
    },
    {
      job: 'e2e',
      step: 'Publish E2E test results to Codecov',
      files: 'tests/e2e/results/junit.xml',
      flags: 'e2e',
      name: 'playwright-e2e',
    },
    {
      job: 'e2e-deep',
      step: 'Publish deep E2E test results to Codecov',
      files: 'tests/e2e/results/junit.xml',
      flags: 'e2e-deep',
      name: 'e2e-deep',
    },
    {
      job: 'storybook',
      step: 'Publish Storybook test results to Codecov',
      files: 'test-results/storybook-junit.xml',
      flags: 'storybook',
      name: 'storybook',
    },
    {
      job: 'browser-quality',
      step: 'Publish VRT test results to Codecov',
      files: 'tests/e2e/results/junit.xml',
      flags: 'vrt',
      name: 'vrt',
    },
  ])(
    '$job uploads its own test analytics with the correct files/flags/name',
    ({ job, step, files, flags, name }) => {
      const jobBlock = extractJobBlock(workflowSource, job);
      const uploadStep = extractStepBlock(jobBlock, step);
      expect(uploadStep).toContain(
        'uses: codecov/codecov-action@303a32d7a59b442fa8d48b6a1cc6825c09c847a5',
      );
      expect(uploadStep).toContain(`if: \${{ !cancelled() }}`);
      expect(uploadStep).toContain('report_type: test_results');
      expect(uploadStep).toContain('disable_search: true');
      expect(uploadStep).toContain(`files: ${files}`);
      expect(uploadStep).toContain(`flags: ${flags}`);
      expect(uploadStep).toContain(`name: ${name}`);
    },
  );

  // QNBS-v3: a workflow/job-wide token would reach every step, including ones that never need it.
  it('never assigns CODECOV_TOKEN at workflow or job level, only inside individual steps', () => {
    expect(workflowSource).not.toMatch(/^env:\n(?:.*\n)*?\s*CODECOV_TOKEN/m);
    for (const jobName of extractJobNames(workflowSource)) {
      const jobBlock = extractJobBlock(workflowSource, jobName);
      const jobLevelEnv = jobBlock.match(/^ {4}env:\n([\s\S]*?)(?=\n {4}\S|\n {2}\S|$)/m)?.[1];
      if (jobLevelEnv) expect(jobLevelEnv).not.toContain('CODECOV_TOKEN');
    }
  });

  // QNBS-v3: a second test run just to get JUnit would double Vitest's cost for no new coverage.
  it('runs Vitest once with both JSON and JUnit reporters at explicit paths, still without retry', () => {
    const qualityBlock = extractJobBlock(workflowSource, 'quality');
    const vitestStep = extractStepBlock(qualityBlock, 'Unit tests (Vitest, no retry)');
    expect(vitestStep).toContain('--reporter=json');
    expect(vitestStep).toContain('--reporter=junit');
    // QNBS-v3: explicit paths for both reporters — never relying on vitest.config.ts's own reporter-tuple default drifting independently of this exact command.
    expect(vitestStep).toContain('--outputFile.json=test-results.json');
    expect(vitestStep).toContain('--outputFile.junit=reports/junit.xml');
    expect(vitestStep).not.toContain('--retry');
    expect((qualityBlock.match(/pnpm exec vitest run/g) ?? []).length).toBe(1);
  });

  // QNBS-v3: the shard list and the --shard total must agree, or part of the suite silently never runs.
  it('runs every E2E shard and requires the job in the aggregator', () => {
    const e2eBlock = extractJobBlock(workflowSource, 'e2e');
    const shards =
      e2eBlock
        .match(/^ {8}shard: \[([\d, ]+)\]$/m)?.[1]
        ?.split(',')
        .map(Number) ?? [];
    const total = Number(e2eBlock.match(/--shard=\$\{\{ matrix\.shard \}\}\/(\d+)\n/)?.[1]);
    expect(total).toBeGreaterThan(1);
    expect(shards).toEqual(Array.from({ length: total }, (_, index) => index + 1));
    expect(e2eBlock).toMatch(/fail-fast: false/);
    expect(extractJobBlock(workflowSource, 'ci-success')).toMatch(/needs\.e2e\.result/);
  });

  it('builds once plain and once for the bundle report, without a Codecov upload', () => {
    const buildBlock = extractJobBlock(workflowSource, 'build');
    expect(extractStepBlock(buildBlock, 'Bundle analysis (rollup visualizer)')).toContain(
      'run: pnpm run analyze',
    );
    expect(buildBlock).not.toMatch(/codecov/i);
    // QNBS-v3: exactly one analyze/build invocation in this job — a second `vite build` would defeat the point of reusing the existing ANALYZE pass.
    expect((buildBlock.match(/run: pnpm run (build|analyze)\n/g) ?? []).length).toBe(2);
  });
});
