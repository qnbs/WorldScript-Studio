import { prefersReducedMotion } from '../reducedMotion';

// QNBS-v3: a view mounts (often lazily) after navigation; wait a bounded number of frames for the target, then show and focus it.
const MAX_WAIT_FRAMES = 180;
function reveal(element: HTMLElement): void {
  // 'instant', not 'auto': the scroll container is `scroll-smooth`, which 'auto' would follow.
  element.scrollIntoView({
    block: 'center',
    behavior: prefersReducedMotion() ? 'instant' : 'smooth',
  });
  element.focus({ preventScroll: true });
}

/**
 * Scroll the element with `id` into view and focus it once it is in the DOM; gives up silently after about 3 s.
 * The reveal runs one frame after the element appears, so it lands after the app's own focus move to <main>,
 * which the navigation schedules for the frame in which the new view is mounted.
 */
export function revealWhenMounted(id: string, maxFrames = MAX_WAIT_FRAMES): void {
  let frames = 0;
  const attempt = () => {
    const element = document.getElementById(id);
    if (element) {
      requestAnimationFrame(() => reveal(element));
      return;
    }
    frames += 1;
    if (frames < maxFrames) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}
