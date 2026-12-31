import React, { useEffect } from 'react';
import { ICONS } from '../constants';
import { APP_SECTIONS } from '../constants/sections';
import { useIsFocused, useIsWriting } from '../hooks/useAppFrame';
import { useTranslation } from '../hooks/useTranslation';
import type { View } from '../types';
import { CustomIcon } from './ui/Icon';

const SEARCH_PATH = 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z';

interface SidebarProps {
  currentView: View;
  onNavigate: (view: View) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (isOpen: boolean) => void;
  onOpenSearch: () => void;
  /** QNBS-v3: v1.20 — show the LoRA Fine-Tuning nav entry only when the flag is on. */
  enableLora?: boolean;
}

interface NavLook {
  /** Active row of the bar, the mark in it, and the mark under an active tab. */
  row: string;
  rowMark: React.ReactNode;
  tabMark: string;
  icon: string;
  activeIcon: string;
  tabIcon: string;
  activeTabIcon: string;
}

const ATLAS_LOOK: NavLook = {
  row: 'bg-[var(--nav-background-active)] text-[var(--nav-text-active)] font-semibold',
  rowMark: <span className="absolute start-0 h-full top-0 w-1 bg-[var(--nav-border-active)]" />,
  tabMark: 'bg-[var(--nav-border-active)]',
  icon: 'text-[var(--sc-text-muted)]',
  activeIcon: '',
  tabIcon: '',
  activeTabIcon: '',
};

/** The menu beside the manuscript, as approved in #1434. */
const MANUSCRIPT_LOOK: NavLook = {
  row: 'bg-gradient-to-r from-[var(--nav-background-active)] to-transparent text-[var(--nav-text-active)] shadow-sm font-semibold',
  rowMark: (
    <>
      <span className="absolute start-0 h-full top-0 w-1 bg-[var(--nav-border-active)] shadow-[0_0_15px_2px_var(--nav-border-active)]"></span>
      <span className="absolute inset-0 bg-gradient-to-r from-[var(--nav-border-active)]/10 to-transparent pointer-events-none"></span>
    </>
  ),
  tabMark: 'bg-[var(--nav-border-active)] shadow-[0_0_8px_1px_var(--nav-border-active)]',
  icon: 'text-[var(--sc-text-muted)]',
  activeIcon: 'bg-[var(--nav-border-active)]/15 text-[var(--nav-text-active)]',
  tabIcon: '',
  activeTabIcon: '',
};

// QNBS-v3 (#1583): an entry has the color of its view everywhere, active or not; the approved manuscript view keeps its own look.
const navLookOn =
  (currentView: View) =>
  (id: string): NavLook => {
    const { tone, colorClass, textColor } = APP_SECTIONS[id as View];
    return currentView === 'manuscript'
      ? { ...MANUSCRIPT_LOOK, icon: colorClass, tabIcon: textColor }
      : { ...ATLAS_LOOK, icon: tone, activeIcon: tone, tabIcon: tone, activeTabIcon: tone };
  };

const NavItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
  look?: NavLook;
  /** Spotlight tour anchor (`data-tour`) */
  dataTour?: string;
}> = React.memo(({ icon, label, isActive, onClick, look = ATLAS_LOOK, dataTour }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={dataTour}
      className={`relative flex items-center w-full px-3 py-2.5 text-start rounded-xl transition-all duration-300 group touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] overflow-hidden ${
        isActive
          ? look.row
          : 'text-[var(--sc-text-secondary)] hover:bg-[var(--nav-background-hover)] hover:text-[var(--sc-text-primary)] font-medium'
      }`}
      aria-current={isActive ? 'page' : undefined}
    >
      {isActive && look.rowMark}
      <div className="relative z-10 flex items-center gap-3">
        <div
          className={`p-1.5 rounded-lg flex-shrink-0 transition-all duration-300 ${
            isActive ? look.activeIcon : `${look.icon} group-hover:scale-105`
          }`}
          aria-hidden="true"
        >
          {/* QNBS-v3: the surrounding navigation item supplies the accessible label. */}
          <CustomIcon className="w-4 h-4" strokeWidth={isActive ? 2 : 1.5} aria-hidden="true">
            {icon}
          </CustomIcon>
        </div>
        {/* The narrow bar ends before the name, so nothing moves when it opens. */}
        <span className="whitespace-nowrap text-sm tracking-wide in-data-narrow:ps-3">{label}</span>
      </div>
    </button>
  );
});
NavItem.displayName = 'NavItem';

