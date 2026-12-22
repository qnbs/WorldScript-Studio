import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/** Viewports narrower than `md`, where the mobile tab bar shows: long lists open as a sheet. */
export const SHEET_MEDIA_QUERY = '(max-width: 767px)';

/**
 * Whether opening the list should move focus into its search field. Keyboard activation (a click
 * with `detail === 0`) and a mouse expect to type; a touch or pen tap is browsing, and focusing an
 * editable field there summons the on-screen keyboard over the list (#1393). Unknown pointer types
 * get no implicit focus; the search field is always one tap or Tab away.
 */
export function shouldFocusSearchOnOpen(clickDetail: number, pointerType: string | null): boolean {
  if (clickDetail === 0) return true;
  return pointerType === 'mouse';
}

const FOCUSABLE_SELECTOR =
  'button:not([tabindex="-1"]), [href]:not([tabindex="-1"]), input:not([type="hidden"]):not([tabindex="-1"]), select:not([tabindex="-1"]), textarea:not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

function hasHiddenAncestor(el: HTMLElement): boolean {
  if (el.closest('[hidden], [inert]') !== null) return true;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (window.getComputedStyle(node).display === 'none') return true;
  }
  return false;
}

function isSequentiallyFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || hasHiddenAncestor(el)) return false;
  return window.getComputedStyle(el).visibility !== 'hidden';
}

function getFocusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isSequentiallyFocusable,
  );
}

function resolvePostPopoverTabTarget(trigger: HTMLElement, layer: HTMLElement): HTMLElement | null {
  const enclosingDialog = trigger.closest<HTMLElement>('[aria-modal="true"]');
  if (enclosingDialog) {
    const dialogFocusables = getFocusableElements(enclosingDialog);
    const idx = dialogFocusables.indexOf(trigger);
    return dialogFocusables.length > 0
      ? (dialogFocusables[(idx + 1) % dialogFocusables.length] ?? enclosingDialog)
      : enclosingDialog;
  }
  const pageFocusables = getFocusableElements(document.body).filter((el) => !layer.contains(el));
  const idx = pageFocusables.indexOf(trigger);
  return idx >= 0 ? (pageFocusables[idx + 1] ?? null) : null;
}

interface PortalledTabContext {
  trigger: HTMLButtonElement | null;
  container: HTMLDivElement | null;
  layer: HTMLDivElement | null;
  setIsOpen: (open: boolean) => void;
}

function isPortalledPopover(
  container: HTMLDivElement | null,
  layer: HTMLDivElement | null,
): layer is HTMLDivElement {
  if (!layer || container?.contains(layer)) return false;
  return layer.querySelector('[aria-modal="true"]') === null;
}

function handleTriggerTab(
  event: KeyboardEvent,
  focusables: HTMLElement[],
  setIsOpen: (open: boolean) => void,
): void {
  if (event.shiftKey) {
    setIsOpen(false);
    return;
  }
  const first = focusables[0];
  if (!first) return;
  event.preventDefault();
  event.stopPropagation();
  first.focus();
}

function handleLayerBackwardTab(
  event: KeyboardEvent,
  focusables: HTMLElement[],
  ctx: PortalledTabContext,
): void {
  const active = document.activeElement;
  const isAtStart = active === focusables[0] || active === ctx.layer;
  if (focusables.length > 0 && !isAtStart) return;
  event.preventDefault();
  event.stopPropagation();
  ctx.trigger?.focus();
}

function handleLayerForwardTab(
  event: KeyboardEvent,
  focusables: HTMLElement[],
  ctx: PortalledTabContext,
): void {
  const last = focusables[focusables.length - 1];
  if (last && document.activeElement !== last) return;
  ctx.setIsOpen(false);
  const next =
    ctx.trigger && ctx.layer ? resolvePostPopoverTabTarget(ctx.trigger, ctx.layer) : null;
  if (!next) return;
  event.preventDefault();
  event.stopPropagation();
  next.focus();
}

