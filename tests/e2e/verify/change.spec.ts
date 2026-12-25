import { expect, test } from './verify';

// Shows what happens today (#1491): this test passes while the corrections cannot be reached.
test('corrections cannot be reached', async ({ page, walk, locale, isMobile }) => {
  const typo = locale === 'de' ? 'standart' : 'teh';
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  await field.fill(`Ebbe ${typo} Flut am Abend.`);
  const mark = page.locator('.spell-error').first();
  await expect(mark).toHaveText(typo);
  const popover = page.getByText(walk.t('manuscript.spellcheck.didYouMean'));

  // Mouse or finger on the marked word: the field below gets it, the correction stays closed.
  const box = await mark.boundingBox();
  if (!box) throw new Error('no mark');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await page.waitForTimeout(1500);
  const cursor = await field.evaluate((f) => (f as HTMLTextAreaElement).selectionStart);
  expect(cursor).toBeGreaterThan(4);
  expect(cursor).toBeLessThan(5 + typo.length + 1);
  await expect(popover).toHaveCount(0);
  await walk.look(page, '1-click-on-the-word');

  // Keyboard: Tab does reach the mark, but it lies in a layer that is hidden from screen readers.
  await field.focus();
  let hidden = false;
  for (let i = 0; i < 12 && !hidden; i++) {
    await page.keyboard.press('Tab');
    hidden = await page.evaluate(() => Boolean(document.activeElement?.closest('[aria-hidden=true]')));
  }
  expect(hidden).toBe(true);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await walk.look(page, '2-tab-and-enter');
});
