import type React from 'react';
import { ActionCreators as UndoAction } from 'redux-undo';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import type { RootState } from '../app/store';
import { ICONS } from '../constants';
import { selectEnableVoiceSupport } from '../features/featureFlags/featureFlagsSlice';
import { selectCanRedo, selectCanUndo } from '../features/project/projectSelectors';
import { useTranslation } from '../hooks/useTranslation';
import { useVoice } from '../hooks/useVoice';
import { viewNavigationLabelKey } from '../services/viewNavigationLabels';
import type { View } from '../types';
// QNBS-v3: the shared icon wrapper keeps action glyphs decorative and ref-safe.
import { CustomIcon, Icon } from './ui/Icon';
import { SaveStatusIndicator } from './ui/SaveStatusIndicator';
import { SectionIcon } from './ui/SectionIcon';
import { Tooltip } from './ui/Tooltip';

/** The manuscript view shows the state of saving beside the chapter, but only when there is a chapter. */
export function viewShowsSaving(state: RootState, view: View): boolean {
  return view === 'manuscript' && Boolean(state.project.present?.data?.manuscript?.length);
}

const SavingNote: React.FC<{ view: View }> = ({ view }) =>
  useAppSelector((state) => viewShowsSaving(state, view)) ? null : <SaveStatusIndicator />;

interface HeaderProps {
  currentView: View;
  setIsSidebarOpen: (isOpen: boolean) => void;
  isSidebarOpen: boolean;
  onOpenPalette: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  setIsSidebarOpen,
  isSidebarOpen,
  onOpenPalette,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const canUndo = useAppSelector(selectCanUndo);
  const canRedo = useAppSelector(selectCanRedo);
  const voiceEnabled = useAppSelector(selectEnableVoiceSupport);
  const { startListening, stopListening, isListening } = useVoice();

  const handleUndo = () => {
    if (canUndo) {
      dispatch(UndoAction.undo());
    }
  };

  const handleRedo = () => {
    if (canRedo) {
      dispatch(UndoAction.redo());
    }
  };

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
      <div className="flex items-center gap-4 flex-shrink-0">
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          className="md:hidden p-2 -ml-2 text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] transition-colors"
          aria-label={t('header.openMenu')}
          aria-controls="sidebar"
          aria-expanded={isSidebarOpen}
        >
          <CustomIcon className="w-6 h-6" aria-hidden="true">
            {ICONS.MENU}
          </CustomIcon>
        </button>
        <div className="flex items-center gap-3">
          {/* QNBS-v3: dynamic section icon — color derives from APP_SECTIONS SSOT per currentView */}
          <span className="hidden sm:flex">
            <SectionIcon section={currentView} size="sm" />
          </span>
          <h1 className="text-lg font-bold tracking-tight text-[var(--sc-text-primary)]">
            {pageTitle}
          </h1>
        </div>
      </div>

      <div className="flex-grow max-w-xl px-4 hidden sm:block">
        <Tooltip label={t('tooltip.commandPalette')} shortcut={t('tooltip.commandPaletteShortcut')}>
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
              className="me-3 group-hover:text-[var(--sc-text-primary)] transition-colors"
              aria-hidden="true"
            />
            <span className="flex-grow text-left group-hover:text-[var(--sc-text-secondary)] transition-colors">
              {t('palette.placeholder')}...
            </span>
            <div className="flex gap-1 items-center">
              <kbd className="hidden md:inline-flex items-center h-5 px-2 text-[10px] font-mono font-bold text-[var(--sc-text-muted)] bg-[var(--sc-surface-base)] rounded border border-[var(--sc-border-subtle)] shadow-sm group-hover:border-[var(--sc-border-strong)] transition-colors">
                Ctrl K
              </kbd>
            </div>
          </button>
        </Tooltip>
      </div>

      <div className="flex items-center gap-2 sm:gap-4">
        <button
          type="button"
          onClick={onOpenPalette}
          className="sm:hidden p-2 text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)]"
          aria-label={t('palette.placeholder')}
        >
          <Icon name="search" size="lg" aria-hidden="true" />
        </button>

        {/* Voice Control Button — only shown when voice is enabled in feature flags */}
        {voiceEnabled && (
          <button
            type="button"
            id="voice-control-button"
            className={`sm:hidden p-2 ${isListening ? 'text-[var(--sc-danger-fg)]' : 'text-[var(--sc-text-secondary)]'} hover:text-[var(--sc-text-primary)]`}
            aria-label={t('voice.control')}
            aria-pressed={isListening}
            onClick={() => {
              if (isListening) {
                stopListening();
              } else {
                startListening();
              }
            }}
          >
            <CustomIcon className="w-6 h-6" aria-hidden="true">
              {/* QNBS-v3: Heroicons microphone icon — replaces incorrect bookmark-shaped placeholder */}
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
              />
            </CustomIcon>
          </button>
        )}

        <SavingNote view={currentView} />

        <div className="w-px h-6 bg-[var(--sc-border-subtle)] mx-1 hidden sm:block"></div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            className="p-2 rounded-lg text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-overlay)] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            aria-label={t('common.undo')}
            title={t('common.undo')}
          >
            {/* QNBS-v3: the undo button's accessible name comes from its label, not its glyph. */}
            <CustomIcon className="w-5 h-5" aria-hidden="true">
              {ICONS.UNDO}
            </CustomIcon>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            className="p-2 rounded-lg text-[var(--sc-text-secondary)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-overlay)] disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            aria-label={t('common.redo')}
            title={t('common.redo')}
          >
            {/* QNBS-v3: the redo button's accessible name comes from its label, not its glyph. */}
            <CustomIcon className="w-5 h-5" aria-hidden="true">
              {ICONS.REDO}
            </CustomIcon>
          </button>
        </div>
      </div>
    </header>
  );
};
