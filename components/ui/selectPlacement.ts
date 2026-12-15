import { type RefObject, useLayoutEffect, useState } from 'react';

/** Where a dropdown panel opens relative to its trigger, and how tall it may grow. */
export interface PopoverPlacement {
  side: 'bottom' | 'top';
  maxHeight: number;
}

export interface VerticalBounds {
  top: number;
  bottom: number;
}

/** Height a panel grows to when there is room (24rem). */
export const PREFERRED_PANEL_HEIGHT = 384;
/** Below this, a panel is too short to browse; it then takes whichever side has more room. */
export const MINIMUM_PANEL_HEIGHT = 160;
/** Gap between trigger and panel, and between panel and the edge of the usable viewport. */
const EDGE_GAP = 8;

export const DEFAULT_PLACEMENT: PopoverPlacement = { side: 'bottom', maxHeight: 256 };

/**
 * Open downward while the preferred height fits below the trigger; otherwise open on the side with
 * more room, capped to that room so the panel is never cut off by the viewport edge, the mobile
 * tab bar or the bottom safe area (callers pass the usable bounds).
 */
// QNBS-v3 (#1397): placement is a pure function so every rule is unit-tested without layout.
export function computePopoverPlacement(
  trigger: VerticalBounds,
  viewport: VerticalBounds,
  preferred = PREFERRED_PANEL_HEIGHT,
): PopoverPlacement {
  const below = viewport.bottom - trigger.bottom - EDGE_GAP * 2;
  const above = trigger.top - viewport.top - EDGE_GAP * 2;
  if (below >= preferred) return { side: 'bottom', maxHeight: preferred };
  const side = above > below && below < MINIMUM_PANEL_HEIGHT * 2 ? 'top' : 'bottom';
  const room = side === 'top' ? above : below;
  // Never collapse to an unusable sliver: keep a floor, but no more than the preferred height.
  const floor = Math.min(MINIMUM_PANEL_HEIGHT, preferred);
  return { side, maxHeight: Math.max(floor, Math.min(preferred, Math.floor(room))) };
}

/**
 * The part of the screen a panel may use: the visual viewport (it shrinks when the on-screen
 * keyboard is up) minus anything fixed to the bottom edge that marks itself with
 * `data-viewport-obstruction="bottom"`, such as the mobile tab bar.
 */
export function readUsableViewport(): VerticalBounds {
  const vv = window.visualViewport;
  const top = vv?.offsetTop ?? 0;
  let bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  for (const el of document.querySelectorAll<HTMLElement>('[data-viewport-obstruction="bottom"]')) {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && rect.top < bottom) bottom = rect.top;
  }
  return { top, bottom };
}

/** Measures on open and keeps the placement current while the page scrolls or resizes. */
export function usePopoverPlacement(
  enabled: boolean,
  triggerRef: RefObject<HTMLElement | null>,
): PopoverPlacement {
  const [placement, setPlacement] = useState<PopoverPlacement>(DEFAULT_PLACEMENT);

  useLayoutEffect(() => {
    if (!enabled) return;
    const update = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      if (!trigger) return;
      const next = computePopoverPlacement(trigger, readUsableViewport());
      setPlacement((prev) =>
        prev.side === next.side && prev.maxHeight === next.maxHeight ? prev : next,
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, [enabled, triggerRef]);

  return placement;
}
