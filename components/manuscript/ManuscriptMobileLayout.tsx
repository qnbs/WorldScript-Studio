// QNBS-v3: the phone layout: the chapter name opens the list from below, details open from the side. From tablet width up see ManuscriptDesktopLayout.
import type { FC } from 'react';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import type { ProjectData } from '../../features/project/projectState';
import type { UseManuscriptLayoutReturn } from '../../hooks/useManuscriptLayout';
import { UndoRedo } from '../UndoRedo';
import { Button } from '../ui/Button';
import { DictationButton } from '../ui/DictationButton';
import { Drawer } from '../ui/Drawer';
import { Icon } from '../ui/Icon';
import { VoiceControlButton } from '../VoiceControlButton';
import { ChapterPanel } from './ChapterPanel';
import { InspectorPanel } from './InspectorPanel';
import { ManuscriptEditor } from './ManuscriptEditor';
import { SaveNotice, SaveWord } from './SaveState';

interface ManuscriptMobileLayoutProps {
  project: ProjectData;
  layout: UseManuscriptLayoutReturn;
  enableBinder: boolean;
}

/** Name and place of the open chapter; opens the chapter list. */
const ChapterButton: FC<{ project: ProjectData; isOpen: boolean; onClick: () => void }> = ({
  project,
  isOpen,
  onClick,
}) => {
  const { activeSection, t } = useManuscriptViewContext();
  const index = project.manuscript.findIndex((section) => section.id === activeSection?.id);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      className="flex min-h-touch min-w-0 flex-grow items-center gap-2 rounded-sc-md px-2 py-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sc-ring-focus)]"
    >
      <span className="min-w-0">
        <span className="block truncate text-base font-semibold text-[var(--sc-text-primary)]">
          {activeSection?.title || t('manuscript.navigator.title')}
        </span>
        {/* One row, so that nothing jumps while saving; two on a narrow phone or after a failure, where both have to stay readable. */}
        {index >= 0 && (
          <span className="flex gap-x-2 text-xs text-[var(--sc-text-secondary)] max-[379px]:flex-col has-[[data-state=failed]]:flex-col">
            <span className="truncate">
              {t('manuscript.navigator.position', {
                number: String(index + 1),
                total: String(project.manuscript.length),
              })}
            </span>{' '}
            <SaveWord />
          </span>
        )}
      </span>
      <Icon name="chevron-down" size="sm" className="flex-shrink-0" aria-hidden />
    </button>
  );
};

export const ManuscriptMobileLayout: FC<ManuscriptMobileLayoutProps> = ({
  project,
  layout,
  enableBinder,
}) => {
  const { t, editorRef } = useManuscriptViewContext();
  const { isNavDrawerOpen, setIsNavDrawerOpen, isInspectorDrawerOpen, setIsInspectorDrawerOpen } =
    layout;

  return (
    <>
      <header className="sticky top-0 z-20 flex flex-shrink-0 items-center gap-1 border-b border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-1 md:hidden">
        <ChapterButton
          project={project}
          isOpen={isNavDrawerOpen}
          onClick={() => setIsNavDrawerOpen(true)}
        />
        <UndoRedo isCompact />
        <VoiceControlButton />
        <DictationButton targetRef={editorRef} className="min-h-touch min-w-touch flex-shrink-0" />
        <Button
          variant="ghost"
          onClick={() => setIsInspectorDrawerOpen(true)}
          size="sm"
          className="min-h-touch min-w-touch flex-shrink-0"
          aria-label={t('manuscript.inspector.title')}
        >
          <Icon name="info" size="lg" />
        </Button>
      </header>
      <SaveNotice />

      <div className="relative min-h-0 flex-grow overflow-hidden bg-[var(--sc-surface-raised)] md:hidden">
        <ManuscriptEditor isFocusMode={false} />
      </div>

      <Drawer
        isOpen={isNavDrawerOpen}
        onClose={() => setIsNavDrawerOpen(false)}
        title={t('manuscript.navigator.title')}
        position="bottom"
      >
        {isNavDrawerOpen && (
          <ChapterPanel
            layout={layout}
            enableBinder={enableBinder}
            onSectionSelect={() => setIsNavDrawerOpen(false)}
          />
        )}
      </Drawer>
      <Drawer
        isOpen={isInspectorDrawerOpen}
        onClose={() => setIsInspectorDrawerOpen(false)}
        title={t('manuscript.inspector.title')}
        position="bottom"
      >
        {isInspectorDrawerOpen && <InspectorPanel />}
      </Drawer>
    </>
  );
};
