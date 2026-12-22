import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveStatusIndicator } from '../../components/ui/SaveStatusIndicator';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

let mockSavingStatus: 'idle' | 'saving' | 'saved' = 'idle';

vi.mock('../../app/hooks', () => ({
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({ status: { saving: mockSavingStatus } }),
  ),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

vi.mock('../../components/ui/Spinner', () => ({
  Spinner: ({ className, label }: { className?: string; label?: string }) => (
    <div data-testid="spinner" className={className} data-label={label} />
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockSavingStatus = 'idle';
});

describe('SaveStatusIndicator', () => {
  it('takes no room when idle, but keeps its status region so the next save is announced', () => {
    const { rerender } = render(<SaveStatusIndicator />);
    expect(screen.getByTestId('save-status')).toHaveClass('sr-only');
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();

    mockSavingStatus = 'saved';
    rerender(<SaveStatusIndicator />);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent('common.saved');
  });

  it('shows spinner and saving text when status is saving', () => {
    mockSavingStatus = 'saving';
    render(<SaveStatusIndicator />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
    expect(screen.getByText('common.saving')).toBeTruthy();
  });

  it('shows saved text when status is saved', () => {
    mockSavingStatus = 'saved';
    render(<SaveStatusIndicator />);
    expect(screen.getByText('common.saved')).toBeTruthy();
    expect(screen.queryByTestId('spinner')).toBeNull();
  });

  it('shows only a symbol on narrow screens and keeps the text for screen readers', () => {
    mockSavingStatus = 'saving';
    const { container, rerender } = render(<SaveStatusIndicator />);
    expect(screen.getByTestId('spinner')).toHaveAttribute('data-label', 'common.saving');
    expect(screen.getByText('common.saving')).toHaveClass('hidden', 'sm:inline');

    mockSavingStatus = 'saved';
    rerender(<SaveStatusIndicator />);
    expect(container.querySelector('svg')).toHaveClass('sm:hidden');
    expect(screen.getByText('common.saved')).toHaveClass('sr-only', 'sm:not-sr-only');
  });
});
