import { expect, test } from './verify';

// QNBS-v3: check focus before opening Details so the inspector click cannot mask a missed focus on the first mount.
test('open a linked scene directly from a world location in the atlas', async ({ page, walk }) => {
  await walk.startBlankProject(page);

  await walk.open(page, 'sidebar.world');
  await page
    .getByRole('button', { name: new RegExp(walk.t('worlds.addNewManually'), 'i') })
    .click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const worldNameInput = dialog.getByLabel(walk.t('worlds.edit.name'));
  await worldNameInput.fill('Nordreich');
  await worldNameInput.blur();
  await expect(dialog.getByRole('heading', { level: 2 })).toContainText('Nordreich');

  await dialog.getByRole('tab', { name: walk.t('worlds.tabs.locations') }).click();
  await dialog.getByRole('button', { name: walk.t('worlds.edit.addLocation') }).click();
  await dialog.getByPlaceholder(walk.t('worlds.edit.locationNamePlaceholder')).fill('Nordtor');
  await dialog.getByRole('button', { name: walk.t('common.close') }).click();
  await expect(dialog).toBeHidden();

  // Add a second scene on Scene Board and assign Nordtor to that second scene.
  await walk.open(page, 'sidebar.sceneboard');
  await page
    .getByRole('button', { name: walk.t('sceneboard.addScene') })
    .first()
    .click();

  const editPrefix = walk
    .t('sceneboard.editScene')
    .replace(/\{\{title\}\}/g, '')
    .trim();
  const editButtons = page.getByRole('button', {
    name: new RegExp(editPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
  });
  await expect(editButtons).toHaveCount(2);
  await editButtons.nth(1).click();

  await page.getByRole('button', { name: walk.t('sceneboard.timeline.locationLabel') }).click();
  await page.getByRole('option', { name: /Nordreich:\s*Nordtor/ }).click();
  await page.getByRole('button', { name: walk.t('common.save') }).click();

  // Return to World Building, open Nordreich -> Locations, and jump directly to the 2nd scene.
  await walk.open(page, 'sidebar.world');
  await page.getByRole('button', { name: /Nordreich/ }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: walk.t('worlds.tabs.locations') }).click();

  const openSceneBtn = dialog.locator('#tabpanel-locations-w').getByRole('button', { name: /2\./ });
  await expect(openSceneBtn).toBeVisible();
  await walk.look(page, '1-world-location-scenes');

  await openSceneBtn.focus();
  await openSceneBtn.press('Enter');
  const editor = page.getByTestId('manuscript-editor-textarea');
  await expect(editor).toBeFocused();
  await page.keyboard.type('Nordtor');
  await expect(editor).toHaveValue(/Nordtor/);
  await walk.look(page, '2-editor-first-focus');

  // Confirm we landed in Manuscript on the 2nd scene whose Details show Nordtor / Nordreich.
  const detailsButton = page.getByRole('button', { name: walk.t('manuscript.inspector.title') });
  await expect(detailsButton).toBeVisible();
  if ((await detailsButton.getAttribute('aria-pressed')) !== 'true') {
    await detailsButton.click();
  }
  await expect(
    page.locator('#details-tabs-panel').getByText('Nordtor', { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('#details-tabs-panel').getByText('Nordreich', { exact: true }),
  ).toBeVisible();
  await walk.look(page, '3-manuscript-jumped-scene');
});
