// QNBS-v3: Extracted from WriterView.tsx to keep each file ≤350 lines per architecture rules
import type { FC, KeyboardEvent } from 'react';
import { useCallback } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { proForgeActions } from '../../features/proForge/proForgeSlice';
import {
  selectIsPanelOpen,
  versionControlActions,
} from '../../features/versionControl/versionControlSlice';
import { useFirstUseFlag } from '../../hooks/useFirstUseFlag';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useTranslation } from '../../hooks/useTranslation';
import {
  getDesktopGridClass,
  getMobileTabLabel,
  getNextTabOnKey,
  getPanelA11yProps,
  getPanelVisibilityClass,
  useWriterLayout,
  type WriterMobileTab,
} from '../../hooks/useWriterLayout';
import { ProForgeDashboard } from '../proForge/ProForgeDashboard';
import { AiScratchpad } from './AiScratchpad';
import { ContextPanel } from './ContextPanel';
import { ToolsPanel } from './ToolsPanel';
import { WriterModeBadge } from './WriterModeBadge';
import { WriterModeCoachmark } from './WriterModeCoachmark';

const WRITER_TABS: readonly WriterMobileTab[] = ['context', 'tools', 'result'];

const WriterViewUI: FC = () => {
  const { t, dir } = useTranslation();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const dispatch = useAppDispatch();
  const isVCPanelOpen = useAppSelector(selectIsPanelOpen);
  const isProForgeEnabled = useAppSelector((s) => s.featureFlags.enableProForge);
  const isProForgeActive = useAppSelector((s) => s.proForge.isActive);
  const {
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
  } = useWriterLayout();

  // QNBS-v3: one-time mode coachmarks (persist via localStorage) so first-time users learn what
  // Flow / Focus / ProForge do without a heavyweight tour framework.
  const [seenFlow, markFlowSeen] = useFirstUseFlag('flow');
  const [seenFocus, markFocusSeen] = useFirstUseFlag('focus');
  const [seenProForge, markProForgeSeen] = useFirstUseFlag('proforge');

  const contextHidden = Boolean(collapsedPanels['context']);
  const toolsHidden = Boolean(collapsedPanels['tools']);
  const isContextCollapsed = isDesktop && !focusMode && contextHidden;
  const isToolsCollapsed = isDesktop && !focusMode && toolsHidden;

  // QNBS-v3: badge reset clears layout (focus/collapse/flow) AND turns off the Redux-owned
  // ProForge mode, guaranteeing a return to the default 3-column view in one click.
  const handleResetLayout = useCallback(() => {
    resetLayout();
    if (isProForgeActive) dispatch(proForgeActions.setProForgeActive(false));
  }, [resetLayout, isProForgeActive, dispatch]);

  const handleTabKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>, current: WriterMobileTab) => {
      const next = getNextTabOnKey(current, e.key, dir);
      if (!next) return;
      e.preventDefault();
      setActiveMobileTab(next);
      document.getElementById(`writer-tab-${next}`)?.focus();
    },
    [dir, setActiveMobileTab],
  );

  const modeBadge = (
    <WriterModeBadge
      flowMode={flowMode}
      focusMode={focusMode}
      proForgeActive={isProForgeActive}
      contextHidden={contextHidden}
      toolsHidden={toolsHidden}
      onReset={handleResetLayout}
      t={t}
    />
  );

  // X-2: Flow Mode — full-screen AiScratchpad, all panels hidden
  if (flowMode) {
    return (
      <div className="min-h-full md:h-full flex flex-col min-w-0 pb-[env(safe-area-inset-bottom)] md:pb-0">
        {modeBadge}
        {!seenFlow && (
          <div className="mb-2">
            <WriterModeCoachmark
              title={t('writer.coachmark.flow.title')}
              body={t('writer.coachmark.flow.body')}
              dismissLabel={t('writer.coachmark.dismiss')}
              onDismiss={markFlowSeen}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-xs text-[var(--sc-text-muted)]">{t('writer.flowMode.hint')}</span>
          <button
            type="button"
            onClick={toggleFlowMode}
            aria-label={t('writer.flowMode.exit')}
            className="text-xs min-h-touch px-3 py-1.5 rounded border border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)] transition-colors touch-manipulation"
          >
            ⊠ {t('writer.flowMode.exitLabel')}
          </button>
        </div>
        <div className="flex-1 min-h-0 flex flex-col md:overflow-hidden">
          <AiScratchpad />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full md:h-full flex flex-col min-w-0">
      {modeBadge}
      {/* Focus Mode Toggle + Panel Controls (Desktop) */}
      <div className="hidden md:flex items-center justify-end mb-2 gap-2">
        {/* QNBS-v3: ProForge pipeline mode toggle — only visible when feature flag is enabled */}
        {isProForgeEnabled && (
          <button
            type="button"
            data-testid="writer-proforge-btn-desktop"
            onClick={() => dispatch(proForgeActions.setProForgeActive(!isProForgeActive))}
            aria-pressed={isProForgeActive}
            aria-label={
              isProForgeActive ? t('proforge.toggle.deactivate') : t('proforge.toggle.activate')
            }
            // QNBS-v3: desktop counterpart of the mobile ProForge/VC-panel contrast fix below —
            // bg-accent/20 + text-ring-focus (a semi-transparent accent) was the same sub-4.5:1
            // sepia failure, just via a different token pairing; use the vetted nav-active pair.
            className={`text-xs px-2 py-1 rounded border transition-colors ${
              isProForgeActive
                ? 'bg-[var(--nav-background-active)] border-[var(--sc-accent)]/40 text-[var(--nav-text-active)]'
                : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)]'
            }`}
          >
            {isProForgeActive ? '🔥 ProForge' : 'ProForge'}
          </button>
        )}
        <button
          type="button"
          onClick={() => togglePanel('context')}
          title={collapsedPanels['context'] ? t('writer.context.show') : t('writer.context.hide')}
          className="text-xs px-2 py-1 rounded border border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)] transition-colors"
        >
          {collapsedPanels['context']
            ? `▷ ${t('writer.context.label')}`
            : `◁ ${t('writer.context.label')}`}
        </button>
        <button
          type="button"
          onClick={() => togglePanel('tools')}
          title={collapsedPanels['tools'] ? t('writer.tools.show') : t('writer.tools.hide')}
          className="text-xs px-2 py-1 rounded border border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)] transition-colors"
        >
          {collapsedPanels['tools']
            ? `▷ ${t('writer.tools.label')}`
            : `◁ ${t('writer.tools.label')}`}
        </button>
        <button
          type="button"
          onClick={() => setFocusMode((f) => !f)}
          title={focusMode ? t('writer.focusMode.exit') : t('writer.focusMode.enter')}
          className={`text-xs px-2 py-1 rounded border transition-colors ${focusMode ? 'bg-[var(--nav-background-active)] border-[var(--sc-accent)]/40 text-[var(--nav-text-active)]' : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)]'}`}
        >
          {focusMode
            ? `⊠ ${t('writer.focusMode.exitLabel')}`
            : `⊡ ${t('writer.focusMode.enterLabel')}`}
        </button>
        {/* X-2: Flow Mode — hides all panels, leaves only AiScratchpad + Esc-to-exit */}
        <button
          type="button"
          onClick={toggleFlowMode}
          title={t('writer.flowMode.title')}
          aria-label={t('writer.flowMode.title')}
          className="text-xs px-2 py-1 rounded border border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)] transition-colors"
        >
          ✦ {t('writer.flowMode.enterLabel')}
        </button>
        {/* QNBS-v3: ARIA + minimum touch target for VC toggle — axe/E2E and mobile Writer stability. */}
        {/* QNBS-v3: active state uses --nav-background-active/--nav-text-active (pre-vetted per-theme contrast pair, see index.css), not --sc-accent for both bg and text — the raw bg-accent/20 + text-accent combo measured 4.47:1 on sepia (axe color-contrast, needs 4.5:1). */}
        <button
          type="button"
          data-testid="writer-version-control-btn"
          onClick={() => dispatch(versionControlActions.togglePanel())}
          title={t('writer.versionControl.tooltip')}
          aria-label={t('writer.versionControl.label')}
          aria-expanded={isVCPanelOpen}
          className={`text-xs min-h-touch px-3 py-2 rounded border transition-colors touch-manipulation ${isVCPanelOpen ? 'bg-[var(--nav-background-active)] border-[var(--sc-accent)]/40 text-[var(--nav-text-active)]' : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)]'}`}
        >
          ⎎ {t('writer.versionControl.label')}
        </button>
      </div>

      {/* QNBS-v3: mobile toolbar wraps cleanly at 320px/RTL/long locales with pointer-aware touch targets. */}
      <div className="md:hidden flex flex-wrap items-center justify-end mb-2 gap-2">
        {isProForgeEnabled && (
          <button
            type="button"
            data-testid="writer-proforge-btn-mobile"
            onClick={() => dispatch(proForgeActions.setProForgeActive(!isProForgeActive))}
            aria-pressed={isProForgeActive}
            aria-label={
              isProForgeActive ? t('proforge.toggle.deactivate') : t('proforge.toggle.activate')
            }
            className={`text-xs min-h-touch px-3 py-2 rounded border transition-colors touch-manipulation ${
              isProForgeActive
                ? 'bg-[var(--nav-background-active)] border-[var(--sc-accent)]/40 text-[var(--nav-text-active)]'
                : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)]'
            }`}
          >
            {isProForgeActive ? '🔥 ProForge' : 'ProForge'}
          </button>
        )}
        <button
          type="button"
          onClick={toggleFlowMode}
          aria-label={t('writer.flowMode.title')}
          className="text-xs min-h-touch px-3 py-2 rounded border border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)] transition-colors touch-manipulation"
        >
          ✦ {t('writer.flowMode.enterLabel')}
        </button>
        <button
          type="button"
          data-testid="writer-version-control-btn"
          onClick={() => dispatch(versionControlActions.togglePanel())}
          aria-label={t('writer.versionControl.label')}
          aria-expanded={isVCPanelOpen}
          className={`text-xs min-h-touch px-3 py-2 rounded border transition-colors touch-manipulation ${isVCPanelOpen ? 'bg-[var(--nav-background-active)] border-[var(--sc-accent)]/40 text-[var(--nav-text-active)]' : 'border-[var(--sc-border-subtle)] text-[var(--sc-text-muted)] hover:text-[var(--sc-text-primary)] hover:bg-[var(--sc-surface-raised)]'}`}
        >
          ⎎ {t('writer.versionControl.label')}
        </button>
      </div>

      {/* QNBS-v3: first-use coachmarks for Focus / ProForge — shown once until dismissed */}
      {((focusMode && !seenFocus) || (isProForgeActive && !seenProForge)) && (
        <div className="mb-3 space-y-2">
          {focusMode && !seenFocus && (
            <WriterModeCoachmark
              title={t('writer.coachmark.focus.title')}
              body={t('writer.coachmark.focus.body')}
              dismissLabel={t('writer.coachmark.dismiss')}
              onDismiss={markFocusSeen}
            />
          )}
          {isProForgeActive && !seenProForge && (
            <WriterModeCoachmark
              title={t('writer.coachmark.proforge.title')}
              body={t('writer.coachmark.proforge.body')}
              dismissLabel={t('writer.coachmark.dismiss')}
              onDismiss={markProForgeSeen}
            />
          )}
        </div>
      )}

      {/* QNBS-v3 (#1459): APG ARIA tablist with matching tab IDs, roving tabindex, RTL-aware arrow keys, and localized non-truncated labels. */}
      <div
        role="tablist"
        aria-label={t('writer.studio.title')}
        className="md:hidden p-1 mx-0 mb-3 bg-[var(--sc-surface-overlay)] rounded-xl flex items-stretch gap-1 border border-[var(--sc-border-subtle)]/50 shadow-inner select-none"
      >
        {WRITER_TABS.map((tab) => (
          <button
            type="button"
            role="tab"
            id={`writer-tab-${tab}`}
            key={tab}
            tabIndex={activeMobileTab === tab ? 0 : -1}
            aria-selected={activeMobileTab === tab}
            aria-controls={`writer-panel-${tab}`}
            data-testid={`writer-tab-${tab}`}
            onClick={() => setActiveMobileTab(tab)}
            onKeyDown={(e) => handleTabKeyDown(e, tab)}
            className={`flex-1 min-w-0 min-h-touch px-2 py-2 text-xs sm:text-sm font-semibold leading-tight text-center break-words rounded-lg transition-colors duration-200 motion-reduce:transition-none touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)] ${
              activeMobileTab === tab
                ? 'bg-[var(--sc-surface-raised)] text-[var(--sc-text-primary)] shadow-md ring-1 ring-[var(--sc-ring-focus)]'
                : 'text-[var(--sc-text-muted)] hover:text-[var(--sc-text-secondary)]'
            }`}
          >
            {getMobileTabLabel(tab, isProForgeActive, t)}
          </button>
        ))}
      </div>

      {/* QNBS-v3 (#1459): single-mount responsive container eliminates duplicate DOM IDs (#writer-section-select/#style) and lets mobile panels grow naturally inside <main> scroll while preserving the desktop 3-column grid. The grid takes the height left below the toolbar; full height pushed its last 50 px out of the window. */}
      <div
        ref={mobilePanelRef}
        className={`max-md:flex-1 max-md:min-h-0 min-w-0 flex flex-col pb-[env(safe-area-inset-bottom)] md:pb-0 md:grid md:grid-rows-[minmax(0,1fr)] md:gap-6 md:flex-1 md:min-h-[28rem] md:items-start transition-all duration-300 motion-reduce:transition-none ${getDesktopGridClass(focusMode, collapsedPanels)}`}
      >
        <div
          id="writer-panel-context"
          {...getPanelA11yProps(
            isDesktop,
            'context',
            t('writer.studio.context.title'),
            isContextCollapsed,
          )}
          className={`transition-all duration-300 motion-reduce:transition-none ${getPanelVisibilityClass('context', activeMobileTab, focusMode, collapsedPanels)}`}
        >
          <ContextPanel />
        </div>
        <div
          id="writer-panel-tools"
          {...getPanelA11yProps(
            isDesktop,
            'tools',
            isProForgeActive ? t('writer.modeBadge.proforge') : t('writer.studio.tools.title'),
            isToolsCollapsed,
          )}
          className={`transition-all duration-300 motion-reduce:transition-none ${getPanelVisibilityClass('tools', activeMobileTab, focusMode, collapsedPanels)}`}
        >
          {isProForgeActive ? <ProForgeDashboard /> : <ToolsPanel />}
        </div>
        <div
          id="writer-panel-result"
          {...getPanelA11yProps(isDesktop, 'result', t('writer.studio.result.title'), false)}
          className={getPanelVisibilityClass('result', activeMobileTab, focusMode, collapsedPanels)}
        >
          <AiScratchpad />
        </div>
      </div>
    </div>
  );
};

export { WriterViewUI };
