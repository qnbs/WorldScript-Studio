/**
 * E2E: Temporary Scene Rehearsal (#1561) — verifies zero writing-path transfer,
 * 2D + on-demand WebGL2 3D rehearsal, forced non-WebGL2 fallback, and disabling
 * via Settings -> Advanced Editor without affecting project data.
 */
import { expect, type Page, test } from '@playwright/test';

import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const isCI = process.env['CI'] === 'true';

async function openManuscriptDetails(page: Page): Promise<void> {
  const detailsBtn = page.getByRole('button', { name: /Details/i }).first();
  if ((await detailsBtn.getAttribute('aria-pressed')) === 'true') return;
  await detailsBtn.click();
}

test.describe('Scene Rehearsal (#1561)', () => {
  test('loads zero bytes while writing, supports 2D/3D rehearsal, and returns without editing', async ({
    page,
  }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    const requestedUrls: string[] = [];
    page.on('request', (req) => requestedUrls.push(req.url()));

    await page.goto('/');
    await waitForSpaReady(page);
    await selectEnglish(page);
    await ensureBlankProject(page);

    await clickNavItem(page, /Manuscript/i);
    const editor = page.getByTestId('manuscript-editor-textarea').first();
    await expect(editor).toBeVisible();
    const prose = 'Mira looked across the oak table toward Rowan.';
    await editor.fill(prose);

    expect(requestedUrls.filter((url) => /scene-rehearsal/i.test(url))).toEqual([]);

    await openManuscriptDetails(page);
    const rehearseBtn = page.getByRole('button', { name: /Rehearse scene/i });
    await expect(rehearseBtn).toBeVisible();
    await rehearseBtn.click();

    const dialog = page.getByRole('dialog', { name: /Scene rehearsal/i });
    await expect(dialog).toBeVisible();
    expect(requestedUrls.filter((url) => /scene-rehearsal-3d/i.test(url))).toEqual([]);

    await dialog.getByRole('button', { name: /^East$/i }).click();
    await dialog.getByRole('button', { name: /^\+ Chair$/i }).click();

    await dialog.getByRole('button', { name: /3D view/i }).click();
    await expect(dialog.getByText(/Loading 3D view/i)).toHaveCount(0);
    await expect(dialog.getByLabel(/3D perspective stage/i)).toBeVisible();

    await dialog.getByRole('button', { name: /^Overhead$/i }).click();
    await dialog.getByRole('button', { name: /Orbit right/i }).click();
    await dialog.getByRole('button', { name: /2D plan/i }).click();
    await expect(dialog.getByRole('button', { name: /^Reset$/i })).toBeEnabled();

    await dialog.getByRole('button', { name: /Back to manuscript/i }).click();
    await expect(dialog.getByText(/Discard this temporary layout/i)).toBeVisible();
    await dialog.getByRole('button', { name: /Discard and return/i }).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor).toHaveValue(prose);
  });

  test('falls back cleanly to 2D plan when WebGL2 is unavailable', async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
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

    await page.goto('/');
    await waitForSpaReady(page);
    await selectEnglish(page);
    await ensureBlankProject(page);

    await clickNavItem(page, /Manuscript/i);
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
  });

  test('can be disabled in Settings without affecting manuscript text or projects', async ({
    page,
  }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await page.goto('/');
    await waitForSpaReady(page);
    await selectEnglish(page);
    await ensureBlankProject(page);

    await clickNavItem(page, /Manuscript/i);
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
  });
});
