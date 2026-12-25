import { act, fireEvent, render, screen } from '@testing-library/react';
import { type FC, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackToWritingPlace } from '../../../components/manuscript/BackToWritingPlace';
import {
  forgetLoadedWritingPlaces,
  getWritingPlace,
  noteWritingPlace,
} from '../../../services/writingPlace';

const lines = (name: string) => Array.from({ length: 100 }, (_, i) => `${name} ${i}`).join('\n');
const sections = [
  { id: 's1', content: lines('Ebbe') },
  { id: 's2', content: lines('Flut') },
  { id: 's3', content: lines('Watt') },
];
const view = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => view.current,
}));

/** A field that shows ten lines of 20 pixels, and the text layer behind it. */
const Editor: FC<{ start: string; isLate?: boolean; hasNoLayer?: boolean }> = ({
  start,
  isLate,
  hasNoLayer,
}) => {
  const [active, setActive] = useState(start);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const section = sections.find(({ id }) => id === active) ?? { id: '', content: '' };
  view.current = {
    t: (key: string) => key,
    project: { id: 'p1', manuscript: sections },
    activeSection: section,
    setActiveSectionId: setActive,
    editorRef,
  };
  const size = (el: HTMLElement | null, height: number, top = 0) => {
    if (!el) return;
    Object.defineProperty(el, 'clientHeight', { value: height, configurable: true });
    Object.defineProperty(el, 'offsetHeight', { value: height, configurable: true });
    Object.defineProperty(el, 'offsetTop', { value: top, configurable: true });
  };
  return (
    <>
      <textarea
        ref={(el) => {
          editorRef.current = el;
          size(el, 200);
        }}
        value={section.content}
        readOnly
      />
      <div ref={hasNoLayer ? null : mirrorRef}>
        {section.content.split('\n').map((line, i) => (
          <p key={line} ref={(el) => size(el, 20, i * 20)}>
            {line}
          </p>
        ))}
      </div>
      <BackToWritingPlace
        shownContent={isLate ? 'the text before' : section.content}
        mirrorRef={mirrorRef}
      />
    </>
  );
};

const pause = (ms = 300) => act(() => vi.advanceTimersByTime(ms));
const button = () => screen.queryByTestId('back-to-writing-place');
const field = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const offsetOf = (section: number, line: string) => sections[section]?.content.indexOf(line) ?? -1;

