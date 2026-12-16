// QNBS-v3: a view mounts (often lazily) after navigation; wait a bounded number of frames for the target, then show and focus it.
const MAX_WAIT_FRAMES = 180;

/** Scroll the element with `id` into view and focus it once it is in the DOM; gives up silently after about 3 s. */
export function revealWhenMounted(id: string, maxFrames = MAX_WAIT_FRAMES): void {
  let frames = 0;
  const attempt = () => {
    const element = document.getElementById(id);
    if (element) {
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      element.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      element.focus({ preventScroll: true });
      return;
    }
    frames += 1;
    if (frames < maxFrames) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}
