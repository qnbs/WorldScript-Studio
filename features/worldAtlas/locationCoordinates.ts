/**
 * Locale-aware coordinate parsing, formatting, and index-scoped updates (#1562).
 * Never mutates legacy invalid coordinates unless the writer explicitly saves or clears them.
 */
import type { WorldLocation } from '../../types';
import { classifyLocationCoordinates, type GeoPoint } from './atlasRouteModel';

const DECIMAL_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function normalizeLocaleDecimal(raw: string): string {
  // Replace Unicode minus signs and decimal commas with canonical ASCII decimal syntax.
  return raw
    .trim()
    .replace(/\u2212/g, '-')
    .replace(/,/g, '.');
}

export function parseLocaleCoordinateValue(raw: string, min: number, max: number): number | null {
  const normalized = normalizeLocaleDecimal(raw);
  if (!DECIMAL_NUMBER_RE.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  if (parsed < min || parsed > max) return null;
  // Normalize -0 to 0 so zero coordinates serialize cleanly as 0.
  return Object.is(parsed, -0) ? 0 : parsed;
}

export type CoordinateDraftResult =
  | { readonly ok: true; readonly coordinates: GeoPoint | null }
  | { readonly ok: false };

export function parseCoordinateDraft(latRaw: string, lngRaw: string): CoordinateDraftResult {
  const latEmpty = latRaw.trim() === '';
  const lngEmpty = lngRaw.trim() === '';
  if (latEmpty && lngEmpty) {
    return { ok: true, coordinates: null };
  }
  const lat = parseLocaleCoordinateValue(latRaw, -90, 90);
  const lng = parseLocaleCoordinateValue(lngRaw, -180, 180);
  if (lat === null || lng === null) {
    return { ok: false };
  }
  return { ok: true, coordinates: { lat, lng } };
}

export function formatCoordinateForInput(value: number, language: string): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(language, {
      useGrouping: false,
      maximumFractionDigits: 6,
    }).format(value);
  } catch {
    return String(value);
  }
}

export function initialCoordinateDraft(
  coordinates: WorldLocation['coordinates'],
  language: string,
): { readonly lat: string; readonly lng: string } {
  const classified = classifyLocationCoordinates(coordinates);
  if (classified.status !== 'placed' || !classified.point) {
    return { lat: '', lng: '' };
  }
  return {
    lat: formatCoordinateForInput(classified.point.lat, language),
    lng: formatCoordinateForInput(classified.point.lng, language),
  };
}

function applyCoordinatesToLocation(
  location: WorldLocation,
  nextCoordinates: GeoPoint | null,
): WorldLocation {
  if (nextCoordinates === null) {
    // QNBS-v3 (#1562): omit `coordinates` instead of setting undefined so exactOptionalPropertyTypes and projectAutosaveEditBridge remove the key cleanly.
    const { coordinates: _removed, ...rest } = location;
    return rest;
  }
  return {
    ...location,
    coordinates: { lat: nextCoordinates.lat, lng: nextCoordinates.lng },
  };
}

// QNBS-v3 (#1562): update by exact array index so duplicate location IDs in imported projects never cross-mutate.
export function updateLocationCoordinatesAtIndex(
  locations: readonly WorldLocation[] | undefined,
  locationIndex: number,
  nextCoordinates: GeoPoint | null,
): WorldLocation[] {
  return (locations ?? []).map((item, idx) =>
    idx === locationIndex ? applyCoordinatesToLocation(item, nextCoordinates) : item,
  );
}
