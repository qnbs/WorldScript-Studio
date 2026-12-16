/**
 * #1397: where a Select panel opens and how tall it may grow.
 */
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeAnchoredPosition } from '../../components/ui/anchoredPosition';
import {
  computePopoverPlacement,
  PREFERRED_PANEL_HEIGHT,
  readUsableViewport,
  usePopoverPlacement,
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

  it('takes the side with more room once the preferred height does not fit below', () => {
    // 324 px below, 404 px above: the full preferred height fits above, so it opens upward.
    expect(computePopoverPlacement(triggerAt(420), viewport)).toEqual({
      side: 'top',
      maxHeight: PREFERRED_PANEL_HEIGHT,
    });
    // More room below than above: it stays downward, shrunk to that room.
    expect(computePopoverPlacement(triggerAt(300), { top: 0, bottom: 700 })).toEqual({
      side: 'bottom',
      maxHeight: 700 - 340 - 16,
    });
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

  it('stays inside the viewport even when both sides are cramped', () => {
    // 84 px below, 44 px above: below wins and the panel ends at the usable edge, never past it.
    const trigger = triggerAt(60);
    const p = computePopoverPlacement(trigger, { top: 0, bottom: 200 });
    expect(p).toEqual({ side: 'bottom', maxHeight: 84 });
    expect(trigger.bottom + 8 + p.maxHeight).toBeLessThanOrEqual(200);
    expect(computePopoverPlacement(triggerAt(-20), { top: 0, bottom: 10 }).maxHeight).toBe(0);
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

describe('usePopoverPlacement', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  afterEach(() => {
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else Reflect.deleteProperty(window, 'visualViewport');
  });

  it('re-measures when pinch-zoom panning scrolls the visual viewport, and stops listening on close', () => {
    const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
    const removeSpy = vi.spyOn(vv, 'removeEventListener');
    const windowRemoveSpy = vi.spyOn(window, 'removeEventListener');
    const trigger = document.createElement('button');
    trigger.getBoundingClientRect = () => ({ top: 600, bottom: 640 }) as DOMRect;
    const triggerRef = { current: trigger };

    const { result, rerender } = renderHook(({ open }) => usePopoverPlacement(open, triggerRef), {
      initialProps: { open: true },
    });
    // Visible 0..800: 584 px above, 144 below -> upward.
    expect(result.current.side).toBe('top');

    // Panned so the visible region is 500..1300: now 644 px below, 84 above -> downward.
    vv.offsetTop = 500;
    act(() => {
      vv.dispatchEvent(new Event('scroll'));
    });
    expect(result.current).toEqual({ side: 'bottom', maxHeight: PREFERRED_PANEL_HEIGHT });

    rerender({ open: false });
    expect(removeSpy.mock.calls.map(([type]) => type).sort()).toEqual(['resize', 'scroll']);
    expect(windowRemoveSpy).toHaveBeenCalledWith('resize', expect.any(Function), false);
    expect(windowRemoveSpy).toHaveBeenCalledWith('scroll', expect.any(Function), true);
    windowRemoveSpy.mockRestore();
  });
});

describe('computeAnchoredPosition', () => {
  const layout = { width: 1000, height: 800 };
  const box = (top: number, left: number, width: number) => ({
    top,
    bottom: top + 40,
    left,
    right: left + width,
    width,
  });

  it('opens below the trigger with its width, 8px under its bottom edge', () => {
    const position = computeAnchoredPosition(box(100, 200, 300), viewport, layout);
    expect(position).toEqual({
      side: 'bottom',
      maxHeight: PREFERRED_PANEL_HEIGHT,
      left: 200,
      width: 300,
      offset: 148,
    });
  });

  it('measures an upward panel from the bottom edge of the layout viewport', () => {
    const position = computeAnchoredPosition(box(700, 200, 300), viewport, layout);
    expect(position.side).toBe('top');
    // 800 - 700 + 8: the panel's bottom sits 8px above the trigger's top.
    expect(position.offset).toBe(108);
  });

  it('aligns a fixed-width panel to the trigger end edge and keeps it on screen', () => {
    const fixed = { width: 256 };
    expect(computeAnchoredPosition(box(100, 700, 120), viewport, layout, fixed).left).toBe(564);
    // A trigger near the left edge would push the panel off screen: clamp to the 8px gap.
    expect(computeAnchoredPosition(box(100, 4, 60), viewport, layout, fixed).left).toBe(8);
    // Narrower than the panel: shrink to the viewport minus both gaps.
    const narrow = computeAnchoredPosition(
      box(100, 10, 60),
      viewport,
      { width: 200, height: 800 },
      fixed,
    );
    expect(narrow).toMatchObject({ left: 8, width: 184 });
  });

  it('aligns a fixed-width panel to the left edge, the end edge, in right-to-left layouts', () => {
    const rtl = { width: 256, rtl: true };
    expect(computeAnchoredPosition(box(100, 200, 120), viewport, layout, rtl).left).toBe(200);
    // Still kept on screen: a trigger near the right edge clamps to the 8px gap.
    expect(computeAnchoredPosition(box(100, 900, 60), viewport, layout, rtl).left).toBe(736);
  });

  it('keeps the panel inside the usable viewport when its trigger scrolled out of it', () => {
    // Trigger scrolled above the screen: the panel opens down from the top edge, not at -52.
    const above = computeAnchoredPosition(box(-100, 200, 300), viewport, layout);
    expect(above).toMatchObject({ side: 'bottom', offset: 8, maxHeight: PREFERRED_PANEL_HEIGHT });
    // Trigger scrolled below the usable bottom (above a tab bar at 700): it opens up from that edge.
    const below = computeAnchoredPosition(box(760, 200, 300), { top: 0, bottom: 700 }, layout);
    expect(below).toMatchObject({ side: 'top', offset: 800 - 700 + 8 });
  });
});
