/** Coordinates of a place in the writer's language (#1562). Reading never changes the stored values. */
import type { WorldLocation } from '../../types';
import { classifyLocationCoordinates, type GeoPoint } from './atlasRouteModel';

/** Rounded for display only: six decimals are about ten centimetres on a globe the size of the Earth. */
export function formatDegrees(value: number, language: string): string {
  const options: Intl.NumberFormatOptions = { useGrouping: false, maximumFractionDigits: 6 };
  // Adding 0 turns -0 into 0, which would otherwise be shown as "-0".
  return `${new Intl.NumberFormat(language, options).format(value + 0)}°`;
}

export type CoordinateAxis = 'lat' | 'lng';
export const COORDINATE_LIMIT: Readonly<Record<CoordinateAxis, number>> = { lat: 90, lng: 180 };

/** What the writer sees in the two fields. */
export type CoordinateDraft = Readonly<Record<CoordinateAxis, string>>;

// Marks that Arabic, Hebrew and Persian formatting puts beside the minus sign: LRM, RLM, ALM.
const DIRECTION_MARKS = '[\\u200e\\u200f\\u061c]*';
/**
 * One number: optional sign, digits, at most one decimal sign (point, comma or U+066B), optional °.
 * Grouping signs are refused, because "1.234,5" and "1,234.5" cannot be told apart safely.
 */
const NUMBER = new RegExp(
  `^${DIRECTION_MARKS}([+\\-\\u2212]?)${DIRECTION_MARKS}(\\d+(?:[.,\\u066b]\\d*)?|[.,\\u066b]\\d+)${DIRECTION_MARKS}\\s*°?${DIRECTION_MARKS}$`,
);

/** Arabic-Indic (U+0660) and Persian (U+06F0) digits as 0 to 9. */
const toAsciiDigits = (text: string): string =>
  text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

function parseDegrees(text: string, limit: number): number | null {
  const match = NUMBER.exec(toAsciiDigits(text.trim()));
  if (!match) return null;
  const [, sign = '', digits = ''] = match;
  const size = Number(digits.replace(/[,\u066b]/, '.'));
  if (size > limit) return null;
  // Adding 0 turns -0 into 0.
  return (sign === '' || sign === '+' ? size : -size) + 0;
}

/** The fields as they open. Places without a usable position start empty. */
export function openCoordinateDraft(
  coordinates: WorldLocation['coordinates'],
  language: string,
): CoordinateDraft {
  const { point } = classifyLocationCoordinates(coordinates);
  if (!point) return { lat: '', lng: '' };
  const format = new Intl.NumberFormat(language, { useGrouping: false, maximumFractionDigits: 15 });
  return { lat: format.format(point.lat + 0), lng: format.format(point.lng + 0) };
}

export type CoordinateEdit =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'invalid'; readonly fields: Readonly<Record<CoordinateAxis, boolean>> }
  | { readonly kind: 'changed'; readonly point: GeoPoint };

/** The fields before and after typing. */
export interface CoordinateFields {
  readonly opened: CoordinateDraft;
  readonly draft: CoordinateDraft;
}

/** The place moved while its fields were open: typed fields stay, the others show the new position. */
export function reopenCoordinateFields(
  { opened, draft }: CoordinateFields,
  coordinates: WorldLocation['coordinates'],
  language: string,
): CoordinateFields {
  const next = openCoordinateDraft(coordinates, language);
  const keepTyped = (axis: CoordinateAxis) =>
    draft[axis] === opened[axis] ? next[axis] : draft[axis];
  return { opened: next, draft: { lat: keepTyped('lat'), lng: keepTyped('lng') } };
}

/** A field nobody touched keeps its stored number, so rounding never reaches the project. */
function readField(axis: CoordinateAxis, stored: GeoPoint | null, fields: CoordinateFields) {
  const isUntouched = fields.draft[axis] === fields.opened[axis];
  if (stored && isUntouched) return stored[axis];
  return parseDegrees(fields.draft[axis], COORDINATE_LIMIT[axis]);
}

const isSamePosition = (a: WorldLocation['coordinates'], b: WorldLocation['coordinates']) =>
  Object.is(a?.lat, b?.lat) && Object.is(a?.lng, b?.lng);

/** Empty fields never remove a position; that takes the delete button. */
export function readCoordinateEdit(
  stored: WorldLocation['coordinates'],
  fields: CoordinateFields,
): CoordinateEdit {
  const { opened, draft } = fields;
  if (draft.lat === opened.lat && draft.lng === opened.lng) return { kind: 'unchanged' };
  const { point } = classifyLocationCoordinates(stored);
  const lat = readField('lat', point, fields);
  const lng = readField('lng', point, fields);
  if (lat === null || lng === null) {
    return { kind: 'invalid', fields: { lat: lat === null, lng: lng === null } };
  }
  const next = { lat, lng };
  return isSamePosition(stored, next) ? { kind: 'unchanged' } : { kind: 'changed', point: next };
}

export type CoordinateTarget =
  | { readonly status: 'found'; readonly index: number }
  | { readonly status: 'changed'; readonly current: WorldLocation }
  | { readonly status: 'gone' };

export const hasRepeatedId = (locations: readonly WorldLocation[], id: string): boolean =>
  locations.filter((location) => location.id === id).length > 1;

/**
 * Finds the edited place in the current list. The row number alone is not enough: places can be
 * added, removed or restored by undo while the fields are open, and imported ids can repeat.
 * A repeated id cannot say which place was meant, so it counts as gone. That also holds when the id
 * was repeated only while the fields were opened: the one left over may be the neighbor.
 */
export function findCoordinateTarget(
  locations: readonly WorldLocation[],
  edited: WorldLocation,
  wasRepeated: boolean,
): CoordinateTarget {
  const exact = locations.indexOf(edited);
  if (exact >= 0) return { status: 'found', index: exact };
  const isUnique = !wasRepeated && !hasRepeatedId(locations, edited.id);
  const current = isUnique && locations.find((location) => location.id === edited.id);
  if (!current) return { status: 'gone' };
  return isSamePosition(current.coordinates, edited.coordinates)
    ? { status: 'found', index: locations.indexOf(current) }
    : { status: 'changed', current };
}

/** `null` removes the position together with its key; every other field stays as it is. */
export function withCoordinatesAt(
  locations: readonly WorldLocation[],
  target: number,
  point: GeoPoint | null,
): WorldLocation[] {
  return locations.map((location, index) => {
    if (index !== target) return location;
    const { coordinates: _previous, ...rest } = location;
    return point ? { ...rest, coordinates: { lat: point.lat, lng: point.lng } } : rest;
  });
}
