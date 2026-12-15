/**
 * #1397: where a Select panel opens and how tall it may grow.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  computePopoverPlacement,
  MINIMUM_PANEL_HEIGHT,
  PREFERRED_PANEL_HEIGHT,
  readUsableViewport,
} from '../../components/ui/selectPlacement';

const viewport = { top: 0, bottom: 800 };
const triggerAt = (top: number, height = 40) => ({ top, bottom: top + height });

describe('computePopoverPlacement', () => {
  it('opens downward at the preferred height when it fits below', () => {
    expect(computePopoverPlacement(triggerAt(100), viewport)).toEqual({
      side: 'bottom',
      maxHeight: PREFERRED_PANEL_HEIGHT,
    });
  });

  it('opens upward near the bottom edge, capped to the room above', () => {
    expect(computePopoverPlacement(triggerAt(700), viewport)).toEqual({
      side: 'top',
      maxHeight: PREFERRED_PANEL_HEIGHT,
    });
    expect(computePopoverPlacement(triggerAt(300), { top: 0, bottom: 420 })).toEqual({
      side: 'top',
      maxHeight: 284,
    });
  });

  it('stays downward with reasonable room below, shrunk to fit', () => {
    // 340 px below is enough to browse; it does not flip just because more room is above.
    const placement = computePopoverPlacement(triggerAt(420), viewport);
    expect(placement.side).toBe('bottom');
    expect(placement.maxHeight).toBe(800 - 460 - 16);
  });

  it('never cuts the panel off at the usable bottom edge (e.g. the mobile tab bar)', () => {
    const usable = { top: 0, bottom: 640 };
    for (const top of [0, 150, 300, 450, 590]) {
      const trigger = triggerAt(top);
      const p = computePopoverPlacement(trigger, usable);
      if (p.side === 'bottom') expect(trigger.bottom + 8 + p.maxHeight).toBeLessThanOrEqual(640);
      else expect(trigger.top - 8 - p.maxHeight).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps a usable floor when both sides are cramped', () => {
    expect(computePopoverPlacement(triggerAt(60), { top: 0, bottom: 200 }).maxHeight).toBe(
      MINIMUM_PANEL_HEIGHT,
    );
  });

  it('respects a smaller preferred height', () => {
    expect(computePopoverPlacement(triggerAt(100), viewport, 120)).toEqual({
      side: 'bottom',
      maxHeight: 120,
    });
  });
});

describe('readUsableViewport', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('ends above a visible element marked as a bottom obstruction', () => {
    const bar = document.createElement('nav');
    bar.dataset['viewportObstruction'] = 'bottom';
    bar.getBoundingClientRect = () => ({ top: 676, height: 92 }) as DOMRect;
    document.body.append(bar);
    expect(readUsableViewport().bottom).toBe(676);
  });

  it('ignores a hidden obstruction (desktop, where the tab bar is display:none)', () => {
    const bar = document.createElement('nav');
    bar.dataset['viewportObstruction'] = 'bottom';
    bar.getBoundingClientRect = () => ({ top: 0, height: 0 }) as DOMRect;
    document.body.append(bar);
    expect(readUsableViewport().bottom).toBe(window.visualViewport?.height ?? window.innerHeight);
  });
});
