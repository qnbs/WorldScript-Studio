import {
  type FC,
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useWorldViewContext } from '../../contexts/WorldViewContext';
import {
  COORDINATE_LIMIT,
  type CoordinateAxis,
  type CoordinateDraft,
  type CoordinateFields,
  formatDegrees,
  openCoordinateDraft,
  readCoordinateEdit,
  reopenCoordinateFields,
} from '../../features/worldAtlas/locationCoordinates';
import type { CoordinateWriteResult, OpenCoordinates } from '../../hooks/useCoordinateWriter';
import { useTranslation } from '../../hooks/useTranslation';
import type { WorldLocation } from '../../types';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { InputBase } from '../ui/Input';
import { LocationCoordinatesReadout } from './LocationCoordinatesReadout';

interface EditState extends CoordinateFields {
  readonly target: OpenCoordinates;
  readonly invalid: Readonly<Record<CoordinateAxis, boolean>>;
  /** Why the last attempt wrote nothing. */
  readonly refused: 'changed' | 'gone' | null;
}

const NO_ERRORS: EditState['invalid'] = { lat: false, lng: false };
const AXES = [
  { axis: 'lat', labelKey: 'worlds.locations.latitude' },
  { axis: 'lng', labelKey: 'worlds.locations.longitude' },
] as const;

type FieldRefs = Readonly<Record<CoordinateAxis, RefObject<HTMLInputElement | null>>>;

const CoordinateField: FC<{
  axis: CoordinateAxis;
  label: string;
  value: string;
  isInvalid: boolean;
  readOnly: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (axis: CoordinateAxis, value: string) => void;
}> = ({ axis, label, value, isInvalid, readOnly, inputRef, onChange }) => {
  const { t, language } = useTranslation();
  const id = useId();
  const limit = COORDINATE_LIMIT[axis];
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1 text-xs text-[var(--sc-text-secondary)]">
      <label htmlFor={id}>{label}</label>
      <InputBase
        id={id}
        ref={inputRef}
        inputMode="text"
        autoComplete="off"
        dir="ltr"
        value={value}
        readOnly={readOnly}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? `${id}-range ${errorId}` : `${id}-range`}
        onChange={(event) => onChange(axis, event.target.value)}
      />
      <p id={`${id}-range`} dir="ltr" className="text-start text-[var(--sc-text-muted)]">
        {formatDegrees(-limit, language)} … {formatDegrees(limit, language)}
      </p>
      {isInvalid && (
        <p id={errorId} role="alert" className="text-[var(--sc-danger-fg)]">
          {label}: {t('worlds.explorer.statusInvalid')}
        </p>
      )}
    </div>
  );
};

const RefusedNotice: FC<{ edit: EditState }> = ({ edit }) => {
  const { t } = useTranslation();
  if (!edit.refused) return null;
  return (
    <div role="alert" className="space-y-1 text-xs text-[var(--sc-warning-fg)]">
      {edit.refused === 'gone' ? (
        <p>{t('worlds.explorer.statusMissing')}</p>
      ) : (
        <>
          <p>{t('worlds.locations.coordinatesChanged')}</p>
          <LocationCoordinatesReadout coordinates={edit.target.location.coordinates} />
        </>
      )}
    </div>
  );
};

const EditActions: FC<{
  canDelete: boolean;
  disabled: boolean;
  onCancel: () => void;
  onDelete: () => void;
}> = ({ canDelete, disabled, onCancel, onDelete }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" size="sm" className="min-h-touch" disabled={disabled}>
        {t('common.save')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="min-h-touch"
        onClick={onCancel}
      >
        {t('common.cancel')}
      </Button>
      {canDelete && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-touch text-[var(--sc-danger-fg)]"
          disabled={disabled}
          onClick={onDelete}
        >
          {t('common.delete')}
        </Button>
      )}
    </div>
  );
};

