import { type PointerEvent as ReactPointerEvent, useRef } from 'react';

type CanvasPointer = ReactPointerEvent<HTMLCanvasElement>;

/**
 * Turns a 3D view: reports the way of the pointer that came first. A second finger belongs to the
 * browser's own zoom, or is the edge of a hand, and neither moves nor ends anything.
 */
export function usePointerDrag(
  onStart: () => void,
  onMove: (event: CanvasPointer, x: number, y: number) => void,
) {
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerEnd = ({ pointerId }: CanvasPointer) => {
    if (dragRef.current?.id === pointerId) dragRef.current = null;
  };
  return {
    onPointerDown: (event: CanvasPointer) => {
      if (dragRef.current) return;
      onStart();
      dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove: (event: CanvasPointer) => {
      const last = dragRef.current;
      if (last?.id !== event.pointerId) return;
      dragRef.current = { id: last.id, x: event.clientX, y: event.clientY };
      onMove(event, event.clientX - last.x, event.clientY - last.y);
    },
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  };
}