/** Bottom tab bar item for mobile */
const BottomTabItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
  look?: NavLook;
  // QNBS-v3: stable data-tour anchor lets E2E recovery navigation find this button without matching translated label text
  dataTour?: string;
}> = React.memo(({ icon, label, isActive, onClick, look = ATLAS_LOOK, dataTour }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tour={dataTour}
      className={`relative flex flex-col items-center flex-1 min-w-0 min-h-[44px] pt-2.5 pb-1 transition-colors duration-200 touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] rounded-lg ${
        isActive ? 'text-[var(--nav-text-active)]' : 'text-[var(--sc-text-muted)]'
      }`}
      aria-current={isActive ? 'page' : undefined}
    >
      <CustomIcon
        className={`w-5 h-5 transition-transform duration-200 ${isActive ? `scale-110 ${look.activeTabIcon}` : look.tabIcon}`}
        strokeWidth={isActive ? 2 : 1.5}
        aria-hidden="true"
      >
        {icon}
      </CustomIcon>
      <span
        className={`line-clamp-2 max-w-full break-words text-[10px] max-[359px]:tracking-tighter mt-1 leading-tight text-center ${isActive ? 'font-semibold' : 'font-medium'}`}
      >
        {label}
      </span>
      {isActive && (
        <span
          className={`absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-0.5 rounded-full ${look.tabMark}`}
        />
      )}
    </button>
  );
});
BottomTabItem.displayName = 'BottomTabItem';

const SearchItem: React.FC<{
  closeMenu: (isOpen: false) => void;
  onOpenSearch: () => void;
}> = ({ closeMenu, onOpenSearch }) => {
  const { t } = useTranslation();
  return (
    <NavItem
      icon={<path strokeLinecap="round" strokeLinejoin="round" d={SEARCH_PATH} />}
      label={t('common.search')}
      isActive={false}
      onClick={() => {
        closeMenu(false);
        onOpenSearch();
      }}
    />
  );
};

/** What the bar on the desktop looks like in this view; a missing attribute is the wide bar. */
function useBarStyle(view: View): { 'data-narrow'?: true; 'data-focused'?: true } {
  const isNarrow = useIsWriting(view);
  const isFocused = useIsFocused(view);
  return { ...(isNarrow && { 'data-narrow': true }), ...(isFocused && { 'data-focused': true }) };
}

/** The narrow bar reaches to the top of the window, where the header has the logo otherwise. */
const NarrowLogo: React.FC = () => (
  <img
    src={`${import.meta.env.BASE_URL}favicon.svg`}
    alt=""
    className="mb-3 ms-2.5 hidden size-8 flex-shrink-0 in-data-narrow:block"
  />
);

// Close the mobile sidebar on Escape. Module-level so the Sidebar component itself stays small.
function useCloseSidebarOnEscape(isOpen: boolean, setIsOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, setIsOpen]);
}

