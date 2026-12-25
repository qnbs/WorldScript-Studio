import { expect, test } from './verify';

test('corrections for a marked word', async ({ page, walk, locale, isMobile }) => {
  const [typo, right] = locale === 'de' ? ['standart', 'Standard'] : ['teh', 'the'];
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const field = page.getByTestId('manuscript-editor-textarea').first();
  const hint = page.getByTestId('correction-hint');
  // Twice the same word: the one at the cursor is the one that changes.
  await field.fill(`Ebbe ${typo} Flut\n\nund ${typo} am Abend.`);
  const mark = page.locator('.spell-error').nth(1);
  await expect(mark).toHaveText(typo);
  await expect(hint).toHaveCount(0);

  const click = async () => {
    const box = await mark.boundingBox();
    if (!box) throw new Error('no mark');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await (isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  };
  const caret = () => field.evaluate((f) => (f as HTMLTextAreaElement).selectionStart);
  const second = `Ebbe ${typo} Flut\n\nund `.length;

  // The click places the cursor in the word, and the correction appears below it.
  await click();
  await expect(hint).toBeVisible();
  expect(await caret()).toBeGreaterThan(second - 1);
  expect(await caret()).toBeLessThan(second + typo.length + 1);
  await walk.look(page, '1-click');
  await hint.getByRole('button', { name: right }).click();
  await expect(field).toHaveValue(`Ebbe ${typo} Flut\n\nund ${right} am Abend.`);
  await expect(field).toBeFocused();
  await expect(hint).toHaveCount(0);

  // The same with the keyboard only.
  await page.keyboard.press('ControlOrMeta+Home');
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(hint).toBeVisible();
  await page.keyboard.press('Alt+Enter');
  await expect(hint.getByRole('button', { name: right })).toBeFocused();
  await walk.look(page, '2-keyboard');
  await page.keyboard.press('Escape');
  await expect(hint).toHaveCount(0);
  await expect(field).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(hint).toBeVisible();
  await page.keyboard.press('Alt+Enter');
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue(`Ebbe ${right} Flut\n\nund ${right} am Abend.`);

  // Typing goes on right there.
  await expect(field).toBeFocused();
  await page.keyboard.type(' ß');
  await expect(field).toHaveValue(`Ebbe ${right} ß Flut\n\nund ${right} am Abend.`);

  // Nothing that can take the focus is left in the hidden layer.
  expect(await page.locator('[aria-hidden=true] button.spell-error').count()).toBe(0);

  // Selecting across a marked word still works, without a hint in the way.
  if (!isMobile) {
    await field.fill(`Ebbe ${typo} Flut`);
    const box = await page.locator('.spell-error').first().boundingBox();
    if (!box) throw new Error('no mark');
    await page.mouse.move(box.x - 20, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 20, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const picked = await field.evaluate((f) => {
      const { value, selectionStart, selectionEnd } = f as HTMLTextAreaElement;
      return value.slice(selectionStart, selectionEnd);
    });
    expect(picked).toContain(typo);
    await expect(hint).toHaveCount(0);
  }
});
