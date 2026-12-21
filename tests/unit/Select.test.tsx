/**
 * Tests for components/ui/Select.tsx
 * QNBS-v3: Custom dropdown Select atom; tests render, options, onChange, disabled.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { describe, expect, it, vi } from 'vitest';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';

const OPTIONS = [
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B' },
];

describe('Select', () => {
  it('renders the trigger button with selected label', () => {
    render(<Select value="a" onChange={vi.fn()} options={OPTIONS} />);
    expect(screen.getByRole('button', { name: /Option A/i })).toBeInTheDocument();
  });

  it('renders the provided options when opened', async () => {
    const user = userEvent.setup();
    render(<Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Test" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('option', { name: 'Option A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Option B' })).toBeInTheDocument();
  });

  it('shows the selected value in the trigger', () => {
    render(<Select value="b" onChange={vi.fn()} options={OPTIONS} />);
    expect(screen.getByRole('button')).toHaveTextContent('Option B');
  });

  it('calls onChange when an option is clicked', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();
    render(<Select value="a" onChange={handleChange} options={OPTIONS} ariaLabel="Test" />);
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByRole('option', { name: 'Option B' }));
    expect(handleChange).toHaveBeenCalledWith('b');
  });

  it('renders as disabled when disabled prop is set', () => {
    render(<Select value="a" onChange={vi.fn()} options={OPTIONS} disabled />);
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('renders groups when provided', async () => {
    const user = userEvent.setup();
    render(
      <Select
        value="a"
        onChange={vi.fn()}
        groups={[
          { label: 'Group 1', options: [{ value: 'a', label: 'A' }] },
          { label: 'Group 2', options: [{ value: 'b', label: 'B' }] },
        ]}
        ariaLabel="Test"
      />,
    );
    await user.click(screen.getByRole('button'));
    expect(screen.getByText('Group 1')).toBeInTheDocument();
    expect(screen.getByText('Group 2')).toBeInTheDocument();
  });

  it('closes dropdown on Escape', async () => {
    const user = userEvent.setup();
    render(<Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Test" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  // QNBS-v3 (Visual Maturity #B): locks the solid-surface treatment on the trigger — no glass background.
  it('renders the trigger on a solid surface token, without a glass background', () => {
    render(<Select value="a" onChange={vi.fn()} options={OPTIONS} />);
    const className = screen.getByRole('button').className;
    expect(className).toContain('bg-[var(--sc-surface-overlay)]');
    expect(className).not.toContain('glass-bg');
  });

  it('portals the desktop popover to <body> on the popover layer outside transformed/overflow ancestors (#1414)', async () => {
    const user = userEvent.setup();
    render(
      <div data-testid="clipping-ancestor" className="overflow-hidden animate-in">
        <Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Test" />
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Test' }));
    const trigger = screen.getByRole('button', { name: 'Test' });
    const listbox = screen.getByRole('listbox', { name: 'Test' });
    expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
    const layer = listbox.closest('[data-placement]') as HTMLElement | null;
    expect(layer).not.toBeNull();
    expect(layer?.parentElement).toBe(document.body);
    expect(screen.getByTestId('clipping-ancestor').contains(listbox)).toBe(false);
    expect(layer?.style.position).toBe('fixed');
    expect(layer?.className).toContain('z-[var(--sc-z-popover)]');
  });

  it('closes only the open Select on Escape without triggering earlier document or Modal Escape listeners', async () => {
    const user = userEvent.setup();
    const onDocumentEscape = vi.fn();
    const onModalClose = vi.fn();
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDocumentEscape();
    };
    document.addEventListener('keydown', handleDocumentKeyDown);
    try {
      render(
        <Modal isOpen onClose={onModalClose} title="Export Modal">
          <Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Format" />
        </Modal>,
      );
      await user.click(screen.getByRole('button', { name: 'Format' }));
      expect(screen.getByRole('listbox')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(onDocumentEscape).not.toHaveBeenCalled();
      expect(onModalClose).not.toHaveBeenCalled();

      // Once closed, Escape propagates normally to document and enclosing Modal.
      await user.keyboard('{Escape}');
      expect(onDocumentEscape).toHaveBeenCalledTimes(1);
      expect(onModalClose).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener('keydown', handleDocumentKeyDown);
    }
  });

  it('moves keyboard focus into portalled non-searchable Select options and keeps Tab within Modal focus trap', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <button type="button">Outside Page Button</button>
        <Modal isOpen onClose={vi.fn()} title="Import Settings">
          <Select value="a" onChange={onChange} options={OPTIONS} ariaLabel="Format" />
          <button type="button">Apply</button>
        </Modal>
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Format' });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    // Keyboard open moves focus directly to the selected option inside the portalled panel.
    expect(screen.getByRole('option', { name: 'Option A' })).toHaveFocus();

    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('option', { name: 'Option A' })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('option', { name: 'Option B' })).toHaveFocus();

    // Tabbing past the last portalled option closes the menu and moves to the next Modal control.
    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Outside Page Button' })).not.toHaveFocus();

    // Reopen by keyboard and select Option B with ArrowDown + Enter inside the Modal.
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('b');
    expect(trigger).toHaveFocus();
  });

  it('keeps searchable portalled Select focus inside enclosing Drawer on Tab wrap', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Outside Page Button</button>
        <Drawer isOpen onClose={vi.fn()} title="Picker Drawer">
          <Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Model" searchable />
        </Drawer>
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Model' });
    await user.click(trigger);
    expect(screen.getByRole('searchbox')).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('option', { name: 'Option A' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('option', { name: 'Option B' })).toHaveFocus();

    // Tab past last option wraps back inside the Drawer (never escapes to Outside Page Button).
    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('button', { name: 'Outside Page Button' })).not.toHaveFocus();
  });

  it('supports ArrowDown, ArrowUp, Home, End, and Enter keyboard selection across portalled options', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Select
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B', disabled: true },
          { value: 'c', label: 'Option C' },
        ]}
        ariaLabel="Format"
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Format' });
    trigger.focus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Option A' })).toHaveFocus();

    // Skips disabled Option B and lands on Option C.
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Option C' })).toHaveFocus();

    await user.keyboard('{Home}');
    expect(screen.getByRole('option', { name: 'Option A' })).toHaveFocus();

    await user.keyboard('{End}');
    expect(screen.getByRole('option', { name: 'Option C' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('c');
    expect(trigger).toHaveFocus();
  });

  it('skips hidden, inert, and non-rendered elements when tabbing past portalled Select inside Modal', async () => {
    const user = userEvent.setup();
    render(
      <Modal isOpen onClose={vi.fn()} title="Hidden Controls">
        <Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Format" />
        <input type="hidden" value="token" />
        <div hidden>
          <button type="button">Hidden Action</button>
        </div>
        <div style={{ display: 'none' }}>
          <button type="button">Display None Action</button>
        </div>
        <div inert>
          <button type="button">Inert Action</button>
        </div>
        <button type="button">Apply</button>
      </Modal>,
    );
    const trigger = screen.getByRole('button', { name: 'Format' });
    trigger.focus();
    await user.keyboard('{Enter}');
    await user.tab();
    expect(screen.getByRole('option', { name: 'Option B' })).toHaveFocus();

    await user.tab();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toHaveFocus();
  });

  it('does not wrap forward Tab back to trigger when Select is the last control outside a dialog', async () => {
    const user = userEvent.setup();
    let lastTabDefaultPrevented: boolean | null = null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') lastTabDefaultPrevented = event.defaultPrevented;
    };
    window.addEventListener('keydown', onKeyDown);
    try {
      render(
        <>
          <button type="button">Before</button>
          <Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Standalone" />
        </>,
      );
      const trigger = screen.getByRole('button', { name: 'Standalone' });
      trigger.focus();
      await user.keyboard('{Enter}');
      await user.tab();
      expect(screen.getByRole('option', { name: 'Option B' })).toHaveFocus();

      await user.tab();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(lastTabDefaultPrevented).toBe(false);
      expect(trigger).not.toHaveFocus();
    } finally {
      window.removeEventListener('keydown', onKeyDown);
    }
  });
});
