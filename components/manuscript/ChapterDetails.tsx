import type { FC } from 'react';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { projectActions } from '../../features/project/projectSlice';
import { partialStorySectionFromSnapshot } from '../../features/project/sectionRestoreHelpers';
import {
  decompressManuscript,
  selectCurrentBranchSnapshots,
  versionControlActions,
} from '../../features/versionControl/versionControlSlice';
import type { StorySection } from '../../types';
import { Button } from '../ui/Button';

const HEADING = 'text-sm font-semibold text-[var(--sc-text-primary)]';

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

/** What belongs to the open chapter: its figures and its earlier versions. */
export const ChapterDetails: FC = () => {
  const { activeSection } = useManuscriptViewContext();
  // QNBS-v3 (#818): Settings → Advanced Editor → Writing Statistics shows or hides the figures.
  const showsFigures = useAppSelector(
    (state) => state.settings.advancedEditor?.writingStats ?? true,
  );
  return (
    <div className="space-y-5 p-4">
      {showsFigures && <Figures />}
      {activeSection && <EarlierVersions chapter={activeSection} />}
    </div>
  );
};
