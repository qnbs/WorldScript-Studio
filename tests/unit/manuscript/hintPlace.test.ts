import { afterEach, describe, expect, it } from 'vitest';
import { boxOfLetter, placeBeside } from '../../../components/manuscript/hintPlace';

/** A frame of 400 by 300 pixels at 100, 50 with a hint of 120 by 60 in it; over a phone keyboard it is lower. */
function hintInFrame(height = 300) {
  const frame = document.createElement('div');
  frame.getBoundingClientRect = () => new DOMRect(100, 50, 400, height);
  const hint = document.createElement('div');
  Object.defineProperties(hint, {
    offsetParent: { value: frame },
    offsetWidth: { value: 120 },
    offsetHeight: { value: 60 },
  });
  return hint;
}

describe('placeBeside', () => {
  it.each([
    {
      place: 'below the word',
      at: [150, 100],
      style: { top: '74px', left: '50px', visibility: 'visible' },
    },
    {
      place: 'above it at the lower edge',
      at: [150, 310],
      style: { top: '196px', left: '50px', visibility: 'visible' },
    },
    {
      place: 'inside the left edge',
      at: [101, 100],
      style: { top: '74px', left: '8px', visibility: 'visible' },
    },
    {
      place: 'inside the right edge',
      at: [490, 100],
      style: { top: '74px', left: '272px', visibility: 'visible' },
    },
    {
      place: 'hidden while the word is scrolled away',
      at: [150, 20],
      style: { top: '-6px', left: '50px', visibility: 'hidden' },
    },
  ])('stands $place', ({ at: [x, y], style }) => {
    const hint = hintInFrame();
    placeBeside(hint, new DOMRect(x, y, 10, 20));
    expect(hint.style).toMatchObject(style);
  });

  it.each([
    { height: 100, y: 90, top: '40px' },
    { height: 50, y: 60, top: '0px' },
  ])('stays inside a frame of $height pixels that has no room beside the word', (at) => {
    const hint = hintInFrame(at.height);
    placeBeside(hint, new DOMRect(150, at.y, 10, 20));
    expect(hint.style.top).toBe(at.top);
  });

  it('leaves a hint alone that is not on the page', () => {
    const hint = document.createElement('div');
    placeBeside(hint, new DOMRect(1, 1, 1, 1));
    expect(hint.style.top).toBe('');
  });
});

describe('boxOfLetter', () => {
  const original = Range.prototype.getBoundingClientRect;
  afterEach(() => {
    Range.prototype.getBoundingClientRect = original;
  });

  it('finds a letter in its line, also behind a highlighted name', () => {
    let found = '';
    Range.prototype.getBoundingClientRect = function (this: Range) {
      found = this.toString();
      return new DOMRect(1, 2, 3, 4);
    };
    const mirror = document.createElement('div');
    mirror.innerHTML = '<div>first line</div><div><mark>Anna</mark> goes</div>';
    expect(boxOfLetter(mirror, 'first line\nAnna goes', 16)?.width).toBe(3);
    expect(found).toBe('g');
  });

  it('finds nothing behind the text or without a visible layer', () => {
    const mirror = document.createElement('div');
    mirror.innerHTML = '<div>one</div>';
    expect(boxOfLetter(mirror, 'one', 3)).toBeNull();
    expect(boxOfLetter(mirror, 'one\ntwo', 5)).toBeNull();
    expect(boxOfLetter(null, 'one', 1)).toBeNull();
  });
});
