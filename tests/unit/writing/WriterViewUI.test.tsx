/**
 * Tests for components/writing/WriterViewUI.tsx
 * QNBS-v3: Mocks Redux hooks + sub-components; tests mobile tabs, version-control toggle,
 *          focus mode, ProForge toggle visibility (desktop + mobile), panel collapse.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockDispatch = vi.fn();
let mockIsVCPanelOpen = false;
let mockIsProForgeEnabled = false;
let mockIsProForgeActive = false;
let mockIsDesktop = false;

vi.mock('../../../hooks/useMediaQuery', () => ({
  useMediaQuery: vi.fn(() => mockIsDesktop),
}));

vi.mock('../../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => mockDispatch),
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      versionControl: { isPanelOpen: mockIsVCPanelOpen },
      featureFlags: { enableProForge: mockIsProForgeEnabled },
      proForge: { isActive: mockIsProForgeActive },
    }),
  ),
}));

vi.mock('../../../features/versionControl/versionControlSlice', () => ({
  selectIsPanelOpen: (s: { versionControl: { isPanelOpen: boolean } }) =>
    s.versionControl.isPanelOpen,
  versionControlActions: {
    togglePanel: vi.fn(() => ({ type: 'versionControl/togglePanel' })),
  },
}));

vi.mock('../../../features/proForge/proForgeSlice', () => ({
  proForgeActions: {
    setProForgeActive: vi.fn((v: boolean) => ({ type: 'proForge/setProForgeActive', payload: v })),
  },
}));

vi.mock('../../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string) => k,
    language: 'en',
  }),
}));

vi.mock('../../../hooks/useSwipeGesture', () => ({
  useSwipeGesture: vi.fn(),
}));

vi.mock('../../../contexts/WriterViewContext', () => ({
  useWriterViewContext: vi.fn(() => ({
    flowMode: false,
    toggleFlowMode: vi.fn(),
  })),
}));

// Stub all child panels
vi.mock('../../../components/writing/ContextPanel', () => ({
  ContextPanel: () => <div data-testid="context-panel">Context</div>,
}));

vi.mock('../../../components/writing/ToolsPanel', () => ({
  ToolsPanel: () => <div data-testid="tools-panel">Tools</div>,
}));

vi.mock('../../../components/writing/AiScratchpad', () => ({
  AiScratchpad: () => <div data-testid="ai-scratchpad">Scratchpad</div>,
}));

vi.mock('../../../components/proForge/ProForgeDashboard', () => ({
  ProForgeDashboard: () => <div data-testid="proforge-dashboard">ProForge</div>,
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { WriterViewUI } from '../../../components/writing/WriterViewUI';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WriterViewUI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsVCPanelOpen = false;
    mockIsProForgeEnabled = false;
    mockIsProForgeActive = false;
    mockIsDesktop = false;
    // QNBS-v3: reset first-use coachmark flags so badge/coachmark tests start from a clean slate.
    localStorage.clear();
  });

  it('renders mobile tab list', () => {
    render(<WriterViewUI />);
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('renders three mobile tabs', () => {
    render(<WriterViewUI />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBe(3);
  });

  it('tools tab is selected by default', () => {
    render(<WriterViewUI />);
    const toolsTab = screen.getByTestId('writer-tab-tools');
    expect(toolsTab).toHaveAttribute('aria-selected', 'true');
  });

  it('renders version control button', () => {
    render(<WriterViewUI />);
    const vcBtn = screen.getAllByTestId('writer-version-control-btn');
    expect(vcBtn.length).toBeGreaterThan(0);
  });

  it('dispatches togglePanel when version control button clicked', async () => {
    const user = userEvent.setup();
    render(<WriterViewUI />);
    const vcBtn = screen.getAllByTestId('writer-version-control-btn')[0]!;
    await user.click(vcBtn);
    expect(mockDispatch).toHaveBeenCalled();
  });

  it('version control button aria-expanded is false when panel closed', () => {
    render(<WriterViewUI />);
    const vcBtn = screen.getAllByTestId('writer-version-control-btn')[0]!;
    expect(vcBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('version control button aria-expanded is true when panel open', () => {
    mockIsVCPanelOpen = true;
    render(<WriterViewUI />);
    const vcBtn = screen.getAllByTestId('writer-version-control-btn')[0]!;
    expect(vcBtn).toHaveAttribute('aria-expanded', 'true');
  });

  it('does not render ProForge toggle when flag is disabled', () => {
    mockIsProForgeEnabled = false;
    render(<WriterViewUI />);
    expect(screen.queryByTestId('writer-proforge-btn-desktop')).not.toBeInTheDocument();
    expect(screen.queryByTestId('writer-proforge-btn-mobile')).not.toBeInTheDocument();
  });

  it('renders desktop ProForge toggle button when flag is enabled', () => {
    mockIsProForgeEnabled = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-desktop')).toBeInTheDocument();
  });

  it('renders mobile ProForge toggle button when flag is enabled', () => {
    mockIsProForgeEnabled = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-mobile')).toBeInTheDocument();
  });

  it('desktop ProForge button has correct aria-label when inactive', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = false;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-desktop')).toHaveAttribute(
      'aria-label',
      'proforge.toggle.activate',
    );
  });

  it('mobile ProForge button has correct aria-label when inactive', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = false;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-mobile')).toHaveAttribute(
      'aria-label',
      'proforge.toggle.activate',
    );
  });

  it('desktop ProForge button has deactivate label when active', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-desktop')).toHaveAttribute(
      'aria-label',
      'proforge.toggle.deactivate',
    );
  });

  it('mobile ProForge button has deactivate label when active', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-mobile')).toHaveAttribute(
      'aria-label',
      'proforge.toggle.deactivate',
    );
  });

  it('dispatches setProForgeActive when desktop ProForge button clicked', async () => {
    const user = userEvent.setup();
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = false;
    render(<WriterViewUI />);
    await user.click(screen.getByTestId('writer-proforge-btn-desktop'));
    expect(mockDispatch).toHaveBeenCalled();
  });

  it('dispatches setProForgeActive when mobile ProForge button clicked', async () => {
    const user = userEvent.setup();
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = false;
    render(<WriterViewUI />);
    await user.click(screen.getByTestId('writer-proforge-btn-mobile'));
    expect(mockDispatch).toHaveBeenCalled();
  });

  it('desktop ProForge button aria-pressed reflects active state', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-desktop')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('mobile ProForge button aria-pressed reflects active state', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    expect(screen.getByTestId('writer-proforge-btn-mobile')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('switches to context tab when context tab clicked', async () => {
    const user = userEvent.setup();
    render(<WriterViewUI />);
    await user.click(screen.getByTestId('writer-tab-context'));
    expect(screen.getByTestId('writer-tab-context')).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to result tab when result tab clicked', async () => {
    const user = userEvent.setup();
    render(<WriterViewUI />);
    await user.click(screen.getByTestId('writer-tab-result'));
    expect(screen.getByTestId('writer-tab-result')).toHaveAttribute('aria-selected', 'true');
  });

  it('renders context and tools collapse buttons', () => {
    render(<WriterViewUI />);
    expect(screen.getByTitle('writer.context.hide')).toBeInTheDocument();
    expect(screen.getByTitle('writer.tools.hide')).toBeInTheDocument();
  });

  it('renders focus mode button', () => {
    render(<WriterViewUI />);
    expect(screen.getByTitle('writer.focusMode.enter')).toBeInTheDocument();
  });

  // -------------------------------------------------------------------------
  // Mode badge + restore-layout (Item 1)
  // -------------------------------------------------------------------------
  it('does not render the mode badge when no non-default modes are active', () => {
    render(<WriterViewUI />);
    expect(screen.queryByText('writer.modeBadge.label')).not.toBeInTheDocument();
  });

  it('renders the mode badge with a ProForge chip when ProForge is active', () => {
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    expect(screen.getByText('writer.modeBadge.label')).toBeInTheDocument();
    expect(screen.getByText('writer.modeBadge.proforge')).toBeInTheDocument();
  });

  it('restore-layout button turns ProForge off', async () => {
    const user = userEvent.setup();
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    await user.click(screen.getByTitle('writer.modeBadge.resetTitle'));
    expect(mockDispatch).toHaveBeenCalledWith({
      type: 'proForge/setProForgeActive',
      payload: false,
    });
  });

  it('shows a Focus chip after enabling focus mode', async () => {
    const user = userEvent.setup();
    render(<WriterViewUI />);
    await user.click(screen.getByTitle('writer.focusMode.enter'));
    expect(screen.getByText('writer.modeBadge.focus')).toBeInTheDocument();
  });

  it('restore-layout also returns the mobile tab to the default (tools)', async () => {
    const user = userEvent.setup();
    // ProForge active → the mode badge (with the reset button) is rendered.
    mockIsProForgeEnabled = true;
    mockIsProForgeActive = true;
    render(<WriterViewUI />);
    await user.click(screen.getByTestId('writer-tab-context'));
    expect(screen.getByTestId('writer-tab-context')).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByTitle('writer.modeBadge.resetTitle'));
    expect(screen.getByTestId('writer-tab-tools')).toHaveAttribute('aria-selected', 'true');
  });

  // -------------------------------------------------------------------------
  // Mobile Writer Studio reachability & ARIA tab contract (#1459)
  // -------------------------------------------------------------------------
  it('associates every tabpanel aria-labelledby with a matching tab button id and localized label', () => {
    render(<WriterViewUI />);
    const contextTab = screen.getByTestId('writer-tab-context');
    const toolsTab = screen.getByTestId('writer-tab-tools');
    const resultTab = screen.getByTestId('writer-tab-result');

    expect(contextTab).toHaveAttribute('id', 'writer-tab-context');
    expect(toolsTab).toHaveAttribute('id', 'writer-tab-tools');
    expect(resultTab).toHaveAttribute('id', 'writer-tab-result');

    expect(contextTab).toHaveTextContent('writer.context.label');
    expect(toolsTab).toHaveTextContent('writer.tools.label');
    expect(resultTab).toHaveTextContent('writer.studio.result.title');

    expect(document.getElementById('writer-panel-context')).toHaveAttribute(
      'aria-labelledby',
      'writer-tab-context',
    );
    expect(document.getElementById('writer-panel-tools')).toHaveAttribute(
      'aria-labelledby',
      'writer-tab-tools',
    );
    expect(document.getElementById('writer-panel-result')).toHaveAttribute(
      'aria-labelledby',
      'writer-tab-result',
    );
  });

  it('supports APG roving tabindex and Arrow/Home/End keyboard navigation across mobile tabs', async () => {
    const user = userEvent.setup();
    render(<WriterViewUI />);
    const contextTab = screen.getByTestId('writer-tab-context');
    const toolsTab = screen.getByTestId('writer-tab-tools');
    const resultTab = screen.getByTestId('writer-tab-result');

    expect(toolsTab).toHaveAttribute('tabindex', '0');
    expect(contextTab).toHaveAttribute('tabindex', '-1');
    expect(resultTab).toHaveAttribute('tabindex', '-1');

    toolsTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(resultTab).toHaveAttribute('aria-selected', 'true');
    expect(resultTab).toHaveFocus();

    await user.keyboard('{Home}');
    expect(contextTab).toHaveAttribute('aria-selected', 'true');
    expect(contextTab).toHaveFocus();

    await user.keyboard('{End}');
    expect(resultTab).toHaveAttribute('aria-selected', 'true');
    expect(resultTab).toHaveFocus();

    await user.keyboard('{ArrowLeft}');
    expect(toolsTab).toHaveAttribute('aria-selected', 'true');
    expect(toolsTab).toHaveFocus();
  });

  it('mounts each Writer panel once to prevent duplicate DOM IDs across mobile and desktop', () => {
    render(<WriterViewUI />);
    expect(screen.getAllByTestId('context-panel')).toHaveLength(1);
    expect(screen.getAllByTestId('tools-panel')).toHaveLength(1);
    expect(screen.getAllByTestId('ai-scratchpad')).toHaveLength(1);
  });

  it('uses named regions on desktop and marks collapsed panels inert, aria-hidden, and invisible', async () => {
    mockIsDesktop = true;
    const user = userEvent.setup();
    render(<WriterViewUI />);
    const contextPanel = document.getElementById('writer-panel-context');
    const toolsPanel = document.getElementById('writer-panel-tools');
    const resultPanel = document.getElementById('writer-panel-result');

    expect(contextPanel).toHaveAttribute('role', 'region');
    expect(contextPanel).toHaveAttribute('aria-label', 'writer.studio.context.title');
    expect(contextPanel).not.toHaveAttribute('aria-labelledby');
    expect(contextPanel).not.toHaveAttribute('aria-hidden');
    expect(contextPanel?.hasAttribute('inert')).toBe(false);
    expect(toolsPanel).toHaveAttribute('role', 'region');
    expect(resultPanel).toHaveAttribute('role', 'region');

    await user.click(screen.getByTitle('writer.context.hide'));
    expect(contextPanel).toHaveAttribute('aria-hidden', 'true');
    expect(contextPanel?.hasAttribute('inert')).toBe(true);
    expect(contextPanel?.className).toContain('md:invisible');
    expect(contextPanel?.className).toContain('md:pointer-events-none');
  });
});
