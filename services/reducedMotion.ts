/** Body class the app sets for Settings → Accessibility → Reduced motion (hooks/useAppearanceBodyClasses.ts). */
const APP_REDUCED_MOTION_CLASS = 'worldscript-reduced-motion';

/** True when the writer or the system asks for less motion. */
export function prefersReducedMotion(): boolean {
  if (document.body.classList.contains(APP_REDUCED_MOTION_CLASS)) return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
