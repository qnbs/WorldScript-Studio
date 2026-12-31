import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FC } from 'react';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { CharacterView } from '../../components/CharacterView';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { importProjectThunk, projectActions } from '../../features/project/projectSlice';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en', dir: 'ltr' }),
}));

type Store = ReturnType<typeof setupStore>;

const projectOf = (store: Store) => (store.getState() as RootState).project.present.data;

/** Another project takes the place of the open one. Its ids are the same, as in a restored backup. */
function replaceProject(store: Store): void {
  act(() => {
    store.dispatch(
      importProjectThunk.fulfilled({ ...projectOf(store) }, 'r1', new File([], 'other.json'), {
        replacementCarrier: null,
      }),
    );
  });
}

const windows: [string, FC, (store: Store) => void, (store: Store) => string | undefined][] = [
  [
    'world',
    WorldView,
    (store) => store.dispatch(projectActions.addWorld({ id: 'e-1', name: 'Aethel' })),
    (store) => projectOf(store).worlds.entities['e-1']?.name,
  ],
  [
    'character',
    CharacterView,
    (store) => store.dispatch(projectActions.addCharacter({ id: 'e-1', name: 'Aethel' })),
    (store) => projectOf(store).characters.entities['e-1']?.name,
  ],
];

describe('a window that is open while the project is replaced (#1562)', () => {
  it.each(windows)('%s: closes and writes nothing into the new project', async (...row) => {
    const [, View, add, nameOf] = row;
    const user = userEvent.setup();
    const store = setupStore();
    add(store);
    render(
      <Provider store={store}>
        <ToastProvider>
          <View />
        </ToastProvider>
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: /Aethel/ }));
    const name = screen.getByDisplayValue('Aethel');
    await user.type(name, ' Nova');

    replaceProject(store);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const saved = nameOf(store);
    act(() => name.blur());
    expect(nameOf(store)).toBe(saved);

    // Undo brings the earlier project back, but not a window with its old copy.
    act(() => {
      store.dispatch(ActionCreators.undo());
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Aethel/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
