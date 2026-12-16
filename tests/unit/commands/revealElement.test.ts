// QNBS-v3: a command reveals a card that mounts some frames after navigation, and gives up when it never appears.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revealWhenMounted } from '../../../services/commands/revealElement';

const scrollIntoView = vi.fn();

function mountTarget(id: string): HTMLElement {
  const el = document.createElement('h2');
  el.id = id;
  el.tabIndex = -1;
  el.scrollIntoView = scrollIntoView;
  document.body.appendChild(el);
  return el;
}

function frames(count: number): void {
  for (let i = 0; i < count; i++) vi.advanceTimersToNextFrame();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
  scrollIntoView.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.body.className = '';
});

describe('revealWhenMounted', () => {
  it('waits for the element, then scrolls it into view and focuses it one frame later', () => {
    revealWhenMounted('card', 10);
    frames(2);
    expect(scrollIntoView).not.toHaveBeenCalled();
    const el = mountTarget('card');
    frames(1);
    expect(scrollIntoView).not.toHaveBeenCalled();
    frames(1);
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'smooth' });
    expect(document.activeElement).toBe(el);
  });

  // QNBS-v3: App.tsx focuses <main> in a frame scheduled when the new view commits; the reveal must land after it.
  it('keeps focus on the target when the navigation focuses <main> in the frame the view mounts', () => {
    const main = document.createElement('main');
    main.tabIndex = -1;
    document.body.appendChild(main);
    const el = mountTarget('card');
    revealWhenMounted('card', 10);
    requestAnimationFrame(() => main.focus());
    frames(2);
    expect(document.activeElement).toBe(el);
  });

  it.each([
    [
      'the OS setting',
      () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') })),
    ],
    ['the app setting', () => document.body.classList.add('worldscript-reduced-motion')],
  ])('scrolls instantly under %s for reduced motion', (_label, enable) => {
    enable();
    mountTarget('card');
    revealWhenMounted('card', 10);
    frames(2);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
  });

  it('gives up after the frame budget when the element never mounts', () => {
    revealWhenMounted('card', 3);
    frames(3);
    mountTarget('card');
    frames(5);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
