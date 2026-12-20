import { type RefObject, useEffect } from 'react';

interface SwipeGestureOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  onSwipeUp?: () => void;
  onSwipeDown?: () => void;
  /** Minimum px distance before a swipe is recognised (default 50). */
  threshold?: number;
  /** Maximum ms the gesture may take (default 300). */
  velocityWindow?: number;
}

const INTERACTIVE_SWIPE_GUARD =
  'textarea, input, select, [contenteditable="true"], [role="textbox"], [role="slider"]';

function isSwipeBlockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest(INTERACTIVE_SWIPE_GUARD) !== null;
}

function hasActiveTextSelection(): boolean {
  return typeof window !== 'undefined' && Boolean(window.getSelection()?.toString());
}

interface SwipeHandlers {
  onSwipeLeft: (() => void) | undefined;
  onSwipeRight: (() => void) | undefined;
  onSwipeUp: (() => void) | undefined;
  onSwipeDown: (() => void) | undefined;
}

type SwipeDirection = 'left' | 'right' | 'up' | 'down';

function resolveSwipeDirection(dx: number, dy: number, threshold: number): SwipeDirection | null {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  if (absDx < threshold && absDy < threshold) return null;
  // QNBS-v3 (#1459): require 1.5x axis dominance so diagonal vertical scroll never flips mobile tabs.
  if (absDx >= absDy * 1.5) return dx < 0 ? 'left' : 'right';
  if (absDy >= absDx * 1.5) return dy < 0 ? 'up' : 'down';
  return null;
}

function dispatchSwipeDirection(
  dx: number,
  dy: number,
  threshold: number,
  handlers: SwipeHandlers,
): void {
  const direction = resolveSwipeDirection(dx, dy, threshold);
  if (!direction) return;
  const map: Record<SwipeDirection, (() => void) | undefined> = {
    left: handlers.onSwipeLeft,
    right: handlers.onSwipeRight,
    up: handlers.onSwipeUp,
    down: handlers.onSwipeDown,
  };
  map[direction]?.();
}

/**
 * Attach swipe-gesture detection to a DOM element via PointerEvent.
 * QNBS-v3: PointerEvent unifies touch, stylus, and mouse; no separate touch/mouse branches needed.
 */
export function useSwipeGesture(
  ref: RefObject<Element | null>,
  options: SwipeGestureOptions,
): void {
  const {
    onSwipeLeft,
    onSwipeRight,
    onSwipeUp,
    onSwipeDown,
    threshold = 50,
    velocityWindow = 300,
  } = options;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let activePointerId: number | null = null;

    function onPointerDown(e: PointerEvent) {
      // QNBS-v3 (#1459): never hijack drags starting inside text editors/inputs so touch selection and caret movement stay native.
      if (activePointerId !== null || isSwipeBlockedTarget(e.target)) return;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
    }

    function onPointerUp(e: PointerEvent) {
      if (e.pointerId !== activePointerId) return;
      activePointerId = null;

      if (hasActiveTextSelection() || performance.now() - startTime > velocityWindow) return;
      dispatchSwipeDirection(e.clientX - startX, e.clientY - startY, threshold, {
        onSwipeLeft,
        onSwipeRight,
        onSwipeUp,
        onSwipeDown,
      });
    }

    function onPointerCancel() {
      activePointerId = null;
    }

    el.addEventListener('pointerdown', onPointerDown as EventListener);
    el.addEventListener('pointerup', onPointerUp as EventListener);
    el.addEventListener('pointercancel', onPointerCancel);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown as EventListener);
      el.removeEventListener('pointerup', onPointerUp as EventListener);
      el.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [ref, onSwipeLeft, onSwipeRight, onSwipeUp, onSwipeDown, threshold, velocityWindow]);
}
