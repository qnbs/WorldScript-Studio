/**
 * E2E: Temporary Scene Rehearsal (#1561) — verifies zero writing-path transfer,
 * 2D + on-demand WebGL2 3D rehearsal, forced non-WebGL2 fallback, and disabling
 * via Settings -> Advanced Editor without affecting project data.
 */
import { expect, type Page, test } from '@playwright/test';

import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const isCI = process.env['CI'] === 'true';
const REHEARSAL_MODULE_RE = /scene-rehearsal|SceneRehearsalModal|features\/sceneRehearsal/i;
const REHEARSAL_3D_MODULE_RE = /scene-rehearsal-3d|Stage3dViewport|webgl2StageRenderer/i;
const POSITION_READOUT_RE = /^x -?\d+\.\d m, z -?\d+\.\d m · \d+°$/;

async function openManuscriptDetails(page: Page): Promise<void> {
  const detailsBtn = page.getByRole('button', { name: /Details/i }).first();
  if ((await detailsBtn.getAttribute('aria-pressed')) === 'true') return;
  await detailsBtn.click();
}

async function bootstrapManuscript(page: Page): Promise<void> {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await clickNavItem(page, /Manuscript/i);
}

async function runRehearsal2dAnd3dFlow(page: Page): Promise<void> {
  const requestedUrls: string[] = [];
  page.on('request', (req) => requestedUrls.push(req.url()));

  await bootstrapManuscript(page);
  const editor = page.getByTestId('manuscript-editor-textarea').first();
  await expect(editor).toBeVisible();
  const prose = 'Mira looked across the oak table toward Rowan.';
  await editor.fill(prose);

  expect(requestedUrls.filter((url) => REHEARSAL_MODULE_RE.test(url))).toEqual([]);

  await openManuscriptDetails(page);
  await page.getByRole('button', { name: /Rehearse scene/i }).click();

  const dialog = page.getByRole('dialog', { name: /Scene rehearsal/i });
  await expect(dialog).toBeVisible();
  expect(requestedUrls.some((url) => REHEARSAL_MODULE_RE.test(url))).toBe(true);
  expect(requestedUrls.filter((url) => REHEARSAL_3D_MODULE_RE.test(url))).toEqual([]);

  const posReadout = dialog.getByText(POSITION_READOUT_RE);
  const beforePos = (await posReadout.textContent()) ?? '';
  await dialog.getByRole('button', { name: /^East$/i }).click();
  await expect(posReadout).not.toHaveText(beforePos);
  await dialog.getByRole('button', { name: /^\+ Chair$/i }).click();

  await dialog.getByRole('button', { name: /3D view/i }).click();
  await expect(dialog.getByText(/Loading 3D view/i)).toHaveCount(0);
  const canvas3d = dialog.getByLabel(/3D perspective stage/i);
  await expect(canvas3d).toBeVisible();
  expect(requestedUrls.some((url) => REHEARSAL_3D_MODULE_RE.test(url))).toBe(true);

  const overheadBtn = dialog.getByRole('button', { name: /^Overhead$/i });
  await expect(overheadBtn).toHaveAttribute('aria-pressed', 'false');
  await overheadBtn.click();
  await expect(overheadBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(canvas3d).toHaveAttribute('data-orbit-yaw', '0');
  await dialog.getByRole('button', { name: /Orbit right/i }).click();
  await expect(canvas3d).toHaveAttribute('data-orbit-yaw', '15');

  await dialog.getByRole('button', { name: /2D plan/i }).click();
  await expect(dialog.getByRole('button', { name: /^Reset$/i })).toBeEnabled();
  await dialog.getByRole('button', { name: /Back to manuscript/i }).click();
  await expect(dialog.getByText(/Discard this temporary layout/i)).toBeVisible();
  await dialog.getByRole('button', { name: /Discard and return/i }).click();
  await expect(dialog).toHaveCount(0);
  await expect(editor).toHaveValue(prose);
}

async function runWebgl2FallbackFlow(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patchedGetContext(
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === 'webgl2') return null;
      return (original as (...a: unknown[]) => RenderingContext | null).apply(this, [
        type,
        ...args,
      ]);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });

  await bootstrapManuscript(page);
  await openManuscriptDetails(page);
  await page.getByRole('button', { name: /Rehearse scene/i }).click();

  const dialog = page.getByRole('dialog', { name: /Scene rehearsal/i });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /3D view/i }).click();
  await expect(dialog.getByText(/requires WebGL2/i)).toBeVisible();

  await dialog
    .getByRole('status')
    .getByRole('button', { name: /2D plan/i })
    .click();
  await expect(dialog.getByRole('region', { name: /Overhead room plan/i })).toBeVisible();
}

async function runSettingsDisableFlow(page: Page): Promise<void> {
  await bootstrapManuscript(page);
  const editor = page.getByTestId('manuscript-editor-textarea').first();
  const prose = 'The harbor stayed quiet through the night.';
  await editor.fill(prose);

  await clickNavItem(page, /Settings/i);
  await page.getByTestId('settings-nav-advanced-editor').click();
  const toggle = page.getByRole('switch', { name: /Scene rehearsal/i });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');

  await clickNavItem(page, /Manuscript/i);
  await expect(editor).toHaveValue(prose);
  await openManuscriptDetails(page);
  await expect(page.getByRole('button', { name: /Rehearse scene/i })).toHaveCount(0);
}

test.describe('Scene Rehearsal (#1561)', () => {
  test('loads zero bytes while writing, supports 2D/3D rehearsal, and returns without editing', async ({
    page,
  }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await runRehearsal2dAnd3dFlow(page);
  });

  test('falls back cleanly to 2D plan when WebGL2 is unavailable', async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await runWebgl2FallbackFlow(page);
  });

  test('can be disabled in Settings without affecting manuscript text or projects', async ({
    page,
  }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await runSettingsDisableFlow(page);
  });
});
