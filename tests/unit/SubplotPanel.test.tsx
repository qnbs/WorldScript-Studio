import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RootState } from '../../app/store';
import type { Subplot } from '../../types';

// ── Mocks ──────────────────────────────────────────────────────────────────────

const mockDispatch = vi.fn();

// QNBS-v3: subplots moved to projectSlice (undo-able); activeSubplotFilter stays in plotBoard.
const makeMockState = (overrides?: {
  plotSubplots?: Subplot[];
  activeSubplotFilter?: string | null;
}) =>
  ({
    project: {
      present: {
        data: {
          manuscript: [],
          plotSubplots: overrides?.plotSubplots ?? [],
          plotConnections: [],
          plotTensionOverrides: {},
          characters: { ids: [], entities: {} },
          worlds: { ids: [], entities: {} },
          outline: [],
          logline: '',
          title: '',
        },
      },
    },
    plotBoard: {
      activeSubplotFilter: overrides?.activeSubplotFilter ?? null,
      selectedConnectionId: null,
      isDrawingConnection: false,
      drawFromSectionId: null,
      activeMode: 'canvas',
      zoom: 1,
      panX: 0,
      panY: 0,
      snapToGrid: false,
    },
  }) as unknown as RootState;

vi.mock('../../app/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelectorShallow: vi.fn((selector: (s: RootState) => unknown) => selector(makeMockState())),
}));

import { SubplotPanel } from '../../components/scene-board/SubplotPanel';

const mockT = (k: string) => k;
const mockSections = [
  { id: 's1', title: 'Opening', content: '', color: '#3b82f6', status: 'draft' as const },
  { id: 's2', title: 'Rising Action', content: '', color: '#8b5cf6', status: 'outline' as const },
];

const mockSubplot: Subplot = { id: 'sp-1', name: 'Love arc', color: '#a855f7', sectionIds: [] };

// ── Tests ──────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockDispatch.mockClear();
});

