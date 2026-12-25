// QNBS-v3: local layout state of ManuscriptView (tabs, drawers, side panels, focus mode, panel widths), shared by the desktop and phone layouts.
import { useCallback, useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { useTransientUiStore } from '../app/transientUiStore';
import { settingsActions } from '../features/settings/settingsSlice';
import { useMediaQuery } from './useMediaQuery';
import { useResizablePanels } from './useResizablePanels';

/** The chapters and details beside the text, for windows that are wide enough. */
function useSideColumns() {
  // QNBS-v3: the text comes first, so details start closed until there is room for three columns.
  const isRoomy = useMediaQuery('(min-width: 1536px)');
  // QNBS-v3: below 1280px two columns would leave the text a narrow strip, so the details take the place of the chapters.
  const fitsBoth = useMediaQuery('(min-width: 1280px)');
  const [chaptersShown, setChaptersShown] = useState(true);
  const [detailsShown, setDetailsShown] = useState<boolean | null>(null);
  const detailsOpen = detailsShown ?? isRoomy;
  const chaptersOpen = chaptersShown && (fitsBoth || !detailsOpen);
  const toggleChapters = () => {
    setChaptersShown(!chaptersOpen);
    if (!chaptersOpen && !fitsBoth) setDetailsShown(false);
  };
  return {
    chapters: { isOpen: chaptersOpen, toggle: toggleChapters },
    details: { isOpen: detailsOpen, toggle: () => setDetailsShown(!detailsOpen) },
  };
}

/** Focus mode is the switch in Settings → Advanced Editor and the command of the same name, so it also stays after a restart. */
function useFocusMode() {
  const dispatch = useAppDispatch();
  const isFocusMode = useAppSelector((state) => state.settings.advancedEditor?.zenMode ?? false);
  const toggleFocusMode = () =>
    dispatch(settingsActions.setAdvancedEditor({ zenMode: !isFocusMode }));
  return { isFocusMode, toggleFocusMode };
}

export function useManuscriptLayout() {
  const manuscriptResearchSplitOpen = useTransientUiStore((s) => s.manuscriptResearchSplitOpen);
  const setManuscriptResearchSplitOpen = useTransientUiStore(
    (s) => s.setManuscriptResearchSplitOpen,
  );

  const [leftNavTab, setLeftNavTab] = useState<'chapters' | 'binder'>('chapters');
  const [isNavDrawerOpen, setNavDrawerOpen] = useState(false);
  const [isInspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);

  // QNBS-v3 (#179): the two mobile drawers are mutually exclusive — opening one closes the other.
  // The shared Drawer applies global side effects (body overflow lock + focus restore), so two open at
  // once would let a close re-enable scrolling / restore focus while the other is still open.
  const setIsNavDrawerOpen = useCallback((open: boolean) => {
    setNavDrawerOpen(open);
    if (open) setInspectorDrawerOpen(false);
  }, []);
  const setIsInspectorDrawerOpen = useCallback((open: boolean) => {
    setInspectorDrawerOpen(open);
    if (open) setNavDrawerOpen(false);
  }, []);

  // QNBS-v3 (#179): with room for columns there are no drawers; reset them, so an open one does not reappear when the window gets narrow again.
  const isWide = useMediaQuery('(min-width: 1024px)');
  useEffect(() => {
    if (isWide) {
      setNavDrawerOpen(false);
      setInspectorDrawerOpen(false);
    }
  }, [isWide]);

  const columns = useSideColumns();
  const chapters = isWide
    ? columns.chapters
    : { isOpen: isNavDrawerOpen, toggle: () => setIsNavDrawerOpen(!isNavDrawerOpen) };
  const details = isWide
    ? columns.details
    : {
        isOpen: isInspectorDrawerOpen,
        toggle: () => setIsInspectorDrawerOpen(!isInspectorDrawerOpen),
      };

  const panels = useResizablePanels(24, 26);

  useEffect(() => {
    if (!manuscriptResearchSplitOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setManuscriptResearchSplitOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [manuscriptResearchSplitOpen, setManuscriptResearchSplitOpen]);

  return {
    isWide,
    chapters,
    details,
    leftNavTab,
    setLeftNavTab,
    isNavDrawerOpen,
    setIsNavDrawerOpen,
    isInspectorDrawerOpen,
    setIsInspectorDrawerOpen,
    ...useFocusMode(),
    manuscriptResearchSplitOpen,
    setManuscriptResearchSplitOpen,
    ...panels,
  };
}

export type UseManuscriptLayoutReturn = ReturnType<typeof useManuscriptLayout>;
