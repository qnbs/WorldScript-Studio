import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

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
/** Gap between trigger and panel, and between panel and the edge of the usable viewport. */
export const EDGE_GAP = 8;

export const DEFAULT_PLACEMENT: PopoverPlacement = { side: 'bottom', maxHeight: 256 };

/**
 * Open downward while the preferred height fits below the trigger; otherwise open on the side with
 * more room. The room on that side is a hard limit, so the panel is never cut off by the viewport
 * edge, the mobile tab bar or the bottom safe area (callers pass the usable bounds).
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
  const side = above > below ? 'top' : 'bottom';
  const room = Math.max(0, Math.floor(side === 'top' ? above : below));
  return { side, maxHeight: Math.min(preferred, room) };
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

/**
 * Calls `update` whenever the usable viewport may have moved: window resize, scroll in any
 * scroller (capture phase), and the visual viewport's resize (on-screen keyboard, zoom) and scroll
 * (pinch-zoom panning moves it without a window scroll or resize). Returns the unsubscribe.
 */
export function subscribeToViewportChanges(update: () => void): () => void {
  const targets: Array<[EventTarget, string, boolean]> = [
    [window, 'resize', false],
    [window, 'scroll', true],
  ];
  const vv = window.visualViewport;
  if (vv) targets.push([vv, 'resize', false], [vv, 'scroll', false]);
  for (const [target, type, capture] of targets) target.addEventListener(type, update, capture);
  return () => {
    for (const [target, type, capture] of targets)
      target.removeEventListener(type, update, capture);
  };
}

/** Measures while `enabled` and re-measures on resize, scroll and visual-viewport changes. */
export function useMeasuredWhileOpen<T>(
  enabled: boolean,
  measure: () => T | null,
  initial: T,
  same: (a: T, b: T) => boolean,
): T {
  // QNBS-v3 (#1397): measure on the first render too, so a portalled panel mounts complete and its search field can take focus.
  const [value, setValue] = useState<T>(() => (enabled ? (measure() ?? initial) : initial));
  const measureRef = useRef(measure);
  const sameRef = useRef(same);
  // QNBS-v3 (#1397): listeners read the callbacks through refs synced after commit, never during render.
  useLayoutEffect(() => {
    measureRef.current = measure;
    sameRef.current = same;
  });

  useLayoutEffect(() => {
    if (!enabled) return;
    const update = () => {
      const next = measureRef.current();
      if (next !== null) setValue((prev) => (sameRef.current(prev, next) ? prev : next));
    };
    update();
    return subscribeToViewportChanges(update);
  }, [enabled]);

  return value;
}

/** True when both values are present and every field matches. */
export function sameFields<T extends object>(a: T | null, b: T | null): boolean {
  if (a === null || b === null) return false;
  return (Object.keys(a) as (keyof T)[]).every((key) => a[key] === b[key]);
}

/** Measures on open and keeps the placement current while the page scrolls or resizes. */
export function usePopoverPlacement(
  enabled: boolean,
  triggerRef: RefObject<HTMLElement | null>,
): PopoverPlacement {
  return useMeasuredWhileOpen(
    enabled,
    () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      return trigger ? computePopoverPlacement(trigger, readUsableViewport()) : null;
    },
    DEFAULT_PLACEMENT,
    sameFields,
  );
}
