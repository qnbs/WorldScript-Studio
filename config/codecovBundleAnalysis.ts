// QNBS-v3 (#607): bundle uploads use GitHub OIDC or go tokenless; every token-authenticated upload got a 404, so main never had a baseline.

/*
 * Codecov Bundle Analysis options, extracted from vite.config.ts so the upload's authentication is unit-tested.
 *
 * Every upload authenticated with CODECOV_TOKEN got `404 - Not Found` from `get-pre-signed-url`, on `main` and on
 * same-repository PRs alike, since the plugin was added. Tokenless uploads from fork and Dependabot PRs succeed. So
 * `main` never had a baseline, and Codecov reported every successful PR upload as a 100% increase of the whole
 * bundle. Where the job may mint a GitHub ID token (`id-token: write`: `main` pushes and same-repository PRs), the
 * plugin authenticates with GitHub OIDC; elsewhere it uploads tokenless. It is never handed CODECOV_TOKEN.
 */

import type { Plugin } from 'vite';

export const CODECOV_BUNDLE_NAME = 'worldscript-studio-web';

export interface CodecovBundleOptions {
  enableBundleAnalysis: boolean;
  bundleName: string;
  gitService: 'github';
  telemetry: false;
  oidc?: { useGitHubOIDC: true };
  uploadOverrides?: { sha: string };
}

export function codecovBundleOptions(
  env: Record<string, string | undefined> = process.env,
): CodecovBundleOptions {
  const sha = env['CODECOV_BUNDLE_SHA']?.trim();
  return {
    // Explicit CI-only flag: a local `pnpm run analyze` never uploads.
    enableBundleAnalysis: env['CODECOV_BUNDLE_ANALYSIS'] === 'true',
    bundleName: CODECOV_BUNDLE_NAME,
    gitService: 'github',
    telemetry: false,
    // The runner sets ACTIONS_ID_TOKEN_REQUEST_URL only for jobs granted `id-token: write`.
    ...(env['ACTIONS_ID_TOKEN_REQUEST_URL']?.trim() ? { oidc: { useGitHubOIDC: true } } : {}),
    // The PR head SHA, not GitHub's merge commit, so the upload belongs to the commit reviewers see.
    ...(sha ? { uploadOverrides: { sha } } : {}),
  };
}

export type CodecovBundleAuth = 'disabled' | 'github-oidc' | 'tokenless';

export function codecovBundleAuth(options: CodecovBundleOptions): CodecovBundleAuth {
  if (!options.enableBundleAnalysis) return 'disabled';
  return options.oidc?.useGitHubOIDC ? 'github-oidc' : 'tokenless';
}

// The plugin's own log looks the same for both paths; this line shows which one a run's upload took.
export function codecovBundleAuthNotice(options: CodecovBundleOptions): Plugin {
  return {
    name: 'worldscript:codecov-bundle-auth',
    apply: 'build',
    configResolved(config) {
      const auth = codecovBundleAuth(options);
      if (auth !== 'disabled')
        config.logger.info(`[codecov-bundle] upload authentication: ${auth}`);
    },
  };
}
