import type React from 'react';
import { ICONS } from '../constants';
import { useIsWriting } from '../hooks/useAppFrame';
import { useTranslation } from '../hooks/useTranslation';
import { viewNavigationLabelKey } from '../services/viewNavigationLabels';
import type { View } from '../types';
import { UndoRedo } from './UndoRedo';
// QNBS-v3: the shared icon wrapper keeps action glyphs decorative and ref-safe.
import { CustomIcon, Icon } from './ui/Icon';
import { SaveStatusIndicator } from './ui/SaveStatusIndicator';
import { SectionIcon } from './ui/SectionIcon';
import { Tooltip } from './ui/Tooltip';
import { VoiceControlButton } from './VoiceControlButton';

interface HeaderProps {
  currentView: View;
  setIsSidebarOpen: (isOpen: boolean) => void;
  isSidebarOpen: boolean;
  onOpenPalette: () => void;
}

const HeaderBar: React.FC<HeaderProps> = ({
  currentView,
  setIsSidebarOpen,
  isSidebarOpen,
  onOpenPalette,
}) => {
  const { t } = useTranslation();
  const pageTitle = t(viewNavigationLabelKey(currentView));

  return (
    // QNBS-v3 (Visual Maturity #D, DS-6): the header is persistent whole-app chrome shown on every screen, the opposite of the "rare, transient" case DS-6 reserves glass for — solid surface replaces the always-on blur, and the decorative specular-highlight strip (same anti-pattern PR B removed from Card) is gone.
    <header
      data-tour="app-header"
      className="
        fixed top-0 left-0 right-0 z-30 h-16
        bg-[var(--sc-surface-raised)]
        border-b border-[var(--sc-border-subtle)]
        flex items-center justify-between px-4 sm:px-6
        transition-all duration-300
    "
    >
      <div className="flex min-w-0 items-center gap-4">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          className="md:hidden flex-shrink-0 p-2 -ms-2 text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] transition-colors"
          aria-label={t('header.openMenu')}
          aria-controls="sidebar"
          aria-expanded={isSidebarOpen}
        >
          <CustomIcon className="w-6 h-6" aria-hidden="true">
            {ICONS.MENU}
          </CustomIcon>
        </button>
        <div className="flex min-w-0 items-center gap-3">
          {/* QNBS-v3: dynamic section icon — derives from APP_SECTIONS SSOT per currentView */}
          <span className="hidden shrink-0 sm:flex">
            <SectionIcon section={currentView} size="sm" />
          </span>
          <h1 className="truncate text-lg font-bold tracking-tight text-[var(--sc-text-primary)]">
            {pageTitle}
          </h1>
        </div>
      </div>

      <div className="flex-grow min-w-40 max-w-xl px-4 hidden sm:block">
        <Tooltip
          label={t('tooltip.commandPalette')}
          shortcut={t('tooltip.commandPaletteShortcut')}
          constrainWidth
        >
          <button
            type="button"
            data-tour="command-palette-trigger"
            onClick={onOpenPalette}
            // QNBS-v3 (Visual Maturity #D, DS-6): solid --sc-surface-overlay replaces a translucent /50 bg now that the header behind it is opaque too; hover moves to --sc-surface-raised (a different token, not just full-alpha overlay) so hover still has visible contrast; rounded-sc-lg matches the token-driven radius scale instead of a raw Tailwind value.
            className="w-full h-11 rounded-sc-lg bg-[var(--sc-surface-overlay)] border border-[var(--sc-border-subtle)] hover:border-[var(--border-interactive)] hover:bg-[var(--sc-surface-raised)] hover:shadow-[var(--sc-shadow-sm)] transition-all flex items-center px-4 text-sm text-[var(--sc-text-muted)] group shadow-sm"
          >
            {/* QNBS-v3: decorative palette glyph is hidden because the button has a text label. */}
            <Icon
              name="search"
              size="sm"
              className="me-3 shrink-0 group-hover:text-[var(--sc-text-primary)] transition-colors"
              aria-hidden="true"
            />
            <span className="flex-grow truncate text-start group-hover:text-[var(--sc-text-secondary)] transition-colors">
              {t('palette.placeholder')}
            </span>
            <div className="flex gap-1 items-center">
              <kbd className="hidden md:inline-flex items-center h-5 px-2 text-[10px] font-mono font-bold text-[var(--sc-text-muted)] bg-[var(--sc-surface-base)] rounded border border-[var(--sc-border-subtle)] shadow-sm group-hover:border-[var(--sc-border-strong)] transition-colors">
                Ctrl K
              </kbd>
            </div>
          </button>
        </Tooltip>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 sm:gap-4">
        <button
          type="button"
          onClick={onOpenPalette}
          className="sm:hidden p-2 text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]"
          aria-label={t('palette.placeholder')}
        >
          <Icon name="search" size="lg" aria-hidden="true" />
        </button>

        <VoiceControlButton />

        <SaveStatusIndicator />

        <div className="w-px h-6 bg-[var(--sc-border-subtle)] mx-1 hidden sm:block"></div>

        <UndoRedo />
      </div>
    </header>
  );
};

/** The bar at the top of the app. The manuscript has a bar of its own. */
export const Header: React.FC<HeaderProps> = (props) =>
  useIsWriting(props.currentView) ? null : <HeaderBar {...props} />;
