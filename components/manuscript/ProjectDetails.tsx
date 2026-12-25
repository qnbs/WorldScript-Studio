import type { FC } from 'react';
import { useAppDispatch } from '../../app/hooks';
import { useManuscriptViewContext } from '../../contexts/ManuscriptViewContext';
import { projectActions } from '../../features/project/projectSlice';
import { DebouncedInput } from '../ui/DebouncedInput';
import { DebouncedTextarea } from '../ui/DebouncedTextarea';

const LABEL = 'mb-2 block text-sm font-medium text-[var(--sc-text-secondary)]';

/** Title and logline of the book. */
export const ProjectDetails: FC = () => {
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