describe('BackToWritingPlace', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    forgetLoadedWritingPlaces();
  });
  afterEach(() => vi.useRealTimers());

  it('is not there before anything was written', () => {
    render(<Editor start="s1" />);
    pause();
    expect(button()).toBeNull();
  });

  it('appears once the place is scrolled out of sight, and leads back to it', () => {
    noteWritingPlace('p1', { sectionId: 's1', offset: offsetOf(0, 'Ebbe 5\n') });
    render(<Editor start="s1" />);
    pause();
    expect(button()).toBeNull();

    field().scrollTop = 1200;
    fireEvent.scroll(field());
    pause();
    fireEvent.click(button() as HTMLElement);

    expect(field().selectionStart).toBe(offsetOf(0, 'Ebbe 5\n'));
    expect(document.activeElement).toBe(field());
    expect(field().scrollTop).toBeLessThanOrEqual(100);
    expect(button()).toBeNull();
  });

  it('leads back to another chapter', () => {
    const offset = offsetOf(1, 'Flut 80');
    noteWritingPlace('p1', { sectionId: 's2', offset });
    render(<Editor start="s1" />);
    pause();
    fireEvent.click(button() as HTMLElement);
    pause();
    expect(field().value).toBe(sections[1]?.content);
    expect(field().selectionStart).toBe(offset);
    expect(field().scrollTop).toBeGreaterThan(1400);
    expect(button()).toBeNull();
  });

  it('forgets the way when another chapter is opened before the text is there', () => {
    noteWritingPlace('p1', { sectionId: 's2', offset: offsetOf(1, 'Flut 80') });
    const { rerender } = render(<Editor start="s1" isLate />);
    pause();
    fireEvent.click(button() as HTMLElement);
    const open = (id: string) =>
      act(() => (view.current['setActiveSectionId'] as (id: string) => void)(id));
    open('s3');
    rerender(<Editor start="s1" />);
    open('s2');
    field().setSelectionRange(0, 0);
    pause();
    expect(field().value).toBe(sections[1]?.content);
    expect(field().selectionStart).toBe(0);
  });

  it('puts the cursor back even while there is no text layer to measure', () => {
    const offset = offsetOf(1, 'Flut 80');
    noteWritingPlace('p1', { sectionId: 's2', offset });
    render(<Editor start="s1" hasNoLayer />);
    pause();
    fireEvent.click(button() as HTMLElement);
    pause();
    expect(field().selectionStart).toBe(offset);
    expect(button()).toBeNull();
  });

  it('goes nowhere when the chapter was deleted in the meantime', () => {
    noteWritingPlace('p1', { sectionId: 's2', offset: 4 });
    render(<Editor start="s1" />);
    pause();
    noteWritingPlace('p1', { sectionId: 'deleted', offset: 4 });
    fireEvent.click(button() as HTMLElement);
    pause();
    expect(field().value).toBe(sections[0]?.content);
  });

  it('stays away when the chapter no longer exists', () => {
    noteWritingPlace('p1', { sectionId: 'deleted', offset: 4 });
    render(<Editor start="s1" />);
    pause();
    expect(button()).toBeNull();
  });

  it('remembers the place on every input', () => {
    render(<Editor start="s2" />);
    field().setSelectionRange(42, 42);
    fireEvent.input(field());
    expect(getWritingPlace('p1')).toEqual({ sectionId: 's2', offset: 42 });
  });

  it('goes to the end when the text has become shorter', () => {
    noteWritingPlace('p1', { sectionId: 's2', offset: 1_000_000 });
    render(<Editor start="s1" />);
    pause();
    fireEvent.click(button() as HTMLElement);
    pause();
    expect(field().selectionStart).toBe(sections[1]?.content.length);
  });
});

const KEY = 'worldscript-writing-places';

describe('the last writing place', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    forgetLoadedWritingPlaces();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('is still known after a new start, for each project', () => {
    noteWritingPlace('a', { sectionId: 's1', offset: 12 });
    noteWritingPlace('b', { sectionId: 's9', offset: 3 });
    vi.advanceTimersByTime(500);
    forgetLoadedWritingPlaces();
    expect(getWritingPlace('a')).toEqual({ sectionId: 's1', offset: 12 });
    expect(getWritingPlace('b')).toEqual({ sectionId: 's9', offset: 3 });
    expect(getWritingPlace('c')).toBeNull();
  });

  it('stores once after a pause, not on every key', () => {
    const write = vi.spyOn(localStorage, 'setItem');
    for (let offset = 0; offset < 50; offset++) noteWritingPlace('a', { sectionId: 's1', offset });
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it.each([
    'no json',
    '{}',
    '[["a",{"sectionId":1,"offset":2}]]',
    '[["a",{"sectionId":"s","offset":-1}]]',
    '[["a",null]]',
  ])('ignores damaged storage: %s', (stored) => {
    localStorage.setItem(KEY, stored);
    expect(getWritingPlace('a')).toBeNull();
  });

  it('works without storage until the window closes', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    noteWritingPlace('a', { sectionId: 's1', offset: 1 });
    vi.advanceTimersByTime(500);
    expect(getWritingPlace('a')).toEqual({ sectionId: 's1', offset: 1 });
  });

  it('keeps the 50 projects used last', () => {
    for (let i = 0; i < 60; i++) noteWritingPlace(`p${i}`, { sectionId: 's', offset: i });
    noteWritingPlace('p0', { sectionId: 's', offset: 99 });
    vi.advanceTimersByTime(500);
    forgetLoadedWritingPlaces();
    expect(getWritingPlace('p0')?.offset).toBe(99);
    expect(getWritingPlace('p1')).toBeNull();
    expect(getWritingPlace('p59')?.offset).toBe(59);
  });
});
