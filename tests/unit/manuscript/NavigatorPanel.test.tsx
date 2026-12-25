/**
 * Tests for components/manuscript/NavigatorPanel.tsx (StoryNavigator)
 * QNBS-v3: Mocks ManuscriptViewContext + useVirtualizer (jsdom 0-height container); tests
 *          section list, add/delete/move/select, drag-sort, large-manuscript notice.
 */

import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// QNBS-v3: jsdom has 0-height containers so useVirtualizer renders no items.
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

const mockSetActiveSectionId = vi.fn();
const mockHandleDragSort = vi.fn();
const mockHandleMoveSection = vi.fn();
const mockSetDraggingIndex = vi.fn();
const mockHandleAddSection = vi.fn();
const mockHandleDeleteSection = vi.fn();

const mockManuscript = [
  { id: 'sec-1', title: 'Prologue', content: 'Three short words' },
  { id: 'sec-2', title: 'Chapter One', content: 'Two more' },
  { id: 'sec-3', title: 'Chapter Two', content: '' },
];

let mockActiveSectionId: string | null = 'sec-1';
let mockDraggingIndex: number | null = null;

vi.mock('../../../contexts/ManuscriptViewContext', () => ({
  useManuscriptViewContext: () => ({
    t: (k: string, args?: Record<string, string>) => (args ? `${k}:${JSON.stringify(args)}` : k),
    manuscript: mockManuscript,
    activeSectionId: mockActiveSectionId,
    setActiveSectionId: mockSetActiveSectionId,
    draggedItem: { current: null },
    dragOverItem: { current: null },
    handleDragSort: mockHandleDragSort,
    handleMoveSection: mockHandleMoveSection,
    draggingIndex: mockDraggingIndex,
    setDraggingIndex: mockSetDraggingIndex,
    handleAddSection: mockHandleAddSection,
    handleDeleteSection: mockHandleDeleteSection,
    language: 'en',
  }),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { StoryNavigator } from '../../../components/manuscript/NavigatorPanel';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('StoryNavigator', () => {
  it('shows the words of each chapter and of the whole book', () => {
    render(<StoryNavigator />);
    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first as HTMLElement).getByText('3')).toBeInTheDocument();
    expect(within(second as HTMLElement).getAllByText('2')).toHaveLength(2);
    expect(screen.getByText(/^5 common\.words$/)).toBeInTheDocument();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockActiveSectionId = 'sec-1';
    mockDraggingIndex = null;
  });

  it('renders all section titles', () => {
    render(<StoryNavigator />);
    expect(screen.getByText('Prologue')).toBeInTheDocument();
    expect(screen.getByText('Chapter One')).toBeInTheDocument();
    expect(screen.getByText('Chapter Two')).toBeInTheDocument();
  });

  it('renders add section button', () => {
    render(<StoryNavigator />);
    expect(screen.getByText('manuscript.addSection')).toBeInTheDocument();
  });

  it('calls handleAddSection when add button clicked', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(screen.getByText('manuscript.addSection'));
    expect(mockHandleAddSection).toHaveBeenCalled();
  });

  it('calls setActiveSectionId when a section is clicked', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(screen.getByText('Prologue'));
    expect(mockSetActiveSectionId).toHaveBeenCalledWith('sec-1');
  });

  const menuOf = (title: string) =>
    screen.getByRole('button', { name: new RegExp(`manuscript.chapterMenu.*${title}`) });
  const item = (name: string) => screen.getByRole('menuitem', { name });

  it('moves a chapter from its menu, and only where it can go', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(menuOf('Prologue'));
    expect(item('common.moveUp')).toBeDisabled();
    expect(item('common.moveDown')).toHaveFocus();
    await user.click(item('common.moveDown'));
    expect(mockHandleMoveSection).toHaveBeenCalledWith(0, 'down');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(menuOf('Chapter Two'));
    expect(item('common.moveDown')).toBeDisabled();
    await user.click(item('common.moveUp'));
    expect(mockHandleMoveSection).toHaveBeenLastCalledWith(2, 'up');
  });

  it('can be used with the keyboard alone', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    menuOf('Chapter One').focus();
    await user.keyboard('{Enter}');
    expect(item('common.moveUp')).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(item('manuscript.deleteSection')).toHaveFocus();
    await user.keyboard('{Home}{ArrowDown}');
    expect(item('common.moveDown')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(menuOf('Chapter One')).toHaveFocus();
  });

  it('stays open for any other key, and closes with Escape on its button', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    const trigger = menuOf('Prologue');
    await user.click(trigger);
    await user.keyboard('x');
    expect(item('common.moveDown')).toHaveFocus();
    act(() => trigger.focus());
    await user.keyboard('x');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes when something outside is pressed', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(menuOf('Prologue'));
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('asks before a chapter with text goes, and names it', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(menuOf('Prologue'));
    await user.click(item('manuscript.deleteSection'));
    const question = screen.getByRole('alertdialog', { name: /deleteQuestion.*Prologue/ });
    expect(question).toHaveTextContent('"count":"3"');
    await user.click(within(question).getByRole('button', { name: 'common.cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(mockHandleDeleteSection).not.toHaveBeenCalled();

    await user.click(menuOf('Prologue'));
    await user.click(item('manuscript.deleteSection'));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'manuscript.deleteSection',
      }),
    );
    expect(mockHandleDeleteSection).toHaveBeenCalledWith('sec-1');
  });

  it('deletes an empty chapter without asking', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    await user.click(menuOf('Chapter Two'));
    await user.click(item('manuscript.deleteSection'));
    expect(mockHandleDeleteSection).toHaveBeenCalledWith('sec-3');
  });

  it('calls onSectionSelect callback when section is clicked', async () => {
    const onSectionSelect = vi.fn();
    const user = userEvent.setup();
    render(<StoryNavigator onSectionSelect={onSectionSelect} />);
    await user.click(screen.getByText('Prologue'));
    expect(onSectionSelect).toHaveBeenCalled();
  });

  // QNBS-v3: Regression test for nested-button DOM/a11y violation fix
  it('names a row after its visible title and keeps the menu out of that button', () => {
    render(<StoryNavigator />);
    const [row] = screen.getAllByLabelText(/outline\.selectSection/);
    expect(row?.textContent).toBe('Prologue');
    expect(row).toHaveAccessibleDescription(/common\.words/);
    for (const control of screen.getAllByLabelText(/manuscript\.chapterMenu/))
      expect(control.parentElement?.closest('button, [role="button"]')).toBeNull();
  });

  it('Enter and Space on the row trigger select', async () => {
    const user = userEvent.setup();
    render(<StoryNavigator />);
    const rows = screen.getAllByLabelText(/outline\.selectSection/);
    rows[0]!.focus();
    await user.keyboard('{Enter}');
    expect(mockSetActiveSectionId).toHaveBeenCalledWith('sec-1');
    mockSetActiveSectionId.mockClear();
    await user.keyboard(' ');
    expect(mockSetActiveSectionId).toHaveBeenCalledWith('sec-1');
  });
});
