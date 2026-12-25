import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManuscriptView } from '../../components/ManuscriptView';
import { settingsActions } from '../../features/settings/settingsSlice';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// QNBS-v3: jsdom has 0-height containers so useVirtualizer renders no items.
// Return all items so section titles appear in the DOM.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, i) => ({
        index: i,
        start: i * 40,
        size: 40,
        key: i,
        lane: 0,
      })),
    getTotalSize: () => count * 40,
    // biome-ignore lint/suspicious/noExplicitAny: test mock
    measureElement: vi.fn((_el: any) => {}),
  }),
}));

const mockProjectData = {
  title: 'Test Story',
  logline: 'A test logline',
  genre: 'Fantasy',
  manuscript: [{ id: 'm1', title: 'Chapter 1', content: 'Hello world.' }],
  outline: [],
  characters: { ids: [], entities: {} },
  worlds: { ids: [], entities: {} },
  compileProfile: null,
  sceneBoardLayout: {},
};

const mockDispatch = vi.fn();
const mockAdvancedEditor = { zenMode: false };
const details = { tab: 'chapter' };
const flags = vi.hoisted(() => ({ enableBinderResearch: false }));
const runCommand = vi.hoisted(() => vi.fn());

const baseContextValue = {
  get detailsTab() {
    return details.tab;
  },
  setDetailsTab: (tab: string) => {
    details.tab = tab;
  },
  language: 'en',
  t: (k: string) => k,
  project: mockProjectData,
  manuscript: [{ id: 'm1', title: 'Chapter 1', content: 'Hello world.' }],
  characters: [],
  worlds: [],
  dispatch: vi.fn(),
  activeSectionId: null,
  setActiveSectionId: vi.fn(),
  activeSection: null,
  activeSectionStats: { wordCount: 0, charCount: 0, readTime: 0 },
  handleContentChange: vi.fn(),
  handleTitleChange: vi.fn(),
  handleAddSection: vi.fn(),
  handleDeleteSection: vi.fn(),
  isLoglineModalOpen: false,
  setIsLoglineModalOpen: vi.fn(),
  loglineSuggestions: [],
  isAiLoading: false,
  handleGenerateLoglines: vi.fn(),
  selectLogline: vi.fn(),
  draggedItem: { current: null },
  dragOverItem: { current: null },
  handleDragSort: vi.fn(),
  handleMoveSection: vi.fn(),
  draggingIndex: null,
  setDraggingIndex: vi.fn(),
  mentions: [],
  mentionPosition: null,
  handleMentionSelect: vi.fn(),
  editorRef: { current: null },
  isProofreading: false,
  handleProofread: vi.fn(),
  proofreadSuggestions: [],
  applyProofreadSuggestion: vi.fn(),
  isSceneVisualizing: false,
  handleVisualizeScene: vi.fn(),
  sceneImagePreviewUrl: null,
};

vi.mock('../../hooks/useManuscriptView', () => ({
  useManuscriptView: vi.fn(() => baseContextValue),
}));

vi.mock('../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => mockDispatch),
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      settings: {
        editorFont: 'serif',
        fontSize: 16,
        lineSpacing: 1.5,
        advancedEditor: mockAdvancedEditor,
      },
      featureFlags: {
        enableCompileWizard: false,
        enableManuscriptResearchSplit: false,
        enableBinderResearch: flags.enableBinderResearch,
        enableVoiceSupport: false,
      },
      versionControl: { snapshots: [], currentBranchId: 'main', branches: [], isPanelOpen: false },
      voice: {
        dictationActive: false,
        transcript: '',
        mode: 'inactive',
        error: null,
        processing: false,
        sttStatus: 'idle',
        ttsStatus: 'idle',
        vadStatus: 'idle',
        wakeWordStatus: 'idle',
        microphonePermission: 'unknown',
      },
    }),
  ),
  useAppSelectorShallow: vi.fn(),
}));

