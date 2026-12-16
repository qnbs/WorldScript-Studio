import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPosition } from './anchoredPosition';

interface AnchoredPopoverProps {
  triggerRef: RefObject<HTMLElement | null>;
  /** Marks the portalled layer so outside-click handling treats it as inside the control. */
  layerRef: RefObject<HTMLDivElement | null>;
  /** Fixed width aligned to the trigger's end edge; omitted, the panel matches the trigger. */
  panelWidth?: number | undefined;
  children: ReactNode;
}

/**
 * A selection panel portalled to `<body>` with fixed coordinates, so cards with `overflow`,
 * `transform` or `backdrop-filter` can neither clip it nor trap it in their stacking context
 * (#1397). It opens on the side with room and never grows past the usable viewport.
 */
export function AnchoredPopover({
  triggerRef,
  layerRef,
  panelWidth,
  children,
}: AnchoredPopoverProps) {
  const position = useAnchoredPosition(true, triggerRef, panelWidth);
  if (!position) return null;
  const vertical =
    position.side === 'bottom' ? { top: position.offset } : { bottom: position.offset };
  return createPortal(
    <div
      ref={layerRef}
      data-placement={position.side}
      style={{
        position: 'fixed',
        left: position.left,
        width: position.width,
        maxHeight: position.maxHeight,
        ...vertical,
      }}
      className="overflow-y-auto rounded-sc-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] shadow-[var(--sc-shadow-xl)] z-[var(--sc-z-popover)]"
    >
      {children}
    </div>,
    document.body,
  );
}
