// QNBS-v3: the text is always there from tablet width up; chapters and details can be closed, and below 1024px they open as drawers.
import type { ComponentProps, FC, ReactNode } from 'react';
import { useTransientUiStore } from '../../app/transientUiStore';
import { useCommandExecutor } from '../../contexts/CommandExecutorContext';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { ProjectData } from '../../features/project/projectState';
import type { UseManuscriptLayoutReturn } from '../../hooks/useManuscriptLayout';
import { ManuscriptResearchSplit } from '../ManuscriptResearchSplit';
import { UndoRedo } from '../UndoRedo';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';
import { Icon } from '../ui/Icon';
import { ChapterPanel } from './ChapterPanel';
import { InspectorPanel } from './InspectorPanel';
import { ManuscriptEditor } from './ManuscriptEditor';
import { Resizer } from './ResizeHandle';
import { SaveNotice, SaveWord } from './SaveState';

interface ManuscriptDesktopLayoutProps {
  project: ProjectData;
  layout: UseManuscriptLayoutReturn;
  enableBinder: boolean;
}

interface ToolbarButtonProps {
  icon: ComponentProps<typeof Icon>['name'];
  isOn: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}

const ToolbarButton: FC<ToolbarButtonProps> = ({ icon, isOn, onClick, title, children }) => (
  <Button
    variant="ghost"
    size="sm"
    onClick={onClick}
    aria-pressed={isOn}
    title={title}
    className={`!min-h-touch ${
      isOn
        ? 'bg-[var(--sc-surface-overlay)] text-[var(--sc-text-primary)]'
        : 'text-[var(--sc-text-secondary)]'
    }`}
  >
    <Icon name={icon} size="md" className="me-2" aria-hidden />
    {children}
  </Button>
);

const ManuscriptToolbar: FC<{ layout: UseManuscriptLayoutReturn }> = ({ layout }) => {
  const { t } = useManuscriptViewContext();
  const execute = useCommandExecutor();
  const { isFocusMode, toggleFocusMode, chapters, details } = layout;
  return (
    <div
      role="toolbar"
      aria-label={t('sidebar.manuscript')}
      className="flex min-h-[3.25rem] flex-shrink-0 items-center gap-1 px-3"
    >
      {!isFocusMode && (
        <ToolbarButton icon="menu" isOn={chapters.isOpen} onClick={chapters.toggle}>
          {t('manuscript.navigator.title')}
        </ToolbarButton>
      )}
      <UndoRedo />
      <Button
        variant="ghost"
        size="sm"
        data-tour="command-palette-trigger"
        onClick={() => execute('global-open-command-palette')}
        className="min-h-touch min-w-touch text-[var(--sc-text-secondary)]"
        aria-label={t('common.search')}
        title={`${t('common.search')} (Ctrl K)`}
      >
        <Icon name="search" size="md" aria-hidden />
      </Button>
      <span className="flex-grow" />
      <SaveWord className="me-2 text-sm" withIcon />
      <ToolbarButton
        icon={isFocusMode ? 'fullscreen-exit' : 'fullscreen-enter'}
        isOn={isFocusMode}
        onClick={toggleFocusMode}
        title={t(isFocusMode ? 'manuscript.zenMode.exit' : 'manuscript.zenMode.enter')}
      >
        {t('manuscript.zenMode.label')}
      </ToolbarButton>
      {!isFocusMode && (
        <ToolbarButton icon="info" isOn={details.isOpen} onClick={details.toggle}>
          {t('manuscript.inspector.title')}
        </ToolbarButton>
      )}
    </div>
  );
};

const ChapterColumn: FC<Omit<ManuscriptDesktopLayoutProps, 'project'>> = (props) => {
  const { t } = useManuscriptViewContext();
  const { leftPanelWidth, rightPanelWidth, startLeftResize, setLeftPanelWidth } = props.layout;
  return (
    <>
      {/* QNBS-v3: the minimum width keeps every label readable; container-type serves the panel's own width queries. */}
      <div
        className="h-full min-w-60 overflow-hidden border-e border-[var(--sc-border-subtle)]"
        style={{ width: `${leftPanelWidth}%`, containerType: 'inline-size' }}
      >
        <ChapterPanel {...props} />
      </div>
      <Resizer
        onPointerDown={startLeftResize}
        // QNBS-v3: both panels together never take more than 80%, so the text keeps its place.
        onKeyAdjust={(delta) =>
          setLeftPanelWidth((w) => Math.max(15, Math.min(50, 80 - rightPanelWidth, w + delta)))
        }
        label={t('manuscript.resizer.left')}
        value={leftPanelWidth}
      />
    </>
  );
};

