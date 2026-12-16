// QNBS-v3 (#1393 rule): remembers how the user last interacted, so a panel opened by a touch tap never summons the keyboard.
import { shouldFocusSearchOnOpen } from './useSelectionPopup';

let lastWasKeyboard = false;
let lastPointerType: string | null = null;

const onPointerDown = (event: PointerEvent) => {
  lastWasKeyboard = false;
  lastPointerType = event.pointerType;
};
const onKeyDown = () => {
  lastWasKeyboard = true;
};

/** Listen for the user's input modality on `target`; returns the uninstaller. Install once at app start. */
export function trackInputModality(target: Document = document): () => void {
  target.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
  target.addEventListener('keydown', onKeyDown, { capture: true });
  return () => {
    target.removeEventListener('pointerdown', onPointerDown, { capture: true });
    target.removeEventListener('keydown', onKeyDown, { capture: true });
    lastWasKeyboard = false;
    lastPointerType = null;
  };
}

/** Whether the last interaction expects typing: a key press or a mouse click, but not a touch or pen tap. */
export function lastInputExpectsTyping(): boolean {
  return shouldFocusSearchOnOpen(lastWasKeyboard ? 0 : 1, lastPointerType);
}
