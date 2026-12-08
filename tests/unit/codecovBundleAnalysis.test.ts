import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CODECOV_BUNDLE_NAME, codecovBundleOptions } from '../../config/codecovBundleAnalysis';

const OIDC_URL = 'https://pipelines.actions.example/idtoken';

describe('codecovBundleOptions (#607)', () => {
  it('uploads only from the CI analysis build', () => {
    expect(codecovBundleOptions({}).enableBundleAnalysis).toBe(false);
    expect(codecovBundleOptions({ CODECOV_BUNDLE_ANALYSIS: '1' }).enableBundleAnalysis).toBe(false);
    expect(codecovBundleOptions({ CODECOV_BUNDLE_ANALYSIS: 'true' }).enableBundleAnalysis).toBe(
      true,
    );
  });

  it('authenticates with GitHub OIDC where the job may mint an ID token', () => {
    const options = codecovBundleOptions({
      CODECOV_BUNDLE_ANALYSIS: 'true',
      ACTIONS_ID_TOKEN_REQUEST_URL: OIDC_URL,
    });
    expect(options.oidc).toEqual({ useGitHubOIDC: true });
  });

  // Fork and Dependabot PRs get no ID token; their tokenless uploads are the ones that already succeed.
  it('uploads tokenless where the job has no ID token', () => {
    expect(codecovBundleOptions({ CODECOV_BUNDLE_ANALYSIS: 'true' })).not.toHaveProperty('oidc');
    expect(codecovBundleOptions({ ACTIONS_ID_TOKEN_REQUEST_URL: '  ' })).not.toHaveProperty('oidc');
  });

  // Every token-authenticated upload got 404 from get-pre-signed-url; the build and its plugins never need the secret.
  it('never hands the plugin an upload token', () => {
    // A fresh random sentinel per run: the assertion follows this exact value, and the source holds no credential-shaped literal.
    const sentinel = randomUUID();
    const options = codecovBundleOptions({
      CODECOV_BUNDLE_ANALYSIS: 'true',
      CODECOV_TOKEN: sentinel,
      ACTIONS_ID_TOKEN_REQUEST_URL: OIDC_URL,
    });
    expect(options).not.toHaveProperty('uploadToken');
    expect(JSON.stringify(options)).not.toContain(sentinel);
  });

  it('attributes the upload to the PR head SHA when one is given', () => {
    expect(codecovBundleOptions({ CODECOV_BUNDLE_SHA: ' abc123 ' }).uploadOverrides).toEqual({
      sha: 'abc123',
    });
    expect(codecovBundleOptions({ CODECOV_BUNDLE_SHA: '' })).not.toHaveProperty('uploadOverrides');
  });

  it('keeps the bundle name Codecov already has data for', () => {
    expect(codecovBundleOptions({}).bundleName).toBe(CODECOV_BUNDLE_NAME);
    expect(CODECOV_BUNDLE_NAME).toBe('worldscript-studio-web');
  });
});
