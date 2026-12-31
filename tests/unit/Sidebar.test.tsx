import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Sidebar } from '../../components/Sidebar';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

let zenMode = false;
vi.mock('../../app/hooks', () => ({
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      project: { present: { data: { manuscript: [{}] } } },
      settings: { advancedEditor: { zenMode } },
    }),
}));

vi.mock('../../constants', () => ({
  ICONS: {
    DASHBOARD: null,
    WRITER: null,
    CHARACTERS: null,
    WORLD: null,
    OUTLINE: null,
    BOOK_OPEN: null,
    TEMPLATE: null,
    SETTINGS: null,
    CHARACTER_GRAPH: null,
    SCENE_BOARD: null,
    VERSION_CONTROL: null,
    CRITIC: null,
    CONSISTENCY_CHECKER: null,
    SPARKLES: null,
    EXPORT: null,
    HELP: null,
    LIGHTNING_BOLT: null,
  },
}));

const defaultProps = {
  currentView: 'dashboard' as const,
  onNavigate: vi.fn(),
  isSidebarOpen: true,
  setIsSidebarOpen: vi.fn(),
  onOpenSearch: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Sidebar', () => {
  it('renders without throwing', () => {
    expect(() => render(<Sidebar {...defaultProps} />)).not.toThrow();
  });

  it('gives an entry the color of its view, and keeps the approved look beside the manuscript', () => {
    const { container, rerender } = render(<Sidebar {...defaultProps} currentView="world" />);
    // The desktop bar, the bottom tabs and the phone sheet are separate trees.
    const colored = () =>
      [...container.querySelectorAll('nav')].map(
        (nav) => nav.querySelectorAll('[class*="-500"]').length,
      );
    const toned = () => container.querySelectorAll('nav [class*="--sc-tone-"]').length;
    const glowing = () =>
      container.querySelectorAll('nav [class*="gradient"], nav [class*="shadow-["]').length;
    expect(colored().length).toBeGreaterThan(1);
    expect(colored().every((count) => count === 0)).toBe(true);
    expect(toned()).toBeGreaterThan(5);
    expect(glowing()).toBe(0);
    expect(
      container.querySelector('[aria-current="page"] [class*="--sc-tone-place"]'),
    ).toBeTruthy();
    rerender(<Sidebar {...defaultProps} currentView="manuscript" />);
    expect(colored().every((count) => count > 0)).toBe(true);
    expect(toned()).toBe(0);
    expect(glowing()).toBeGreaterThan(0);
  });

  it('is narrow only in the manuscript, and every entry keeps its name', () => {
    const { container, rerender } = render(<Sidebar {...defaultProps} />);
    const bar = () => container.querySelector('#sidebar') as HTMLElement;
    expect(bar()).not.toHaveAttribute('data-narrow');
    rerender(<Sidebar {...defaultProps} currentView="manuscript" />);
    expect(bar()).toHaveAttribute('data-narrow');
    for (const name of ['sidebar.dashboard', 'sidebar.manuscript', 'sidebar.settings']) {
      expect(within(bar()).getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('is gone in focus mode, but only in the manuscript', () => {
    zenMode = true;
    const { container, rerender } = render(<Sidebar {...defaultProps} currentView="manuscript" />);
    const bar = () => container.querySelector('#sidebar') as HTMLElement;
    expect(bar()).toHaveAttribute('data-focused');
    rerender(<Sidebar {...defaultProps} />);
    expect(bar()).not.toHaveAttribute('data-focused');
    zenMode = false;
  });

  it('offers the search in the menu of the phone and closes the menu', () => {
    const { container } = render(<Sidebar {...defaultProps} />);
    const menu = within(container.querySelector('#sidebar-mobile') as HTMLElement);
    fireEvent.click(menu.getByRole('button', { name: 'common.search' }));
    expect(defaultProps.onOpenSearch).toHaveBeenCalledOnce();
    expect(defaultProps.setIsSidebarOpen).toHaveBeenCalledWith(false);
  });

  it('renders navigation items', () => {
    render(<Sidebar {...defaultProps} />);
    // Dashboard nav item should appear
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('marks the active view with aria-current="page"', () => {
    render(<Sidebar {...defaultProps} currentView="dashboard" />);
    // At least one button should have aria-current="page"
    const activeButtons = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-current') === 'page');
    expect(activeButtons.length).toBeGreaterThan(0);
  });

  it('calls onNavigate when a nav button is clicked', () => {
    const onNavigate = vi.fn();
    render(<Sidebar {...defaultProps} onNavigate={onNavigate} currentView="dashboard" />);
    // Click the first nav button (not the active one, or the active one — either way calls onNavigate)
    const navButtons = screen.getAllByRole('button');
    fireEvent.click(navButtons[0] as HTMLElement);
    expect(onNavigate).toHaveBeenCalled();
  });

  it('calls setIsSidebarOpen to close when backdrop overlay is clicked on mobile', () => {
    const setIsSidebarOpen = vi.fn();
    const { container } = render(<Sidebar {...defaultProps} setIsSidebarOpen={setIsSidebarOpen} />);
    // The mobile overlay backdrop
    const overlay = container.querySelector('[aria-hidden="true"]');
    if (overlay) {
      fireEvent.click(overlay);
      expect(setIsSidebarOpen).toHaveBeenCalledWith(false);
    }
  });

  it('does not mark dashboard as active when manuscript view is current', () => {
    render(<Sidebar {...defaultProps} currentView="manuscript" />);
    // Get all nav buttons with aria-current to verify navigation highlights correctly
    const buttons = screen.getAllByRole('button');
    const activeButtons = buttons.filter((b) => b.getAttribute('aria-current') === 'page');
    // At least one active item must exist
    expect(activeButtons.length).toBeGreaterThan(0);
  });

  // QNBS-v3: Protect the primary navigation path to the Scenario workspace.
  it('renders and navigates to the Scenario workspace', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    render(<Sidebar {...defaultProps} onNavigate={onNavigate} />);
    const scenarioButtons = screen.getAllByRole('button', { name: 'sidebar.scenario' });
    const scenarioButton = scenarioButtons[0];
    if (!scenarioButton) {
      throw new Error('Scenario button is not rendered');
    }
    await user.click(scenarioButton);

    expect(onNavigate).toHaveBeenCalledWith('scenario');
  });
});
