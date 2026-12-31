import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FC, ReactNode } from 'react';
import { Provider } from 'react-redux';
import { ActionCreators } from 'redux-undo';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { CharacterView } from '../../components/CharacterView';
import { ToastProvider } from '../../components/ui/Toast';
import { WorldView } from '../../components/WorldView';
import { importProjectThunk, projectActions } from '../../features/project/projectSlice';
import { useCoordinateWriter } from '../../hooks/useCoordinateWriter';
import { useProjectBoundState } from '../../hooks/useProjectBoundState';
import type { World } from '../../types';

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

describe('a write that a closing window still sends (#1562)', () => {
  /** Runs a hook, replaces the project, and returns what the hook had handed out before. */
  function handedOutBeforeReplacing<T>(useHook: (world: World) => T, prepare?: (hook: T) => void) {
    const store = setupStore();
    store.dispatch(projectActions.addWorld({ id: 'w-1', name: 'Aethel' }));
    const place = { id: 'l-1', name: 'Nordtor', description: '', type: 'city' as const };
    store.dispatch(projectActions.updateWorld({ id: 'w-1', changes: { locations: [place] } }));
    const world = projectOf(store).worlds.entities['w-1'] as World;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const { result } = renderHook(() => useHook(world), { wrapper });
    act(() => prepare?.(result.current));
    const before = result.current;
    replaceProject(store);
    return { store, before, result };
  }

  it('changes no copy of the earlier project', () => {
    const { before, result } = handedOutBeforeReplacing(
      () => useProjectBoundState<World>(),
      ([, setWorld]) => setWorld({ id: 'w-1', name: 'Aethel' } as World),
    );
    const [held, , change] = before;
    expect(held?.name).toBe('Aethel');
    act(() => expect(change({ name: 'Nova' })).toBeNull());
    expect(result.current[0]).toBeNull();
  });

  it('puts no position into the new project, although world and place have the same ids', () => {
    const onWrite = vi.fn();
    const { store, before } = handedOutBeforeReplacing((selectedWorld) => {
      const writer = useCoordinateWriter({ selectedWorld, onWrite, onWorldChange: onWrite });
      const [place] = selectedWorld.locations;
      return { ...writer, open: place && writer.openCoordinates(place) };
    });
    const { data } = (store.getState() as RootState).project.present;
    if (!before.open) throw new Error('no place');
    expect(before.writeCoordinates(before.open, { lat: 1, lng: 2 })).toEqual({ status: 'gone' });
    expect(projectOf(store)).toBe(data);
    expect(onWrite).not.toHaveBeenCalled();
  });
});