vi.mock('../../hooks/useSpeechRecognition', () => ({
  useSpeechRecognition: vi.fn(() => ({
    isListening: false,
    transcript: '',
    toggleListening: vi.fn(),
    setTranscript: vi.fn(),
  })),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

vi.mock('../../components/BinderPanel', () => ({ BinderPanel: () => <p>research</p> }));

vi.mock('../../contexts/CommandExecutorContext', () => ({
  useCommandExecutor: () => runCommand,
}));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ManuscriptView', () => {
  function renderAt(width: number) {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: width >= Number(/\d+/.exec(query)?.[0]),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    return render(<ManuscriptView onNavigate={vi.fn()} />);
  }

  afterEach(() => {
    details.tab = 'chapter';
    vi.restoreAllMocks();
  });

  it('renders without throwing', () => {
    expect(() => render(<ManuscriptView onNavigate={vi.fn()} />)).not.toThrow();
  });

  it('shows add section button', () => {
    renderAt(1280);
    const items = screen.getAllByText('manuscript.addSection');
    expect(items.length).toBeGreaterThan(0);
  });

  it('shows section title in sidebar', () => {
    renderAt(1280);
    const items = screen.getAllByText('Chapter 1');
    expect(items.length).toBeGreaterThan(0);
  });

  it('shows empty editor prompt when no active section', () => {
    render(<ManuscriptView onNavigate={vi.fn()} />);
    const items = screen.getAllByText('manuscript.select');
    expect(items.length).toBeGreaterThan(0);
  });

  it('shows active section content when section selected', async () => {
    const { useManuscriptView } = await import('../../hooks/useManuscriptView');
    vi.mocked(useManuscriptView).mockReturnValueOnce({
      ...baseContextValue,
      activeSectionId: 'm1',
      activeSection: { id: 'm1', title: 'Chapter 1', content: 'Hello world.' },
      activeSectionStats: { wordCount: 2, charCount: 11, readTime: 0 },
    } as never);
    render(<ManuscriptView onNavigate={vi.fn()} />);
    // Title field shows active section title
    const titleInputs = screen.getAllByDisplayValue('Chapter 1');
    expect(titleInputs.length).toBeGreaterThan(0);
  });

  it('shows word count stats for active section', async () => {
    const { useManuscriptView } = await import('../../hooks/useManuscriptView');
    vi.mocked(useManuscriptView).mockReturnValueOnce({
      ...baseContextValue,
      activeSectionId: 'm1',
      activeSection: { id: 'm1', title: 'Chapter 1', content: 'Hello world.' },
      activeSectionStats: { wordCount: 2, charCount: 11, readTime: 1 },
    } as never);
    renderAt(1600);
    expect(screen.getAllByText('manuscript.inspector.statsTitle').length).toBeGreaterThan(0);
  });

  describe('side panels', () => {
    const button = (name: string) => screen.getByRole('button', { name });

    it('shows the chapters and keeps the details closed until asked for', async () => {
      renderAt(1280);
      expect(screen.getByText('Chapter 1')).toBeInTheDocument();
      expect(screen.queryByText('manuscript.inspector.charCount')).toBeNull();
      await userEvent.click(button('manuscript.inspector.title'));
      expect(screen.getByText('manuscript.inspector.charCount')).toBeInTheDocument();
      expect(button('manuscript.inspector.title')).toHaveAttribute('aria-pressed', 'true');
    });

    it('opens the search from the bar above the text', async () => {
      renderAt(1280);
      await userEvent.click(button('common.search'));
      expect(runCommand).toHaveBeenCalledWith('global-open-command-palette');
    });

    it('keeps chapters and research apart where research is switched on', async () => {
      flags.enableBinderResearch = true;
      try {
        renderAt(1280);
        expect(screen.getByText('Chapter 1')).toBeInTheDocument();
        await userEvent.click(screen.getByRole('tab', { name: 'manuscript.binder.tab' }));
        expect(screen.getByText('research')).toBeInTheDocument();
        expect(screen.queryByText('Chapter 1')).toBeNull();
      } finally {
        flags.enableBinderResearch = false;
      }
    });

    it('shows all three columns where there is room', () => {
      renderAt(1600);
      expect(screen.getByText('manuscript.inspector.charCount')).toBeInTheDocument();
    });

    it('gives the whole width to the text when the chapters are closed', async () => {
      renderAt(1280);
      await userEvent.click(button('manuscript.navigator.title'));
      expect(screen.queryByText('Chapter 1')).toBeNull();
    });

    it('leaves only the text and the way out in focus mode, which is the switch in the settings', async () => {
      mockAdvancedEditor.zenMode = true;
      renderAt(1600);
      expect(screen.queryByText('Chapter 1')).toBeNull();
      expect(screen.queryByText('manuscript.inspector.charCount')).toBeNull();
      expect(button('manuscript.zenMode.label')).toHaveAttribute('aria-pressed', 'true');
      await userEvent.click(button('manuscript.zenMode.label'));
      expect(mockDispatch).toHaveBeenCalledWith(
        settingsActions.setAdvancedEditor({ zenMode: false }),
      );
      mockAdvancedEditor.zenMode = false;
    });

    it('shows the details in place of the chapters where only two columns fit', async () => {
      renderAt(1100);
      await userEvent.click(button('manuscript.inspector.title'));
      expect(screen.queryByText('Chapter 1')).toBeNull();
      expect(screen.getByText('manuscript.inspector.charCount')).toBeInTheDocument();
      await userEvent.click(button('manuscript.navigator.title'));
      expect(screen.getByText('Chapter 1')).toBeInTheDocument();
      expect(screen.queryByText('manuscript.inspector.charCount')).toBeNull();
    });

    it('leaves the cursor in a field of the details drawer when the project changes', async () => {
      details.tab = 'project';
      const view = renderAt(820);
      await userEvent.click(button('manuscript.inspector.title'));
      const field = screen
        .getAllByRole('dialog')
        .flatMap((drawer) => within(drawer).queryAllByRole('textbox'))[0];
      if (!field) throw new Error('no field');
      field.focus();
      view.rerender(<ManuscriptView onNavigate={vi.fn()} />);
      expect(field).toHaveFocus();
    });

    it('opens the chapters as a drawer on a tablet and closes it after the choice', async () => {
      renderAt(820);
      expect(screen.queryByText('Chapter 1')).toBeNull();
      await userEvent.click(button('manuscript.navigator.title'));
      const [drawer] = screen.getAllByRole('dialog');
      if (!drawer) throw new Error('no drawer');
      await userEvent.click(within(drawer).getByRole('button', { name: 'outline.selectSection' }));
      expect(baseContextValue.setActiveSectionId).toHaveBeenCalledWith('m1');
      expect(screen.queryByText('Chapter 1')).toBeNull();
    });

    it('names the chapter and its place on the phone and opens the list from below', async () => {
      const { useManuscriptView } = await import('../../hooks/useManuscriptView');
      const atChapter = {
        ...baseContextValue,
        activeSectionId: 'm1',
        activeSection: { id: 'm1', title: 'Chapter 1', content: 'Hello world.' },
      };
      const usual = vi.mocked(useManuscriptView).getMockImplementation();
      vi.mocked(useManuscriptView).mockReturnValue(atChapter as never);
      try {
        renderAt(390);
        const opener = screen.getByRole('button', {
          name: /^Chapter 1\s*manuscript\.navigator\.position$/,
        });
        expect(opener).toHaveAttribute('aria-expanded', 'false');
        await userEvent.click(opener);
        expect(opener).toHaveAttribute('aria-expanded', 'true');
        const [sheet] = screen.getAllByRole('dialog');
        if (!sheet) throw new Error('no sheet');
        expect(sheet).toHaveClass('bottom-0', 'translate-y-0');
        await userEvent.click(within(sheet).getByRole('button', { name: 'outline.selectSection' }));
        expect(opener).toHaveAttribute('aria-expanded', 'false');
        expect(sheet).toHaveClass('translate-y-full');
      } finally {
        vi.mocked(useManuscriptView).mockReset();
        if (usual) vi.mocked(useManuscriptView).mockImplementation(usual);
      }
    });

    it('keeps the closed drawers apart, out of reach and outside the text in every direction', () => {
      renderAt(820);
      const drawers = screen.getAllByRole('dialog');
      expect(new Set(drawers.map((d) => d.getAttribute('aria-labelledby'))).size).toBe(2);
      expect(drawers.map((d) => d.hasAttribute('inert'))).toEqual([true, true]);
      expect(drawers[0]).toHaveClass('-translate-x-full', 'rtl:translate-x-full');
      expect(drawers[1]).toHaveClass('translate-x-full', 'rtl:-translate-x-full');
    });
  });
});
