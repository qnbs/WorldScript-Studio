import { type FC, lazy, memo, Suspense, useCallback, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { getProjectTargetIdentity } from '../../features/project/projectIdentity';
import { projectActions } from '../../features/project/projectSlice';
import { partialStorySectionFromSnapshot } from '../../features/project/sectionRestoreHelpers';
import {
  decompressManuscript,
  selectCurrentBranchSnapshots,
  versionControlActions,
} from '../../features/versionControl/versionControlSlice';
import type { StorySection } from '../../types';
import { Button } from '../ui/Button';
import { DebouncedInput } from '../ui/DebouncedInput';
import { DebouncedTextarea } from '../ui/DebouncedTextarea';
import { AiHelpPanel } from './AiHelpPanel';
import { PanelTabs } from './PanelTabs';
import { SceneWorldReferences } from './SceneWorldReferences';

const HEADING = 'text-sm font-semibold text-[var(--sc-text-primary)]';

// QNBS-v3 (#1561): load scene rehearsal lazily on explicit request so the default writing path pays zero bytes.
const LazySceneRehearsalModal = lazy(() =>
  import('./SceneRehearsalModal').then((m) => ({ default: m.SceneRehearsalModal })),
);

interface SavedEditorCursor {
  scrollTop: number;
  scrollLeft: number;
  selectionStart: number;
  selectionEnd: number;
  selectionDirection: 'forward' | 'backward' | 'none';
}

const Figures: FC = () => {
  const { t, language, activeSectionStats } = useManuscriptViewContext();
  const { wordCount, charCount, readTime } = activeSectionStats;
  const number = new Intl.NumberFormat(language);
  const rows = [
    [t('manuscript.details.words'), number.format(wordCount)],
    [t('manuscript.inspector.charCount'), number.format(charCount)],
    [
      t('manuscript.inspector.readTime'),
      t('manuscript.inspector.readTimeValue', { time: number.format(readTime) }),
    ],
  ];
  return (
    <section className="space-y-3">
      <h3 className={HEADING}>{t('manuscript.inspector.statsTitle')}</h3>
      <dl className="space-y-3 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-3">
            <dt className="text-[var(--sc-text-secondary)]">{name}</dt>
            <dd className="font-semibold tabular-nums text-[var(--sc-text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

const EarlierVersions: FC<{ chapter: StorySection }> = ({ chapter }) => {
  const { t, language, manuscript } = useManuscriptViewContext();
  const dispatch = useAppDispatch();
  const versions = useAppSelector(selectCurrentBranchSnapshots).filter(
    (version) => version.sectionId === chapter.id,
  );
  const date = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short' });

  const save = () =>
    dispatch(
      versionControlActions.createSnapshot({
        label: t('manuscript.sectionHistory.snapshotLabel', { title: chapter.title }),
        sections: manuscript,
        sectionId: chapter.id,
      }),
    );
  const bringBack = (packed: string) => {
    const [section] = decompressManuscript(packed);
    if (!section) return;
    const changes = partialStorySectionFromSnapshot(section);
    dispatch(projectActions.updateManuscriptSection({ id: chapter.id, changes }));
  };

  return (
    <section className="space-y-3 border-t border-[var(--sc-border-subtle)] pt-5">
      <h3 className={HEADING}>{t('manuscript.sectionHistory.title')}</h3>
      {versions.length === 0 ? (
        <p className="text-sm text-[var(--sc-text-secondary)]">
          {t('manuscript.sectionHistory.empty')}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--sc-border-subtle)]">
          {versions.map((version) => (
            <li key={version.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-grow">
                <span className="block text-sm font-medium text-[var(--sc-text-primary)] [overflow-wrap:anywhere]">
                  {version.label}
                </span>
                <time
                  dateTime={new Date(version.timestamp).toISOString()}
                  className="text-xs text-[var(--sc-text-secondary)]"
                >
                  {date.format(new Date(version.timestamp))}
                </time>
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="min-h-touch flex-shrink-0"
                onClick={() => bringBack(version.manuscriptSnapshot)}
              >
                {t('manuscript.sectionHistory.restore')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" size="sm" className="min-h-touch w-full" onClick={save}>
        {t('manuscript.sectionHistory.saveSnapshot')}
      </Button>
    </section>
  );
};

const SceneRehearsalAction: FC<{ chapter: StorySection }> = ({ chapter }) => {
  const { t, editorRef } = useManuscriptViewContext();
  const projectIdentity = useAppSelector((state) =>
    getProjectTargetIdentity(state.project?.present),
  );
  const [isRehearsalOpen, setIsRehearsalOpen] = useState(false);
  const savedCursorRef = useRef<SavedEditorCursor | null>(null);

  const openRehearsal = useCallback(() => {
    const editor = editorRef.current;
    savedCursorRef.current = editor
      ? {
          scrollTop: editor.scrollTop,
          scrollLeft: editor.scrollLeft,
          selectionStart: editor.selectionStart,
          selectionEnd: editor.selectionEnd,
          selectionDirection: editor.selectionDirection ?? 'none',
        }
      : null;
    setIsRehearsalOpen(true);
  }, [editorRef]);

  const closeRehearsal = useCallback(() => {
    setIsRehearsalOpen(false);
    const saved = savedCursorRef.current;
    savedCursorRef.current = null;
    if (!saved) return;
    // QNBS-v3: restore focus, cursor, and scroll after Modal tears down its focus trap.
    requestAnimationFrame(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(saved.selectionStart, saved.selectionEnd, saved.selectionDirection);
      editor.scrollTop = saved.scrollTop;
      editor.scrollLeft = saved.scrollLeft;
    });
  }, [editorRef]);

  return (
    <section className="border-t border-[var(--sc-border-subtle)] pt-5">
      <Button variant="secondary" size="sm" className="min-h-touch w-full" onClick={openRehearsal}>
        {t('manuscript.rehearsal.openButton')}
      </Button>
      {isRehearsalOpen && (
        <Suspense fallback={null}>
          <LazySceneRehearsalModal
            isOpen={isRehearsalOpen}
            onClose={closeRehearsal}
            section={chapter}
            projectIdentity={projectIdentity}
          />
        </Suspense>
      )}
    </section>
  );
};

/** What belongs to the open chapter: its figures, linked place and earlier versions. */
const ChapterDetails: FC = () => {
  const { t, activeSection } = useManuscriptViewContext();
  // QNBS-v3 (#818): Settings → Advanced Editor → Writing Statistics shows or hides the figures.
  const showsFigures = useAppSelector(
    (state) => state.settings.advancedEditor?.writingStats ?? true,
  );
  // QNBS-v3 (#1561): Settings → Advanced Editor → Scene rehearsal lets writers disable the entry without touching projects.
  const showsRehearsal = useAppSelector(
    (state) => state.settings.advancedEditor?.sceneRehearsal ?? true,
  );
  return (
    <div className="space-y-5 p-4">
      {showsFigures && <Figures />}
      {activeSection && (
        <SceneWorldReferences
          section={activeSection}
          heading={t('sceneboard.timeline.locationLabel')}
          worldsHeading={t('manuscript.location.linkedWorlds')}
          className="space-y-3 border-t border-[var(--sc-border-subtle)] pt-5"
        />
      )}
      {activeSection && showsRehearsal && <SceneRehearsalAction chapter={activeSection} />}
      {activeSection && <EarlierVersions chapter={activeSection} />}
    </div>
  );
};

const LABEL = 'mb-2 block text-sm font-medium text-[var(--sc-text-secondary)]';

/** Title and logline of the book. */
const ProjectDetails: FC = () => {
  const { t, project } = useManuscriptViewContext();
  const dispatch = useAppDispatch();
  return (
    <div className="space-y-5 p-4">
      <div>
        <label htmlFor="projectTitle" className={LABEL}>
          {t('dashboard.details.projectTitle')}
        </label>
        <DebouncedInput
          id="projectTitle"
          value={project.title}
          onDebouncedChange={(value) => dispatch(projectActions.updateTitle(value))}
          placeholder={t('dashboard.details.projectTitlePlaceholder')}
        />
      </div>
      <div>
        <label htmlFor="projectLogline" className={LABEL}>
          {t('dashboard.details.logline')}
        </label>
        <DebouncedTextarea
          id="projectLogline"
          value={project.logline}
          onDebouncedChange={(value) => dispatch(projectActions.updateLogline(value))}
          placeholder={t('dashboard.details.loglinePlaceholder')}
          rows={4}
        />
      </div>
    </div>
  );
};

const CONTENT = { chapter: ChapterDetails, ai: AiHelpPanel, project: ProjectDetails };

/** The details beside the text: the chapter, the help of an AI, and the book. */
export const InspectorPanel = memo(() => {
  const { t, detailsTab, setDetailsTab } = useManuscriptViewContext();
  const Content = CONTENT[detailsTab];
  return (
    <PanelTabs
      id="details-tabs"
      label={t('manuscript.inspector.title')}
      tabs={[
        { id: 'chapter', label: t('manuscript.details.chapter') },
        { id: 'ai', label: t('manuscript.details.ai') },
        { id: 'project', label: t('manuscript.details.project') },
      ]}
      current={detailsTab}
      onChange={setDetailsTab}
    >
      <Content />
    </PanelTabs>
  );
});
InspectorPanel.displayName = 'InspectorPanel';
