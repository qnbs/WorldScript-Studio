import { expect, test } from './verify';

// QNBS-v3: the standing walk and the template for a change-specific one.
test('start a project, write a sentence and open the main views', async ({ page, walk }) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.dashboard');
  await walk.look(page, '1-dashboard');
  await page.getByText(walk.t('dashboard.stats.outlineSections')).first().scrollIntoViewIfNeeded();
  await walk.look(page, '1-cards');

  await walk.open(page, 'sidebar.manuscript');
  const editor = page.getByTestId('manuscript-editor-textarea').first();
  await expect(editor).toBeVisible();
  await editor.fill('Das Meer war ruhig. The sea was calm.');
  await walk.look(page, '2-manuscript');

  await walk.open(page, 'sidebar.characters');
  await walk.look(page, '3-characters');

  await walk.open(page, 'sidebar.settings');
  await walk.look(page, '4-settings');
});
