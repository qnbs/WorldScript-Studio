import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { GeoPoint } from '../features/worldAtlas/atlasRouteModel';
import {
  GLOBE_RADIUS,
  type GlobeView,
  turnGlobe,
  viewBetween,
  zoomGlobe,
} from '../features/worldAtlas/globeGeometry';
import { prefersReducedMotion } from '../services/reducedMotion';

const TURN_MS = 450;
const RAD_TO_DEG = 180 / Math.PI;

/** Turns to `target` in a short movement, or at once when the writer asks for less motion. */
function useTurningView(start: GlobeView) {
  const [view, setView] = useState(start);
  const viewRef = useRef(start);
  const frameRef = useRef(0);

  const stop = useCallback(() => cancelAnimationFrame(frameRef.current), []);
  const show = useCallback((next: GlobeView) => {
    viewRef.current = next;
    setView(next);
  }, []);
  useEffect(() => stop, [stop]);

  const turnTo = useCallback(
    (target: GlobeView) => {
      stop();
      if (prefersReducedMotion()) {
        show(target);
        return;
      }
      const from = viewRef.current;
      let startedAt: number | null = null;
      const step = (now: number) => {
        startedAt ??= now;
        const progress = Math.min(1, (now - startedAt) / TURN_MS);
        show(viewBetween(from, target, 1 - (1 - progress) ** 3));
        if (progress < 1) frameRef.current = requestAnimationFrame(step);
      };
      frameRef.current = requestAnimationFrame(step);
    },
    [show, stop],
  );

  return { view, viewRef, show, stop, turnTo };
}

type CanvasPointer = ReactPointerEvent<HTMLCanvasElement>;

/** Reports the way of the pointer that came first. A second finger belongs to the browser's own zoom. */
function useDrag(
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

/**
 * The view of the globe: it starts at the selected place or at `home`, follows the selection, and
 * turns by pointer. A finger turns it sideways only, so moving up and down still scrolls the page.
 */
export function useGlobeView(home: GeoPoint, selected: GeoPoint | null, key: string | null) {
  const { view, viewRef, show, stop, turnTo } = useTurningView({
    center: selected ?? home,
    zoom: 1,
  });

  // By value: the project may hand over a new object for the same point. Another place there counts.
  const { lat, lng } = selected ?? home;
  const target = `${key} ${lat} ${lng}`;
  const shownRef = useRef(target);
  useEffect(() => {
    if (shownRef.current === target) return;
    shownRef.current = target;
    turnTo({ center: { lat, lng }, zoom: viewRef.current.zoom });
  }, [lat, lng, target, turnTo, viewRef]);

  const dragHandlers = useDrag(stop, (event, x, y) => {
    const radius =
      (Math.max(1, event.currentTarget.clientWidth) / 2) * GLOBE_RADIUS * viewRef.current.zoom;
    const degPerPx = RAD_TO_DEG / radius;
    const down = event.pointerType === 'touch' ? 0 : y;
    show(turnGlobe(viewRef.current, -x * degPerPx, down * degPerPx));
  });

  return {
    view,
    dragHandlers,
    turnBy: (eastDeg: number, northDeg: number) =>
      turnTo(turnGlobe(viewRef.current, eastDeg, northDeg)),
    zoomBy: (factor: number) => turnTo(zoomGlobe(viewRef.current, factor)),
    centerOn: (center: GeoPoint, zoom: number) => turnTo({ center, zoom }),
  };
}
