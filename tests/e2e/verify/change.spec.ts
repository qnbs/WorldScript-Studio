import { expect, test } from './verify';

const LOCK = 'worldscript-unstored-edits';

test('an update that another tab holds back says so, also when started from Settings', async ({
  page,
  context,
  walk,
}) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.manuscript');
  const editor = page.getByTestId('manuscript-editor-textarea').first();
  await editor.fill('Das Meer war ruhig. The sea was calm.');

  // Stands in for a second tab with unstored edits: it holds the same lock.
  const other = await context.newPage();
  await other.goto('/WorldScript-Studio/manifest.json');
  await other.evaluate(
    (name) =>
      new Promise<void>((held) => {
        void navigator.locks.request(name, { mode: 'shared' }, () => {
          held();
          return new Promise(() => undefined);
        });
      }),
    LOCK,
  );
  await page.bringToFront();

  // Same steps as register-sw.ts, with a pretended waiting worker: the dev server has none.
  await page.evaluate(async () => {
    const module = '/WorldScript-Studio/app/updateReload.ts';
    const { updateWhenStored } = await import(/* @vite-ignore */ module);
    const show = () =>
      window.dispatchEvent(new CustomEvent('sw-update-available', { detail: { applyUpdate } }));
    const applyUpdate = () => {
      void updateWhenStored(() => new Promise<void>(() => undefined));
      show();
    };
    window.worldScriptPWA.pendingUpdate = applyUpdate;
    show();
  });

  const updateNow = page.getByRole('button', { name: walk.t('pwa.updateNow') });
  const otherTab = page.getByText(walk.t('pwa.updateOtherTab'));
  await updateNow.click();
  await walk.look(page, '1-saving');
  await expect(otherTab).toBeVisible();
  await walk.look(page, '2-other-tab');

  await page.getByRole('button', { name: walk.t('pwa.later') }).click();
  await expect(otherTab).toHaveCount(0);
  await walk.open(page, 'sidebar.settings');
  await updateNow.scrollIntoViewIfNeeded();
  await walk.look(page, '3-settings');
  await updateNow.click();
  await expect(otherTab).toBeVisible();
  await walk.look(page, '4-settings-other-tab');
  await expect(page).toHaveURL(/WorldScript-Studio/);
});
