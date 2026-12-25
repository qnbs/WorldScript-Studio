/**
 * Tests for components/manuscript/InspectorPanel.tsx
 * QNBS-v3: Mocks ManuscriptViewContext + Redux hooks; tests inspector sections,
 *          stats, proofread, visualize, snapshot history, logline modal.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createContext, useContext, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockDispatch = vi.fn();

let mockWritingStats: boolean | undefined = true;
let mockVersions: object[] = [];

vi.mock('../../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => mockDispatch),
  // sectionSnapshots = [] (selectCurrentBranchSnapshots is mocked); settings drive the stats card.
  useAppSelector: vi.fn((selector: (state: unknown) => unknown) =>
    selector({ settings: { advancedEditor: { writingStats: mockWritingStats } } }),
  ),
}));

vi.mock('../../../features/versionControl/versionControlSlice', () => ({
  selectCurrentBranchSnapshots: vi.fn(() => mockVersions),
  decompressManuscript: vi.fn(() => [{ content: 'as it was' }]),
  versionControlActions: {
    createSnapshot: vi.fn((p: unknown) => ({ type: 'versionControl/createSnapshot', payload: p })),
  },
}));

vi.mock('../../../features/project/projectSlice', () => ({
  projectActions: {
    updateTitle: vi.fn((v: string) => ({ type: 'project/updateTitle', payload: v })),
    updateLogline: vi.fn((v: string) => ({ type: 'project/updateLogline', payload: v })),
    updateManuscriptSection: vi.fn((v: unknown) => ({
      type: 'project/updateManuscriptSection',
      payload: v,
    })),
  },
}));

vi.mock('../../../features/project/sectionRestoreHelpers', () => ({
  partialStorySectionFromSnapshot: vi.fn((s: unknown) => s),
}));

const mockHandleGenerateLoglines = vi.fn();
const mockHandleProofread = vi.fn();
const mockHandleVisualizeScene = vi.fn();
const mockSelectLogline = vi.fn();
const mockApplyProofreadSuggestion = vi.fn();
const mockDismissProofreadSuggestion = vi.fn();
const mockSetIsLoglineModalOpen = vi.fn();

let mockIsAiLoading = false;
let mockIsProofreading = false;
let mockIsProofread = false;
let mockIsSceneVisualizing = false;
let mockIsLoglineModalOpen = false;
let mockActiveSection: { id: string; title: string; content: string } | null = null;
let mockLoglineSuggestions: string[] = [];
let mockProofreadSuggestions: Array<{ original: string; suggestion: string; explanation: string }> =
  [];
let mockSceneImagePreviewUrl: string | null = null;

type DetailsTab = 'chapter' | 'ai' | 'project';
const DetailsTabContext = createContext<{
  detailsTab: DetailsTab;
  setDetailsTab: (tab: DetailsTab) => void;
}>({ detailsTab: 'chapter', setDetailsTab: () => {} });

vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({
    t: (k: string, args?: Record<string, string>) => (args ? `${k}:${JSON.stringify(args)}` : k),
    ...useContext(DetailsTabContext),
    language: 'de',
    project: { title: 'My Novel', logline: 'A great story.' },
    manuscript: [{ id: 'sec-1', title: 'Chapter 1', content: 'content' }],
    activeSectionId: mockActiveSection?.id ?? null,
    activeSection: mockActiveSection,
    activeSectionStats: { wordCount: 1500, charCount: 8000, readTime: 6 },
    isLoglineModalOpen: mockIsLoglineModalOpen,
    setIsLoglineModalOpen: mockSetIsLoglineModalOpen,
    loglineSuggestions: mockLoglineSuggestions,
    isAiLoading: mockIsAiLoading,
    handleGenerateLoglines: mockHandleGenerateLoglines,
    selectLogline: mockSelectLogline,
    isProofreading: mockIsProofreading,
    handleProofread: mockHandleProofread,
    proofreadSuggestions: mockProofreadSuggestions,
    isProofread: mockIsProofread,
    applyProofreadSuggestion: mockApplyProofreadSuggestion,
    dismissProofreadSuggestion: mockDismissProofreadSuggestion,
    isSceneVisualizing: mockIsSceneVisualizing,
    handleVisualizeScene: mockHandleVisualizeScene,
    sceneImagePreviewUrl: mockSceneImagePreviewUrl,
  }),
}));

vi.mock('../../../components/ui/DebouncedInput', () => ({
  DebouncedInput: ({
    id,
    value,
    onDebouncedChange,
    placeholder,
  }: {
    id: string;
    value: string;
    onDebouncedChange: (value: string) => void;
    placeholder?: string;
  }) => (
    <input
      id={id}
      defaultValue={value}
      placeholder={placeholder}
      onChange={(event) => onDebouncedChange(event.target.value)}
    />
  ),
}));

vi.mock('../../../components/ui/DebouncedTextarea', () => ({
  DebouncedTextarea: ({
    id,
    value,
    onDebouncedChange,
    placeholder,
  }: {
    id: string;
    value: string;
    onDebouncedChange: (value: string) => void;
    placeholder?: string;
  }) => (
    <textarea
      id={id}
      defaultValue={value}
      placeholder={placeholder}
      onChange={(event) => onDebouncedChange(event.target.value)}
    />
  ),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { InspectorPanel } from '../../../components/manuscript/InspectorPanel';
import { decompressManuscript } from '../../../features/versionControl/versionControlSlice';

function Panel({ start = 'chapter' }: { start?: DetailsTab }) {
  const [detailsTab, setDetailsTab] = useState(start);
  return (
    <DetailsTabContext value={{ detailsTab, setDetailsTab }}>
      <InspectorPanel />
    </DetailsTabContext>
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('InspectorPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAiLoading = false;
    mockIsProofreading = false;
    mockIsProofread = false;
    mockVersions = [];
    mockWritingStats = true;
    mockIsSceneVisualizing = false;
    mockIsLoglineModalOpen = false;
    mockActiveSection = null;
    mockLoglineSuggestions = [];
    mockProofreadSuggestions = [];
    mockSceneImagePreviewUrl = null;
  });

  const CHAPTER = { id: 'sec-1', title: 'Chapter 1', content: 'some content here' };
  const tab = (name: string) => screen.getByRole('tab', { name: `manuscript.details.${name}` });

  describe('tabs', () => {
    it('keeps the chapter, the AI help and the project apart', async () => {
      const user = userEvent.setup();
      render(<Panel />);
      expect(screen.getByText('manuscript.inspector.statsTitle')).toBeInTheDocument();
      expect(screen.queryByText('manuscript.grammar.checkButton')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('dashboard.details.projectTitle')).not.toBeInTheDocument();

      await user.click(tab('ai'));
      expect(screen.getByText('manuscript.grammar.checkButton')).toBeInTheDocument();
      expect(screen.queryByText('manuscript.inspector.statsTitle')).not.toBeInTheDocument();

      await user.click(tab('project'));
      expect(screen.getByLabelText('dashboard.details.projectTitle')).toHaveValue('My Novel');
      expect(screen.getByLabelText('dashboard.details.logline')).toHaveValue('A great story.');
      expect(screen.getByRole('tabpanel', { name: 'manuscript.details.project' })).toBeVisible();
    });

    it('moves with the arrow keys, Home and End, and takes the focus along', async () => {
      const user = userEvent.setup();
      render(<Panel />);
      await user.click(tab('chapter'));
      for (const [key, name] of [
        ['{ArrowRight}', 'ai'],
        ['{End}', 'project'],
        ['{ArrowRight}', 'chapter'],
        ['{ArrowLeft}', 'project'],
        ['{Home}', 'chapter'],
        ['x', 'chapter'],
      ] as const) {
        await user.keyboard(key);
        expect(tab(name)).toHaveFocus();
        expect(tab(name)).toHaveAttribute('aria-selected', 'true');
      }
      expect(tab('ai')).toHaveAttribute('tabindex', '-1');
    });

    it('turns the arrow keys around where text runs from right to left', async () => {
      const user = userEvent.setup();
      render(
        <div style={{ direction: 'rtl' }}>
          <Panel />
        </div>,
      );
      await user.click(tab('chapter'));
      await user.keyboard('{ArrowLeft}');
      expect(tab('ai')).toHaveFocus();
    });
  });

  describe('chapter', () => {
    it('shows the figures written as in the language of the app', () => {
      render(<Panel />);
      expect(screen.getByText('1.500')).toBeInTheDocument();
      expect(screen.getByText('8.000')).toBeInTheDocument();
      expect(screen.getByText(/readTimeValue:.*"6"/)).toBeInTheDocument();
    });

    it('hides the figures when Writing Statistics is off (#818)', () => {
      mockWritingStats = false;
      render(<Panel />);
      expect(screen.queryByText('manuscript.inspector.statsTitle')).not.toBeInTheDocument();
    });

    it('saves a version, and says when there is none yet', async () => {
      mockActiveSection = CHAPTER;
      render(<Panel />);
      expect(screen.getByText('manuscript.sectionHistory.empty')).toBeInTheDocument();
      await userEvent.click(screen.getByText('manuscript.sectionHistory.saveSnapshot'));
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'versionControl/createSnapshot',
        payload: expect.objectContaining({ sectionId: 'sec-1' }),
      });
    });

    it('changes nothing when a version holds no chapter', async () => {
      vi.mocked(decompressManuscript).mockReturnValueOnce([]);
      mockActiveSection = CHAPTER;
      mockVersions = [
        { id: 'v1', sectionId: 'sec-1', label: 'Empty', timestamp: 0, manuscriptSnapshot: 'x' },
      ];
      render(<Panel />);
      await userEvent.click(screen.getByText('manuscript.sectionHistory.restore'));
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('lists only versions of this chapter and brings one back', async () => {
      const version = { timestamp: Date.UTC(2026, 11, 18), manuscriptSnapshot: 'packed' };
      mockActiveSection = CHAPTER;
      mockVersions = [
        { ...version, id: 'v1', sectionId: 'sec-1', label: 'First draft' },
        { ...version, id: 'v2', sectionId: 'sec-2', label: 'Another chapter' },
      ];
      render(<Panel />);
      expect(screen.getByText('First draft')).toBeInTheDocument();
      expect(screen.queryByText('Another chapter')).not.toBeInTheDocument();
      await userEvent.click(screen.getByText('manuscript.sectionHistory.restore'));
      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'project/updateManuscriptSection',
        payload: { id: 'sec-1', changes: { content: 'as it was' } },
      });
    });
  });

  it('stores the title and the logline of the book', () => {
    render(<Panel start="project" />);
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('dashboard.details.projectTitle', 'Watt');
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'project/updateTitle', payload: 'Watt' });
    type('dashboard.details.logline', 'Die Flut kommt.');
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: 'project/updateLogline',
      payload: 'Die Flut kommt.',
    });
  });

  describe('AI help', () => {
    it.each([
      ['manuscript.grammar.checkButton', mockHandleProofread],
      ['manuscript.visualize.button', mockHandleVisualizeScene],
      ['manuscript.ai.logline', mockHandleGenerateLoglines],
    ])('starts %s', async (name, start) => {
      mockActiveSection = CHAPTER;
      render(<Panel start="ai" />);
      await userEvent.click(screen.getByText(name));
      expect(start).toHaveBeenCalledOnce();
    });

    it('does not offer help with a chapter that has no text', () => {
      mockActiveSection = { ...CHAPTER, content: '  ' };
      render(<Panel start="ai" />);
      const button = (name: string) => screen.getByRole('button', { name: new RegExp(name) });
      expect(button('manuscript.grammar.checkButton')).toBeDisabled();
      expect(button('manuscript.visualize.button')).toBeDisabled();
      expect(button('manuscript.ai.logline')).toBeEnabled();
    });

    it('lets every suggestion be applied or discarded', async () => {
      mockProofreadSuggestions = [
        { original: 'teh', suggestion: 'the', explanation: 'Typo correction' },
        { original: 'adn', suggestion: 'and', explanation: 'Another typo' },
      ];
      render(<Panel start="ai" />);
      expect(screen.getByText('manuscript.ai.suggestions:{"count":"2"}')).toBeInTheDocument();
      expect(screen.getByText('teh').tagName).toBe('DEL');
      expect(screen.getByText('the').tagName).toBe('INS');
      expect(screen.getByText('Typo correction')).toBeInTheDocument();
      await userEvent.click(screen.getAllByText('manuscript.ai.apply')[1] as HTMLElement);
      expect(mockApplyProofreadSuggestion).toHaveBeenCalledWith(1);
      await userEvent.click(screen.getAllByText('manuscript.ai.discard')[0] as HTMLElement);
      expect(mockDismissProofreadSuggestion).toHaveBeenCalledWith(0);
    });

    it('says when a check found nothing', () => {
      mockIsProofread = true;
      render(<Panel start="ai" />);
      expect(screen.getByText('manuscript.ai.noSuggestions')).toBeInTheDocument();
    });

    it('announces that the AI is working', () => {
      mockIsAiLoading = true;
      render(<Panel start="ai" />);
      const said = screen.getAllByRole('status').map((element) => element.textContent);
      expect(said).toContain('manuscript.inspector.aiWorkingStatus');
    });

    it('shows the picture of the scene', () => {
      mockSceneImagePreviewUrl = 'data:image/png;base64,abc123';
      const { container } = render(<Panel start="ai" />);
      expect(container.querySelector('img')).toHaveAttribute('src', mockSceneImagePreviewUrl);
    });

    it('offers loglines to choose from', async () => {
      mockIsLoglineModalOpen = true;
      mockLoglineSuggestions = ['A hero rises.', 'The end is near.'];
      render(<Panel start="ai" />);
      await userEvent.click(screen.getByText('The end is near.'));
      expect(mockSelectLogline).toHaveBeenCalledWith('The end is near.');
    });

    it('closes the loglines with Escape', () => {
      mockIsLoglineModalOpen = true;
      render(<Panel start="ai" />);
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(mockSetIsLoglineModalOpen).toHaveBeenCalledWith(false);
    });

    it('says when no logline came back', () => {
      mockIsLoglineModalOpen = true;
      render(<Panel start="ai" />);
      expect(screen.getByText('outline.error.generationFailed')).toBeInTheDocument();
    });
  });
});
