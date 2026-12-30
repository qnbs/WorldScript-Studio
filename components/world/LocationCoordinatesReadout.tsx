import type { FC } from 'react';
import { classifyLocationCoordinates } from '../../features/worldAtlas/atlasRouteModel';
import { formatDegrees } from '../../features/worldAtlas/locationCoordinates';
import { useTranslation } from '../../hooks/useTranslation';
import type { WorldLocation } from '../../types';

export interface LocationCoordinatesReadoutProps {
  readonly coordinates: WorldLocation['coordinates'];
}

/** Shows where a place lies, or why it has no position. Shared by the place list and the atlas (#1562). */
export const LocationCoordinatesReadout: FC<LocationCoordinatesReadoutProps> = ({
  coordinates,
}) => {
  const { t, language } = useTranslation();
  const { status, point } = classifyLocationCoordinates(coordinates);

  if (status === 'invalid') {
    return (
      <p role="note" className="text-xs text-[var(--sc-warning-fg)]">
        {t('worlds.explorer.invalidNote')}
      </p>
    );
  }
  if (!point) {
    return (
      <p className="text-xs text-[var(--sc-text-muted)]">{t('worlds.explorer.statusUnplaced')}</p>
    );
  }
  const rows = [
    { label: t('worlds.locations.latitude'), value: point.lat },
    { label: t('worlds.locations.longitude'), value: point.lng },
  ];
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--sc-text-secondary)]">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex gap-1.5">
          <dt>{label}</dt>
          <dd className="tabular-nums text-[var(--sc-text-primary)]">
            {/* bdi keeps the minus sign beside its number in right-to-left languages. */}
            <bdi>{formatDegrees(value, language)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
};
