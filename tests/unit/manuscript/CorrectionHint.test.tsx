import { act, fireEvent, render, screen } from '@testing-library/react';
import { type FC, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CorrectionHint } from '../../../components/manuscript/CorrectionHint';
import type { LanguageToolMatch } from '../../../services/languageToolService';

const view = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => view.current,
}));

const onApplyMatch = vi.fn();
const NONE: LanguageToolMatch[] = [];
const TYPOS = { teh: 'the' };

const Editor: FC<{ matches?: LanguageToolMatch[] }> = ({ matches }) => {
  const [content, setContent] = useState('one teh two teh');
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  view.current = {
    t: (key: string) => key,
    editorRef,
  };
  return (
    <>
      <textarea ref={editorRef} value={content} onChange={(e) => setContent(e.target.value)} />
      <input aria-label="elsewhere" />
      <div ref={mirrorRef}>
        <div>{content}</div>
      </div>
      <CorrectionHint
        typos={TYPOS}
        matches={matches ?? NONE}
        languageToolActive={Boolean(matches)}
        mirrorRef={mirrorRef}
        text={content}
        onChangeText={setContent}
        onApplyMatch={onApplyMatch}
      />
    </>
  );
};

const field = () => screen.getByRole('textbox', { name: '' }) as HTMLTextAreaElement;
const hint = () => screen.queryByTestId('correction-hint');
const pause = (ms = 500) => act(() => vi.advanceTimersByTime(ms));
function putCursor(start: number, end = start) {
  field().focus();
  field().setSelectionRange(start, end);
  fireEvent(document, new Event('selectionchange'));
}

describe('CorrectionHint (#1491)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    onApplyMatch.mockClear();
    Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 10, 20);
  });
  afterEach(() => vi.useRealTimers());

  it('waits until the cursor rests in a marked word', () => {
    render(<Editor />);
    putCursor(5);
    pause(300);
    expect(hint()).toBeNull();
    pause(200);
    expect(hint()).toHaveTextContent('the');
    expect(screen.getByRole('status')).toHaveTextContent('manuscript.spellcheck.shortcut');
    putCursor(9);
    pause();
    expect(hint()).toBeNull();
  });

  it('corrects the word at the cursor, not the first one like it, and goes on from there', () => {
    render(<Editor />);
    putCursor(14);
    pause();
    fireEvent.click(screen.getByRole('button', { name: 'the' }));
    pause();
    expect(field()).toHaveValue('one teh two the');
    expect(field()).toHaveFocus();
    expect(field().selectionStart).toBe(15);
    expect(hint()).toBeNull();
  });

  it('is reached with Alt+Enter and left with Escape', () => {
    render(<Editor />);
    putCursor(5);
    pause();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(field()).toHaveFocus();
    fireEvent.keyDown(field(), { key: 'Enter', altKey: true });
    expect(screen.getByRole('button', { name: 'the' })).toHaveFocus();
    pause();
    expect(hint()).not.toBeNull();
    fireEvent.keyDown(screen.getByRole('button', { name: 'the' }), { key: 'Escape' });
    expect(hint()).toBeNull();
    pause();
    expect(field()).toHaveFocus();
    expect(field().selectionStart).toBe(7);
    expect(field()).toHaveValue('one teh two teh');
  });

  it('stays closed after Escape until the cursor has left the word', () => {
    render(<Editor />);
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    putCursor(5);
    pause();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(hint()).toBeNull();
    expect(behind).not.toHaveBeenCalled();
    // Back in the field the cursor rests in the same word.
    putCursor(7);
    pause();
    expect(hint()).toBeNull();
    // Without a hint, Escape does what it always does.
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(behind).toHaveBeenCalledOnce();
    window.removeEventListener('keydown', behind);
    putCursor(9);
    pause();
    putCursor(5);
    pause();
    expect(hint()).not.toBeNull();
  });

  it('stays closed after Escape inside the suggestions', () => {
    render(<Editor />);
    putCursor(5);
    pause();
    fireEvent.keyDown(field(), { key: 'Enter', altKey: true });
    fireEvent.keyDown(screen.getByRole('button', { name: 'the' }), { key: 'Escape' });
    pause(50);
    fireEvent(document, new Event('selectionchange'));
    pause();
    expect(field()).toHaveFocus();
    expect(hint()).toBeNull();
  });

  it('stays away while text is selected or the focus is elsewhere', () => {
    render(<Editor />);
    putCursor(4, 7);
    pause();
    expect(hint()).toBeNull();
    putCursor(5);
    pause();
    act(() => screen.getByLabelText('elsewhere').focus());
    pause();
    expect(hint()).toBeNull();
  });

  it('says so when LanguageTool has no suggestion, and Alt+Enter leads nowhere', () => {
    const match = { offset: 0, length: 3, matchedText: 'one', message: 'Odd', replacements: [] };
    render(<Editor matches={[match as unknown as LanguageToolMatch]} />);
    putCursor(1);
    pause();
    expect(hint()).toHaveTextContent('writer.grammar.noSuggestions');
    fireEvent.keyDown(field(), { key: 'Enter', altKey: true });
    expect(field()).toHaveFocus();
  });

  it('hands a finding of LanguageTool over with the chosen replacement', () => {
    const match = {
      offset: 0,
      length: 3,
      matchedText: 'one',
      message: 'Number',
      replacements: ['two', 'three'],
    } as unknown as LanguageToolMatch;
    render(<Editor matches={[match]} />);
    putCursor(1);
    pause();
    expect(hint()).toHaveAccessibleName('Number');
    const first = screen.getByRole('button', { name: 'two' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'three' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'three' }));
    expect(onApplyMatch).toHaveBeenCalledWith(match, 'three');
  });
});
