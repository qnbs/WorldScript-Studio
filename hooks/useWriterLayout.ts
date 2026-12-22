// QNBS-v3: Local UI/layout state for WriterViewUI, extracted so the view component focuses on
// rendering. Owns mobile tab, panel collapse, desktop focus mode, the flow-mode Escape handler,
// and the mobile swipe-to-switch-panel wiring.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWriterViewContext } from '../contexts/WriterViewContext';
import { useSwipeGesture } from './useSwipeGesture';
import { useTranslation } from './useTranslation';

const MOBILE_TABS = ['context', 'tools', 'result'] as const;
export type WriterMobileTab = (typeof MOBILE_TABS)[number];

export function getDesktopGridClass(
  focusMode: boolean,
  collapsedPanels: Record<string, boolean>,
): string {
  if (focusMode) return 'md:grid-cols-2';
  if (collapsedPanels['context'] && collapsedPanels['tools']) return 'md:grid-cols-[0_0_1fr]';
  if (collapsedPanels['context']) return 'md:grid-cols-[0_1fr_1fr]';
  if (collapsedPanels['tools']) return 'md:grid-cols-[1fr_0_1fr]';
  return 'md:grid-cols-3';
}

export function getMobileTabLabel(
  tab: WriterMobileTab,
  isProForgeActive: boolean,
  t: (key: string) => string,
): string {
  if (tab === 'context') return t('writer.context.label');
  if (tab === 'tools') return isProForgeActive ? 'ProForge' : t('writer.tools.label');
  return t('writer.studio.result.title');
}

export function getNextTabOnKey(
  current: WriterMobileTab,
  key: string,
  dir: 'ltr' | 'rtl' | undefined,
): WriterMobileTab | null {
  const index = MOBILE_TABS.indexOf(current);
  if (key === 'Home') return MOBILE_TABS[0]!;
  if (key === 'End') return MOBILE_TABS[MOBILE_TABS.length - 1]!;
  const isNext = dir === 'rtl' ? key === 'ArrowLeft' : key === 'ArrowRight';
  const isPrev = dir === 'rtl' ? key === 'ArrowRight' : key === 'ArrowLeft';
  if (isNext) return MOBILE_TABS[(index + 1) % MOBILE_TABS.length]!;
  if (isPrev) return MOBILE_TABS[(index - 1 + MOBILE_TABS.length) % MOBILE_TABS.length]!;
  return null;
}

export function getPanelVisibilityClass(
  tab: WriterMobileTab,
  activeMobileTab: WriterMobileTab,
  focusMode: boolean,
  collapsedPanels: Record<string, boolean>,
): string {
  const mobileClass = activeMobileTab === tab ? 'flex flex-col flex-1 min-h-0 min-w-0' : 'hidden';
  if (tab === 'tools' && focusMode) return `${mobileClass} md:hidden`;
  if (!focusMode && collapsedPanels[tab]) {
    return `${mobileClass} md:block md:h-full md:w-0 md:opacity-0 md:invisible md:pointer-events-none md:overflow-hidden`;
  }
  return `${mobileClass} md:block md:h-full md:min-h-0 md:overflow-hidden md:opacity-100`;
}

// QNBS-v3 (#1459): desktop hides the mobile tablist, so switch panels to named regions and mark collapsed panes inert/aria-hidden so keyboard focus cannot enter w-0 columns.
export function getPanelA11yProps(
  isDesktop: boolean,
  tab: WriterMobileTab,
  label: string,
  collapsed: boolean,
) {
  if (!isDesktop) {
    return {
      role: 'tabpanel' as const,
      'aria-labelledby': `writer-tab-${tab}`,
    };
  }
  return {
    role: 'region' as const,
    'aria-label': label,
    ...(collapsed ? { 'aria-hidden': true as const, inert: true } : {}),
  };
}

export function useWriterLayout() {
  const { flowMode, toggleFlowMode } = useWriterViewContext();
  const { dir } = useTranslation();
  const [activeMobileTab, setActiveMobileTab] = useState<WriterMobileTab>('tools');
  const [collapsedPanels, setCollapsedPanels] = useState<Record<string, boolean>>({});
  const [focusMode, setFocusMode] = useState(false);
  const mobilePanelRef = useRef<HTMLDivElement>(null);

  // X-2: Escape exits Flow Mode without conflicting with global shortcuts (no existing Escape handler found in useGlobalKeyboardShortcuts)
  useEffect(() => {
    if (!flowMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggleFlowMode();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [flowMode, toggleFlowMode]);

  const stepMobileTab = useCallback((delta: -1 | 1) => {
    setActiveMobileTab((prev) => {
      const nextIdx = MOBILE_TABS.indexOf(prev) + delta;
      return MOBILE_TABS[nextIdx] ?? prev;
    });
  }, []);

  // QNBS-v3: stable callback refs avoid re-binding useSwipeGesture listeners on every render and honor RTL tab order.
  const onSwipeLeft = useCallback(() => {
    stepMobileTab(dir === 'rtl' ? -1 : 1);
  }, [dir, stepMobileTab]);
  const onSwipeRight = useCallback(() => {
    stepMobileTab(dir === 'rtl' ? 1 : -1);
  }, [dir, stepMobileTab]);
  useSwipeGesture(mobilePanelRef, { onSwipeLeft, onSwipeRight });

  const togglePanel = (panel: string) => {
    setCollapsedPanels((prev) => ({ ...prev, [panel]: !prev[panel] }));
  };

  // QNBS-v3: one-click "restore standard layout" — clears focus mode + panel collapse and exits
  // flow mode, returning the writer to the default 3-column view. ProForge lives in Redux and is
  // reset by the caller (WriterViewUI) since it isn't owned by this layout hook.
  const resetLayout = useCallback(() => {
    setFocusMode(false);
    setCollapsedPanels({});
    // QNBS-v3: also restore the default mobile tab, so "restore standard layout" returns small
    // screens to the Tools panel rather than leaving them stuck on a non-default tab.
    setActiveMobileTab('tools');
    if (flowMode) toggleFlowMode();
  }, [flowMode, toggleFlowMode]);

  return {
    flowMode,
    toggleFlowMode,
    activeMobileTab,
    setActiveMobileTab,
    collapsedPanels,
    togglePanel,
    focusMode,
    setFocusMode,
    resetLayout,
    mobilePanelRef,
    mobileTabs: MOBILE_TABS,
  };
}

export type UseWriterLayoutReturn = ReturnType<typeof useWriterLayout>;
