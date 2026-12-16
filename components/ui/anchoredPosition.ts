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

export interface PanelOptions {
  /** A fixed width aligned to the trigger's end edge; the trigger's own width when absent. */
  width?: number | undefined;
  /** Right-to-left: the end edge is the trigger's left edge. */
  rtl?: boolean | undefined;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Fixed coordinates for a portalled panel: the vertical rules of computePopoverPlacement, the
 * trigger's width (or a fixed width aligned to the trigger's end edge), kept inside the viewport.
 */
export function computeAnchoredPosition(
  trigger: TriggerBox,
  viewport: VerticalBounds,
  layout: { width: number; height: number },
  panel: PanelOptions = {},
): AnchoredPosition {
  // QNBS-v3 (#1397): a trigger scrolled out of the usable viewport anchors at its nearest edge, so the open panel stays on screen.
  const anchor = {
    top: clamp(trigger.top, viewport.top, viewport.bottom),
    bottom: clamp(trigger.bottom, viewport.top, viewport.bottom),
  };
  const placement = computePopoverPlacement(anchor, viewport);
  const width = Math.min(panel.width ?? trigger.width, layout.width - EDGE_GAP * 2);
  const endAligned = panel.rtl ? trigger.left : trigger.right - width;
  const preferredLeft = panel.width === undefined ? trigger.left : endAligned;
  const left = Math.max(EDGE_GAP, Math.min(preferredLeft, layout.width - width - EDGE_GAP));
  const offset =
    placement.side === 'bottom' ? anchor.bottom + EDGE_GAP : layout.height - anchor.top + EDGE_GAP;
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
      const element = triggerRef.current;
      if (!element) return null;
      const layout = { width: window.innerWidth, height: window.innerHeight };
      const rtl = getComputedStyle(element).direction === 'rtl';
      return computeAnchoredPosition(
        element.getBoundingClientRect(),
        readUsableViewport(),
        layout,
        {
          width: panelWidth,
          rtl,
        },
      );
    },
    null,
    sameFields,
  );
}
