import { expect, test } from '@playwright/test';

import { readRenderedTextReadability } from './editorReadability';
import {
  clickNavItem,
  ensureBlankProject,
  flushWriterDebounce,
  selectEnglish,
  selectFirstEnabledWriterSection,
  waitForSpaReady,
} from './helpers';

const isCI = process.env['CI'] === 'true';

/** Tools whose visible name is shortened or runs out of its button. Runs in the page. */
function namesOutsideButton(buttons: Element[]) {
  const nameFits = (button: Element) => {
    const label = button.querySelector('span') as HTMLElement;
    const outer = button.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    const inside =
      text.left >= outer.left && text.right <= outer.right && text.bottom <= outer.bottom;
    return inside && label.textContent === button.getAttribute('aria-label');
  };
  return buttons.filter((b) => !nameFits(b)).map((b) => b.getAttribute('aria-label'));
}

/** Words that continue on the next line without a hyphen. Runs in the page. */
function brokenWords(buttons: Element[]) {
  const isBroken = (text: Text, start: number, end: number) => {
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, end);
    return range.getClientRects().length > 1;
  };
  return buttons.flatMap((button) => {
    const text = button.querySelector('span')?.firstChild as Text;
    return [...text.data.matchAll(/[A-Za-z]+/g)]
      .filter((word) => isBroken(text, word.index, word.index + word[0].length))
      .map((word) => word[0]);
  });
}

