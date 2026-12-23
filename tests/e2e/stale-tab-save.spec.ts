/**
 * QNBS-v3 (#480): the browser build has one project slot, shared by all tabs. A tab that loaded an older version must not write over a newer one.
 */
import { expect, type Page, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const FIRST = 'Both tabs loaded this sentence.';
const NEWER = `${FIRST} The first tab added this one.`;
const OUTDATED = `${FIRST} The second tab does not know the other sentence.`;

const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();
const saved = (page: Page) => page.getByText(/All changes saved/i);

async function openManuscript(page: Page): Promise<void> {
  await waitForSpaReady(page);
  await clickNavItem(page, /Manuscript/i);
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}

async function writeAndSave(page: Page, text: string): Promise<void> {
  await editor(page).fill(text);
  await expect(saved(page)).toBeVisible({ timeout: 15_000 });
}

test('a tab with an outdated project does not overwrite the newer text', async ({ context }) => {
  test.setTimeout(120_000);
  const first = await context.newPage();
  await first.goto('/');
  await waitForSpaReady(first);
  await selectEnglish(first);
  await ensureBlankProject(first);
  await openManuscript(first);
  await writeAndSave(first, FIRST);

  const second = await context.newPage();
  await second.goto('/');
  await openManuscript(second);
  await expect(editor(second)).toHaveValue(FIRST);

  await writeAndSave(first, NEWER);
  await editor(second).fill(OUTDATED);
  const notice = second.getByTestId('outdated-project-notice');
  await expect(notice).toBeVisible({ timeout: 15_000 });
  const download = second.waitForEvent('download');
  await notice.getByRole('button', { name: 'Download text' }).click();
  let copy = '';
  for await (const chunk of await (await download).createReadStream()) copy += chunk;
  expect(copy).toContain(OUTDATED);

  const later = await context.newPage();
  await later.goto('/');
  await openManuscript(later);
  await expect(editor(later)).toHaveValue(NEWER);

  // After loading the newer version, the second tab can save again.
  await notice.getByRole('button', { name: 'Reload' }).click();
  await openManuscript(second);
  await expect(editor(second)).toHaveValue(NEWER);
  await writeAndSave(second, `${NEWER} Now the second tab may write.`);
  await expect(notice).toHaveCount(0);
});
