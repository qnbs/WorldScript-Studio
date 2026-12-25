import { expect, test } from './verify';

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
