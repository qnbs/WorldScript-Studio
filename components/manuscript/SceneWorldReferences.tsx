import type { FC } from 'react';
import { useAppSelector } from '../../app/hooks';
import {
  type ResolvedWorldLocation,
  resolveDirectWorlds,
  resolveSceneLocation,
  type SceneLocationResolution,
  selectSceneLocationIndex,
} from '../../features/project/sceneLocationResolver';
import { useTranslation } from '../../hooks/useTranslation';
import type { StorySection, World } from '../../types';

function truncateSummary(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

const UniqueLocationCard: FC<{
  match: ResolvedWorldLocation;
  untitledLabel: string;
}> = ({ match, untitledLabel }) => {
  const description = match.location.description || match.world.description;
  return (
    <div className="p-2 rounded-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)]">
      <p className="text-sm font-semibold text-[var(--sc-text-primary)] [overflow-wrap:anywhere]">
        {match.location.name || untitledLabel}
      </p>
      <p className="text-xs text-[var(--sc-text-secondary)] [overflow-wrap:anywhere]">
        {match.world.name}
      </p>
      {description && (
        <p className="text-xs text-[var(--sc-text-secondary)] mt-1 line-clamp-3">
          {truncateSummary(description, 120)}
        </p>
      )}
    </div>
  );
};

const AmbiguousLocationNotice: FC<{
  matches: readonly ResolvedWorldLocation[];
  notice: string;
  untitledLabel: string;
}> = ({ matches, notice, untitledLabel }) => (
  <div
    role="status"
    className="p-2 rounded-lg border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)] space-y-2"
  >
    <p className="text-xs font-medium text-[var(--sc-warning-fg)]">{notice}</p>
    <ul className="space-y-1">
      {matches.map((match) => (
        <li
          key={match.occurrenceKey}
          className="text-xs text-[var(--sc-text-primary)] [overflow-wrap:anywhere]"
        >
          <span className="font-semibold">{match.location.name || untitledLabel}</span>
          {' · '}
          <span className="text-[var(--sc-text-secondary)]">{match.world.name}</span>
        </li>
      ))}
    </ul>
  </div>
);

const LocationStatusBlock: FC<{
  resolution: SceneLocationResolution;
  t: (key: string) => string;
}> = ({ resolution, t }) => {
  if (resolution.status === 'unique') {
    return (
      <UniqueLocationCard
        match={resolution.match}
        untitledLabel={t('manuscript.location.untitled')}
      />
    );
  }
  if (resolution.status === 'ambiguous') {
    return (
      <AmbiguousLocationNotice
        matches={resolution.matches}
        notice={t('manuscript.location.ambiguous')}
        untitledLabel={t('manuscript.location.untitled')}
      />
    );
  }
  if (resolution.status === 'missing') {
    return (
      <div
        role="status"
        className="p-2 rounded-lg border border-[var(--sc-warning-border)] bg-[var(--sc-warning-bg)]"
      >
        <p className="text-xs text-[var(--sc-warning-fg)]">{t('manuscript.location.missing')}</p>
      </div>
    );
  }
  return null;
};

const DirectWorldsList: FC<{
  worlds: readonly World[];
  subheading?: string;
}> = ({ worlds, subheading }) => {
  if (worlds.length === 0) return null;
  return (
    <div className="space-y-2">
      {subheading && (
        <p className="text-xs font-medium text-[var(--sc-text-secondary)]">{subheading}</p>
      )}
      <ul className="space-y-2">
        {worlds.map((w) => (
          <li
            key={w.id}
            className="p-2 rounded-lg border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)]"
          >
            <p className="text-sm font-semibold text-[var(--sc-text-primary)] [overflow-wrap:anywhere]">
              {w.name}
            </p>
            {w.description && (
              <p className="text-xs text-[var(--sc-text-secondary)] mt-1 line-clamp-3">
                {truncateSummary(w.description, 120)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export interface SceneWorldReferencesProps {
  section: StorySection;
  showEmptyState?: boolean;
  heading?: string;
  worldsHeading?: string;
  className?: string;
}

export const SceneWorldReferences: FC<SceneWorldReferencesProps> = ({
  section,
  showEmptyState = false,
  heading,
  worldsHeading,
  className = 'space-y-2 p-2',
}) => {
  const { t } = useTranslation();
  const locationIndex = useAppSelector(selectSceneLocationIndex);
  const resolution = resolveSceneLocation(locationIndex, section.sceneLocationId);
  const directWorlds = resolveDirectWorlds(locationIndex, section.worldIds);
  const hasLocation = resolution.status !== 'unassigned';

  if (!hasLocation && directWorlds.length === 0) {
    if (!showEmptyState) return null;
    return (
      <p className="text-sm text-[var(--sc-text-secondary)] text-center py-4">
        {t('reference.world.empty')}
      </p>
    );
  }

  const sectionHeading = hasLocation ? heading : worldsHeading;

  return (
    <section className={className}>
      {sectionHeading && (
        <h3 className="text-sm font-semibold text-[var(--sc-text-primary)]">{sectionHeading}</h3>
      )}
      <LocationStatusBlock resolution={resolution} t={t} />
      <DirectWorldsList
        worlds={directWorlds}
        {...(hasLocation ? { subheading: t('manuscript.location.linkedWorlds') } : {})}
      />
    </section>
  );
};
