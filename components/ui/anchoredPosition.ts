import type { RefObject } from 'react';
import {
  computePopoverPlacement,
  EDGE_GAP,
  type PopoverPlacement,
  readUsableViewport,
  sameFields,
  useMeasuredWhileOpen,
  type VerticalBounds,
} from './selectPlacement';

/** A panel positioned with `position: fixed` next to its trigger, for panels portalled to `<body>`. */
export interface AnchoredPosition extends PopoverPlacement {
  left: number;
  width: number;
  /** Distance from the top edge (side `bottom`) or the bottom edge (side `top`) of the layout viewport. */
  offset: number;
}

export interface TriggerBox extends VerticalBounds {
  left: number;
  right: number;
  width: number;
}

/**
 * Fixed coordinates for a portalled panel: the vertical rules of computePopoverPlacement, the
 * trigger's width (or `panelWidth` aligned to the trigger's end edge), kept inside the viewport.
 */
export function computeAnchoredPosition(
  trigger: TriggerBox,
  viewport: VerticalBounds,
  layout: { width: number; height: number },
  panelWidth?: number,
): AnchoredPosition {
  const placement = computePopoverPlacement(trigger, viewport);
  const width = Math.min(panelWidth ?? trigger.width, layout.width - EDGE_GAP * 2);
  const preferredLeft = panelWidth === undefined ? trigger.left : trigger.right - width;
  const left = Math.max(EDGE_GAP, Math.min(preferredLeft, layout.width - width - EDGE_GAP));
  const offset =
    placement.side === 'bottom'
      ? trigger.bottom + EDGE_GAP
      : layout.height - trigger.top + EDGE_GAP;
  return { ...placement, left, width, offset };
}

/** Fixed coordinates for a portalled panel, kept current while the page scrolls or resizes. */
export function useAnchoredPosition(
  enabled: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  panelWidth?: number,
): AnchoredPosition | null {
  return useMeasuredWhileOpen<AnchoredPosition | null>(
    enabled,
    () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      if (!trigger) return null;
      const layout = { width: window.innerWidth, height: window.innerHeight };
      return computeAnchoredPosition(trigger, readUsableViewport(), layout, panelWidth);
    },
    null,
    sameFields,
  );
}
