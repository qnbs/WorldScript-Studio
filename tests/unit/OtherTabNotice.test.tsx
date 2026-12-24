import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OtherTabNotice } from '../../components/ui/OtherTabNotice';

const h = vi.hoisted(() => ({
  elsewhere: false,
  listeners: new Set<() => void>(),
  dismiss: vi.fn(),
}));
vi.mock('../../app/otherTab', () => ({
  dismissOpenElsewhere: h.dismiss,
  isOpenElsewhere: () => h.elsewhere,
  subscribeOpenElsewhere: (listener: () => void) => {
    h.listeners.add(listener);
    return () => h.listeners.delete(listener);
  },
}));
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const setElsewhere = (next: boolean) =>
  act(() => {
    h.elsewhere = next;
    for (const listener of h.listeners) listener();
  });

describe('OtherTabNotice', () => {
  beforeEach(() => {
    h.elsewhere = false;
  });

  it('appears with the other tab and leaves with it', () => {
    render(<OtherTabNotice />);
    expect(screen.queryByTestId('other-tab-notice')).toBeNull();
    setElsewhere(true);
    expect(screen.getByRole('status')).toHaveTextContent('pwa.otherTab.title');
    setElsewhere(false);
    expect(screen.queryByTestId('other-tab-notice')).toBeNull();
  });

  it('can be closed', async () => {
    render(<OtherTabNotice />);
    setElsewhere(true);
    await userEvent.click(screen.getByRole('button', { name: 'common.close' }));
    expect(h.dismiss).toHaveBeenCalledTimes(1);
  });
});
