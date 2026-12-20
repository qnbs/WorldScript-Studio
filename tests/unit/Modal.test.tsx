import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from '../../components/ui/Modal';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

describe('Modal', () => {
  it('calls onClose when Escape is pressed', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal isOpen={true} onClose={onClose} title="Test dialog">
        <p>Body content</p>
      </Modal>,
    );

    expect(screen.getByRole('heading', { name: /test dialog/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('uses the semantic modal z-index token for standard and elevated dialogs (#1415)', () => {
    const { rerender } = render(
      <Modal isOpen={true} onClose={vi.fn()} title="Standard dialog">
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog').parentElement?.className).toContain('z-[var(--sc-z-modal)]');

    rerender(
      <Modal isOpen={true} onClose={vi.fn()} title="Elevated dialog" elevated>
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog').parentElement?.className).toContain(
      'z-[calc(var(--sc-z-modal)+10)]',
    );
  });
});
