import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const PASSPHRASE = 'correct horse battery';

/** Saving follows a change after about a second; a backup and a reload hold only what is saved. */
export const waitUntilStored = (page: Page) => page.waitForTimeout(2500);

export async function openDataSettings(page: Page): Promise<void> {
  await clickNavItem(page, /Settings/i);
  await page
    .getByRole('button', { name: /^Data & Backups/i })
    .first()
    .click();
}

export async function startAtDataSettings(page: Page): Promise<void> {
  await page.goto('/');
  await waitForSpaReady(page);
  await selectEnglish(page);
  await ensureBlankProject(page);
  await openDataSettings(page);
}

export async function importProjectFile(page: Page, project: string): Promise<void> {
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'novel.json',
    mimeType: 'application/json',
    buffer: Buffer.from(project),
  });
  await expect(page.getByText('Project imported successfully!').first()).toBeVisible();
  await waitUntilStored(page);
}

/** Returns the path of the encrypted archive. */
export async function downloadLibrary(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Export encrypted library (.zip)' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passphrase').fill(PASSPHRASE);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download' }).click();
  return (await download).path();
}

export async function openLibrary(page: Page, archive: string, passphrase = PASSPHRASE) {
  const dialog = page.getByRole('dialog', { name: 'Restore a library backup' });
  if (!(await dialog.isVisible())) {
    await page.getByLabel('Open library backup (.zip)').setInputFiles({
      name: 'b.zip',
      mimeType: 'application/zip',
      buffer: await readFile(archive),
    });
  }
  await dialog.getByLabel('Passphrase').fill(passphrase);
  await dialog.getByRole('button', { name: 'Open' }).click();
  return dialog;
}

/** Restores the chosen project and reloads, so that the stored state shows and not the open one. */
export async function restoreAndReload(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Restore a library backup' });
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('The project from the backup is open.').first()).toBeVisible();
  await expect(dialog).toBeHidden();
  await waitUntilStored(page);
  await page.reload();
  await waitForSpaReady(page);
}
