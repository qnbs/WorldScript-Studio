// Evidence branch only (#1416), never merged: captures the four VRT views and the sidebar, plus deliberate defects.
import { expect, test } from '@playwright/test';
import { clickNavItem, ensureBlankProject, selectEnglish, waitForSpaReady } from './helpers';

const OUT = 'out';
test.use({ viewport: { width: 1280, height: 720 } });

const VIEWS: [string, RegExp | null][] = [
  ['home', null],
  ['writer', /AI Writing Studio|Writer/i],
  ['characters', /Characters/i],
  ['settings', /Settings/i],
];
for (const [name, nav] of VIEWS) {
  test(`measure ${name}`, async ({ page }) => {
    await page.goto('http://127.0.0.1:3000/WorldScript-Studio/', { waitUntil: 'domcontentloaded' });
    await waitForSpaReady(page);
    if (nav) {
      await selectEnglish(page);
      await ensureBlankProject(page);
      await clickNavItem(page, nav);
      await page.waitForTimeout(500);
    }
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.addStyleTag({
      content: '[data-testid="save-status"] { display: none !important; }',
    });
    await page.waitForTimeout(1500);
    const shot = async (kind: string) => {
      await page.screenshot({
        path: `${OUT}/${name}.${kind}.png`,
        animations: 'disabled',
        caret: 'hide',
        scale: 'css',
      });
      if (nav)
        await page.locator('#sidebar').screenshot({
          path: `${OUT}/${name}-sidebar.${kind}.png`,
          animations: 'disabled',
          scale: 'css',
        });
    };
    await shot('same');
    if (nav) {
      const icons = page.locator('#sidebar button svg');
      const count = await icons.count();
      expect(count).toBeGreaterThan(8);
      // One icon at a time: empty, then with only its first shape missing.
      for (const index of [2, 7, count - 2]) {
        const before = await icons.nth(index).innerHTML();
        await icons.nth(index).evaluate((e) => {
          e.innerHTML = '';
        });
        await shot(`icon${index}-empty`);
        await icons.nth(index).evaluate((e, html) => {
          e.innerHTML = html;
          e.firstElementChild?.remove();
        }, before);
        await shot(`icon${index}-part`);
        await icons.nth(index).evaluate((e, html) => {
          e.innerHTML = html;
        }, before);
      }
      const label = page.locator('#sidebar button span.text-sm').nth(3);
      const text = await label.textContent();
      await label.evaluate((e) => {
        e.textContent = 'sidebar.key';
      });
      await shot('label-key');
      await label.evaluate((e, old) => {
        e.textContent = old;
      }, text);
    }
    await shot('again');
    await page.evaluate(() => document.body.classList.add('appearance-sepia'));
    await page.waitForTimeout(600);
    await shot('sepia');
  });
}
