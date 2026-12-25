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
    const length = node.textContent?.length ?? 0;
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

/** Below the word, or above it where the frame ends; never past the sides of the frame. */
export function placeBeside(hint: HTMLElement, box: DOMRect): void {
  const frame = hint.offsetParent?.getBoundingClientRect();
  if (!frame) return;
  const below = box.bottom - frame.top + GAP;
  const above = box.top - frame.top - hint.offsetHeight - GAP;
  const rightmost = frame.width - hint.offsetWidth - MARGIN;
  hint.style.visibility = isInSight(box, frame) ? 'visible' : 'hidden';
  hint.style.top = `${below + hint.offsetHeight <= frame.height ? below : above}px`;
  hint.style.left = `${Math.max(MARGIN, Math.min(box.left - frame.left, rightmost))}px`;
}
