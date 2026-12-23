import { expect, test } from './verify';

test('the update message waits while the writer works and can be put off', async ({
  page,
  walk,
}) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const editor = page.getByTestId('manuscript-editor-textarea').first();
  await expect(editor).toBeVisible();
  await page.evaluate(() => {
    const applyUpdate = () => {
      (window as unknown as { applied: boolean }).applied = true;
    };
    window.dispatchEvent(new CustomEvent('sw-update-available', { detail: { applyUpdate } }));
  });
  const updateNow = page.getByRole('button', { name: walk.t('pwa.updateNow') });
  await expect(updateNow).toBeVisible();
  await editor.fill('Das Meer war ruhig. The sea was calm.');
  await expect(updateNow).toBeVisible();
  await walk.look(page, '1-update-waits');
  await updateNow.click();
  expect(await page.evaluate(() => (window as unknown as { applied?: boolean }).applied)).toBe(
    true,
  );

  await page.getByRole('button', { name: walk.t('pwa.later') }).click();
  await expect(updateNow).toHaveCount(0);
  await walk.look(page, '2-put-off');
});
