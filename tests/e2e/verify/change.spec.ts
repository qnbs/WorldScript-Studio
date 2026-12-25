import { expect, test } from './verify';

test('a menu for each chapter', async ({ page, walk, isMobile }) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  if (!isMobile) await page.mouse.move(800, 400);
  const field = page.getByTestId('manuscript-editor-textarea').first();
  await field.fill('Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen.');
  const openList = async () => {
    if (!isMobile || (await page.getByRole('dialog', { name: walk.t('manuscript.navigator.title') }).isVisible())) return;
    await page.getByRole('button', { expanded: false }).first().click();
  };
  await openList();
  await page.getByRole('button', { name: walk.t('manuscript.addSection') }).click();
  await openList();
  const rows = page.getByRole('listitem').filter({ has: page.locator('[aria-haspopup=menu]') });
  await expect(rows).toHaveCount(2);
  const menuOf = (at: number) => rows.nth(at).locator('[aria-haspopup=menu]');
  const item = (key: string) => page.getByRole('menuitem', { name: walk.t(key) });

  await rows.nth(0).hover();
  await walk.look(page, '1-list');
  await menuOf(0).click();
  await expect(item('common.moveUp')).toBeDisabled();
  await walk.look(page, '2-menu');

  // Deleting a chapter with text asks first; Escape keeps it.
  await item('manuscript.deleteSection').click();
  const question = page.getByRole('alertdialog');
  await expect(question).toBeVisible();
  await walk.look(page, '3-question');
  await question.getByRole('button', { name: walk.t('common.cancel') }).click();
  await expect(rows).toHaveCount(2);
  await menuOf(0).click();
  await item('manuscript.deleteSection').click();
  await question.getByRole('button', { name: walk.t('manuscript.deleteSection') }).click();
  await expect(rows).toHaveCount(1);

  // Undo brings it back, as the question says.
  if (isMobile) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: walk.t('common.undo'), exact: true }).first().click();
  await openList();
  await expect(rows).toHaveCount(2);

  // With the keyboard alone, on the desktop.
  if (!isMobile) {
    await menuOf(0).focus();
    await page.keyboard.press('Enter');
    await expect(item('common.moveDown')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rows.nth(1)).toContainText('11');
  }
  await walk.look(page, '4-end');
});
