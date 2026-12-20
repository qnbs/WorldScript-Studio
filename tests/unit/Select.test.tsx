/**
 * Tests for components/ui/Select.tsx
 * QNBS-v3: Custom dropdown Select atom; tests render, options, onChange, disabled.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { describe, expect, it, vi } from 'vitest';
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
    const listbox = screen.getByRole('listbox', { name: 'Test' });
    const layer = listbox.closest('[data-placement]') as HTMLElement | null;
    expect(layer).not.toBeNull();
    expect(layer?.parentElement).toBe(document.body);
    expect(screen.getByTestId('clipping-ancestor').contains(listbox)).toBe(false);
    expect(layer?.style.position).toBe('fixed');
    expect(layer?.className).toContain('z-[var(--sc-z-popover)]');
  });

  it('closes only the open Select on Escape without letting Escape dismiss an enclosing window listener', async () => {
    const user = userEvent.setup();
    const onWindowEscape = vi.fn();
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onWindowEscape();
    };
    window.addEventListener('keydown', handleWindowKeyDown);
    try {
      render(<Select value="a" onChange={vi.fn()} options={OPTIONS} ariaLabel="Test" />);
      await user.click(screen.getByRole('button', { name: 'Test' }));
      expect(screen.getByRole('listbox')).toBeInTheDocument();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(onWindowEscape).not.toHaveBeenCalled();

      // Once closed, Escape propagates normally to enclosing modals.
      await user.keyboard('{Escape}');
      expect(onWindowEscape).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', handleWindowKeyDown);
    }
  });
});
