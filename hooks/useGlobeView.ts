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

/**
 * The view of the globe: it starts at the selected place or at `home`, follows the selection, and
 * turns by pointer. A finger turns it sideways only, so moving up and down still scrolls the page.
 */
export function useGlobeView(home: GeoPoint, selected: GeoPoint | null) {
  const { view, viewRef, show, stop, turnTo } = useTurningView({
    center: selected ?? home,
    zoom: 1,
  });
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  // By value: the project may hand over a new object for the same point.
  const lat = (selected ?? home).lat;
  const lng = (selected ?? home).lng;
  const shownRef = useRef({ lat, lng });
  useEffect(() => {
    if (shownRef.current.lat === lat && shownRef.current.lng === lng) return;
    shownRef.current = { lat, lng };
    turnTo({ center: { lat, lng }, zoom: viewRef.current.zoom });
  }, [lat, lng, turnTo, viewRef]);

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    stop();
    dragRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const last = dragRef.current;
    if (!last) return;
    dragRef.current = { x: event.clientX, y: event.clientY };
    const radius =
      (Math.max(1, event.currentTarget.clientWidth) / 2) * GLOBE_RADIUS * viewRef.current.zoom;
    const degPerPx = RAD_TO_DEG / radius;
    const down = event.pointerType === 'touch' ? 0 : event.clientY - last.y;
    show(turnGlobe(viewRef.current, (last.x - event.clientX) * degPerPx, down * degPerPx));
  };
  const onPointerEnd = () => {
    dragRef.current = null;
  };

  return {
    view,
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
    turnBy: (eastDeg: number, northDeg: number) =>
      turnTo(turnGlobe(viewRef.current, eastDeg, northDeg)),
    zoomBy: (factor: number) => turnTo(zoomGlobe(viewRef.current, factor)),
    centerOn: (center: GeoPoint, zoom: number) => turnTo({ center, zoom }),
  };
}