describe('SubplotPanel', () => {
  it('renders the panel with title', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    expect(screen.getByText('sceneboard.subplot.title')).toBeTruthy();
  });

  it('shows empty state when no subplots exist', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    expect(screen.getByText('sceneboard.subplot.empty')).toBeTruthy();
  });

  it('renders subplot rows when subplots exist', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );

    render(<SubplotPanel sections={mockSections} t={mockT} />);
    expect(screen.getByText('Love arc')).toBeTruthy();
  });

  it('shows add subplot button', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    expect(screen.getByText('sceneboard.subplot.addSubplot')).toBeTruthy();
  });

  it('dispatches addPlotSubplot when submitted', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    fireEvent.click(screen.getByText('sceneboard.subplot.addSubplot'));
    const input = screen.getByPlaceholderText('sceneboard.subplot.namePlaceholder');
    fireEvent.change(input, { target: { value: 'Mystery arc' } });
    fireEvent.click(screen.getByText('common.add'));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/addPlotSubplot' }),
    );
  });

  it('dispatches setActiveSubplotFilter when filter button clicked', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );

    render(<SubplotPanel sections={mockSections} t={mockT} />);
    fireEvent.click(screen.getByText('Love arc'));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: expect.stringContaining('setActiveSubplotFilter') }),
    );
  });

  it('dispatches deletePlotSubplot when delete button clicked', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );

    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const deleteBtn = screen.getByLabelText('sceneboard.subplot.delete Love arc');
    fireEvent.click(deleteBtn);
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'project/deletePlotSubplot' }),
    );
  });

  it('collapses to thin strip when collapse button is clicked', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const collapseBtn = screen.getByLabelText('sceneboard.subplot.collapsePanel');
    fireEvent.click(collapseBtn);
    expect(screen.getByLabelText('sceneboard.subplot.expandPanel')).toBeTruthy();
  });

  it('expands from collapsed state', () => {
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const collapseBtn = screen.getByLabelText('sceneboard.subplot.collapsePanel');
    fireEvent.click(collapseBtn);
    const expandBtn = screen.getByLabelText('sceneboard.subplot.expandPanel');
    fireEvent.click(expandBtn);
    expect(screen.getByText('sceneboard.subplot.title')).toBeTruthy();
  });

  it('portals the scene-assign popover onto document.body outside the overflow-hidden sidebar and closes on Escape (#1415)', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );

    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const aside = screen.getByRole('complementary', { name: 'sceneboard.subplot.panelLabel' });
    const assignBtn = screen.getByRole('button', { name: 'sceneboard.subplot.assignScenes' });
    fireEvent.click(assignBtn);

    const dialog = screen.getByRole('dialog', { name: 'sceneboard.subplot.assignScenes' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(aside.contains(dialog)).toBe(false);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(dialog.parentElement?.className).toContain('z-[var(--sc-z-popover)]');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'sceneboard.subplot.assignScenes' })).toBeNull();
    expect(document.activeElement).toBe(assignBtn);
  });

  it('moves keyboard focus into the portalled popover, keeps Tab inside it, and gives focus back on Close (#1415)', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );
    const user = userEvent.setup();
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const assignBtn = screen.getByRole('button', { name: 'sceneboard.subplot.assignScenes' });
    assignBtn.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('checkbox', { name: 'Opening' })).toHaveFocus();
    await user.tab();
    await user.tab();
    const dialog = screen.getByRole('dialog', { name: 'sceneboard.subplot.assignScenes' });
    const close = within(dialog).getByRole('button', { name: 'common.close' });
    expect(close).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('checkbox', { name: 'Opening' })).toHaveFocus();

    await user.click(close);
    expect(screen.queryByRole('dialog', { name: 'sceneboard.subplot.assignScenes' })).toBeNull();
    expect(assignBtn).toHaveFocus();
  });

  it('catches an outside click with its backdrop, so nothing behind it is activated (#1415)', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );
    const user = userEvent.setup();
    render(<SubplotPanel sections={mockSections} t={mockT} />);
    const assignBtn = screen.getByRole('button', { name: 'sceneboard.subplot.assignScenes' });
    await user.click(assignBtn);
    const dialog = screen.getByRole('dialog', { name: 'sceneboard.subplot.assignScenes' });
    const backdrop = screen
      .getAllByRole('button', { name: 'common.close' })
      .find((button) => !dialog.contains(button)) as HTMLElement;
    expect(backdrop).toHaveClass('fixed', 'inset-0', 'z-[var(--sc-z-popover)]');
    // Same layer value, so the dialog must come later in the document to stay above its backdrop.
    expect(
      backdrop.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(backdrop);
    expect(dialog).not.toBeInTheDocument();
    expect(backdrop).not.toBeInTheDocument();
    expect(assignBtn).toHaveFocus();
  });

  it('closes when another overlay takes the focus, and leaves focus and Escape to it (#1415)', async () => {
    const { useAppSelectorShallow } = await import('../../app/hooks');
    vi.mocked(useAppSelectorShallow).mockImplementation((selector: (s: RootState) => unknown) =>
      selector(makeMockState({ plotSubplots: [mockSubplot] })),
    );
    const onWindowKeyDown = vi.fn();
    window.addEventListener('keydown', onWindowKeyDown);
    try {
      render(
        <>
          <SubplotPanel sections={mockSections} t={mockT} />
          <input aria-label="palette" />
        </>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'sceneboard.subplot.assignScenes' }));
      const palette = screen.getByRole('textbox', { name: 'palette' });
      act(() => palette.focus());
      expect(screen.queryByRole('dialog', { name: 'sceneboard.subplot.assignScenes' })).toBeNull();
      expect(palette).toHaveFocus();
      fireEvent.keyDown(palette, { key: 'Escape' });
      expect(onWindowKeyDown).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindowKeyDown);
    }
  });
});
