/**
 * QNBS-v3: shared base for browser walks. It sets the language, fails on any console error and collects screenshots.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';
import { clickNavItem, waitForMainChrome, waitForSpaReady } from '../helpers';

export { expect } from '@playwright/test';

type Translate = (key: string) => string;

function translator(locale: string): Translate {
  const folder = path.resolve('locales', locale);
  const texts: Record<string, string> = Object.assign(
    {},
    ...readdirSync(folder).map((file) => JSON.parse(readFileSync(path.join(folder, file), 'utf8'))),
  );
  return (key) => {
    const text = texts[key];
    if (text === undefined) throw new Error(`No ${locale} text for ${key}`);
    return text;
  };
}

// A browser remark on the CSP meta tag, not an app error; scripts/smoke-prod-build.mjs treats it the same way.
const BROWSER_NOTICE = /'frame-ancestors' is ignored when delivered via a <meta> element/;

const LOADING = '.animate-spin:visible';

interface Walk {
  /** The visible text for a locale key in the language of this run. */
  t: Translate;
  /** Opens a view from the sidebar or the phone menu, for example `sidebar.manuscript`. */
  open: (page: Page, key: string) => Promise<void>;
  startBlankProject: (page: Page) => Promise<void>;
  /** Names an error the walked flow causes on purpose, such as a refused save. Every other one still fails the run. */
  expectError: (pattern: RegExp) => void;
  /** Waits for the view, takes a screenshot and checks language, theme and that nothing overflows sideways. */
  look: (page: Page, name: string) => Promise<void>;
}

export const test = base.extend<{ walk: Walk }>({
  walk: async ({ context, locale, colorScheme }, use, testInfo) => {
    const language = locale ?? 'en';
    const t = translator(language);
    const problems: string[] = [];
    const expected: RegExp[] = [BROWSER_NOTICE];
    await context.addInitScript((value) => {
      // A new tab starts as an empty document without storage.
      if (location.origin !== 'null') localStorage.setItem('worldscript-language', value);
    }, language);
    context.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    context.on('weberror', (error) => problems.push(`uncaught: ${error.error().message}`));

    const label = (key: string) => new RegExp(t(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    await use({
      t,
      expectError: (pattern) => expected.push(pattern),
      open: (page, key) => clickNavItem(page, label(key)),
      startBlankProject: async (page) => {
        await page.goto('/');
        await waitForSpaReady(page);
        await page.getByRole('button', { name: label('portal.welcome.newProject') }).click();
        await page
          .getByRole('button', { name: label('portal.new.blank.title') })
          .first()
          .click();
        await waitForMainChrome(page);
      },
      look: async (page, name) => {
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(page.locator('body')).toHaveClass(new RegExp(`\\b${colorScheme}-theme\\b`));
        // A click needs a moment before the loading sign of the next view appears.
        await page.waitForTimeout(300);
        await expect(page.locator(LOADING)).toHaveCount(0);
        // Menus and views slide in; the picture should show the settled state.
        await page.waitForTimeout(500);
        const file = testInfo.outputPath(`${name}.png`);
        await page.screenshot({ path: file });
        await testInfo.attach(name, { path: file, contentType: 'image/png' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      },
    });
    const unexpected = problems.filter((text) => !expected.some((pattern) => pattern.test(text)));
    expect(unexpected, 'errors in the browser console').toEqual([]);
  },
});
