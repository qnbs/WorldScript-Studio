import { render, renderHook, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from '../../components/CommandPalette';
import { useCommandPalette } from '../../hooks/useCommandPalette';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { getLocalAiSuggestions } from '../../services/commands/aiSuggestions';
import { buildPaletteCommandModels } from '../../services/commands/commandBuilder';
import type { PaletteCommandModel } from '../../services/commands/commandTypes';
import { loadPalettePreferences } from '../../services/commands/palettePreferences';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => vi.fn()),
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      settings: {
        theme: 'dark',
        appearancePreset: 'default',
        aiMode: 'hybrid',
        editorFont: 'serif',
        fontSize: 16,
        lineSpacing: 1.5,
        aiCreativity: 'Balanced',
        advancedAi: {},
        accessibility: {
          liveRegionVerbosity: 'full',
          highContrast: false,
          reducedMotion: false,
          largeText: false,
        },
        advancedEditor: {
          distractionFree: false,
          typewriterMode: false,
          zenMode: false,
          focusMode: false,
        },
        collaboration: { webrtcSignalingUrls: [] },
        featureFlags: {},
      },
      featureFlags: { enableCompileWizard: false, enableManuscriptResearchSplit: false },
      project: {
        present: {
          data: {
            id: 'p1',
            title: 'My Story',
            manuscript: [],
            characters: { ids: [], entities: {} },
            worlds: { ids: [], entities: {} },
          },
        },
      },
    }),
  ),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    language: 'en',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('../../hooks/useSpeechRecognition', () => ({
  useSpeechRecognition: vi.fn(() => ({
    isSupported: true,
    isListening: false,
    transcript: '',
    toggleListening: vi.fn(),
    stopListening: vi.fn(),
    setTranscript: vi.fn(),
  })),
}));

vi.mock('../../hooks/useFocusTrap', () => ({
  useFocusTrap: vi.fn(),
}));

vi.mock('../../services/commands/buildPaletteCommandModels', () => ({
  buildPaletteCommandModels: vi.fn(() => []),
}));

vi.mock('../../services/commands/commandBuilder', () => ({
  buildPaletteCommandModels: vi.fn(() => []),
}));

vi.mock('../../services/commands/palettePreferences', () => ({
  loadPalettePreferences: vi.fn(() => ({ pinnedIds: [], recentIds: [] })),
  recordRecentCommand: vi.fn(),
  togglePinnedCommand: vi.fn(),
}));

vi.mock('../../services/commands/aiSuggestions', () => ({
  getLocalAiSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/commands/effectiveTheme', () => ({
  getEffectiveTheme: vi.fn((t: string) => t),
}));

vi.mock('../../services/commands/wordCountApprox', () => ({
  approximateManuscriptWordCount: vi.fn(() => 0),
}));

vi.mock('../../services/commands/fuzzyScore', () => ({
  highlightSubsequence: vi.fn((text: string) => [{ text, match: false }]),
  normalizeSearch: vi.fn((s: string) => s),
  scoreAgainstQuery: vi.fn(() => 0),
}));

// QNBS-v3: jsdom has 0-height containers, so render every virtualized palette row for class assertions.
vi.mock('@tanstack/react-virtual', () => ({
  defaultRangeExtractor: ({ start, end }: { start: number; end: number }) =>
    Array.from({ length: end - start + 1 }, (_, i) => start + i),
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, i) => ({
        index: i,
        start: i * 64,
        size: 64,
        key: i,
        lane: 0,
      })),
    getTotalSize: () => count * 64,
    measureElement: vi.fn((_element: unknown) => {}),
    scrollToIndex: vi.fn(),
  }),
}));

vi.mock('../../features/featureFlags/featureFlagsSlice', () => ({
  selectFeatureFlags: vi.fn((s: { featureFlags: unknown }) => s.featureFlags),
}));

vi.mock('../../features/project/projectSelectors', () => ({
  selectProjectData: vi.fn(
    (s: { project: { present: { data: unknown } } }) => s.project.present.data,
  ),
  selectAllCharacters: vi.fn(() => []),
  selectAllWorlds: vi.fn(() => []),
}));

const mockOnClose = vi.fn();
const mockOnNavigate = vi.fn();

// QNBS-v3: keep the default empty-list mock for the smoke tests; populated per-test below.
afterEach(() => {
  vi.mocked(buildPaletteCommandModels).mockReturnValue([]);
  vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: [], recentIds: [] });
  vi.mocked(getLocalAiSuggestions).mockReturnValue([]);
});

