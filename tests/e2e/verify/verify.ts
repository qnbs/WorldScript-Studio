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

interface Walk {
  /** The visible text for a locale key in the language of this run. */
  t: Translate;
  /** Opens a view from the sidebar or the phone menu, for example `sidebar.manuscript`. */
  open: (page: Page, key: string) => Promise<void>;
  startBlankProject: (page: Page) => Promise<void>;
  /** Attaches a screenshot and checks language, theme and that nothing overflows sideways. */
  look: (page: Page, name: string) => Promise<void>;
}

export const test = base.extend<{ walk: Walk }>({
  walk: async ({ context, locale, colorScheme }, use, testInfo) => {
    const language = locale ?? 'en';
    const t = translator(language);
    const problems: string[] = [];
    await context.addInitScript(
      (value) => localStorage.setItem('worldscript-language', value),
      language,
    );
    context.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    context.on('weberror', (error) => problems.push(`uncaught: ${error.error().message}`));

    const label = (key: string) => new RegExp(t(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    await use({
      t,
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
        await testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      },
    });
    expect(problems, 'errors in the browser console').toEqual([]);
  },
});
