import { fireEvent, render, screen } from '@testing-library/react';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { UndoRedo } from '../../components/UndoRedo';

const dispatch = vi.fn();
let steps = { past: [] as object[], future: [] as object[] };
vi.mock('../../app/hooks', () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (state: unknown) => unknown) => selector({ project: steps }),
}));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const button = (name: string) => screen.queryByRole('button', { name });

describe('UndoRedo', () => {
  it('steps back and forward', () => {
    steps = { past: [{}], future: [{}] };
    render(<UndoRedo />);
    fireEvent.click(button('common.undo') as HTMLElement);
    fireEvent.click(button('common.redo') as HTMLElement);
    expect(dispatch.mock.calls).toEqual([[ActionCreators.undo()], [ActionCreators.redo()]]);
  });

  it('always shows both where there is room', () => {
    steps = { past: [], future: [] };
    render(<UndoRedo />);
    expect(button('common.undo')).toBeDisabled();
    expect(button('common.redo')).toBeDisabled();
  });

  it('shows "redo" on the phone only when there is something to redo', () => {
    steps = { past: [{}], future: [] };
    const { rerender } = render(<UndoRedo isCompact />);
    expect(button('common.undo')).toBeEnabled();
    expect(button('common.redo')).toBeNull();
    steps = { past: [], future: [{}] };
    rerender(<UndoRedo isCompact />);
    expect(button('common.redo')).toBeEnabled();
  });
});
