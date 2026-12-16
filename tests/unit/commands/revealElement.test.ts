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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
  scrollIntoView.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('revealWhenMounted', () => {
  it('waits for the element, then scrolls it into view and focuses it', () => {
    revealWhenMounted('card', 10);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();
    const el = mountTarget('card');
    vi.advanceTimersToNextFrame();
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'center', behavior: 'smooth' });
    expect(document.activeElement).toBe(el);
  });

  it('scrolls without animation when the user prefers reduced motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    mountTarget('card');
    revealWhenMounted('card', 10);
    vi.advanceTimersToNextFrame();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
  });

  it('gives up after the frame budget when the element never mounts', () => {
    revealWhenMounted('card', 3);
    for (let i = 0; i < 3; i++) vi.advanceTimersToNextFrame();
    mountTarget('card');
    for (let i = 0; i < 5; i++) vi.advanceTimersToNextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
