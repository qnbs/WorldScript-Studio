/** Shared assertions for selection components (#1397): axe on the open surface, visible rows. */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

export async function expectNoSeriousAxeViolations(page: Page, selector: string, label: string) {
  const results = await new AxeBuilder({ page }).include(selector).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(serious, `${label}: ${JSON.stringify(serious, null, 2)}`).toHaveLength(0);
}

/** Options fully inside both the scroll area and the layout viewport, and actually on top there. */
export function countFullyVisibleOptions(listbox: Locator) {
  return listbox.evaluate((lb) => {
    const scroller = lb.parentElement;
    if (!scroller) return 0;
    const area = scroller.getBoundingClientRect();
    const top = Math.max(area.top, 0);
    const bottom = Math.min(area.bottom, window.innerHeight);
    return Array.from(lb.querySelectorAll<HTMLElement>('[role="option"]')).filter((opt) => {
      const r = opt.getBoundingClientRect();
      if (r.top < top || r.bottom > bottom) return false;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit !== null && opt.contains(hit);
    }).length;
  });
}
