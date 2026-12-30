/**
 * Accessible optional locale-aware coordinate editor for WorldLocationsTab (#1562).
 * Supports explicit Save, Cancel (no mutation), Clear (omits coordinates key), and Undo via WorldViewContext.
 */
import type { FC } from 'react';
import { useId, useState } from 'react';
import { useWorldViewContext } from '../../contexts/WorldViewContext';
import {
  classifyLocationCoordinates,
  type GeoPoint,
} from '../../features/worldAtlas/atlasRouteModel';
import {
  initialCoordinateDraft,
  parseCoordinateDraft,
  updateLocationCoordinatesAtIndex,
} from '../../features/worldAtlas/locationCoordinates';
import { useTranslation } from '../../hooks/useTranslation';
import type { World, WorldLocation } from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

export interface LocationCoordinatesEditorProps {
  readonly world: World;
  readonly location: WorldLocation;
  readonly locationIndex: number;
  readonly disabled: boolean;
}

const CoordinatesReadout: FC<{
  location: WorldLocation;
  disabled: boolean;
  onStartEdit: () => void;
}> = ({ location, disabled, onStartEdit }) => {
  const { t } = useTranslation();
  const classified = classifyLocationCoordinates(location.coordinates);
  const buttonKey =
    classified.status === 'unplaced'
      ? 'worlds.locations.setCoordinates'
      : 'worlds.locations.editCoordinates';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <div className="text-xs">
        {classified.status === 'placed' && classified.point && (
          <span className="tabular-nums text-[var(--sc-text-secondary)]">
            {t('worlds.explorer.coordinatesReadout', {
              lat: classified.point.lat.toFixed(2),
              lng: classified.point.lng.toFixed(2),
            })}
          </span>
        )}
        {classified.status === 'invalid' && (
          <span role="note" className="text-[var(--sc-warning-fg)]">
            {t('worlds.explorer.invalidNote')}
          </span>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-touch"
        disabled={disabled}
        onClick={onStartEdit}
      >
        {t(buttonKey)}
      </Button>
    </div>
  );
};

const CoordinateInputField: FC<{
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  hasError: boolean;
  errorId: string;
  onChange: (value: string) => void;
}> = ({ id, label, value, disabled, hasError, errorId, onChange }) => (
  <label htmlFor={id} className="space-y-1 text-xs text-[var(--sc-text-secondary)]">
    <span>{label}</span>
    <Input
      id={id}
      inputMode="decimal"
      value={value}
      readOnly={disabled}
      aria-invalid={hasError}
      aria-describedby={hasError ? errorId : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  </label>
);

const CoordinatesEditActions: FC<{
  hasExisting: boolean;
  disabled: boolean;
  onSave: () => void;
  onCancel: () => void;
  onClear: () => void;
}> = ({ hasExisting, disabled, onSave, onCancel, onClear }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="primary"
        className="min-h-touch"
        disabled={disabled}
        onClick={onSave}
      >
        {t('common.save')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-touch"
        disabled={disabled}
        onClick={onCancel}
      >
        {t('common.cancel')}
      </Button>
      {hasExisting && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-touch text-[var(--sc-danger-fg)]"
          disabled={disabled}
          onClick={onClear}
        >
          {t('worlds.locations.clearCoordinates')}
        </Button>
      )}
    </div>
  );
};

const CoordinatesEditForm: FC<{
  latDraft: string;
  lngDraft: string;
  hasError: boolean;
  hasExisting: boolean;
  disabled: boolean;
  onLatChange: (value: string) => void;
  onLngChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onClear: () => void;
}> = (props) => {
  const { t } = useTranslation();
  const latId = useId();
  const lngId = useId();
  const errorId = useId();

  return (
    <div className="space-y-2 rounded-sc-sm border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] p-2.5">
      <p className="text-xs text-[var(--sc-text-muted)]">
        {t('worlds.locations.coordinatesOptionalHint')}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <CoordinateInputField
          id={latId}
          label={t('worlds.locations.latitudeLabel')}
          value={props.latDraft}
          disabled={props.disabled}
          hasError={props.hasError}
          errorId={errorId}
          onChange={props.onLatChange}
        />
        <CoordinateInputField
          id={lngId}
          label={t('worlds.locations.longitudeLabel')}
          value={props.lngDraft}
          disabled={props.disabled}
          hasError={props.hasError}
          errorId={errorId}
          onChange={props.onLngChange}
        />
      </div>
      {props.hasError && (
        <p id={errorId} role="alert" className="text-xs text-[var(--sc-danger-fg)]">
          {t('worlds.locations.invalidCoordinatesError')}
        </p>
      )}
      <CoordinatesEditActions
        hasExisting={props.hasExisting}
        disabled={props.disabled}
        onSave={props.onSave}
        onCancel={props.onCancel}
        onClear={props.onClear}
      />
    </div>
  );
};

export const LocationCoordinatesEditor: FC<LocationCoordinatesEditorProps> = ({
  world,
  location,
  locationIndex,
  disabled,
}) => {
  const { language } = useTranslation();
  const { handleFieldChange } = useWorldViewContext();
  const [isEditing, setIsEditing] = useState(false);
  const [latDraft, setLatDraft] = useState('');
  const [lngDraft, setLngDraft] = useState('');
  const [hasError, setHasError] = useState(false);

  const commitCoordinates = (nextCoordinates: GeoPoint | null) => {
    const nextLocations = updateLocationCoordinatesAtIndex(
      world.locations,
      locationIndex,
      nextCoordinates,
    );
    handleFieldChange('locations', nextLocations);
    setHasError(false);
    setIsEditing(false);
  };

  const onStartEdit = () => {
    const draft = initialCoordinateDraft(location.coordinates, language);
    setLatDraft(draft.lat);
    setLngDraft(draft.lng);
    setHasError(false);
    setIsEditing(true);
  };

  const onSave = () => {
    const parsed = parseCoordinateDraft(latDraft, lngDraft);
    if (!parsed.ok) {
      setHasError(true);
      return;
    }
    commitCoordinates(parsed.coordinates);
  };

  if (!isEditing) {
    return <CoordinatesReadout location={location} disabled={disabled} onStartEdit={onStartEdit} />;
  }

  return (
    <CoordinatesEditForm
      latDraft={latDraft}
      lngDraft={lngDraft}
      hasError={hasError}
      hasExisting={location.coordinates !== undefined}
      disabled={disabled}
      onLatChange={(value) => {
        setLatDraft(value);
        setHasError(false);
      }}
      onLngChange={(value) => {
        setLngDraft(value);
        setHasError(false);
      }}
      onSave={onSave}
      onCancel={() => {
        setHasError(false);
        setIsEditing(false);
      }}
      onClear={() => commitCoordinates(null)}
    />
  );
};
