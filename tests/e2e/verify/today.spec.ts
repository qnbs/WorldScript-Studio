/** Pictures and an inventory of every view in the map colors (#1583). Lives on a verify/ branch only. */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { ensureWelcomePortalEntry, waitForMainChrome } from '../helpers';

const PROJECT = 'scripts/pwa-assets/screenshot-project.json';
const VIEWS: [name: string, hash: string][] = [
  ['01-dashboard', 'dashboard'],
  ['02-manuscript', 'manuscript'],
  ['03-writer', 'writer'],
  ['04-templates', 'templates'],
  ['05-outline', 'outline'],
  ['06-characters', 'characters'],
  ['07-world', 'world'],
  ['08-sceneboard', 'board'],
  ['09-scenario', 'scenario'],
  ['10-character-graph', 'characterGraph'],
  ['11-consistency', 'consistencyChecker'],
  ['12-critic', 'critic'],
  ['13-export', 'export'],
  ['14-lora', 'lora'],
  ['15-objects', 'objects'],
  ['16-mindmap', 'mindmap'],
  ['17-interviews', 'characterInterviews'],
  ['18-progress', 'progress'],
  ['19-preview', 'preview'],
  ['20-help', 'help'],
  ['21-settings', 'settings'],
];

interface Control {
  role: string;
  name: string;
  disabled: boolean;
}

/** Every visible control outside the main navigation. */
const controls = (page: Page): Promise<Control[]> =>
  page.evaluate(() => {
    const nameOf = (el: Element): string => {
      const by = el.getAttribute('aria-labelledby');
      const fromIds = by
        ?.split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
      const label = (el as HTMLInputElement).labels?.[0]?.textContent;
      return (
        el.getAttribute('aria-label') ||
        fromIds ||
        label ||
        el.textContent ||
        el.getAttribute('title') ||
        el.getAttribute('placeholder') ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
    };
    const query =
      'button,a[href],input,select,textarea,summary,[role=button],[role=tab],[role=switch],[role=combobox],[role=slider],[role=menuitem],[contenteditable=true]';
    return [...document.querySelectorAll(query)]
      .filter((el) => !el.closest('#sidebar,#sidebar-mobile,[data-tour="nav-mobile"]'))
      .filter((el) => el.getClientRects().length > 0 || (el as HTMLInputElement).type === 'file')
      .map((el) => ({
        role:
          el.getAttribute('role') ??
          (el.tagName === 'INPUT'
            ? `input:${(el as HTMLInputElement).type}`
            : el.tagName.toLowerCase()),
        name: nameOf(el),
        disabled: (el as HTMLButtonElement).disabled === true,
      }));
  });

test('photograph every view', async ({ page }, info) => {
  const { extraClass, inventory } = info.project.metadata as {
    extraClass?: string;
    inventory?: boolean;
  };
  const found: Record<string, Control[]> = {};
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(`uncaught: ${e.message}`));
  const language = info.project.use.locale ?? 'en';
  await page.addInitScript((value) => {
    if (location.origin !== 'null') localStorage.setItem('worldscript-language', value);
  }, language);

  const shoot = async (name: string, whole = true) => {
    if (extraClass) await page.evaluate((c) => document.body.classList.add(c), extraClass);
    await page.waitForTimeout(400);
    await expect(page.locator('.animate-spin:visible'))
      .toHaveCount(0, { timeout: 15_000 })
      .catch(() => problems.push(`${name}: still loading`));
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    const size = page.viewportSize();
    if (whole && size) {
      // The view scrolls inside the page, so a tall window shows all of it at once.
      const height = await page.evaluate(() =>
        Math.max(
          ...[document.documentElement, ...document.querySelectorAll('main, main *')].map((el) =>
            el.scrollHeight > el.clientHeight + 40 ? el.scrollHeight : 0,
          ),
        ),
      );
      if (height > size.height) {
        await page.setViewportSize({ width: size.width, height: Math.min(height + 160, 4000) });
        await page.waitForTimeout(300);
        await page.screenshot({ path: info.outputPath(`${name}--whole.png`) });
        await page.setViewportSize(size);
      }
    }
    if (inventory) found[name] = await controls(page);
    // A symbol drawn outside an svg stays invisible; say where it is.
    const stray = await page.evaluate(() =>
      [...document.querySelectorAll('*')]
        .filter((el) => el.localName === 'path' && el.namespaceURI?.endsWith('xhtml'))
        .map((el) => el.parentElement?.parentElement?.outerHTML.slice(0, 400) ?? ''),
    );
    for (const html of new Set(stray)) problems.push(`${name}: path outside an svg in ${html}`);
  };
  /** One failing step must not cost the remaining pictures. */
  const step = async (name: string, run: () => Promise<void>) => {
    await run().catch((e: Error) => problems.push(`${name}: ${e.message.split('\n')[0]}`));
  };

  await page.goto('/');
  await ensureWelcomePortalEntry(page);
  await shoot('00-welcome', false);
  await page.locator('[data-testid="welcome-portal"] button').first().waitFor();
  const texts = (
    JSON.parse(readFileSync(`locales/${language}/portal.json`, 'utf8')) as Record<string, string>
  )['portal.welcome.openProject'] as string;
  await page.getByRole('button', { name: texts }).first().click();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles(PROJECT);
  await waitForMainChrome(page);

  for (const [name, hash] of VIEWS) {
    await step(name, async () => {
      await page.evaluate((h) => {
        location.hash = `#/${h}`;
      }, hash);
      await shoot(name);
    });
  }

  await step('settings sections', async () => {
    const ids = await page
      .locator('[data-testid^="settings-nav-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''));
    for (const id of inventory ? [...new Set(ids)] : []) {
      await step(id, async () => {
        await page.getByTestId(id).first().click();
        await shoot(`21-${id}`);
      });
    }
  });

  await step('character', async () => {
    await page.evaluate(() => {
      location.hash = '#/characters';
    });
    await page
      .getByRole('button', { name: /Mara Ellory/ })
      .first()
      .click();
    await shoot('06b-character-open', false);
    const tabs = page.getByRole('dialog').getByRole('tab');
    for (let i = 1; i < (inventory ? await tabs.count() : 0); i++) {
      await tabs.nth(i).click();
      await shoot(`06b-character-tab${i}`, false);
    }
    await page.keyboard.press('Escape');
  });

  await step('world', async () => {
    await page.evaluate(() => {
      location.hash = '#/world';
    });
    const atlas = page.getByRole('button', {
      name:
        (
          JSON.parse(readFileSync(`locales/${language}/worlds.json`, 'utf8')) as Record<
            string,
            string
          >
        )['worlds.explorer.openButton'] ?? '',
    });
    await shoot('07b-world-list', false);
    await page
      .getByRole('button', { name: /Saltmere/ })
      .first()
      .click();
    await shoot('07c-world-open', false);
    const tabs = page.getByRole('dialog').getByRole('tab');
    for (let i = 1; i < (inventory ? await tabs.count() : 0); i++) {
      await tabs.nth(i).click();
      await shoot(`07c-world-tab${i}`, false);
    }
    await page.keyboard.press('Escape');
    await atlas.first().click({ timeout: 5000 });
    await shoot('07d-atlas', false);
    await page.keyboard.press('Escape');
  });

  await step('palette', async () => {
    await page.keyboard.press('Control+k');
    await shoot('22-palette', false);
    await page.keyboard.press('Escape');
  });

  writeFileSync(info.outputPath('inventory.json'), JSON.stringify(found, null, 1));
  writeFileSync(info.outputPath('problems.json'), JSON.stringify(problems, null, 1));
});
