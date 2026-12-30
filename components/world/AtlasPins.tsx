import type { FC } from 'react';
import type { PlaceCluster } from '../../features/worldAtlas/atlasRouteModel';
import { useTranslation } from '../../hooks/useTranslation';

export interface AtlasPin {
  readonly cluster: PlaceCluster;
  /** Position in the map, in percent of its width and height. */
  readonly leftPct: number;
  readonly topPct: number;
}

export interface AtlasPinsProps {
  readonly pins: readonly AtlasPin[];
  readonly selectedKey: string | null;
  readonly onSelectCluster: (cluster: PlaceCluster) => void;
}

/** The places on a map: real buttons, so keyboard, touch and screen readers work. */
export const AtlasPins: FC<AtlasPinsProps> = ({ pins, selectedKey, onSelectCluster }) => {
  const { t } = useTranslation();
  return (
    <>
      {pins.map(({ cluster, leftPct, topPct }) => {
        const isSelected = cluster.places.some((p) => p.occurrenceKey === selectedKey);
        const first = cluster.places[0];
        const label =
          cluster.places.length === 1 && first
            ? `${first.location.name || t('manuscript.location.untitled')} (${first.worldName})`
            : t('worlds.explorer.clusterLabel', { count: String(cluster.places.length) });
        const pinText =
          cluster.places.length > 1
            ? String(cluster.places.length)
            : first?.location.name.slice(0, 12) || '?';
        return (
          <button
            key={cluster.id}
            type="button"
            aria-label={label}
            aria-pressed={isSelected}
            onClick={() => onSelectCluster(cluster)}
            className={`absolute -translate-x-1/2 -translate-y-1/2 min-h-touch min-w-touch flex items-center justify-center rounded-full px-2 text-xs font-semibold border shadow-sm ${
              isSelected
                ? 'border-[var(--sc-accent)] bg-[var(--sc-accent)] text-[var(--sc-text-on-accent)] z-20'
                : 'border-[var(--sc-border-strong)] bg-[var(--sc-surface-raised)] text-[var(--sc-text-primary)] z-10'
            }`}
            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
          >
            {pinText}
          </button>
        );
      })}
    </>
  );
};
