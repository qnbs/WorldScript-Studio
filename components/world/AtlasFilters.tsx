/**
 * The filters of the atlas (#1582): closed until somebody asks for them, so that the map comes
 * first. The button always says how many are active, so a closed filter never works unnoticed.
 */
import type { FC } from 'react';
import { type AtlasFilter, DEFAULT_ATLAS_FILTER } from '../../features/worldAtlas/atlasRouteModel';
import { useTranslation } from '../../hooks/useTranslation';
import type { Character, World } from '../../types';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

const ATLAS_FILTERS_ID = 'atlas-filters';

const LABEL_CLASS = 'flex min-w-0 flex-col gap-1.5 text-xs text-[var(--sc-text-secondary)]';
const FIELD_CLASS =
  'min-h-touch w-full min-w-0 rounded-sc-sm border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] px-2 text-sm text-[var(--sc-text-primary)]';

function parseOptionalOrder(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

function countActiveFilters(filter: AtlasFilter): number {
  const keys = Object.keys(DEFAULT_ATLAS_FILTER) as (keyof AtlasFilter)[];
  return keys.filter((key) => filter[key] !== DEFAULT_ATLAS_FILTER[key]).length;
}

export const AtlasFilterToggle: FC<{
  filter: AtlasFilter;
  isOpen: boolean;
  onToggle: () => void;
}> = ({ filter, isOpen, onToggle }) => {
  const { t } = useTranslation();
  const active = countActiveFilters(filter);
  return (
    <Button
      size="sm"
      variant="secondary"
      className="min-h-touch"
      aria-expanded={isOpen}
      aria-controls={isOpen ? ATLAS_FILTERS_ID : undefined}
      onClick={onToggle}
    >
      {t('worlds.explorer.filters')}
      {active > 0 && ` (${active})`}
      <Icon
        name={isOpen ? 'chevron-up' : 'chevron-down'}
        size="sm"
        className="ms-1"
        aria-hidden="true"
      />
    </Button>
  );
};

const NamedOptions: FC<{
  label: string;
  allLabel: string;
  value: string;
  options: readonly { readonly id: string; readonly name: string }[];
  onChange: (id: string) => void;
}> = ({ label, allLabel, value, options, onChange }) => (
  <label className={LABEL_CLASS}>
    <span>{label}</span>
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={FIELD_CLASS}
    >
      <option value="all">{allLabel}</option>
      {options.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  </label>
);

const SceneNumber: FC<{
  label: string;
  value: number | null;
  placeholder: number;
  max: number;
  onChange: (order: number | null) => void;
}> = ({ label, value, placeholder, max, onChange }) => (
  <label className={LABEL_CLASS}>
    <span>{label}</span>
    <input
      type="number"
      aria-label={label}
      min={1}
      max={max}
      value={value ?? ''}
      placeholder={String(placeholder)}
      onChange={(e) => onChange(parseOptionalOrder(e.target.value))}
      className={FIELD_CLASS}
    />
  </label>
);

export const AtlasFilterPanel: FC<{
  worlds: readonly World[];
  characters: readonly Character[];
  filter: AtlasFilter;
  totalScenes: number;
  onFilterChange: (next: AtlasFilter) => void;
}> = ({ worlds, characters, filter, totalScenes, onFilterChange }) => {
  const { t } = useTranslation();
  const lastScene = Math.max(1, totalScenes);
  return (
    <div
      id={ATLAS_FILTERS_ID}
      className="grid grid-cols-2 gap-2 rounded-sc-md border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-raised)] p-3 lg:grid-cols-4"
    >
      <NamedOptions
        label={t('worlds.explorer.filterWorld')}
        allLabel={t('worlds.explorer.filterAllWorlds')}
        value={filter.worldId}
        options={worlds}
        onChange={(worldId) => onFilterChange({ ...filter, worldId })}
      />
      <NamedOptions
        label={t('worlds.explorer.filterCharacter')}
        allLabel={t('worlds.explorer.filterAllCharacters')}
        value={filter.characterId}
        options={characters}
        onChange={(characterId) => onFilterChange({ ...filter, characterId })}
      />
      <SceneNumber
        label={t('worlds.explorer.filterFromScene')}
        value={filter.minOrder}
        placeholder={1}
        max={lastScene}
        onChange={(minOrder) => onFilterChange({ ...filter, minOrder })}
      />
      <SceneNumber
        label={t('worlds.explorer.filterToScene')}
        value={filter.maxOrder}
        placeholder={lastScene}
        max={lastScene}
        onChange={(maxOrder) => onFilterChange({ ...filter, maxOrder })}
      />
    </div>
  );
};