const MOBILE_TAB_IDS: ReadonlySet<string> = new Set([
  'dashboard',
  'manuscript',
  'writer',
  'sceneboard',
]);

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onNavigate,
  isSidebarOpen,
  setIsSidebarOpen,
  onOpenSearch,
  enableLora = false,
}) => {
  const { t } = useTranslation();
  const barStyle = useBarStyle(currentView);
  const lookOf = navLookOn(currentView);

  const handleNavigation = (view: View) => {
    onNavigate(view);
    setIsSidebarOpen(false);
  };

  useCloseSidebarOnEscape(isSidebarOpen, setIsSidebarOpen);

  // QNBS-v3: icon comes from APP_SECTIONS SSOT — no duplicate icon definitions here
  const allNavItems = [
    { id: 'dashboard', label: t('sidebar.dashboard'), icon: ICONS.DASHBOARD },
    { id: 'manuscript', label: t('sidebar.manuscript'), icon: ICONS.WRITER },
    { id: 'writer', label: t('sidebar.writer'), icon: ICONS.SPARKLES },
    { id: 'templates', label: t('sidebar.templates'), icon: ICONS.TEMPLATES },
    { id: 'outline', label: t('sidebar.outline'), icon: ICONS.OUTLINE },
    { id: 'characters', label: t('sidebar.characters'), icon: ICONS.CHARACTERS },
    { id: 'world', label: t('sidebar.world'), icon: ICONS.WORLD },
    { id: 'sceneboard', label: t('sidebar.sceneboard'), icon: ICONS.SCENEBOARD },
    // QNBS-v3: Scenario exposes the canonical projection from primary navigation.
    { id: 'scenario', label: t('sidebar.scenario'), icon: ICONS.DOCUMENT_TEXT },
    { id: 'characterGraph', label: t('sidebar.characterGraph'), icon: ICONS.CHARACTERGRAPH },
    {
      id: 'consistencyChecker',
      label: t('sidebar.consistencyChecker'),
      icon: ICONS.CONSISTENCYCHECKER,
    },
    { id: 'critic', label: t('sidebar.critic'), icon: ICONS.CRITIC },
    { id: 'export', label: t('sidebar.export'), icon: ICONS.EXPORT },
    // QNBS-v3: v1.20 — LoRA Fine-Tuning entry surfaces only when enableLoraAdapters is on.
    ...(enableLora ? [{ id: 'lora', label: t('sidebar.lora'), icon: ICONS.LORA }] : []),
    { id: 'settings', label: t('sidebar.settings'), icon: ICONS.SETTINGS },
    { id: 'help', label: t('sidebar.help'), icon: ICONS.HELP },
  ];

  // Desktop sidebar: main items vs bottom items
  const desktopNavItems = allNavItems.filter((i) => i.id !== 'settings' && i.id !== 'help');
  const desktopBottomItems = allNavItems.filter((i) => i.id === 'settings' || i.id === 'help');

  // Mobile bottom tab bar: 4 key views + "More" button (desktop sidebar unchanged)
  const mobileTabBarItems = allNavItems.filter((item) => MOBILE_TAB_IDS.has(item.id));

  // Check if current view is one of the tab bar views
  const isTabBarView = mobileTabBarItems.some((item) => item.id === currentView);

  return (
    <>
      {/* ── Mobile bottom navbar ── */}
      <nav
        data-tour="nav-mobile"
        // QNBS-v3 (#1397): popovers measure the usable viewport above this fixed bar (components/ui/selectPlacement.ts).
        data-viewport-obstruction="bottom"
        className="md:hidden fixed bottom-0 start-0 end-0 z-40 bg-[var(--sc-surface-raised)]/95 backdrop-blur-xl border-t border-[var(--sc-border-subtle)] flex min-h-[var(--sc-mobile-tab-bar-height)] items-stretch safe-bottom"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        aria-label={t('sidebar.mobileNavigation')}
      >
        {mobileTabBarItems.map((item) => (
          <BottomTabItem
            key={item.id}
            icon={item.icon}
            label={item.label}
            isActive={currentView === item.id}
            onClick={() => handleNavigation(item.id as View)}
            look={lookOf(item.id)}
          />
        ))}
        {/* "More" button opens the bottom sheet */}
        <BottomTabItem
          icon={ICONS.MENU}
          label={t('common.more')}
          isActive={isSidebarOpen || !isTabBarView}
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          dataTour="nav-more"
        />
      </nav>

      {/* ── Mobile overlay backdrop ── */}
      <div
        className={`fixed inset-0 bg-[var(--sc-backdrop-strong)] backdrop-blur-sm z-40 transition-opacity duration-300 md:hidden ${isSidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* ── Mobile bottom sheet ── */}
      <aside
        id="sidebar-mobile"
        aria-label={t('sidebar.overflowMenuAria')}
        aria-hidden={!isSidebarOpen ? true : undefined}
        inert={!isSidebarOpen ? true : undefined}
        className={`
          md:hidden fixed start-0 end-0 bottom-0 z-50
          bg-[var(--sc-surface-raised)] backdrop-blur-3xl
          rounded-t-2xl shadow-2xl
          max-h-[75dvh] overflow-hidden
          flex flex-col
          transform transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]
          ${isSidebarOpen ? 'translate-y-0' : 'translate-y-full'}
        `}
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        {/* Drag handle */}
        <button
          type="button"
          className="flex justify-center pt-3 pb-2 w-full bg-transparent border-none cursor-pointer"
          onClick={() => setIsSidebarOpen(false)}
          aria-label={t('common.cancel')}
        >
          <div className="w-10 h-1 rounded-full bg-[var(--sc-text-muted)]/40" />
        </button>
        <div className="overflow-y-auto overscroll-contain px-3 pb-4 space-y-1.5">
          <SearchItem closeMenu={setIsSidebarOpen} onOpenSearch={onOpenSearch} />
          {allNavItems.map((item) => (
            <NavItem
              key={item.id}
              icon={item.icon}
              label={item.label}
              isActive={currentView === item.id}
              onClick={() => handleNavigation(item.id as View)}
              look={lookOf(item.id)}
              {...(item.id === 'settings' ? { dataTour: 'nav-settings' as const } : {})}
            />
          ))}
        </div>
      </aside>

      {/* ── Desktop sidebar ── */}
      <aside
        id="sidebar"
        data-tour="sidebar-desktop"
        aria-label={t('sidebar.mainAria')}
        {...barStyle}
        className="hidden md:flex data-focused:hidden! w-64 fixed top-16 start-0 h-[calc(100vh-4rem)] z-40 flex-col justify-between overflow-hidden border-e border-[var(--sc-border-subtle)] py-4 px-3 transition-[width] duration-200 data-narrow:top-0 data-narrow:h-dvh data-narrow:w-19 data-narrow:bg-[var(--sc-surface-raised)] data-narrow:hover:w-64 data-narrow:hover:shadow-sc-xl data-narrow:hover:delay-300 data-narrow:has-[:focus-visible]:w-64 data-narrow:has-[:focus-visible]:shadow-sc-xl motion-reduce:transition-none"
      >
        <NarrowLogo />
        <div className="flex-grow flex flex-col overflow-y-auto no-scrollbar space-y-6">
          <nav className="flex flex-col space-y-1.5" aria-label={t('sidebar.primaryNavAria')}>
            {desktopNavItems.map((item) => (
              <NavItem
                key={item.id}
                icon={item.icon}
                label={item.label}
                isActive={currentView === item.id}
                onClick={() => handleNavigation(item.id as View)}
                look={lookOf(item.id)}
              />
            ))}
          </nav>
        </div>
        <nav
          className="flex flex-col space-y-1.5 mt-4 border-t border-[var(--sc-border-subtle)] pt-4"
          aria-label={t('sidebar.secondaryNavAria')}
        >
          {desktopBottomItems.map((item) => (
            <NavItem
              key={item.id}
              icon={item.icon}
              label={item.label}
              isActive={currentView === item.id}
              onClick={() => handleNavigation(item.id as View)}
              look={lookOf(item.id)}
              {...(item.id === 'settings' ? { dataTour: 'nav-settings' as const } : {})}
            />
          ))}
        </nav>
      </aside>
    </>
  );
};