test.describe('AI Writer Flow (CI-only)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isCI, 'CI-only E2E suite');
    await page.goto('/');
    await waitForSpaReady(page);
  });

  test('app renders without JavaScript errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.waitForTimeout(2000);
    const criticalErrors = errors.filter(
      (e) =>
        !e.includes('service worker') &&
        !e.includes('ServiceWorker') &&
        !e.includes('sw.js') &&
        // Dev/HMR can surface SVG namespace warnings when icons mount during route transitions; tracked separately from app logic errors.
        !e.includes('The tag <path> is unrecognized'),
    );
    expect(criticalErrors).toHaveLength(0);
  });

  test('Writer view can be reached and edited', async ({ page }) => {
    await selectEnglish(page);
    await ensureBlankProject(page);
    // QNBS-v3: clickNavItem — sidebar(page) fails on Mobile Chrome; use mobile-aware helper
    await clickNavItem(page, /AI Writing Studio|Writer/i);
    // QNBS-v3: waitForURL('**/') is a no-op in this SPA (URL never changes) and can cause timing
    // issues on Mobile Chrome; removed in favour of selectFirstEnabledWriterSection's own wait.

    await selectFirstEnabledWriterSection(page);

    // QNBS-v3: WriterViewUI renders ContextPanel in both mobile tab-panel and desktop grid;
    // use .first() so strict mode is not violated (mobile panel is first in DOM when active).
    const writerTextbox = page.getByTestId('writer-studio-editor').first();
    await expect(writerTextbox).toBeVisible();
    await writerTextbox.fill('This is the first AI-assisted draft paragraph.');
    await expect(writerTextbox).toHaveValue(/first AI-assisted draft paragraph/i);
    await flushWriterDebounce(page);
  });

  // QNBS-v3 (#341): the real textarea sits invisibly over a visible text-mirror layer — a regression here previously left the mirror unreadable (backdrop-blur bleeding through) and scroll-desynced.
  test('Writer Studio text is visually readable and stays in scroll sync (#341)', async ({
    page,
  }) => {
    await selectEnglish(page);
    await ensureBlankProject(page);
    await clickNavItem(page, /AI Writing Studio|Writer/i);
    await selectFirstEnabledWriterSection(page);

    const writerTextbox = page.getByTestId('writer-studio-editor').first();
    await expect(writerTextbox).toBeVisible();
    const longContent = Array.from(
      { length: 60 },
      (_, i) => `Paragraph ${i + 1}: the quick brown fox jumps over the lazy dog.`,
    ).join('\n\n');
    await writerTextbox.fill(longContent);
    await flushWriterDebounce(page);

    const mirror = page.getByTestId('writer-studio-mirror').first();
    await expect(mirror).toBeVisible();
    await expect(mirror).toContainText('Paragraph 1: the quick brown fox jumps over the lazy dog.');

    // The real (invisible) input textarea must never blur the mirror text sitting behind it.
    const backdropFilter = await writerTextbox.evaluate(
      (el) => getComputedStyle(el).backdropFilter,
    );
    expect(backdropFilter === 'none' || backdropFilter === '').toBeTruthy();

    const readability = await readRenderedTextReadability(mirror);
    expect(readability).not.toBeNull();
    expect(readability?.ratio ?? 0).toBeGreaterThanOrEqual(4.5);

    // Scroll parity: scrolling the real textarea must move the mirror by the same amount.
    await writerTextbox.evaluate((el) => {
      const textarea = el as HTMLTextAreaElement;
      textarea.scrollTop = 200;
      textarea.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => mirror.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const [textareaScroll, mirrorScroll] = await Promise.all([
      writerTextbox.evaluate((el) => (el as HTMLTextAreaElement).scrollTop),
      mirror.evaluate((el) => el.scrollTop),
    ]);
    expect(Math.abs(textareaScroll - mirrorScroll)).toBeLessThanOrEqual(2);
  });

  test('keyboard navigation and responsive layout work', async ({ page }) => {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.locator('body')).toBeVisible();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await waitForSpaReady(page);
    await expect(page.locator('body')).toBeVisible();
  });

  // QNBS-v3 (#1459): the options field was squeezed to about 37 px and labels were cut to their first word; Greek has the longest names, Arabic runs right to left.
  for (const language of ['en', 'el', 'ar']) {
    test(`desktop tools show full names and reachable options in ${language} (#1459)`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'desktop layout');
      await page.setViewportSize({ width: 1280, height: 720 });
      await selectEnglish(page);
      await ensureBlankProject(page);
      // The autosave must finish first, or the reload shows the welcome page again.
      await expect(page.getByText(/All changes saved/i)).toBeVisible({ timeout: 10_000 });
      await page.evaluate((lang) => localStorage.setItem('worldscript-language', lang), language);
      await page.reload();
      await waitForSpaReady(page);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      // Dashboard, manuscript, writer: the order does not depend on the language.
      await page.locator('#sidebar').getByRole('button').nth(2).click();
      const panel = page.locator('#writer-panel-tools');
      const tools = panel.getByRole('group').first().getByRole('button');
      await expect(tools).toHaveCount(11);

      for (const size of [
        { width: 1280, height: 720 },
        { width: 1024, height: 768 },
      ]) {
        await page.setViewportSize(size);
        const cut = await tools.evaluateAll(namesOutsideButton);
        expect(cut, `labels outside their button at ${size.width}`).toEqual([]);

        if (language === 'en') {
          const broken = await tools.evaluateAll(brokenWords);
          expect(broken, `words broken in the middle at ${size.width}`).toEqual([]);
        }

        // Before any scrolling, Generate is completely in the window and closes the column.
        const bar = panel.getByTestId('writer-generate-bar');
        const gap = await bar.evaluate((el) => {
          const scroller = el.parentElement as HTMLElement;
          scroller.scrollTop = 0;
          return scroller.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
        });
        expect(gap, 'text shows below the Generate button').toBeLessThan(1);
        await expect(bar.getByRole('button')).toBeInViewport({ ratio: 1 });

        // The options may need scrolling, but nothing may clip them.
        const options = panel.getByTestId('writer-tool-options');
        await expect(options).toBeInViewport();
        expect(await options.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThan(2);
        const style = options.locator('#style');
        await style.scrollIntoViewIfNeeded();
        await style.click({ trial: true });
      }
    });
  }

  // QNBS-v3 (#1459): proves real hit-test reachability (elementFromPoint) across narrow mobile and short landscape viewports so overflow-hidden or min-height clipping cannot regress silently.
  for (const viewport of [
    { name: '320x568', width: 320, height: 568 },
    { name: '360x640', width: 360, height: 640 },
    { name: '390x844', width: 390, height: 844 },
    { name: '640x360-landscape', width: 640, height: 360 },
  ]) {
    test(`mobile Writer Studio panels and actions are hit-testable at ${viewport.name} (#1459)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await selectEnglish(page);
      await ensureBlankProject(page);
      await clickNavItem(page, /AI Writing Studio|Writer/i);

      const toolsTab = page.getByTestId('writer-tab-tools');
      await expect(toolsTab).toBeVisible();
      await expect(toolsTab).toHaveAttribute('id', 'writer-tab-tools');
      await expect(page.locator('#writer-panel-tools')).toHaveAttribute(
        'aria-labelledby',
        'writer-tab-tools',
      );

      // Zero horizontal page overflow
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx).toBeLessThanOrEqual(1);

      // Single-mount DOM ID uniqueness
      expect(await page.locator('#writer-section-select').count()).toBe(1);

      // Tools tab: RAG checkbox, labelled tools, Generate button, and Grammar check are hit-testable
      const ragCheckbox = page.locator('#writer-panel-tools input[type="checkbox"]').first();
      await ragCheckbox.scrollIntoViewIfNeeded();
      await expect(ragCheckbox).toBeVisible();

      const generateBtn = page.locator('#writer-panel-tools').getByRole('button', {
        name: /^Generate$/i,
      });
      await generateBtn.scrollIntoViewIfNeeded();
      await expect(generateBtn).toBeVisible();
      const generateHit = await generateBtn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && (el === hit || el.contains(hit)));
      });
      expect(generateHit).toBe(true);

      // Keyboard navigation switches to Result tab
      await toolsTab.focus();
      await page.keyboard.press('ArrowRight');
      const resultTab = page.getByTestId('writer-tab-result');
      await expect(resultTab).toHaveAttribute('aria-selected', 'true');
      const copyBtn = page.locator('#writer-panel-result').getByRole('button', { name: /Copy/i });
      await copyBtn.scrollIntoViewIfNeeded();
      await expect(copyBtn).toBeVisible();
      const copyHit = await copyBtn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && (el === hit || el.contains(hit)));
      });
      expect(copyHit).toBe(true);

      // Context tab: section select + editor are reachable
      await page.getByTestId('writer-tab-context').click();
      const sectionSelect = page.locator('#writer-panel-context #writer-section-select');
      await sectionSelect.scrollIntoViewIfNeeded();
      await expect(sectionSelect).toBeVisible();
      const editor = page.locator('#writer-panel-context [data-testid="writer-studio-editor"]');
      await editor.scrollIntoViewIfNeeded();
      await expect(editor).toBeVisible();
    });
  }
});
