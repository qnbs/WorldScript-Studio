/**
 * Tests for components/manuscript/ManuscriptEditor.tsx
 * QNBS-v3: Mocks ManuscriptViewContext, useVoiceDictation, Redux store; tests empty state,
 *          title input, content textarea, spell-check popover, mention suggestions, word count.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// QNBS-v3: Retain the previous deferred value so pending-state coverage models React's stale render contract.
const reactDeferredMock = vi.hoisted(() => ({
  forceStaleValue: false,
  previousValue: undefined as unknown,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  const useDeferredValue = <T,>(value: T): T => {
    if (reactDeferredMock.forceStaleValue && reactDeferredMock.previousValue !== undefined) {
      return reactDeferredMock.previousValue as T;
    }
    reactDeferredMock.previousValue = value;
    return value;
  };
  return { ...actual, useDeferredValue };
});

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockHandleContentChange = vi.fn();
const mockHandleTitleChange = vi.fn();
const mockHandleMentionSelect = vi.fn();

// One field for all parts of the editor, as in the app.
const mockEditorRef: { current: HTMLTextAreaElement | null } = { current: null };
let mockActiveSection: {
  id: string;
  title: string;
  content: string;
  prompt?: string;
} | null = {
  id: 'sec-1',
  title: 'Chapter One',
  content: 'Hello world teh quick brown fox',
};
let mockMentions: { id: string; name: string; type: 'character' | 'world' }[] = [];
let mockMentionPosition: { top: number; left: number } | null = null;

vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({
    t: (k: string, opts?: Record<string, string>) => (opts ? `${k}:${JSON.stringify(opts)}` : k),
    project: { id: 'p1', manuscript: mockActiveSection ? [mockActiveSection] : [] },
    setActiveSectionId: vi.fn(),
    activeSection: mockActiveSection,
    handleContentChange: mockHandleContentChange,
    handleTitleChange: mockHandleTitleChange,
    mentions: mockMentions,
    handleMentionSelect: mockHandleMentionSelect,
    mentionPosition: mockMentionPosition,
    editorRef: mockEditorRef,
    activeSectionStats: { wordCount: 7, charCount: 31, readTime: 1 },
    characters: [{ id: 'c1', name: 'Alice' }],
    worlds: [{ id: 'w1', name: 'Westeros' }],
  }),
}));

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

vi.mock('../../../hooks/useVoiceDictation', () => ({
  useVoiceDictation: vi.fn(),
}));

// QNBS-v3: stub the LanguageTool hook (it pulls Redux selectors). Mutable so the default tests stay on
// the static TYPOS fallback (available:false) while the PR-C2 block drives the live LanguageTool path.
const ltMock = vi.hoisted(() => ({
  available: false,
  matches: [] as Array<Record<string, unknown>>,
  applySuggestion: vi.fn(),
}));

vi.mock('../../../hooks/useLanguageToolCheck', () => ({
  useLanguageToolCheck: () => ({
    available: ltMock.available,
    unsupportedLocale: false,
    status: 'idle',
    matches: ltMock.matches,
    check: vi.fn(),
    applySuggestion: ltMock.applySuggestion,
    ignore: vi.fn(),
    addToDictionary: vi.fn(),
    clear: vi.fn(),
  }),
}));

let mockNativeSpellCheck = false;

vi.mock('../../../app/hooks', () => ({
  useAppSelector: vi.fn(() => ({
    editorFont: 'Georgia',
    fontSize: 16,
    lineSpacing: 1.6,
    advancedEditor: { nativeSpellCheck: mockNativeSpellCheck },
  })),
  useAppDispatch: vi.fn(() => vi.fn()),
}));

// QNBS-v3: stub InlineAnnotationLayer — it depends on transientUiStore + Redux dispatch
// which are beyond the scope of ManuscriptEditor unit tests.
vi.mock('../../../components/copilot/InlineAnnotationLayer', () => ({
  InlineAnnotationLayer: () => null,
}));

vi.mock('../../../hooks/useSpeechRecognition', () => ({
  useSpeechRecognition: () => ({
    isSupported: true,
    isListening: false,
    transcript: '',
    toggleListening: vi.fn(),
    setTranscript: vi.fn(),
  }),
}));

// The title waits before it reports a change; here it reports at once.
vi.mock('../../../components/ui/DebouncedTextarea', () => ({
  DebouncedTextarea: ({
    value,
    onDebouncedChange,
    format,
    onKeyDown,
    placeholder,
  }: {
    value: string;
    onDebouncedChange: (v: string) => void;
    format: (v: string) => string;
    onKeyDown: React.KeyboardEventHandler<HTMLTextAreaElement>;
    placeholder?: string;
  }) => (
    <textarea
      data-testid="debounced-input"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onDebouncedChange(format(e.target.value))}
      onKeyDown={onKeyDown}
    />
  ),
}));

// QNBS-v3 (#341): captured so tests can assert variant="overlay" is passed and invoke onScroll manually to verify the mirror scroll-sync wiring.
let lastEditorTextareaVariant: string | undefined;
let lastEditorTextareaClassName: string | undefined;
let lastEditorTextareaOnScroll: ((e: React.UIEvent<HTMLTextAreaElement>) => void) | undefined;

// Stub Textarea
vi.mock('../../../components/ui/Textarea', () => ({
  Textarea: ({
    value,
    onChange,
    placeholder,
    variant,
    className,
    onScroll,
    // QNBS-v3 (#341): destructured out (not spread) so this mock's own stable "editor-textarea" testid always wins over the real component's data-testid.
    'data-testid': _dataTestId,
    ...rest
  }: {
    value: string;
    onChange?: React.ChangeEventHandler<HTMLTextAreaElement>;
    placeholder?: string;
    variant?: string;
    className?: string;
    onScroll?: (e: React.UIEvent<HTMLTextAreaElement>) => void;
    'data-testid'?: string;
    [k: string]: unknown;
  }) => {
    lastEditorTextareaVariant = variant;
    lastEditorTextareaClassName = className;
    lastEditorTextareaOnScroll = onScroll;
    return (
      <textarea
        data-testid="editor-textarea"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={className}
        onScroll={onScroll}
        {...(rest as object)}
      />
    );
  },
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { ManuscriptEditor } from '../../../components/manuscript/ManuscriptEditor';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ManuscriptEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockActiveSection = {
      id: 'sec-1',
      title: 'Chapter One',
      content: 'Hello world teh quick brown fox',
    };
    mockMentions = [];
    mockMentionPosition = null;
    ltMock.available = false;
    ltMock.matches = [];
    ltMock.applySuggestion.mockReset();
    // QNBS-v3: Reset deferred mock state so each test observes an isolated render timeline.
    reactDeferredMock.forceStaleValue = false;
    reactDeferredMock.previousValue = undefined;
  });

  it('shows empty state when no section is selected', () => {
    mockActiveSection = null;
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.getByText('manuscript.select')).toBeInTheDocument();
  });

  it('renders the title input with section title', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    const input = screen.getByTestId('debounced-input');
    expect(input).toHaveValue('Chapter One');
  });

  it('renders the content textarea with section content', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    const textarea = screen.getByTestId('editor-textarea');
    expect(textarea).toHaveValue('Hello world teh quick brown fox');
  });

  it('keeps native spell check off unless the setting is on (#818)', () => {
    const { unmount } = render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.getByTestId('editor-textarea')).toHaveAttribute('spellcheck', 'false');
    unmount();
    mockNativeSpellCheck = true;
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.getByTestId('editor-textarea')).toHaveAttribute('spellcheck', 'true');
    // Above the highlight mirror so spell-check marks stay visible, below the z-10 Copilot insight badge.
    expect(screen.getByTestId('editor-textarea').className).toContain('relative z-[5]');
    mockNativeSpellCheck = false;
  });

  it('shows word count badge', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    // QNBS-v3: badge renders "7 common.words" — match the word count portion
    expect(screen.getByText(/\b7\b/)).toBeInTheDocument();
  });

  it('calls handleContentChange when textarea changes', async () => {
    const user = userEvent.setup();
    render(<ManuscriptEditor isFocusMode={false} />);
    const textarea = screen.getByTestId('editor-textarea');
    await user.clear(textarea);
    await user.type(textarea, 'New content');
    expect(mockHandleContentChange).toHaveBeenCalled();
  });

  it('renders mention suggestions when mentions are available', () => {
    mockMentions = [{ id: 'c1', name: 'Alice', type: 'character' }];
    mockMentionPosition = { top: 50, left: 100 };
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('calls handleMentionSelect when a mention item is clicked', async () => {
    mockMentions = [{ id: 'c1', name: 'Alice', type: 'character' }];
    mockMentionPosition = { top: 50, left: 100 };
    render(<ManuscriptEditor isFocusMode={false} />);
    const item = screen.getByText('Alice');
    // Use mousedown as in the real component
    item.closest('li')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await waitFor(() => expect(mockHandleMentionSelect).toHaveBeenCalled());
  });

  it('does not show mention list when no mentions', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.queryByText('manuscript.mention.suggestions')).not.toBeInTheDocument();
  });

  it('title input has correct placeholder', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    const input = screen.getByTestId('debounced-input');
    expect(input).toHaveAttribute('placeholder', 'manuscript.titlePlaceholder');
  });

  it('keeps a pasted title in one line of text', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    fireEvent.change(screen.getByTestId('debounced-input'), {
      target: { value: 'Ebbe \n und Flut' },
    });
    expect(mockHandleTitleChange).toHaveBeenCalledWith('sec-1', 'Ebbe und Flut');
  });

  it('goes to a scene and marks it as the current one', () => {
    const text = 'Erste Szene.\n\n***\n\nZweite Szene.';
    const stored = text.replaceAll('\n', '\r\n');
    mockActiveSection = { id: 'sec-1', title: 'Chapter One', content: stored };
    render(<ManuscriptEditor isFocusMode={false} />);
    const strip = screen.getByRole('navigation', { name: 'manuscript.scenes.label' });
    const [first, second] = within(strip).getAllByRole('button');
    expect(first).toHaveAttribute('aria-current', 'location');
    fireEvent.click(second as HTMLElement);
    const field = screen.getByTestId<HTMLTextAreaElement>('editor-textarea');
    expect(field).toHaveFocus();
    expect(field.selectionStart).toBe(text.indexOf('Zweite'));
    fireEvent(document, new Event('selectionchange'));
    expect(second).toHaveAttribute('aria-current', 'location');
    expect(first).not.toHaveAttribute('aria-current');
  });

  it('goes to the right place while the strip is still behind the text', () => {
    mockActiveSection = { id: 'sec-1', title: 'Chapter One', content: 'Eins\n***\nZwei' };
    render(<ManuscriptEditor isFocusMode={false} />);
    const field = screen.getByTestId<HTMLTextAreaElement>('editor-textarea');
    field.value = 'Eins und mehr\n***\nZwei';
    fireEvent.click(screen.getByRole('button', { name: /Zwei$/ }));
    expect(field.selectionStart).toBe(field.value.indexOf('Zwei'));
  });

  it('shows no strip in a chapter without scene breaks', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('offers dictation for the title and for the text', () => {
    render(<ManuscriptEditor isFocusMode={false} />);
    expect(screen.getAllByLabelText('common.dictation.start')).toHaveLength(2);
  });

  describe('the field behind the title', () => {
    afterEach(() => vi.restoreAllMocks());

    it('shows a pasted title without its line break and is as high as its text', async () => {
      const { DebouncedTextarea } = await vi.importActual<
        typeof import('../../../components/ui/DebouncedTextarea')
      >('../../../components/ui/DebouncedTextarea');
      vi.stubGlobal('CSS', { supports: () => false });
      const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(38);
      render(
        <DebouncedTextarea
          value="Ebbe und Flut"
          onDebouncedChange={vi.fn()}
          format={(text) => text.replace(/\s*\n\s*/g, ' ')}
          fitContent
        />,
      );
      const field = screen.getByTestId('editor-textarea');
      expect(field).toHaveStyle({ height: '38px' });
      height.mockReturnValue(76);
      fireEvent.change(field, { target: { value: 'Ebbe \n und Flut am Abend' } });
      expect(field).toHaveValue('Ebbe und Flut am Abend');
      expect(field).toHaveStyle({ height: '76px' });
      vi.unstubAllGlobals();
    });
  });

  it('renders in focus mode without throwing', () => {
    render(<ManuscriptEditor isFocusMode={true} />);
    expect(screen.getByTestId('editor-textarea')).toBeInTheDocument();
  });

  it('uses prompt as placeholder when set', () => {
    mockActiveSection = {
      id: 'sec-1',
      title: 'Chapter One',
      content: '',
      prompt: 'Write about adventure',
    };
    render(<ManuscriptEditor isFocusMode={false} />);
    const textarea = screen.getByTestId('editor-textarea');
    expect(textarea).toHaveAttribute('placeholder', 'Write about adventure');
  });

  describe('suggestions for typos (#1491)', () => {
    const restAt = (place: number) => {
      // jsdom has no layout, so it does not know where a letter is.
      Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 10, 20);
      const field = screen.getByTestId('editor-textarea') as HTMLTextAreaElement;
      field.focus();
      field.setSelectionRange(place, place);
      document.dispatchEvent(new Event('selectionchange'));
    };

    it('stores the corrected text of the chapter', async () => {
      render(<ManuscriptEditor isFocusMode={false} />);
      restAt(13);
      await userEvent.click(await screen.findByRole('button', { name: 'the' }));
      expect(mockHandleContentChange).toHaveBeenCalledWith(
        'sec-1',
        'Hello world the quick brown fox',
      );
    });

    it('forgets a closed suggestion in another chapter', async () => {
      const { rerender } = render(<ManuscriptEditor isFocusMode={false} />);
      restAt(13);
      await screen.findByTestId('correction-hint');
      fireEvent.keyDown(screen.getByTestId('editor-textarea'), { key: 'Escape' });
      expect(screen.queryByTestId('correction-hint')).toBeNull();
      mockActiveSection = { id: 'sec-2', title: 'Two', content: 'Other words teh same place' };
      rerender(<ManuscriptEditor isFocusMode />);
      restAt(13);
      expect(await screen.findByTestId('correction-hint')).toHaveTextContent('the');
    });
  });

  describe('PR-C2 live LanguageTool overlay', () => {
    // "Hello world teh quick brown fox" — "teh" starts at offset 12.
    const tehMatch = {
      offset: 12,
      length: 3,
      message: 'Possible spelling mistake',
      shortMessage: '',
      replacements: ['the'],
      ruleId: 'MORFOLOGIK',
      category: 'TYPOS',
      categoryName: 'Typos',
      matchedText: 'teh',
      isSpelling: true,
    };

    it('underlines a LanguageTool-flagged word and applies its replacement offset-safe', async () => {
      ltMock.available = true;
      ltMock.matches = [tehMatch];
      // The layer with the marks is hidden from screen readers, so the mark is found by its class.
      const { container } = render(<ManuscriptEditor isFocusMode={false} />);

      const flagged = container.querySelector('.spell-error');
      expect(flagged?.textContent).toBe('teh');

      // jsdom has no layout, so it does not know where a letter is.
      Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 10, 20);
      const field = screen.getByTestId('editor-textarea') as HTMLTextAreaElement;
      field.focus();
      field.setSelectionRange(13, 13);
      document.dispatchEvent(new Event('selectionchange'));
      expect(await screen.findByText('Possible spelling mistake')).toBeTruthy();
      await userEvent.click(screen.getByRole('button', { name: 'the' }));

      // Applies via the hook (offset-safe), not the legacy regex path.
      expect(ltMock.applySuggestion).toHaveBeenCalledWith('sec-1', tehMatch, 'the');
    });

    it('does not use the static TYPOS fallback when LanguageTool is active', () => {
      ltMock.available = true;
      ltMock.matches = []; // LT active but found nothing → no underline at all
      const { container } = render(<ManuscriptEditor isFocusMode={false} />);
      // "teh" is in the static TYPOS map but must NOT be flagged while LT is the source of truth.
      expect(container.querySelector('.spell-error')).toBeNull();
    });
  });

  describe('highlight mirror cost (#1348)', () => {
    it('keeps the text between highlights in single nodes instead of one per word', () => {
      const plain = 'quiet river stone '.repeat(200);
      const content = `${plain}teh ${plain}@Alice ${plain}`;
      mockActiveSection = { id: 'sec-1', title: 'Chapter One', content };
      render(<ManuscriptEditor isFocusMode={false} />);
      const mirror = screen.getByTestId('manuscript-editor-mirror');
      expect(mirror.childNodes).toHaveLength(1);
      expect(mirror.firstChild?.childNodes).toHaveLength(5);
      expect(mirror.textContent).toBe(content);
      expect(mirror.querySelector('.spell-error')?.textContent).toBe('teh');
      expect(mirror.querySelector('.mention-pill-character')?.textContent).toBe('@Alice');
    });
  });

  // QNBS-v3 (#341): same overlay-textarea/mirror-div pattern and defect as ContextPanel — the real textarea must stay invisible-input-only, and the mirror must track its scroll position.
  describe('rendering fix (#341)', () => {
    it('passes variant="overlay" to the real textarea', () => {
      render(<ManuscriptEditor isFocusMode={false} />);
      expect(lastEditorTextareaVariant).toBe('overlay');
      expect(lastEditorTextareaClassName).not.toContain('transition-all');
      expect(lastEditorTextareaClassName).not.toContain('duration-500');
    });

    it('syncs the mirror scroll position when the real textarea scrolls', () => {
      render(<ManuscriptEditor isFocusMode={false} />);
      const mirror = screen.getByTestId('manuscript-editor-mirror');
      expect(lastEditorTextareaOnScroll).toBeDefined();
      Object.defineProperty(mirror, 'scrollTop', { value: 0, writable: true });
      lastEditorTextareaOnScroll?.({
        currentTarget: { scrollTop: 360, scrollLeft: 0 },
      } as unknown as React.UIEvent<HTMLTextAreaElement>);
      expect(mirror.scrollTop).toBe(360);
    });

    it('starts another chapter at the top, the field as well as the visible text (#344)', () => {
      const { rerender } = render(<ManuscriptEditor isFocusMode={false} />);
      const both = [
        screen.getByTestId('editor-textarea'),
        screen.getByTestId('manuscript-editor-mirror'),
      ];
      for (const element of both) element.scrollTop = 360;
      mockActiveSection = { id: 'sec-2', title: 'Chapter Two', content: 'Another chapter' };
      rerender(<ManuscriptEditor isFocusMode />);
      expect(both.map(({ scrollTop }) => scrollTop)).toEqual([0, 0]);
    });

    it('shows typed letters at once and at full strength, also while other parts still wait for the new text (#1348)', () => {
      const { rerender } = render(<ManuscriptEditor isFocusMode={false} />);
      mockActiveSection = {
        id: 'sec-1',
        title: 'Chapter One',
        content: 'Updated content while the edit settles',
      };
      reactDeferredMock.forceStaleValue = true;
      rerender(<ManuscriptEditor isFocusMode />);
      const mirror = screen.getByTestId('manuscript-editor-mirror');
      expect(mirror.className).not.toMatch(/opacity|transition/);
      expect(mirror).toHaveTextContent('Updated content while the edit settles');
    });
  });
});
