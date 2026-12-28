import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransientUiStore } from '../../../app/transientUiStore';
import { projectActions } from '../../../features/project/projectSlice';
import { mentionBefore, useManuscriptView } from '../../../hooks/useManuscriptView';
import { usePlotBoardAi } from '../../../hooks/usePlotBoardAi';
import type { StorySection } from '../../../types';

// ---------------------------------------------------------------------------
// vi.hoisted — must be before vi.mock blocks
// ---------------------------------------------------------------------------
const { mockProofreadMatch } = vi.hoisted(() => ({
  mockProofreadMatch: vi.fn((_: unknown) => true),
}));

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockDispatch = vi.fn();
const mockUnwrap = vi.fn();
const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };

// Shared mutable state consumed by useAppSelector
const mockState = {
  project: {
    present: {
      generation: 0,
      data: {
        id: 'p1',
        title: 'My Novel',
        logline: '',
        manuscript: [] as StorySection[],
      },
    },
  },
  characters: [] as { id: string; name: string }[],
  worlds: [] as { id: string; name: string }[],
};

vi.mock('react-redux', () => ({
  useStore: () => ({ getState: () => mockState }),
}));

vi.mock('../../../app/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (s: typeof mockState) => unknown) => selector(mockState),
}));

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

vi.mock('../../../components/ui/Toast', () => ({
  useToast: () => mockToast,
}));

vi.mock('../../../features/project/projectSelectors', () => ({
  selectProjectData: (state: typeof mockState) => state.project.present.data,
  selectAllCharacters: (state: typeof mockState) => state.characters,
  selectAllWorlds: (state: typeof mockState) => state.worlds,
}));

vi.mock('../../../features/project/projectIdentity', () => ({
  getProjectTargetIdentity: (source: typeof mockState.project.present) =>
    `id:${source.data.id}:gen:${source.generation}`,
  captureActiveProjectIdentity: () =>
    `id:${mockState.project.present.data.id}:gen:${mockState.project.present.generation}`,
  identityUnchanged: (captured: string | null, live: string | null) =>
    captured !== null && captured === live,
  isExpectedAiCancellationError: (error: unknown) =>
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error.name === 'AbortError' || error.name === 'StaleProjectOperationError'),
  isStaleProjectOperationError: (error: unknown) =>
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'StaleProjectOperationError',
}));

vi.mock('../../../features/project/thunks/writingThunks', () => {
  const proofreadThunk = vi.fn(() => ({ type: 'mock-proofread-action' }));
  // QNBS-v3: attach .fulfilled.match so hook's RTK pattern check works in tests
  (proofreadThunk as unknown as { fulfilled: { match: (a: unknown) => unknown } }).fulfilled = {
    match: (action: unknown) => mockProofreadMatch(action),
  };
  return {
    generateLoglineSuggestionsThunk: vi.fn(() => ({ type: 'mock-logline-action' })),
    proofreadTextThunk: proofreadThunk,
    generateSceneImageThunk: vi.fn(() => ({ type: 'mock-scene-action' })),
  };
});

