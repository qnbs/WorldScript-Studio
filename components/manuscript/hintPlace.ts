/** Where a letter of the chapter is on the screen. The visible layer has one block for each line. */
export function boxOfLetter(
  mirror: HTMLElement | null,
  text: string,
  offset: number,
): DOMRect | null {
  const before = text.slice(0, offset);
  const block = mirror?.children[before.split('\n').length - 1];
  if (!block) return null;
  let rest = offset - (before.lastIndexOf('\n') + 1);
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const { length } = (node as Text).data;
    if (rest < length) {
      const range = document.createRange();
      range.setStart(node, rest);
      range.setEnd(node, rest + 1);
      return range.getBoundingClientRect();
    }
    rest -= length;
  }
  return null;
}

const GAP = 4;
const MARGIN = 8;

const isInSight = (box: DOMRect, frame: DOMRect) =>
  box.bottom > frame.top && box.top < frame.bottom;

/** Below the word, or above it where the frame ends. With no room for either, as over a phone keyboard, it covers the word. */
function topBeside(box: DOMRect, frame: DOMRect, height: number): number {
  const lowest = frame.height - height;
  const below = box.bottom - frame.top + GAP;
  if (below <= lowest) return below;
  const above = box.top - frame.top - height - GAP;
  return above >= 0 ? above : Math.max(0, lowest);
}

/** Beside the word and never past the edges of the frame. */
export function placeBeside(hint: HTMLElement, box: DOMRect): void {
  const frame = hint.offsetParent?.getBoundingClientRect();
  if (!frame) return;
  const rightmost = frame.width - hint.offsetWidth - MARGIN;
  hint.style.visibility = isInSight(box, frame) ? 'visible' : 'hidden';
  hint.style.top = `${topBeside(box, frame, hint.offsetHeight)}px`;
  hint.style.left = `${Math.max(MARGIN, Math.min(box.left - frame.left, rightmost))}px`;
}
