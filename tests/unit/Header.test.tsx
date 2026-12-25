import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../../components/Header';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockDispatch = vi.fn();
let mockChapters: object[] = [];

vi.mock('../../app/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      project: { past: [], future: [], present: { data: { manuscript: mockChapters } } },
      status: { saving: 'idle' },
      settings: {},
      featureFlags: { enableVoiceSupport: false },
    }),
  ),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

// QNBS-v3: Header uses useVoice; mock it to avoid voiceSlice selector reading undefined state.
vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    startListening: vi.fn(),
    stopListening: vi.fn(),
    isListening: false,
    mode: 'idle',
    isAvailable: false,
  }),
}));

vi.mock('../../features/project/projectSelectors', () => ({
  selectProjectData: (state: { project?: { present?: { data?: unknown } } }) =>
    state.project?.present?.data ?? null,
  selectCanUndo: () => true,
  selectCanRedo: () => false,
}));

vi.mock('redux-undo', () => ({
  // QNBS-v3: undoable is the default export; app/store.ts calls it. Passthrough keeps module load clean.
  default: (reducer: unknown) => reducer,
  ActionCreators: {
    undo: () => ({ type: '@@redux-undo/UNDO' }),
    redo: () => ({ type: '@@redux-undo/REDO' }),
  },
}));

vi.mock('../../constants', () => ({
  ICONS: {
    SIDEBAR_OPEN: null,
    UNDO: null,
    REDO: null,
    SEARCH: null,
    WRITER: null,
    LIGHTNING_BOLT: null,
  },
}));

// Silence import errors for complex sub-components
vi.mock('../../components/ui/SaveStatusIndicator', () => ({
  SaveStatusIndicator: () => null,
}));

vi.mock('../../components/ui/Tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const defaultProps = {
  currentView: 'dashboard' as const,
  setIsSidebarOpen: vi.fn(),
  isSidebarOpen: false,
  onOpenPalette: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
describe('Header', () => {
  it.each([
    ['manuscript', 1, 0],
    ['manuscript', 0, 1],
    ['dashboard', 1, 1],
  ] as const)('in %s with %i chapters there are %i headers', (currentView, chapters, headers) => {
    mockChapters = Array.from({ length: chapters }, () => ({}));
    render(<Header {...defaultProps} currentView={currentView} />);
    expect(screen.queryAllByRole('banner')).toHaveLength(headers);
    mockChapters = [];
  });

  it('renders without throwing', () => {
    expect(() => render(<Header {...defaultProps} />)).not.toThrow();
  });

  it('renders a header element', () => {
    const { container } = render(<Header {...defaultProps} />);
    expect(container.querySelector('header')).toBeTruthy();
  });

  it('shows the undo button', () => {
    render(<Header {...defaultProps} />);
    expect(screen.getByLabelText('common.undo')).toBeTruthy();
  });

  it('shows the redo button', () => {
    render(<Header {...defaultProps} />);
    expect(screen.getByLabelText('common.redo')).toBeTruthy();
  });

  it('shows the command palette button', () => {
    render(<Header {...defaultProps} />);
    expect(screen.getByLabelText('palette.placeholder')).toBeTruthy();
  });

  it('calls onOpenPalette when palette button is clicked', async () => {
    const user = userEvent.setup();
    const onOpenPalette = vi.fn();
    render(<Header {...defaultProps} onOpenPalette={onOpenPalette} />);
    await user.click(screen.getByLabelText('palette.placeholder'));
    expect(onOpenPalette).toHaveBeenCalled();
  });

  it('calls setIsSidebarOpen when menu button is clicked', async () => {
    const user = userEvent.setup();
    const setIsSidebarOpen = vi.fn();
    render(<Header {...defaultProps} setIsSidebarOpen={setIsSidebarOpen} />);
    await user.click(screen.getByLabelText('header.openMenu'));
    expect(setIsSidebarOpen).toHaveBeenCalled();
  });

  it('dispatches undo when undo button is clicked', async () => {
    const user = userEvent.setup();
    render(<Header {...defaultProps} />);
    await user.click(screen.getByLabelText('common.undo'));
    expect(mockDispatch).toHaveBeenCalled();
  });

  it('renders the header bar on a solid surface token, without backdrop-blur', () => {
    const { container } = render(<Header {...defaultProps} />);
    const className = container.querySelector('header')?.className ?? '';
    // QNBS-v3: an exact token match (not a substring check) — a substring check would also pass for the translucent bg-[var(--sc-surface-raised)]/80 this test exists to rule out.
    expect(className.split(/\s+/)).toContain('bg-[var(--sc-surface-raised)]');
    expect(className).not.toContain('backdrop-blur');
  });
});