const CoordinatesForm: FC<{
  id: string;
  label: string;
  edit: EditState;
  disabled: boolean;
  onDraftChange: (draft: CoordinateDraft) => void;
  /** Saves and returns the first field that needs attention, if any. */
  onSave: () => CoordinateAxis | null;
  onClose: () => void;
  onDelete: () => void;
}> = ({ id, label, edit, disabled, onDraftChange, onSave, onClose, onDelete }) => {
  const { t } = useTranslation();
  const latRef = useRef<HTMLInputElement>(null);
  const lngRef = useRef<HTMLInputElement>(null);
  const refs: FieldRefs = { lat: latRef, lng: lngRef };

  useEffect(() => latRef.current?.focus(), []);

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const field = onSave();
    if (field) refs[field].current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    // The dialog around it closes on Escape as well; the first press only drops this draft.
    event.stopPropagation();
    onClose();
  };

  return (
    <form
      id={id}
      aria-label={label}
      noValidate
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      className="space-y-2 rounded-sc-sm border border-[var(--sc-border-subtle)] bg-[var(--sc-surface-base)] p-2.5"
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {AXES.map(({ axis, labelKey }) => (
          <CoordinateField
            key={axis}
            axis={axis}
            label={t(labelKey)}
            value={edit.draft[axis]}
            isInvalid={edit.invalid[axis]}
            readOnly={disabled}
            inputRef={refs[axis]}
            onChange={(changed, value) => onDraftChange({ ...edit.draft, [changed]: value })}
          />
        ))}
      </div>
      <RefusedNotice edit={edit} />
      <EditActions
        canDelete={edit.target.location.coordinates !== undefined}
        disabled={disabled}
        onCancel={onClose}
        onDelete={onDelete}
      />
    </form>
  );
};

function useCoordinatesEdit(location: WorldLocation, onClosed: () => void) {
  const { language } = useTranslation();
  const { openCoordinates, writeCoordinates } = useWorldViewContext().coordinateWriter;
  const [edit, setEdit] = useState<EditState | null>(null);

  const close = () => {
    setEdit(null);
    onClosed();
  };
  const open = () => {
    const draft = openCoordinateDraft(location.coordinates, language);
    const target = openCoordinates(location);
    setEdit({ target, opened: draft, draft, invalid: NO_ERRORS, refused: null });
  };
  const changeDraft = (state: EditState, draft: CoordinateDraft) =>
    setEdit({ ...state, draft, invalid: NO_ERRORS });

  const finish = (state: EditState, result: CoordinateWriteResult) => {
    if (result.status === 'saved') return close();
    if (result.status === 'gone') return setEdit({ ...state, refused: 'gone' });
    // Someone else moved this place: show the new position and keep what the writer typed.
    const { current } = result;
    setEdit({
      ...state,
      target: { ...state.target, location: current },
      ...reopenCoordinateFields(state, current.coordinates, language),
      refused: 'changed',
    });
  };
  const save = (state: EditState): CoordinateAxis | null => {
    const read = readCoordinateEdit(state.target.location.coordinates, state);
    if (read.kind === 'invalid') {
      setEdit({ ...state, invalid: read.fields });
      return read.fields.lat ? 'lat' : 'lng';
    }
    if (read.kind === 'unchanged') close();
    else finish(state, writeCoordinates(state.target, read.point));
    return null;
  };
  const remove = (state: EditState) => finish(state, writeCoordinates(state.target, null));

  return { edit, open, close, changeDraft, save, remove };
}

export interface LocationCoordinatesEditorProps {
  readonly location: WorldLocation;
  readonly disabled: boolean;
}

/** Shows the position of a place and opens two fields to set, change or remove it (#1562). */
export const LocationCoordinatesEditor: FC<LocationCoordinatesEditorProps> = ({
  location,
  disabled,
}) => {
  const { t } = useTranslation();
  const formId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const editing = useCoordinatesEdit(location, () => triggerRef.current?.focus());
  const { edit } = editing;
  const isOpen = edit !== null;
  const heading = t('worlds.locations.coordinatesHeading');
  // Starts with the visible word, so voice control and screen readers find the same button.
  const label = `${heading}: ${location.name || t('manuscript.location.untitled')}`;

  return (
    <div className="space-y-1.5 border-t border-[var(--sc-border-subtle)] pt-2">
      <Button
        ref={triggerRef}
        type="button"
        size="sm"
        variant="ghost"
        className="min-h-touch gap-1.5"
        aria-label={label}
        aria-expanded={isOpen}
        aria-controls={isOpen ? formId : undefined}
        disabled={disabled}
        onClick={isOpen ? editing.close : editing.open}
      >
        {heading}
        <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size="sm" aria-hidden />
      </Button>
      <LocationCoordinatesReadout coordinates={location.coordinates} />
      {edit && (
        <CoordinatesForm
          id={formId}
          label={label}
          edit={edit}
          disabled={disabled}
          onDraftChange={(draft) => editing.changeDraft(edit, draft)}
          onSave={() => editing.save(edit)}
          onClose={editing.close}
          onDelete={() => editing.remove(edit)}
        />
      )}
    </div>
  );
};