vi.mock('../../../features/project/thunks/plotBoardAiThunks', () => ({
  suggestNextBeatThunk: vi.fn((payload: unknown) => ({
    type: 'mock-plot-board-action',
    payload,
  })),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSection(id: string, title: string, content: string): StorySection {
  return { id, title, content };
}

const onNavigate = vi.fn();

function setManuscript(sections: StorySection[]) {
  mockState.project.present.data.manuscript = sections;
}

beforeEach(() => {
  vi.clearAllMocks();
  useTransientUiStore.getState().setActiveSectionId(null);
  mockDispatch.mockReturnValue({ unwrap: mockUnwrap });
  mockUnwrap.mockResolvedValue(undefined);
  mockProofreadMatch.mockReturnValue(true);
  setManuscript([makeSection('s1', 'Chapter 1', 'Hello world foo')]);
  mockState.characters = [];
  mockState.worlds = [];
  mockState.project.present.generation = 0;
});

// ---------------------------------------------------------------------------
// activeSection / activeSectionStats
// ---------------------------------------------------------------------------
describe('activeSection', () => {
  it('defaults to the first section', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    expect(result.current.activeSection?.id).toBe('s1');
  });

  it('updates when activeSectionId changes', () => {
    setManuscript([makeSection('s1', 'Chapter 1', 'foo'), makeSection('s2', 'Chapter 2', 'bar')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.setActiveSectionId('s2'));
    expect(result.current.activeSection?.id).toBe('s2');
  });
});

describe('activeSectionStats', () => {
  it('returns zeros when there is no active section', () => {
    setManuscript([]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    expect(result.current.activeSectionStats).toEqual({ wordCount: 0, charCount: 0, readTime: 0 });
  });

  it('counts words, chars, and readTime for active section', () => {
    // 225-word threshold: 1 word → readTime = ceil(1/225) = 1 min
    setManuscript([makeSection('s1', 'Ch1', 'one two three')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    expect(result.current.activeSectionStats.wordCount).toBe(3);
    expect(result.current.activeSectionStats.charCount).toBe(13);
    expect(result.current.activeSectionStats.readTime).toBe(1);
  });

  it('computes readTime as 0 for empty content', () => {
    setManuscript([makeSection('s1', 'Ch1', '')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    expect(result.current.activeSectionStats).toEqual({ wordCount: 0, charCount: 0, readTime: 0 });
  });
});

// ---------------------------------------------------------------------------
// handleContentChange
// ---------------------------------------------------------------------------
describe('handleContentChange', () => {
  it('dispatches updateManuscriptSection with content change', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleContentChange('s1', 'New content'));
    expect(mockDispatch).toHaveBeenCalledWith(
      projectActions.updateManuscriptSection({ id: 's1', changes: { content: 'New content' } }),
    );
  });
});

describe('names suggested while typing', () => {
  /** The text field as the browser leaves it after typing. */
  function typed({ text }: { text: string }) {
    mockState.characters = [
      { id: 'c1', name: 'Anna' },
      { id: 'c2', name: 'Bert' },
    ];
    mockState.worlds = [{ id: 'w1', name: 'Amrum' }];
    setManuscript([makeSection('s1', 'Chapter 1', text)]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    const field = document.createElement('textarea');
    const type = (now: { text: string }) => {
      field.value = now.text;
      field.setSelectionRange(now.text.length, now.text.length);
      act(() => result.current.handleContentChange('s1', now.text));
    };
    result.current.editorRef.current = field;
    type({ text });
    return { result, field, type };
  }
  const names = (result: ReturnType<typeof typed>['result']) =>
    result.current.mentions.map(({ name, type }) => `${type} ${name}`);

  it('offers characters after @ and places after #', () => {
    const { result, type } = typed({ text: 'Dort stand @a' });
    expect(names(result)).toEqual(['character Anna']);
    expect(result.current.mentionPosition).not.toBeNull();
    type({ text: 'Dort stand #a' });
    expect(names(result)).toEqual(['world Amrum']);
  });

  it.each([
    { once: 'nobody has that name', text: 'Dort stand @x' },
    { once: 'only the sign is left', text: 'Dort stand @' },
    { once: 'the sign is gone', text: 'Dort stand' },
  ])('offers nothing once $once', ({ text }) => {
    const { result, type } = typed({ text: 'Dort stand @a' });
    type({ text });
    expect(names(result)).toEqual([]);
  });

  it('puts the chosen name into the text and the cursor behind it', () => {
    vi.useFakeTimers();
    try {
      const { result, field } = typed({ text: 'Dort stand @a' });
      act(() => result.current.handleMentionSelect({ id: 'c1', name: 'Anna' }));
      const content = 'Dort stand @Anna ';
      expect(mockDispatch).toHaveBeenLastCalledWith(
        projectActions.updateManuscriptSection({ id: 's1', changes: { content } }),
      );
      field.value = content;
      act(() => vi.runAllTimers());
      expect(field.selectionStart).toBe(content.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it('changes nothing without a text field', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleMentionSelect({ id: 'c1', name: 'Anna' }));
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// handleTitleChange
// ---------------------------------------------------------------------------
describe('handleTitleChange', () => {
  it('dispatches updateManuscriptSection with title change', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleTitleChange('s1', 'New Title'));
    expect(mockDispatch).toHaveBeenCalledWith(
      projectActions.updateManuscriptSection({ id: 's1', changes: { title: 'New Title' } }),
    );
  });
});

// ---------------------------------------------------------------------------
// handleAddSection
// ---------------------------------------------------------------------------
describe('handleAddSection', () => {
  it('dispatches addManuscriptSection', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleAddSection());
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/addManuscriptSection' }),
    );
  });
});

// ---------------------------------------------------------------------------
// handleDeleteSection
// ---------------------------------------------------------------------------
describe('handleDeleteSection', () => {
  it('does not dispatch when only one section exists', () => {
    setManuscript([makeSection('s1', 'Ch1', 'only section')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleDeleteSection('s1'));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/deleteManuscriptSection' }),
    );
  });

  it('dispatches deleteManuscriptSection when multiple sections exist', () => {
    setManuscript([makeSection('s1', 'Ch1', 'a'), makeSection('s2', 'Ch2', 'b')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleDeleteSection('s2'));
    expect(mockDispatch).toHaveBeenCalledWith(projectActions.deleteManuscriptSection('s2'));
  });

  it('leaves the book alone when the chapter is already gone', () => {
    setManuscript([makeSection('s1', 'Chapter 1', 'foo'), makeSection('s2', 'Chapter 2', 'bar')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleDeleteSection('gone'));
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('moves active section to a neighbour when the active section is deleted', () => {
    setManuscript([makeSection('s1', 'Ch1', 'a'), makeSection('s2', 'Ch2', 'b')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.setActiveSectionId('s2'));
    act(() => result.current.handleDeleteSection('s2'));
    // Active id should shift to s1 (the previous sibling)
    expect(result.current.activeSectionId).toBe('s1');
  });
});

// ---------------------------------------------------------------------------
// handleMoveSection
// ---------------------------------------------------------------------------
describe('handleMoveSection', () => {
  it('dispatches setManuscript with sections swapped when moving up', () => {
    const sections = [makeSection('s1', 'Ch1', 'a'), makeSection('s2', 'Ch2', 'b')];
    setManuscript(sections);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleMoveSection(1, 'up'));

    const call = mockDispatch.mock.calls.find((c) => c[0]?.type === 'project/setManuscript');
    expect(call).toBeDefined();
    const action = call?.[0];
    const newOrder = (action as { payload: StorySection[] }).payload;
    expect(newOrder[0]?.id).toBe('s2');
    expect(newOrder[1]?.id).toBe('s1');
  });

  it('does not dispatch when moving first section up', () => {
    setManuscript([makeSection('s1', 'Ch1', 'a'), makeSection('s2', 'Ch2', 'b')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleMoveSection(0, 'up'));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/setManuscript' }),
    );
  });

  it('does not dispatch when moving last section down', () => {
    setManuscript([makeSection('s1', 'Ch1', 'a'), makeSection('s2', 'Ch2', 'b')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleMoveSection(1, 'down'));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/setManuscript' }),
    );
  });
});

// ---------------------------------------------------------------------------
// handleDragSort
// ---------------------------------------------------------------------------
describe('handleDragSort', () => {
  it('dispatches setManuscript with reordered sections', () => {
    setManuscript([
      makeSection('s1', 'Ch1', 'a'),
      makeSection('s2', 'Ch2', 'b'),
      makeSection('s3', 'Ch3', 'c'),
    ]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    // Simulate drag: item at index 0 dragged to index 2
    act(() => {
      result.current.draggedItem.current = 0;
      result.current.dragOverItem.current = 2;
      result.current.handleDragSort();
    });

    const call = mockDispatch.mock.calls.find((c) => c[0]?.type === 'project/setManuscript');
    expect(call).toBeDefined();
    const action = call?.[0];
    const newOrder = (action as { payload: StorySection[] }).payload;
    expect(newOrder[0]?.id).toBe('s2');
    expect(newOrder[2]?.id).toBe('s1');
  });

  it('does nothing when drag refs are null', () => {
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    act(() => result.current.handleDragSort());
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/setManuscript' }),
    );
  });
});

// ---------------------------------------------------------------------------
// handleGenerateLoglines
// ---------------------------------------------------------------------------
describe('handleGenerateLoglines', () => {
  it('opens the logline modal on call', async () => {
    mockUnwrap.mockResolvedValue([]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    expect(result.current.isLoglineModalOpen).toBe(true);
  });

  it('sets loglineSuggestions on fulfilled', async () => {
    mockUnwrap.mockResolvedValue(['Logline A', 'Logline B']);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    await waitFor(() =>
      expect(result.current.loglineSuggestions).toEqual(['Logline A', 'Logline B']),
    );
  });

  it('calls toast.error and closes modal on rejection', async () => {
    mockUnwrap.mockRejectedValue(new Error('Network error'));
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    expect(mockToast.error).toHaveBeenCalled();
    expect(result.current.isLoglineModalOpen).toBe(false);
  });

  it('resets isAiLoading to false after rejection', async () => {
    mockUnwrap.mockRejectedValue('fail');
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    expect(result.current.isAiLoading).toBe(false);
  });

  it('does not let a superseded logline request clear current request state', async () => {
    let rejectFirst!: (error: unknown) => void;
    let resolveSecond!: (suggestions: string[]) => void;
    mockUnwrap
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectFirst = reject;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    let firstRequest!: Promise<void>;
    let secondRequest!: Promise<void>;
    act(() => {
      firstRequest = result.current.handleGenerateLoglines();
      secondRequest = result.current.handleGenerateLoglines();
    });

    await act(async () => {
      rejectFirst(new DOMException('Aborted', 'AbortError'));
      await firstRequest;
    });
    expect(result.current.isAiLoading).toBe(true);
    expect(result.current.isLoglineModalOpen).toBe(true);
    expect(mockToast.error).not.toHaveBeenCalled();

    await act(async () => {
      resolveSecond(['Current suggestion']);
      await secondRequest;
    });
    expect(result.current.loglineSuggestions).toEqual(['Current suggestion']);
    expect(result.current.isAiLoading).toBe(false);
  });

  // QNBS-v3 (#713): covers the concurrency window where a project switch lands mid-flight -- the fulfilled result must never write suggestions or reset loading for an already-superseded project.
  it('#713: discards a fulfilled logline request if the project incarnation changed while it was in flight', async () => {
    let resolveSuggestions!: (suggestions: string[]) => void;
    mockUnwrap.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSuggestions = resolve;
      }),
    );
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));

    let request!: Promise<void>;
    act(() => {
      request = result.current.handleGenerateLoglines();
    });

    act(() => {
      mockState.project.present.generation = 1;
      rerender();
    });
    expect(result.current.loglineSuggestions).toEqual([]);
    expect(result.current.isLoglineModalOpen).toBe(false);
    // Regression (sourcery-ai + chatgpt-codex-connector on PR #768): the invalidation effect must
    // reset isAiLoading itself -- otherwise the spinner stays stuck until the stale request settles.
    expect(result.current.isAiLoading).toBe(false);

    await act(async () => {
      resolveSuggestions(['Stale suggestion']);
      await request;
    });
    expect(result.current.loglineSuggestions).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// selectLogline
// ---------------------------------------------------------------------------
describe('selectLogline', () => {
  it('dispatches updateLogline and closes modal', async () => {
    // QNBS-v3 (#713): selectLogline only accepts a suggestion generated for the current project incarnation, so the happy path must generate first, matching real usage.
    mockUnwrap.mockResolvedValueOnce(['A warrior rises']);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    act(() => result.current.selectLogline('A warrior rises'));
    expect(mockDispatch).toHaveBeenCalledWith(projectActions.updateLogline('A warrior rises'));
    expect(result.current.isLoglineModalOpen).toBe(false);
  });

  // QNBS-v3 (#713): the suggestion array can outlive the project it was generated for if the user acts fast enough, so selection must independently re-verify identity rather than trust the array's mere presence.
  it('#713: rejects a stale selection after the project incarnation changed since the suggestions were generated', async () => {
    mockUnwrap.mockResolvedValueOnce(['Suggestion A']);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleGenerateLoglines();
    });
    expect(result.current.loglineSuggestions).toEqual(['Suggestion A']);

    act(() => {
      mockState.project.present.generation = 1;
      rerender();
    });
    mockDispatch.mockClear();

    act(() => result.current.selectLogline('Suggestion A'));
    expect(mockDispatch).not.toHaveBeenCalledWith(projectActions.updateLogline('Suggestion A'));
  });
});

// ---------------------------------------------------------------------------
// handleProofread
// ---------------------------------------------------------------------------
describe('handleProofread', () => {
  // QNBS-v3: regression for a real bug confirmed by 3 independent reviewers on PR #768 (cubic, CodeRabbit, chatgpt-codex-connector) -- the stale-result branch used to clear isProofreading unconditionally, cancelling a still-in-flight NEWER request's own loading state.
  it('does not let a stale proofread completion clear isProofreading for a newer in-flight request', async () => {
    let resolveFirst!: (action: unknown) => void;
    let resolveSecond!: (action: unknown) => void;
    mockDispatch
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    let firstRequest!: Promise<void>;
    let secondRequest!: Promise<void>;
    act(() => {
      firstRequest = result.current.handleProofread();
      secondRequest = result.current.handleProofread();
    });
    expect(result.current.isProofreading).toBe(true);

    await act(async () => {
      resolveFirst({ type: 'project/proofreadText/fulfilled', payload: [] });
      await firstRequest;
    });
    expect(result.current.isProofreading).toBe(true);

    await act(async () => {
      resolveSecond({ type: 'project/proofreadText/fulfilled', payload: [] });
      await secondRequest;
    });
    expect(result.current.isProofreading).toBe(false);
  });

  it('does nothing when active section has no content', async () => {
    setManuscript([makeSection('s1', 'Ch1', '')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mock-proofread-action' }),
    );
  });

  it('sets proofreadSuggestions on fulfilled dispatch', async () => {
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: suggestions };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);

    setManuscript([makeSection('s1', 'Ch1', 'teh cat')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    await waitFor(() => expect(result.current.proofreadSuggestions).toMatchObject(suggestions));
    expect(result.current.isProofreading).toBe(false);
  });

  it('remembers that a check found nothing', async () => {
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: [] };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);

    setManuscript([makeSection('s1', 'Ch1', 'Perfect prose.')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    expect(result.current.proofreadSuggestions).toEqual([]);
    expect(result.current.isProofread).toBe(true);
  });

  it('calls toast.error on rejected dispatch', async () => {
    const rejectedAction = { type: 'project/proofreadText/rejected' };
    mockDispatch.mockResolvedValue(rejectedAction);
    mockProofreadMatch.mockReturnValue(false);

    setManuscript([makeSection('s1', 'Ch1', 'Some text')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    expect(mockToast.error).toHaveBeenCalled();
    expect(result.current.isProofreading).toBe(false);
  });

  // QNBS-v3 (#713): mirrors the logline concurrency guard above -- a proofread request racing a project switch must never publish suggestions or clear loading for the wrong incarnation.
  it('#713: discards a fulfilled proofread result if the project incarnation changed while it was in flight', async () => {
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    let resolveDispatch!: (action: unknown) => void;
    mockDispatch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDispatch = resolve;
      }),
    );
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));

    let request!: Promise<void>;
    act(() => {
      request = result.current.handleProofread();
    });

    act(() => {
      mockState.project.present.generation = 1;
      rerender();
    });
    expect(result.current.proofreadSuggestions).toEqual([]);
    // Regression (chatgpt-codex-connector on PR #768): the invalidation effect must reset
    // isProofreading itself -- otherwise the spinner stays stuck until the stale request settles.
    expect(result.current.isProofreading).toBe(false);

    await act(async () => {
      resolveDispatch({ type: 'project/proofreadText/fulfilled', payload: suggestions });
      await request;
    });
    expect(result.current.proofreadSuggestions).toEqual([]);
    expect(result.current.isProofreading).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// applyProofreadSuggestion
// ---------------------------------------------------------------------------
// QNBS-v3 (#713): entire block is new -- applyProofreadSuggestion previously had no coverage at all, and its stale-target guard (project incarnation, and now the resolved section id) needs its own concurrency-focused suite.
describe('applyProofreadSuggestion', () => {
  it('applies the suggestion via handleContentChange and removes it from the list', async () => {
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: suggestions };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockDispatch).toHaveBeenCalledWith(
      projectActions.updateManuscriptSection({ id: 's1', changes: { content: 'the cat' } }),
    );
    expect(result.current.proofreadSuggestions).toEqual([]);
  });

  async function checked(text: string, original: string, suggestion: string) {
    const payload = [{ original, suggestion, explanation: '' }];
    mockDispatch.mockResolvedValue({ type: 'project/proofreadText/fulfilled', payload });
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', text)]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });
    mockDispatch.mockClear();
    return result;
  }

  it('takes dollar signs in a suggestion as they are', async () => {
    const result = await checked('It cost fife dollar.', 'fife dollar', "$5 or $& or $'");
    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockDispatch).toHaveBeenCalledWith(
      projectActions.updateManuscriptSection({
        id: 's1',
        changes: { content: "It cost $5 or $& or $'." },
      }),
    );
  });

  it('says so when the passage is no longer there, and changes nothing', async () => {
    const result = await checked('the cat', 'teh', 'the');
    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockToast.info).toHaveBeenCalledWith('manuscript.ai.changedMeanwhile');
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(result.current.proofreadSuggestions).toEqual([]);
  });

  it('changes the passage that was meant when the same words stand in several places', async () => {
    const twice = [
      { original: 'big', suggestion: 'large', explanation: '' },
      { original: 'big', suggestion: 'huge', explanation: '' },
    ];
    mockDispatch.mockResolvedValue({ type: 'project/proofreadText/fulfilled', payload: twice });
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'a big cat, a big dog')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });
    const written = (content: string) =>
      expect(mockDispatch).toHaveBeenLastCalledWith(
        projectActions.updateManuscriptSection({ id: 's1', changes: { content } }),
      );
    act(() => result.current.applyProofreadSuggestion(1));
    written('a big cat, a huge dog');
    setManuscript([makeSection('s1', 'Ch1', 'a big cat, a huge dog')]);
    rerender();
    act(() => result.current.applyProofreadSuggestion(0));
    written('a large cat, a huge dog');
  });

  it('does not guess between equal passages after the text has moved', async () => {
    const result = await checked('a big cat, a big dog', 'big', 'large');
    setManuscript([makeSection('s1', 'Ch1', 'So: a big cat, a big dog')]);
    act(() => result.current.dismissProofreadSuggestion(5));
    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockToast.info).toHaveBeenCalledWith('manuscript.ai.changedMeanwhile');
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('discards a suggestion without touching the text', async () => {
    const result = await checked('teh cat', 'teh', 'the');
    act(() => result.current.dismissProofreadSuggestion(0));
    expect(result.current.proofreadSuggestions).toEqual([]);
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('#713: rejects a stale apply after the project incarnation changed since the suggestion was generated', async () => {
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: suggestions };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    act(() => {
      mockState.project.present.generation = 1;
      rerender();
    });
    mockDispatch.mockClear();

    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: projectActions.updateManuscriptSection.type }),
    );
  });

  it('#713: rejects a stale apply after the active section changed since the suggestion was generated', async () => {
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: suggestions };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat'), makeSection('s2', 'Ch2', 'other content')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });

    act(() => result.current.setActiveSectionId('s2'));
    mockDispatch.mockClear();

    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: projectActions.updateManuscriptSection.type }),
    );
  });

  it('#713: clears a stale proofread suggestion after its section is deleted by another view, even though the stored activeSectionId is untouched', async () => {
    // Regression for a real bug (CodeRabbit + cubic-dev-ai on PR #768): Scene Board dispatches
    // deleteManuscriptSection directly, bypassing this hook's own handleDeleteSection, so
    // activeSectionId never updates. activeSection then silently falls back to manuscript[0] --
    // the guard must track that RESOLVED section, not the raw stored id, or a suggestion generated
    // for the deleted section could be applied to the fallback section's unrelated content.
    const suggestions = [{ original: 'teh', suggestion: 'the', explanation: 'typo' }];
    const fulfilledAction = { type: 'project/proofreadText/fulfilled', payload: suggestions };
    mockDispatch.mockResolvedValue(fulfilledAction);
    mockProofreadMatch.mockReturnValue(true);
    setManuscript([makeSection('s1', 'Ch1', 'teh cat'), makeSection('s2', 'Ch2', 'other content')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleProofread();
    });
    expect(result.current.proofreadSuggestions).toMatchObject(suggestions);

    // Simulate an external deletion of the active section ('s1') without going through
    // this hook's setActiveSectionId -- activeSectionId in local state still says 's1'.
    act(() => {
      setManuscript([makeSection('s2', 'Ch2', 'other content')]);
      rerender();
    });
    expect(result.current.activeSectionId).toBe('s2');
    expect(result.current.activeSection?.id).toBe('s2');
    expect(result.current.proofreadSuggestions).toEqual([]);

    mockDispatch.mockClear();
    act(() => result.current.applyProofreadSuggestion(0));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: projectActions.updateManuscriptSection.type }),
    );
  });
});

