import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const isCI = process.env['CI'] === 'true';
const PASSPHRASE = 'correct horse battery';
// QNBS-v3: a 1x1 PNG, so the restored picture has to be a real one the browser can draw.
const PICTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const NOVEL = JSON.stringify({
  title: 'The Lighthouse',
  logline: 'A keeper waits.',
  manuscript: [{ id: 's1', title: 'One', content: 'The lamp went out.' }],
  characters: [{ id: 'c1', name: 'Mara', avatarBase64: PICTURE }],
  worlds: [],
});

async function openDataSettings(page: Page): Promise<void> {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await clickNavItem(page, /Settings/i);
  await page
    .getByRole('button', { name: /^Data & Backups/i })
    .first()
    .click();
}

async function exportBackup(page: Page): Promise<string> {
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'novel.json',
    mimeType: 'application/json',
    buffer: Buffer.from(NOVEL),
  });
  await expect(page.getByText('Project imported successfully!').first()).toBeVisible();
  // QNBS-v3: the backup holds the saved state, and saving follows the import after about a second.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Export encrypted library (.zip)' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase').fill(PASSPHRASE);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download' }).click();
  return (await download).path();
}

test('an encrypted library backup comes back on an empty profile', async ({ page, browser }) => {
  test.skip(!isCI, 'CI-only E2E suite');
  test.slow();
  await openDataSettings(page);
  const backup = await exportBackup(page);

  const context = await browser.newContext();
  const fresh = await context.newPage();
  await openDataSettings(fresh);
  await fresh
    .getByLabel('Open library backup (.zip)')
    .setInputFiles({ name: 'b.zip', mimeType: 'application/zip', buffer: await readFile(backup) });
  const dialog = fresh.getByRole('dialog', { name: 'Restore a library backup' });

  await dialog.getByLabel('Passphrase').fill('wrong');
  await dialog.getByRole('button', { name: 'Open' }).click();
  await expect(dialog.getByRole('alert')).toContainText('The passphrase is wrong');

  await dialog.getByLabel('Passphrase').fill(PASSPHRASE);
  await dialog.getByRole('button', { name: 'Open' }).click();
  await expect(dialog.getByRole('radio', { name: /The Lighthouse/ })).toBeChecked();
  await expect(dialog.getByText(/pictures: 1/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(fresh.getByText('The project from the backup is open.').first()).toBeVisible();
  await expect(dialog).toBeHidden();

  // The restored project has to be stored, not only shown.
  await fresh.waitForTimeout(2500);
  await fresh.reload();
  await waitForSpaReady(fresh);
  await clickNavItem(fresh, /Dashboard/i);
  await expect(fresh.locator('#projectTitle')).toHaveValue('The Lighthouse');
  await clickNavItem(fresh, /Characters/i);
  const picture = fresh.locator('img[src^="data:image/png"]').first();
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await context.close();
});
