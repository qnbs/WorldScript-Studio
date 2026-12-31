import { type SetStateAction, useCallback, useState } from 'react';
import { useAppSelector } from '../app/hooks';
import type { RootState } from '../app/store';
import { useLiveStore } from './useCoordinateWriter';

const generationOf = (state: RootState): number => state.project.present.generation ?? 0;

/**
 * State taken from the open project, such as the world in an open window (#1562). It is dropped as
 * soon as another project takes the place of this one: ids can be equal in both, so the old copy
 * would otherwise be saved into the new project.
 */
export function useProjectBoundState<T extends object>() {
  const store = useLiveStore();
  const generation = useAppSelector(generationOf);
  const [held, setHeld] = useState<{ generation: number; value: T | null }>({
    generation,
    value: null,
  });
  // Cleared, not only hidden: undo can bring an earlier generation back.
  if (held.generation !== generation) setHeld({ generation, value: null });

  const setValue = useCallback((next: SetStateAction<T | null>) => {
    setHeld((previous) => ({
      ...previous,
      value: typeof next === 'function' ? next(previous.value) : next,
    }));
  }, []);

  const value = held.generation === generation ? held.value : null;
  /** Changes the value and returns what it was, or null when the project is gone: a closing window can still write. */
  const change = useCallback(
    (changes: Partial<T>): T | null => {
      const live = store ? generationOf(store.getState()) : generation;
      if (live !== generation) return null;
      setValue((current) => (current ? { ...current, ...changes } : null));
      return value;
    },
    [generation, setValue, store, value],
  );

  return [value, setValue, change] as const;
}
