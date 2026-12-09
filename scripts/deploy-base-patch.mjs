/** Base path the committed public assets are written for (the GitHub Pages project site). */
export const GITHUB_PAGES_BASE = '/WorldScript-Studio/';

/**
 * Rewrites a public asset for another deploy base. The committed assets hardcode the Pages base,
 * so a root (edge or Docker) deployment replaces every occurrence. Shared by
 * scripts/sync-deploy-base.mjs and tests/unit/pwaManifest.test.ts so the test exercises the code
 * that ships.
 */
export function rewriteDeployBase(text, deployBase) {
  return text.split(GITHUB_PAGES_BASE).join(deployBase);
}
