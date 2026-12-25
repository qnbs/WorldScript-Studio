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
  // It stays closed in this word, and comes back once the cursor was elsewhere.
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(1000);
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Home');
  await page.waitForTimeout(600);
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect(hint).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(hint).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Home');
  await page.waitForTimeout(600);
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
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

const SCENE = Array.from(
  { length: 14 },
  (_, at) => `Absatz ${at + 1}. Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen, grau und glänzend, und kein einziger Priel füllte sich.`,
).join('\n\n');
const TEXT = `Ebbe. ${SCENE}\n\n***\n\nFlut. ${SCENE}\n\n***\n\nNacht. ${SCENE}`;

test('the manuscript with narrow navigation', async ({ page, walk, isMobile }) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  // Away from the navigation, which stays open under the mouse.
  if (!isMobile) await page.mouse.move(800, 400);
  const field = page.getByTestId('manuscript-editor-textarea').first();
  const button = (key: string) => page.getByRole('button', { name: walk.t(key), exact: true });
  await field.fill(TEXT);
  await field.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 0));
  await field.evaluate((element) => element.scrollTo(0, 0));
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await walk.look(page, '1-writing');

  // Undo is in the bar and works with one click.
  await field.press('ControlOrMeta+Home');
  await page.keyboard.type('X');
  await expect(field).toHaveValue(/^X/);
  await button('common.undo').click();
  await expect(field).not.toHaveValue(/^X/);

  if (isMobile) {
    await page.getByRole('button', { expanded: false }).first().click();
    await walk.look(page, '2-chapters');
    await page.keyboard.press('Escape');
    await button('manuscript.inspector.title').click();
    await walk.look(page, '3-details');
    await page.keyboard.press('Escape');
    await page.locator('[data-tour="nav-more"]').click();
    const menu = page.locator('#sidebar-mobile');
    await expect(menu).toBeVisible();
    await walk.look(page, '4-menu');
    await menu.getByRole('button', { name: walk.t('common.search'), exact: true }).click();
    // Touch: the cursor stays out, or the keyboard would cover the list.
    await expect(page.getByRole('dialog').getByRole('combobox')).toBeVisible();
    await walk.look(page, '5-search');
    return;
  }

  const bar = page.locator('#sidebar');
  const widthOf = async () => (await bar.boundingBox())?.width ?? 0;
  await expect.poll(widthOf).toBeLessThan(90);
  // The strip follows the scroll bar.
  await field.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(page.locator('[aria-current="location"]')).toHaveAccessibleName(/Nacht/);
  await walk.look(page, '2-last-scene');

  // With the mouse or the keyboard the names appear.
  await bar.hover();
  await expect.poll(widthOf).toBeGreaterThan(200);
  await walk.look(page, '3-names');
  await page.mouse.move(800, 400);
  await expect.poll(widthOf).toBeLessThan(90);

  await button('common.search').click();
  await expect(page.getByRole('dialog').getByRole('combobox')).toBeFocused();
  await walk.look(page, '4-search');
  await page.keyboard.press('Escape');

  // Focus mode takes the navigation away, stays after a restart and has a way out.
  await page.getByRole('button', { name: walk.t('manuscript.zenMode.label') }).click();
  await expect(bar).toBeHidden();
  await walk.look(page, '5-focus');
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(field).toBeVisible();
  await expect(bar).toBeHidden();
  await page.getByRole('button', { name: walk.t('manuscript.zenMode.label') }).click();
  await expect(bar).toBeVisible();

  await walk.open(page, 'sidebar.characters');
  await expect.poll(widthOf).toBeGreaterThan(200);
});

test('the chapter line on narrow phones', async ({ page, walk, isMobile }) => {
  test.skip(!isMobile);
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const line = page.locator('header button[aria-haspopup=dialog]');
  for (const width of [320, 360, 393]) {
    await page.setViewportSize({ width, height: 640 });
    const [place, state] = [line.locator('span.truncate').nth(1), page.getByTestId('save-word').first()];
    await expect(state).toBeVisible();
    const cut = await place.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(cut, `cut at ${width}`).toBeLessThanOrEqual(1);
    const [button, word] = [await line.boundingBox(), await state.boundingBox()];
    if (!button || !word) throw new Error('no box');
    expect(word.x + word.width).toBeLessThanOrEqual(button.x + button.width);
    // Every name in the lower bar is whole.
    const names = await page.locator('[data-tour="nav-mobile"] button > span.line-clamp-2').evaluateAll((all) =>
      all.map((e) => [e.textContent, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight] as const));
    expect(names).toHaveLength(5);
    for (const [name, wide, high] of names) {
      expect(wide, `${name} wide at ${width}`).toBeLessThanOrEqual(1);
      expect(high, `${name} high at ${width}`).toBeLessThanOrEqual(1);
    }
    await walk.look(page, `line-${width}`);
  }
});
