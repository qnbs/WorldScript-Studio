import { useAppSelector } from '../app/hooks';
import { selectProjectData } from '../features/project/projectSelectors';
import type { View } from '../types';

/** In the manuscript the text comes first: a bar of its own takes the place of the header, and the navigation shows only symbols. */
export function useIsWriting(view: View): boolean {
  const hasChapters = useAppSelector((state) =>
    Boolean(selectProjectData(state)?.manuscript?.length),
  );
  return view === 'manuscript' && hasChapters;
}

/** In focus mode the navigation is gone as well. The phone has no focus mode and keeps its own navigation. */
export function useIsFocused(view: View): boolean {
  const isFocusMode = useAppSelector((state) => state.settings.advancedEditor?.zenMode ?? false);
  return useIsWriting(view) && isFocusMode;
}

const COLUMN =
  'app-column-mobile flex-1 flex flex-col h-full overflow-hidden transition-all duration-200 ease-in-out';
const MAIN = 'flex-1 overflow-y-auto scroll-smooth overscroll-none focus-visible:outline-none';
const DEFAULT = { column: `${COLUMN} pt-16 md:ms-64`, main: `${MAIN} p-4 sm:p-6 md:p-8` };
const WRITING = { column: `${COLUMN} md:ms-19`, main: MAIN };
const FOCUSED = { column: COLUMN, main: MAIN };

/** Classes of the column beside the navigation and of the view in it. */
export function useAppFrame(view: View): { column: string; main: string } {
  const isFocused = useIsFocused(view);
  const isWriting = useIsWriting(view);
  if (isFocused) return FOCUSED;
  return isWriting ? WRITING : DEFAULT;
}
