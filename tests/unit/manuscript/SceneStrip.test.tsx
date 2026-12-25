import { act, fireEvent, render, screen } from '@testing-library/react';
import type { RefObject } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SceneStrip } from '../../../components/manuscript/SceneStrip';

const editorRef: RefObject<HTMLTextAreaElement | null> = { current: null };
vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({
    t: (key: string, values?: { number: string }) => (values ? `Scene ${values.number}` : key),
    editorRef,
  }),
}));

const TEXT = ['Anna went out.', '***', 'Ben stayed.', 'He waited.', '***', 'Night fell.'].join(
  '\n',
);
const LINE = 400;
const WINDOW = 500;

/** The text layer as the browser lays it out: every line of the chapter 400 pixels high. */
function layer(): HTMLDivElement {
  const mirror = document.createElement('div');
  TEXT.split('\n').forEach((_, at) => {
    const block = mirror.appendChild(document.createElement('p'));
    Object.defineProperty(block, 'offsetTop', { value: at * LINE });
    Object.defineProperty(block, 'offsetHeight', { value: LINE });
  });
  return mirror;
}

function show(mirror: HTMLDivElement | null = layer()): HTMLTextAreaElement {
  render(
    <>
      <textarea
        ref={(field) => {
          editorRef.current = field;
        }}
        defaultValue={TEXT}
      />
      <SceneStrip content={TEXT} mirrorRef={{ current: mirror }} />
    </>,
  );
  const field = editorRef.current as HTMLTextAreaElement;
  Object.defineProperty(field, 'clientHeight', { value: WINDOW });
  return field;
}

const marked = () => screen.getByRole('button', { current: 'location' }).getAttribute('aria-label');
const scrollTo = (field: HTMLTextAreaElement, top: number) =>
  act(() => {
    field.scrollTop = top;
    fireEvent.scroll(field);
    vi.runAllTimers();
  });

describe('SceneStrip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout'] });
    return () => vi.useRealTimers();
  });

  it('marks the scene in the window once the cursor is scrolled out of sight', () => {
    const field = show();
    expect(marked()).toBe('Scene 1: Anna went out.');
    scrollTo(field, 5 * LINE);
    expect(marked()).toBe('Scene 3: Night fell.');
    scrollTo(field, 2 * LINE);
    expect(marked()).toBe('Scene 2: Ben stayed.');
    scrollTo(field, 0);
    expect(marked()).toBe('Scene 1: Anna went out.');
  });

  it('keeps the scene with the cursor while a part of it can still be seen', () => {
    const field = show();
    scrollTo(field, 2 * LINE - 50);
    expect(marked()).toBe('Scene 1: Anna went out.');
  });

  it('goes to a scene and marks it', () => {
    const field = show();
    fireEvent.click(screen.getByRole('button', { name: 'Scene 2: Ben stayed.' }));
    expect(field.selectionStart).toBe(TEXT.indexOf('Ben'));
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
      vi.runAllTimers();
    });
    expect(marked()).toBe('Scene 2: Ben stayed.');
  });

  it('keeps the last scene marked while the cursor is in it, and knows no end below it', () => {
    const field = show();
    fireEvent.click(screen.getByRole('button', { name: 'Scene 3: Night fell.' }));
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
      vi.runAllTimers();
    });
    scrollTo(field, 5 * LINE - 100);
    expect(marked()).toBe('Scene 3: Night fell.');
  });

  it('follows the cursor alone while there is no text layer', () => {
    const field = show(null);
    scrollTo(field, 5 * LINE);
    expect(marked()).toBe('Scene 1: Anna went out.');
  });

  it('is not there for a chapter with one scene', () => {
    render(<SceneStrip content="One scene." mirrorRef={{ current: layer() }} />);
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
