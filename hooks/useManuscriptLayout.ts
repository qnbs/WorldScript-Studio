// QNBS-v3: local layout state of ManuscriptView (tabs, drawers, side panels, focus mode, panel widths), shared by the desktop and phone layouts.
import { useCallback, useEffect, useState } from 'react';
import { useTransientUiStore } from '../app/transientUiStore';
import { useMediaQuery } from './useMediaQuery';
import { useResizablePanels } from './useResizablePanels';

export function useManuscriptLayout() {
  const manuscriptResearchSplitOpen = useTransientUiStore((s) => s.manuscriptResearchSplitOpen);
  const setManuscriptResearchSplitOpen = useTransientUiStore(
    (s) => s.setManuscriptResearchSplitOpen,
  );

  const [leftNavTab, setLeftNavTab] = useState<'chapters' | 'binder'>('chapters');
  const [isNavDrawerOpen, setNavDrawerOpen] = useState(false);
  const [isInspectorDrawerOpen, setInspectorDrawerOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);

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

  // QNBS-v3: the text comes first, so details start closed until there is room for three columns.
  const isRoomy = useMediaQuery('(min-width: 1536px)');
  const [chaptersShown, setChaptersShown] = useState(true);
  const [detailsShown, setDetailsShown] = useState<boolean | null>(null);
  const detailsOpen = detailsShown ?? isRoomy;
  const chapters = isWide
    ? { isOpen: chaptersShown, toggle: () => setChaptersShown((shown) => !shown) }
    : { isOpen: isNavDrawerOpen, toggle: () => setIsNavDrawerOpen(!isNavDrawerOpen) };
  const details = isWide
    ? { isOpen: detailsOpen, toggle: () => setDetailsShown(!detailsOpen) }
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
    isFocusMode,
    setIsFocusMode,
    manuscriptResearchSplitOpen,
    setManuscriptResearchSplitOpen,
    ...panels,
  };
}

export type UseManuscriptLayoutReturn = ReturnType<typeof useManuscriptLayout>;
