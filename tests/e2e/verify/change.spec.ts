import type { Page } from '@playwright/test';
import { waitForSpaReady } from '../helpers';
import { expect, test } from './verify';

// Trial of the verify skill on #1501: a tab with an older project must say so instead of overwriting the newer one.
const editor = (page: Page) => page.getByTestId('manuscript-editor-textarea').first();

test('an outdated tab warns and offers the writer a copy', async ({ context, walk }) => {
  walk.expectError(/StaleProjectWriterError/);
  const first = await context.newPage();
  await walk.startBlankProject(first);
  await walk.open(first, 'sidebar.manuscript');
  await editor(first).fill('Das Meer war ruhig.');
  await first.waitForTimeout(3000);

  const second = await context.newPage();
  await second.goto('/');
  await waitForSpaReady(second);
  await walk.open(second, 'sidebar.manuscript');
  await expect(editor(second)).toHaveValue('Das Meer war ruhig.');

  await editor(first).fill('Das Meer war ruhig. Dann kam der Sturm.');
  await first.waitForTimeout(3000);
  await editor(second).fill('Das Meer war ruhig. Niemand sprach.');

  const notice = second.getByTestId('outdated-project-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toBeInViewport();
  await walk.look(second, '1-notice');
  await notice.getByRole('button').last().click();
  await waitForSpaReady(second);
  await walk.open(second, 'sidebar.manuscript');
  await expect(editor(second)).toHaveValue('Das Meer war ruhig. Dann kam der Sturm.');
  await walk.look(second, '2-after-reload');
});