const DetailsColumn: FC<{ layout: UseManuscriptLayoutReturn }> = ({ layout }) => {
  const { t } = useManuscriptViewContext();
  const { leftPanelWidth, rightPanelWidth, startRightResize, setRightPanelWidth } = layout;
  return (
    <>
      <Resizer
        onPointerDown={startRightResize}
        onKeyAdjust={(delta) =>
          setRightPanelWidth((w) => Math.max(15, Math.min(50, 80 - leftPanelWidth, w + delta)))
        }
        label={t('manuscript.resizer.right')}
        value={rightPanelWidth}
      />
      <div
        className="h-full min-w-72 overflow-hidden border-s border-[var(--sc-border-subtle)]"
        style={{ width: `${rightPanelWidth}%`, containerType: 'inline-size' }}
      >
        <InspectorPanel />
      </div>
    </>
  );
};

const TabletDrawers: FC<Omit<ManuscriptDesktopLayoutProps, 'project'>> = (props) => {
  const { t } = useManuscriptViewContext();
  const { isNavDrawerOpen, setIsNavDrawerOpen, isInspectorDrawerOpen, setIsInspectorDrawerOpen } =
    props.layout;
  return (
    <>
      <Drawer
        isOpen={isNavDrawerOpen}
        onClose={() => setIsNavDrawerOpen(false)}
        title={t('manuscript.navigator.title')}
        position="left"
      >
        {isNavDrawerOpen && (
          <ChapterPanel {...props} onSectionSelect={() => setIsNavDrawerOpen(false)} />
        )}
      </Drawer>
      <Drawer
        isOpen={isInspectorDrawerOpen}
        onClose={() => setIsInspectorDrawerOpen(false)}
        title={t('manuscript.inspector.title')}
        position="right"
      >
        {isInspectorDrawerOpen && <InspectorPanel />}
      </Drawer>
    </>
  );
};

const WritingArea: FC<ManuscriptDesktopLayoutProps> = ({ project, layout, enableBinder }) => {
  const pinnedBinderNodeId = useTransientUiStore((s) => s.manuscriptPinnedBinderNodeId);
  const { isFocusMode, manuscriptResearchSplitOpen, setManuscriptResearchSplitOpen } = layout;
  return (
    <div
      className={`flex h-full min-w-72 flex-1 flex-col bg-[var(--sc-surface-base)] ${isFocusMode ? 'manuscript-zen-active' : ''}`}
    >
      <ManuscriptToolbar layout={layout} />
      <SaveNotice />
      <div className="flex min-h-0 w-full flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ManuscriptEditor isFocusMode={isFocusMode} />
        </div>
        {manuscriptResearchSplitOpen && enableBinder ? (
          <ManuscriptResearchSplit
            projectId={project.id || 'browser-project'}
            node={project.binderNodes?.find((n) => n.id === pinnedBinderNodeId)}
            onClose={() => setManuscriptResearchSplitOpen(false)}
          />
        ) : null}
      </div>
    </div>
  );
};

export const ManuscriptDesktopLayout: FC<ManuscriptDesktopLayoutProps> = (props) => {
  const { isWide, isFocusMode, chapters, details } = props.layout;
  const hasColumns = isWide && !isFocusMode;
  return (
    <>
      <main className="relative flex min-h-0 flex-grow flex-row">
        {hasColumns && chapters.isOpen && (
          <ChapterColumn layout={props.layout} enableBinder={props.enableBinder} />
        )}
        <WritingArea {...props} />
        {hasColumns && details.isOpen && <DetailsColumn layout={props.layout} />}
      </main>
      {!isWide && <TabletDrawers layout={props.layout} enableBinder={props.enableBinder} />}
    </>
  );
};