function handleLayerBoundaryTab(
  event: KeyboardEvent,
  focusables: HTMLElement[],
  ctx: PortalledTabContext,
): void {
  if (event.shiftKey) handleLayerBackwardTab(event, focusables, ctx);
  else handleLayerForwardTab(event, focusables, ctx);
}

function handlePortalledTabKey(event: KeyboardEvent, ctx: PortalledTabContext): void {
  if (!isPortalledPopover(ctx.container, ctx.layer)) return;
  const focusables = getFocusableElements(ctx.layer);
  const active = document.activeElement;
  if (active === ctx.trigger) {
    handleTriggerTab(event, focusables, ctx.setIsOpen);
    return;
  }
  if (active && ctx.layer.contains(active)) {
    handleLayerBoundaryTab(event, focusables, ctx);
  }
}

/**
 * Open state and dismissal shared by every selection popup (#1397): outside clicks close it,
 * including clicks that land in a panel portalled out of the trigger's container; Escape closes it
 * in the capture phase and hands focus back to the trigger; Tab stays within portalled popovers
 * and enclosing modal/drawer focus traps; and the trigger remembers how it was opened so a touch
 * open never moves focus into a text field.
 */
export function useSelectionPopup() {
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // QNBS-v3 (#1397): sheets and portalled popovers render outside containerRef; they mark this layer.
  const layerRef = useRef<HTMLDivElement>(null);
  const lastPointerTypeRef = useRef<string | null>(null);
  const focusSearchOnOpenRef = useRef(false);
  const openedByKeyboardRef = useRef(false);

  useLayoutEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    const isInside = (node: Node | null) =>
      node !== null && [containerRef.current, layerRef.current].some((el) => el?.contains(node));
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (!isInside(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpenRef.current) return;
      if (event.key === 'Escape') {
        // QNBS-v3 (#1414): capture-phase Escape stops earlier document/window modal listeners on the same target.
        event.stopPropagation();
        event.stopImmediatePropagation();
        // QNBS-v3: focus inside the panel would be lost when it unmounts; hand it back to the trigger.
        if (isInside(document.activeElement)) triggerRef.current?.focus();
        setIsOpen(false);
        return;
      }
      if (event.key === 'Tab') {
        handlePortalledTabKey(event, {
          trigger: triggerRef.current,
          container: containerRef.current,
          layer: layerRef.current,
          setIsOpen,
        });
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  const closeAndRestoreFocus = useCallback(() => {
    setIsOpen(false);
    triggerRef.current?.focus();
  }, []);

  const triggerHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      lastPointerTypeRef.current = event.pointerType;
    },
    onKeyDown: () => {
      lastPointerTypeRef.current = null;
    },
    onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
      openedByKeyboardRef.current = event.detail === 0;
      focusSearchOnOpenRef.current = shouldFocusSearchOnOpen(
        event.detail,
        lastPointerTypeRef.current,
      );
      lastPointerTypeRef.current = null;
      setIsOpen((open) => !open);
    },
  };

  return {
    isOpen,
    setIsOpen,
    closeAndRestoreFocus,
    containerRef,
    triggerRef,
    layerRef,
    focusSearchOnOpenRef,
    openedByKeyboardRef,
    triggerHandlers,
  };
}

type FocusZone = 'search' | 'control' | 'outside';
type ElementRef<T extends HTMLElement = HTMLElement> = { current: T | null };

/**
 * Focuses the search field after an open that expects typing (shouldFocusSearchOnOpen), and keeps
 * focus meaningful when the open list switches presentation (sheet and popover, e.g. a phone
 * rotated past the breakpoint) and the focused surface unmounts: a focused search field moves to
 * its replacement; other focus inside the control (the sheet itself after a touch open, an option)
 * returns to the trigger, the control's focus home, when the popover takes over, and the sheet
 * focuses itself when it takes over. Search is never focused unless it was, so a touch open never
 * gains the keyboard.
 */