const makeCommand = (id: string, title: string): PaletteCommandModel => ({
  id,
  title,
  categoryLabel: 'palette.category.global',
  category: 'global',
  icon: null,
  keywords: [],
  run: vi.fn(),
});

const makeCommands = (n: number): PaletteCommandModel[] =>
  Array.from({ length: n }, (_, i) => makeCommand(`cmd-${i}`, `Command ${i}`));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CommandPalette', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <CommandPalette
        isOpen={false}
        onClose={mockOnClose}
        onNavigate={mockOnNavigate}
        currentView="dashboard"
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows search input when open', () => {
    render(
      <CommandPalette
        isOpen={true}
        onClose={mockOnClose}
        onNavigate={mockOnNavigate}
        currentView="dashboard"
      />,
    );
    const inputs = screen.getAllByPlaceholderText('palette.placeholder');
    expect(inputs.length).toBeGreaterThan(0);
  });

  it('shows the palette aria-label when open', () => {
    render(
      <CommandPalette
        isOpen={true}
        onClose={mockOnClose}
        onNavigate={mockOnNavigate}
        currentView="dashboard"
      />,
    );
    expect(screen.getByRole('dialog', { name: 'palette.ariaLabel' })).toBeTruthy();
  });

  it('renders without throwing when open', () => {
    expect(() =>
      render(
        <CommandPalette
          isOpen={true}
          onClose={mockOnClose}
          onNavigate={mockOnNavigate}
          currentView="writer"
        />,
      ),
    ).not.toThrow();
  });

  // QNBS-v3: prevent accessible-contrast regressions in inactive and selected palette tokens.
  it('keeps populated option states on the accessible palette theme tokens', async () => {
    const user = userEvent.setup();
    const pinnedCommand = {
      ...makeCommand('cmd-pinned', 'Pinned command'),
      id: 'cmd-pinned',
      title: 'Pinned command',
      shortcutDisplay: ['Ctrl', 'P'],
    };
    const suggestedCommand = {
      ...makeCommand('cmd-suggested', 'Suggested command'),
      id: 'cmd-suggested',
      title: 'Suggested command',
      shortcutDisplay: ['Ctrl', 'S'],
    };
    const regularCommand = {
      ...makeCommand('cmd-regular', 'Regular command'),
      id: 'cmd-regular',
      title: 'Regular command',
      shortcutDisplay: ['Ctrl', 'R'],
    };
    vi.mocked(buildPaletteCommandModels).mockReturnValue([
      pinnedCommand,
      suggestedCommand,
      regularCommand,
    ]);
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: ['cmd-pinned'], recentIds: [] });
    vi.mocked(getLocalAiSuggestions).mockReturnValue([
      { id: 'cmd-suggested', reasonKey: 'palette.reason.x' },
    ]);

    render(
      <CommandPalette
        isOpen={true}
        onClose={mockOnClose}
        onNavigate={mockOnNavigate}
        currentView="dashboard"
      />,
    );

    expect(screen.getByText('palette.section.suggestions')).toHaveClass(
      'text-[var(--sc-text-secondary)]',
    );
    const suggestedOption = screen.getByRole('option', { name: /Suggested command/ });
    expect(suggestedOption).toHaveClass('bg-[var(--sc-accent-hover)]');
    expect(screen.getByText('palette.reason.x')).toHaveClass('text-[var(--sc-text-on-accent)]');
    expect(within(suggestedOption).getByText('Ctrl')).toHaveClass(
      'text-[var(--sc-text-on-accent)]',
    );

    const pinnedOption = screen.getByRole('option', { name: /Pinned command/ });
    expect(within(pinnedOption).getByText('palette.pin.badge')).toHaveClass(
      'text-[var(--sc-text-secondary)]',
    );
    expect(within(pinnedOption).getByText('Ctrl')).toHaveClass('text-[var(--sc-text-secondary)]');

    await user.hover(pinnedOption);

    expect(suggestedOption).toHaveClass('text-[var(--sc-text-primary)]');
    expect(screen.getByText('palette.reason.x')).toHaveClass('text-[var(--sc-text-secondary)]');
    expect(within(suggestedOption).getByText('Ctrl')).toHaveClass(
      'text-[var(--sc-text-secondary)]',
    );
    expect(pinnedOption).toHaveClass('bg-[var(--sc-accent-hover)]');
    expect(within(pinnedOption).getByText('palette.pin.badge')).toHaveClass(
      'text-[var(--sc-text-on-accent)]',
    );
    expect(within(pinnedOption).getByText('Ctrl')).toHaveClass('text-[var(--sc-text-on-accent)]');
  });

  // QNBS-v3: the virtualized refactor flattens blocks into a single row list. Verify the hook's
  // row model deterministically (no DOM/layout): headings + options interleaved, with a stable
  // option-index → row-index map so the virtualizer can scroll the keyboard selection into view.
  it('builds a flattened heading+option row model with a stable option-index map', () => {
    vi.mocked(buildPaletteCommandModels).mockReturnValue(makeCommands(60));
    const { result } = renderHook(() =>
      useCommandPalette({
        isOpen: true,
        onClose: mockOnClose,
        onNavigate: mockOnNavigate,
        currentView: 'dashboard',
      }),
    );
    const headings = result.current.rows.filter((r) => r.kind === 'heading');
    const options = result.current.rows.filter((r) => r.kind === 'option');
    expect(headings.length).toBe(1);
    expect(options.length).toBe(60);
    expect(result.current.flatItems.length).toBe(60);
    // Row 0 is the section heading, so option index 0 lives at row index 1.
    expect(result.current.optionIndexToRowIndex.get(0)).toBe(1);
    expect(result.current.optionIndexToRowIndex.get(59)).toBe(60);
  });

  it('keeps the highlighted command selected by id across a pin reorder', () => {
    vi.mocked(buildPaletteCommandModels).mockReturnValue(makeCommands(5));
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: [], recentIds: [] });
    const { result } = renderHook(() =>
      useCommandPalette({
        isOpen: true,
        onClose: mockOnClose,
        onNavigate: mockOnNavigate,
        currentView: 'dashboard',
      }),
    );
    // Highlight cmd-2, then capture its id.
    act(() => result.current.setSelectedIndex(2));
    const highlightedId = result.current.flatItems[result.current.selectedIndex]?.item.id;
    expect(highlightedId).toBe('cmd-2');
    // Pinning cmd-4 reorders it to the top; selection must follow cmd-2, not stay at index 2.
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: ['cmd-4'], recentIds: [] });
    act(() => result.current.togglePin('cmd-4'));
    expect(result.current.flatItems[result.current.selectedIndex]?.item.id).toBe('cmd-2');
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: [], recentIds: [] });
  });

  it('dedupes a command that is both suggested and pinned (appears once)', () => {
    vi.mocked(buildPaletteCommandModels).mockReturnValue(makeCommands(5));
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: ['cmd-1'], recentIds: [] });
    // cmd-1 is also surfaced as an AI suggestion — it must not appear twice.
    vi.mocked(getLocalAiSuggestions).mockReturnValue([
      { id: 'cmd-1', reasonKey: 'palette.reason.x' },
    ]);
    const { result } = renderHook(() =>
      useCommandPalette({
        isOpen: true,
        onClose: mockOnClose,
        onNavigate: mockOnNavigate,
        currentView: 'dashboard',
      }),
    );
    const ids = result.current.flatItems.map((fi) => fi.item.id);
    expect(ids.filter((id) => id === 'cmd-1').length).toBe(1);
    vi.mocked(loadPalettePreferences).mockReturnValue({ pinnedIds: [], recentIds: [] });
    vi.mocked(getLocalAiSuggestions).mockReturnValue([]);
  });

  // #1261: a mic start waiting for the Web Speech consent dialog has not reported listening yet; closing must stop it too.
  it('closing the palette stops the mic even before it reports listening', () => {
    const speech = vi.mocked(useSpeechRecognition);
    const original = speech.getMockImplementation();
    const stopListening = vi.fn();
    speech.mockReturnValue({
      isSupported: true,
      isListening: false,
      transcript: '',
      toggleListening: vi.fn(),
      stopListening,
      setTranscript: vi.fn(),
    } as unknown as ReturnType<typeof useSpeechRecognition>);
    try {
      const { rerender } = renderHook(
        (isOpen: boolean) =>
          useCommandPalette({
            isOpen,
            onClose: mockOnClose,
            onNavigate: mockOnNavigate,
            currentView: 'dashboard',
          }),
        { initialProps: true },
      );
      expect(stopListening).not.toHaveBeenCalled();
      rerender(false);
      expect(stopListening).toHaveBeenCalledTimes(1);
    } finally {
      if (original) speech.mockImplementation(original);
    }
  });
});
