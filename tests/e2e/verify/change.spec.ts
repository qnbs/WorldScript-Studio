import { expect, test } from './verify';

test('first screens keep header controls and full-width cards within the viewport', async ({
  page,
  walk,
}) => {
  await walk.startBlankProject(page);
  await walk.open(page, 'sidebar.dashboard');
  await expect(page.locator('#main-content ul.list-disc').first()).toBeVisible();
  await walk.look(page, '1-dashboard');

  const header = page.locator('header[data-tour="app-header"]');
  const visibleButtons = header.getByRole('button').filter({ visible: true });

  for (const [view, screenshot] of [
    ['sidebar.characters', '2-characters'],
    ['sidebar.world', '3-world'],
  ] as const) {
    await walk.open(page, view);

    await expect(visibleButtons.first()).toBeVisible();
    for (const button of await visibleButtons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    const cards = page.locator('#main-content button.border-dashed');
    await expect(cards).toHaveCount(2);
    const widthErrors = await cards.evaluateAll((all) =>
      all.map((card) =>
        Math.abs((card.parentElement?.clientWidth ?? 0) - card.getBoundingClientRect().width),
      ),
    );
    expect(Math.max(...widthErrors), view).toBeLessThanOrEqual(1);
    await walk.look(page, screenshot);
  }

  await page.setViewportSize({ width: 640, height: 800 });
  const title = header.getByRole('heading', { level: 1 });
  const longTitle = `${walk.t('sidebar.world')} `.repeat(8).trimEnd();
  await title.evaluate((heading, text) => {
    heading.textContent = text;
  }, longTitle);
  await walk.look(page, '4-tablet-long-title');
  for (const button of await visibleButtons.all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await expect
    .poll(() =>
      title.evaluate(
        (heading) => heading.clientWidth > 0 && heading.scrollWidth > heading.clientWidth,
      ),
    )
    .toBe(true);

  const search = header.locator('[data-tour="command-palette-trigger"]');
  const searchLabel = walk.t('palette.placeholder');
  await expect(search).toHaveAccessibleName(searchLabel);
  await expect(search.getByText(searchLabel, { exact: true })).toHaveCSS('white-space', 'nowrap');
  const overlap = await visibleButtons.evaluateAll((elements) => {
    const bounds = elements
      .map((element) => element.getBoundingClientRect())
      .sort((first, second) => first.left - second.left);
    return bounds.reduce(
      (largest, current, index) =>
        Math.max(largest, (bounds[index - 1]?.right ?? current.left) - current.left),
      0,
    );
  });
  expect(overlap).toBe(0);
});