export interface SearchFocusOptions {
  isOpen: boolean;
  /** Whether a search field is rendered. Focus restoration across a switch runs either way. */
  enabled: boolean;
  /** Which surface shows the list; a change while open is a presentation switch. */
  presentation: 'sheet' | 'popover';
  focusSearchOnOpenRef: { current: boolean };
  inputRef: ElementRef<HTMLInputElement>;
  triggerRef: ElementRef;
  /** The control's own container and its portalled layer: focus there belongs to the control. */
  containerRef: ElementRef;
  layerRef: ElementRef;
}

function focusZoneOf(target: EventTarget | null, options: SearchFocusOptions): FocusZone {
  if (target === options.inputRef.current) return 'search';
  const node = target instanceof Node ? target : null;
  const owners = [options.containerRef.current, options.layerRef.current];
  return node && owners.some((owner) => owner?.contains(node)) ? 'control' : 'outside';
}

function restoreFocusAfterSwitch(zone: FocusZone, options: SearchFocusOptions) {
  if (zone === 'search') options.inputRef.current?.focus();
  else if (zone === 'control' && options.presentation === 'popover')
    options.triggerRef.current?.focus();
}

/**
 * Tracks which zone holds focus: focusin, a blur to a non-focusable area (focusout only), and the
 * focus loss when the list closes (its panel unmounts without any focus event).
 */
function useFocusZone(optionsRef: { current: SearchFocusOptions }, isOpen: boolean) {
  const focusZoneRef = useRef<FocusZone>('outside');
  const resync = useCallback(() => {
    focusZoneRef.current = focusZoneOf(document.activeElement, optionsRef.current);
  }, [optionsRef]);

  useEffect(() => {
    const track = (event: FocusEvent) => {
      focusZoneRef.current = focusZoneOf(event.target, optionsRef.current);
    };
    // Some browsers also blur a field as it is removed; deferring past the commit lets a switch
    // record its zone first, and a target that is gone by then was unmounted, not left by the user.
    const trackBlur = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (event.relatedTarget === null) queueMicrotask(() => target?.isConnected && resync());
    };
    document.addEventListener('focusin', track);
    document.addEventListener('focusout', trackBlur);
    return () => {
      document.removeEventListener('focusin', track);
      document.removeEventListener('focusout', trackBlur);
    };
  }, [optionsRef, resync]);

  useEffect(() => {
    if (!isOpen) resync();
  }, [isOpen, resync]);

  return focusZoneRef;
}

export function useSearchFocus(options: SearchFocusOptions) {
  const { isOpen, enabled, presentation, focusSearchOnOpenRef, inputRef } = options;
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });
  const focusZoneRef = useFocusZone(optionsRef, isOpen);
  const zoneAtSwitchRef = useRef<FocusZone>('outside');
  const layoutPresentationRef = useRef(presentation);
  const effectPresentationRef = useRef(presentation);

  // Layout phase: the unmounted surface fired no focus event, and a newly mounted sheet has not
  // focused itself yet, so this still records where focus was before the switch.
  useLayoutEffect(() => {
    if (layoutPresentationRef.current === presentation) return;
    layoutPresentationRef.current = presentation;
    zoneAtSwitchRef.current = focusZoneRef.current;
  }, [presentation, focusZoneRef]);

  useEffect(() => {
    const switched = effectPresentationRef.current !== presentation;
    effectPresentationRef.current = presentation;
    if (!isOpen) return;
    // QNBS-v3 (#1397): a control without search still loses its focused surface on a switch.
    if (switched) restoreFocusAfterSwitch(zoneAtSwitchRef.current, optionsRef.current);
    else if (enabled && focusSearchOnOpenRef.current) inputRef.current?.focus();
  }, [isOpen, enabled, presentation, focusSearchOnOpenRef, inputRef]);
}
