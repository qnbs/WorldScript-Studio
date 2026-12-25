import { useAppSelector } from '../app/hooks';
import type { View } from '../types';

/** In the manuscript the text comes first: a bar of its own takes the place of the header, and the navigation shows only symbols. */
export function useIsWriting(view: View): boolean {
  const hasChapters = useAppSelector((state) =>
    Boolean(state.project.present?.data?.manuscript?.length),
  );
  return view === 'manuscript' && hasChapters;
}

/** In focus mode the navigation is gone as well. The phone has no focus mode and keeps its own navigation. */
export function useIsFocused(view: View): boolean {
  const isFocusMode = useAppSelector((state) => state.settings.advancedEditor?.zenMode ?? false);
  return useIsWriting(view) && isFocusMode;
}

const DEFAULT = { column: 'pt-16 md:ms-64', main: 'p-4 sm:p-6 md:p-8' };
const WRITING = { column: 'md:ms-19', main: '' };
const FOCUSED = { column: '', main: '' };

/** The room the header and the navigation leave for a view. */
export function useAppFrame(view: View): { column: string; main: string } {
  const isFocused = useIsFocused(view);
  const isWriting = useIsWriting(view);
  if (isFocused) return FOCUSED;
  return isWriting ? WRITING : DEFAULT;
}
