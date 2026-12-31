import type { FC } from 'react';
import type { PlaceCluster } from '../../features/worldAtlas/atlasRouteModel';
import { useTranslation } from '../../hooks/useTranslation';

export interface AtlasPin {
  readonly cluster: PlaceCluster;
  /** Position in the map, in percent of its width and height. */
  readonly leftPct: number;
  readonly topPct: number;
  /** Which part of the marker sits on the place, in percent of its size; its middle when missing. */
  readonly anchor?: { readonly x: number; readonly y: number };
}

const CENTER = { x: 50, y: 50 } as const;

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
      {pins.map(({ cluster, leftPct, topPct, anchor = CENTER }) => {
        const isSelected = cluster.places.some((p) => p.occurrenceKey === selectedKey);
        const count = String(cluster.places.length);
        const single = cluster.places.length === 1 ? cluster.places[0] : undefined;
        const label = single
          ? `${single.location.name || t('manuscript.location.untitled')} (${single.worldName})`
          : t('worlds.explorer.clusterLabel', { count });
        const pinText = single ? single.location.name.slice(0, 12) || '?' : count;
        return (
          <button
            // The marker of the chosen place stays the same button while places regroup, so it keeps the focus.
            key={isSelected ? selectedKey : cluster.places[0]?.occurrenceKey}
            type="button"
            aria-label={label}
            aria-pressed={isSelected}
            onClick={() => onSelectCluster(cluster)}
            className={`absolute min-h-touch min-w-touch flex items-center justify-center rounded-full px-2 text-xs font-semibold border shadow-sm ${
              isSelected
                ? 'border-[var(--sc-accent)] bg-[var(--sc-accent)] text-[var(--sc-text-on-accent)] z-20'
                : 'border-[var(--sc-border-strong)] bg-[var(--sc-surface-raised)] text-[var(--sc-text-primary)] z-10'
            }`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transform: `translate(-${anchor.x}%, -${anchor.y}%)`,
            }}
          >
            {pinText}
          </button>
        );
      })}
    </>
  );
};
