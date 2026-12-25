/**
 * QNBS-v3 (#480): the browser build has one project slot, shared by all tabs. A tab that loaded an older version must not write over a newer one.
 */
import { expect, type Page, test } from '@playwright/test';
import {
  clickNavItem,
  ensureBlankProject,
  savedMark,
  selectEnglish,
  waitForSpaReady,
} from './helpers';

const FIRST = 'Both tabs loaded this sentence.';
const NEWER = `${FIRST} The first tab added this one.`;
const OUTDATED = `${FIRST} The second tab does not know the other sentence.`;

const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();

async function openManuscript(page: Page): Promise<void> {
  await waitForSpaReady(page);
  await clickNavItem(page, /Manuscript/i);
  await expect(editor(page)).toBeVisible({ timeout: 20_000 });
}

async function writeAndSave(page: Page, text: string): Promise<void> {
  // The note in the header stays for two seconds after an earlier save. The word beside the chapter changes with the first letter.
  if ((await page.getByTestId('save-word').count()) === 0) {
    await expect(savedMark(page)).toHaveCount(0, { timeout: 15_000 });
  }
  await editor(page).fill(text);
  await expect(savedMark(page)).toBeVisible({ timeout: 15_000 });
}

/** Hiding a tab makes the app store pending edits; Playwright keeps every page visible, so it is simulated. */
async function hideAndShow(page: Page): Promise<void> {
  await page.evaluate(() => {
    const report = (state: string) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    report('hidden');
    report('visible');
  });
  // Long enough for the save that hiding would start.
  await page.waitForTimeout(1500);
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

  // The second tab says that the project is open elsewhere, and both stay editable.
  const elsewhere = (page: Page) => page.getByTestId('other-tab-notice');
  await expect(elsewhere(second)).toBeVisible();
  await expect(editor(second)).toBeEditable();
  await expect(elsewhere(first)).toHaveCount(0);

  // Nothing was edited in the second tab, so hiding it neither blocks the first tab nor warns.
  const notice = second.getByTestId('outdated-project-notice');
  await hideAndShow(second);
  await writeAndSave(first, NEWER);
  await hideAndShow(second);
  await expect(notice).toHaveCount(0);

  await editor(second).fill(OUTDATED);
  await expect(notice).toBeVisible({ timeout: 15_000 });
  // Saving by shortcut must not advise a plain reload, which would lose the edit.
  await editor(second).press('ControlOrMeta+s');
  await second.waitForTimeout(1500);
  await expect(second.getByText(/Please reload the page/i)).toHaveCount(0);
  const download = second.waitForEvent('download');
  await notice.getByRole('button', { name: 'Download text' }).click();
  let copy = '';
  for await (const chunk of await (await download).createReadStream()) copy += chunk;
  expect(copy).toContain(OUTDATED);

  // On a phone the notice sits above the text it asks to copy, not on it.
  const desktop = second.viewportSize();
  await second.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const above = await notice.boundingBox();
      const text = await second.locator('#main-content').boundingBox();
      return above && text ? text.y - (above.y + above.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
  if (desktop) await second.setViewportSize(desktop);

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

  // The browser passes the place on; the third tab was waiting before the reloaded second one.
  await expect(elsewhere(second)).toBeVisible();
  await first.close();
  await expect(elsewhere(later)).toHaveCount(0);
  await expect(elsewhere(second)).toBeVisible();
  await later.close();
  await expect(elsewhere(second)).toHaveCount(0);
});
