import { expect, test } from './verify';

test('first screens keep header controls and full-width cards within the viewport', async ({
  page,
  walk,
}) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.dashboard');
  await expect(page.locator('#main-content ul.list-disc').first()).toBeVisible();
  await walk.look(page, '1-dashboard');

  for (const [view, screenshot] of [
    ['sidebar.characters', '2-characters'],
    ['sidebar.world', '3-world'],
  ] as const) {
    await walk.open(page, view);

    const headerButtons = page.locator('header[data-tour="app-header"]').getByRole('button');
    for (const button of await headerButtons.filter({ visible: true }).all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    const cards = page.locator('#main-content button.border-dashed');
    await expect(cards).toHaveCount(2);
    const empty = await cards.evaluateAll((all) =>
      all.map(
        (card) => (card.parentElement?.clientWidth ?? 0) - card.getBoundingClientRect().width,
      ),
    );
    expect(Math.max(...empty), view).toBeLessThanOrEqual(1);
    await walk.look(page, screenshot);
  }
});