// ---------------------------------------------------------------------------
// handleVisualizeScene / sceneImagePreviewUrl
// ---------------------------------------------------------------------------
describe('handleVisualizeScene', () => {
  it('sets sceneImagePreviewUrl on fulfilled', async () => {
    mockUnwrap.mockResolvedValue({ imageKey: 'scene-s1', dataUrl: 'data:image/png;base64,abc' });
    setManuscript([makeSection('s1', 'Ch1', 'A scene with action')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(result.current.sceneImagePreviewUrl).toBe('data:image/png;base64,abc');
  });

  it('keeps an older visualization from replacing a newer preview', async () => {
    let resolveFirst!: (value: { imageKey: string; dataUrl: string }) => void;
    let resolveSecond!: (value: { imageKey: string; dataUrl: string }) => void;
    mockUnwrap
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
    setManuscript([makeSection('s1', 'Ch1', 'A scene with action')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    let firstRequest!: Promise<void>;
    let secondRequest!: Promise<void>;
    act(() => {
      firstRequest = result.current.handleVisualizeScene();
      secondRequest = result.current.handleVisualizeScene();
    });

    await act(async () => {
      resolveFirst({ imageKey: 'scene-old', dataUrl: 'data:image/png;base64,old' });
      await firstRequest;
    });
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(result.current.isSceneVisualizing).toBe(true);

    await act(async () => {
      resolveSecond({ imageKey: 'scene-new', dataUrl: 'data:image/png;base64,new' });
      await secondRequest;
    });
    expect(result.current.sceneImagePreviewUrl).toBe('data:image/png;base64,new');
    expect(result.current.isSceneVisualizing).toBe(false);
  });

  it('calls toast.error on rejection', async () => {
    mockUnwrap.mockRejectedValue(new Error('Image gen failed'));
    setManuscript([makeSection('s1', 'Ch1', 'Scene content')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(mockToast.error).toHaveBeenCalled();
  });

  it('clears the preview for a stale project operation', async () => {
    mockUnwrap.mockResolvedValueOnce({
      imageKey: 'scene-before-stale',
      dataUrl: 'data:image/png;base64,before-stale',
    });
    setManuscript([makeSection('s1', 'Ch1', 'Scene content')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));

    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(result.current.sceneImagePreviewUrl).toBe('data:image/png;base64,before-stale');

    mockState.project.present.generation = 1;
    rerender();
    mockUnwrap.mockRejectedValueOnce({ name: 'StaleProjectOperationError' });
    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(mockToast.error).not.toHaveBeenCalled();
  });

  it('does nothing when active section has no content', async () => {
    setManuscript([makeSection('s1', 'Ch1', '')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));
    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(mockUnwrap).not.toHaveBeenCalled();
  });

  it('resets sceneImagePreviewUrl when activeSectionId changes', async () => {
    mockUnwrap.mockResolvedValue({ imageKey: 'scene-s1', dataUrl: 'data:image/png;base64,abc' });
    setManuscript([makeSection('s1', 'Ch1', 'Scene one'), makeSection('s2', 'Ch2', 'Scene two')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(result.current.sceneImagePreviewUrl).toBe('data:image/png;base64,abc');

    // Switch section — preview should clear
    act(() => result.current.setActiveSectionId('s2'));
    expect(result.current.sceneImagePreviewUrl).toBeNull();
  });

  it('rejects a pending visualization after the active section changes', async () => {
    let resolveVisualization!: (value: { imageKey: string; dataUrl: string }) => void;
    mockUnwrap.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveVisualization = resolve;
      }),
    );
    setManuscript([makeSection('s1', 'Ch1', 'Scene one'), makeSection('s2', 'Ch2', 'Scene two')]);
    const { result } = renderHook(() => useManuscriptView({ onNavigate }));

    let visualizationRequest!: Promise<void>;
    act(() => {
      visualizationRequest = result.current.handleVisualizeScene();
    });
    act(() => result.current.setActiveSectionId('s2'));
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(result.current.isSceneVisualizing).toBe(false);

    await act(async () => {
      resolveVisualization({ imageKey: 'scene-old', dataUrl: 'data:image/png;base64,old' });
      await visualizationRequest;
    });
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(result.current.isSceneVisualizing).toBe(false);
  });

  it('clears a visualization when the project incarnation changes without changing section', async () => {
    mockUnwrap.mockResolvedValueOnce({
      imageKey: 'scene-before-replacement',
      dataUrl: 'data:image/png;base64,before-replacement',
    });
    setManuscript([makeSection('s1', 'Ch1', 'Scene one')]);
    const { result, rerender } = renderHook(() => useManuscriptView({ onNavigate }));

    await act(async () => {
      await result.current.handleVisualizeScene();
    });
    expect(result.current.sceneImagePreviewUrl).toBe('data:image/png;base64,before-replacement');

    let resolveVisualization!: (value: { imageKey: string; dataUrl: string }) => void;
    mockUnwrap.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveVisualization = resolve;
      }),
    );
    let visualizationRequest!: Promise<void>;
    act(() => {
      visualizationRequest = result.current.handleVisualizeScene();
    });

    act(() => {
      mockState.project.present.generation = 1;
      rerender();
    });
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(result.current.isSceneVisualizing).toBe(false);

    await act(async () => {
      resolveVisualization({
        imageKey: 'scene-after-replacement',
        dataUrl: 'data:image/png;base64,after-replacement',
      });
      await visualizationRequest;
    });
    expect(result.current.sceneImagePreviewUrl).toBeNull();
    expect(result.current.isSceneVisualizing).toBe(false);
  });
});

describe('usePlotBoardAi', () => {
  it('keeps plot-board loading owned by the newest request', async () => {
    let rejectFirst!: (error: unknown) => void;
    let resolveSecond!: (value: { beats: never[]; ragChunkCount: number }) => void;
    mockUnwrap
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectFirst = reject;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
    const { result } = renderHook(() => usePlotBoardAi('A plot summary', []));

    let firstRequest!: Promise<void>;
    let secondRequest!: Promise<void>;
    act(() => {
      firstRequest = result.current.suggestNextBeat();
      secondRequest = result.current.suggestNextBeat();
    });

    await act(async () => {
      rejectFirst(new DOMException('Aborted', 'AbortError'));
      await firstRequest;
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveSecond({ beats: [], ragChunkCount: 0 });
      await secondRequest;
    });
    expect(result.current.isLoading).toBe(false);
  });
});

describe('mentionBefore', () => {
  const wholeSearch = (text: string) => text.match(/([@#])([\w\s]*)$/);

  it.each([
    '@An',
    'Er traf @Anna Berg',
    'In #Husum\nam Abend',
    'a@b #c',
    'mail@x.de und weiter',
    '@',
    '@Größe',
    'kein Zeichen',
    '',
  ])('finds the same as a search through the whole text: %s', (text) => {
    const found = mentionBefore(`${text}. Danach`, text.length);
    expect(found?.index).toBe(wholeSearch(text)?.index);
    expect(found?.[1]).toBe(wholeSearch(text)?.[1]);
    expect(found?.[2]).toBe(wholeSearch(text)?.[2]);
  });

  it('takes a name of 100 characters, and none of 101', () => {
    const longest = `@${'x'.repeat(100)}`;
    expect(mentionBefore(longest, longest.length)?.[2]).toBe('x'.repeat(100));
    expect(mentionBefore(`${longest}x`, longest.length + 1)).toBeNull();
  });

  it('looks back only as far as a name can be long', () => {
    const near = `@Anna ${'x'.repeat(90)}`;
    expect(mentionBefore(near, near.length)?.index).toBe(0);
    const far = `@Anna ${'x'.repeat(100_000)}`;
    expect(mentionBefore(far, far.length)).toBeNull();
  });
});
