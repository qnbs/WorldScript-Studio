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
const SELECTION_ZOOM = 3;
/** Near a pole a small movement would otherwise spin the globe many times. */
const MIN_PARALLEL = 0.2;
const RAD_TO_DEG = 180 / Math.PI;

/** Turns to `target` in a short movement, or at once when the writer asks for less motion. */
function useTurningView(start: GlobeView) {
  const [view, setView] = useState(start);
  const viewRef = useRef(start);
  // Where a movement under way ends: the next step counts from there, not from a frame in between.
  const goalRef = useRef(start);
  const frameRef = useRef(0);

  const stop = useCallback(() => cancelAnimationFrame(frameRef.current), []);
  const show = useCallback((next: GlobeView) => {
    viewRef.current = next;
    setView(next);
  }, []);
  useEffect(() => stop, [stop]);

  const jumpTo = useCallback(
    (target: GlobeView) => {
      stop();
      goalRef.current = target;
      show(target);
    },
    [show, stop],
  );
  const turnTo = useCallback(
    (target: GlobeView) => {
      if (prefersReducedMotion()) {
        jumpTo(target);
        return;
      }
      stop();
      goalRef.current = target;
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
    [jumpTo, show, stop],
  );

  return { view, viewRef, goalRef, jumpTo, turnTo };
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
  const { view, viewRef, goalRef, jumpTo, turnTo } = useTurningView({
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
    turnTo({ center: { lat, lng }, zoom: goalRef.current.zoom });
  }, [lat, lng, target, turnTo, goalRef]);

  const dragHandlers = useDrag(
    () => jumpTo(viewRef.current),
    (event, x, y) => {
      const { center, zoom } = viewRef.current;
      const radius = (Math.max(1, event.currentTarget.clientWidth) / 2) * GLOBE_RADIUS * zoom;
      const degPerPx = RAD_TO_DEG / radius;
      const down = event.pointerType === 'touch' ? 0 : y;
      // A degree of longitude gets shorter towards the poles.
      const parallel = Math.max(MIN_PARALLEL, Math.cos(center.lat / RAD_TO_DEG));
      jumpTo(turnGlobe(viewRef.current, (-x * degPerPx) / parallel, down * degPerPx));
    },
  );

  return {
    view,
    dragHandlers,
    /** Degrees at zoom 1; closer up the step is smaller, so it looks the same. */
    turnBy: (eastDeg: number, northDeg: number) => {
      const { current: goal } = goalRef;
      turnTo(turnGlobe(goal, eastDeg / goal.zoom, northDeg / goal.zoom));
    },
    zoomBy: (factor: number) => turnTo(zoomGlobe(goalRef.current, factor)),
    showHome: () => turnTo({ center: home, zoom: 1 }),
    showSelected: () =>
      turnTo({ center: { lat, lng }, zoom: Math.max(SELECTION_ZOOM, goalRef.current.zoom) }),
  };
}
