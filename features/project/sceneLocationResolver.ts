import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '../../app/store';
import type { StorySection, World, WorldLocation } from '../../types';
import { worldsAdapter } from './adapters';
import { getProjectTargetIdentity, identityUnchanged } from './projectIdentity';

export interface OpenSceneTarget {
  readonly sectionId: string;
  readonly worldId: string;
  readonly locationId: string;
}

function worldHasLocation(world: World | undefined, locationId: string): boolean {
  if (!world) return false;
  return (world.locations ?? []).some((loc) => loc.id === locationId);
}

// QNBS-v3: malformed imports can contain duplicate section IDs; both the Atlas and the lazy Manuscript view must treat them as unaddressable.
export function findUniqueManuscriptSection(
  manuscript: readonly StorySection[],
  sectionId: string,
): StorySection | undefined {
  if (!sectionId.trim()) return undefined;
  let match: StorySection | undefined;
  for (const section of manuscript) {
    if (section.id !== sectionId) continue;
    if (match) return undefined;
    match = section;
  }
  return match;
}

function firstUniqueSection(manuscript: readonly StorySection[]) {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { id } of manuscript) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return manuscript.find(({ id }) => id.trim().length > 0 && !repeated.has(id));
}

// QNBS-v3: allocate a fallback index only after a failed lookup, never for normal typing.
export function selectAddressableSection(
  manuscript: readonly StorySection[],
  requestedId: string | null,
): StorySection | undefined {
  const preferred = requestedId ?? manuscript[0]?.id ?? '';
  return findUniqueManuscriptSection(manuscript, preferred) ?? firstUniqueSection(manuscript);
}

export function canCommitSceneJump(
  liveState: RootState,
  capturedIdentity: string,
  target: OpenSceneTarget,
): boolean {
  const present = liveState.project?.present;
  if (!present) return false;
  if (!identityUnchanged(capturedIdentity, getProjectTargetIdentity(present))) return false;
  const world = present.data.worlds.entities[target.worldId];
  return (
    worldHasLocation(world, target.locationId) &&
    findUniqueManuscriptSection(present.data.manuscript, target.sectionId)?.sceneLocationId ===
      target.locationId
  );
}

export interface ResolvedWorldLocation {
  readonly world: World;
  readonly location: WorldLocation;
  /** Stable key even when duplicate location IDs exist inside one world. */
  readonly occurrenceKey: string;
}

export type SceneLocationResolution =
  | { readonly status: 'unassigned' }
  | { readonly status: 'unique'; readonly match: ResolvedWorldLocation }
  | { readonly status: 'missing'; readonly locationId: string }
  | {
      readonly status: 'ambiguous';
      readonly locationId: string;
      readonly matches: readonly ResolvedWorldLocation[];
    };

export interface SceneLocationIndex {
  readonly projectIdentity: string | null;
  readonly locationsById: ReadonlyMap<string, readonly ResolvedWorldLocation[]>;
  readonly worldsById: ReadonlyMap<string, World>;
}

/** Lightweight manuscript reference for reverse place-to-scenes lookup without copying scene text. */
export interface SceneAtLocation {
  readonly id: string;
  readonly title: string;
  readonly order: number;
}

export interface LocationSceneMatches {
  readonly definite: readonly SceneAtLocation[];
  readonly ambiguous: readonly SceneAtLocation[];
}

export interface LocationScenesIndex {
  readonly projectIdentity: string | null;
  readonly byOccurrenceKey: ReadonlyMap<string, LocationSceneMatches>;
}

export function buildLocationOccurrenceKey(
  worldId: string,
  locationId: string,
  index: number,
): string {
  // QNBS-v3: JSON tuple encoding avoids delimiter collisions when imported world or location IDs contain colons.
  return JSON.stringify([worldId, locationId, index]);
}

function appendWorldLocations(
  locationsById: Map<string, ResolvedWorldLocation[]>,
  world: World,
): void {
  const locations = world.locations ?? [];
  for (let idx = 0; idx < locations.length; idx += 1) {
    const location = locations[idx];
    if (!location?.id) continue;
    const entry: ResolvedWorldLocation = {
      world,
      location,
      occurrenceKey: buildLocationOccurrenceKey(world.id, location.id, idx),
    };
    const existing = locationsById.get(location.id);
    if (existing) {
      existing.push(entry);
    } else {
      locationsById.set(location.id, [entry]);
    }
  }
}

// QNBS-v3: Map-backed index keeps world IDs separate from location IDs and avoids prototype collisions.
export function buildSceneLocationIndex(
  worlds: readonly World[],
  projectIdentity: string | null,
): SceneLocationIndex {
  const locationsById = new Map<string, ResolvedWorldLocation[]>();
  const worldsById = new Map<string, World>();
  for (const world of worlds) {
    worldsById.set(world.id, world);
    appendWorldLocations(locationsById, world);
  }
  return { projectIdentity, locationsById, worldsById };
}

export function resolveSceneLocation(
  index: SceneLocationIndex,
  sceneLocationId: string | undefined,
): SceneLocationResolution {
  if (!sceneLocationId?.trim()) return { status: 'unassigned' };
  const locationId = sceneLocationId;
  const matches = index.locationsById.get(locationId);
  const first = matches?.[0];
  if (!matches || !first) {
    return { status: 'missing', locationId };
  }
  if (matches.length === 1) {
    return { status: 'unique', match: first };
  }
  return { status: 'ambiguous', locationId, matches };
}

export function resolveDirectWorlds(
  index: SceneLocationIndex,
  worldIds: readonly string[] | undefined,
): readonly World[] {
  if (!worldIds || worldIds.length === 0) return [];
  const seen = new Set<string>();
  const result: World[] = [];
  for (const worldId of worldIds) {
    if (seen.has(worldId)) continue;
    const world = index.worldsById.get(worldId);
    if (!world) continue;
    seen.add(worldId);
    result.push(world);
  }
  return result;
}

function appendOccurrenceScene(
  byOccurrenceKey: Map<string, { definite: SceneAtLocation[]; ambiguous: SceneAtLocation[] }>,
  occurrenceKey: string,
  bucket: 'definite' | 'ambiguous',
  entry: SceneAtLocation,
): void {
  let existing = byOccurrenceKey.get(occurrenceKey);
  if (!existing) {
    existing = { definite: [], ambiguous: [] };
    byOccurrenceKey.set(occurrenceKey, existing);
  }
  existing[bucket].push(entry);
}

function recordResolutionScene(
  byOccurrenceKey: Map<string, { definite: SceneAtLocation[]; ambiguous: SceneAtLocation[] }>,
  resolution: SceneLocationResolution,
  entry: SceneAtLocation,
): void {
  if (resolution.status === 'unique') {
    appendOccurrenceScene(byOccurrenceKey, resolution.match.occurrenceKey, 'definite', entry);
    return;
  }
  if (resolution.status !== 'ambiguous') return;
  for (const match of resolution.matches) {
    appendOccurrenceScene(byOccurrenceKey, match.occurrenceKey, 'ambiguous', entry);
  }
}

// QNBS-v3: reverse index shares resolveSceneLocation so colliding IDs stay explicitly ambiguous instead of appearing as definite hits, and never copies scene content.
export function buildLocationScenesIndex(
  manuscript: readonly StorySection[],
  locationIndex: SceneLocationIndex,
): LocationScenesIndex {
  const byOccurrenceKey = new Map<
    string,
    { definite: SceneAtLocation[]; ambiguous: SceneAtLocation[] }
  >();
  for (let idx = 0; idx < manuscript.length; idx += 1) {
    const section = manuscript[idx];
    if (!section) continue;
    const resolution = resolveSceneLocation(locationIndex, section.sceneLocationId);
    const entry: SceneAtLocation = { id: section.id, title: section.title, order: idx + 1 };
    recordResolutionScene(byOccurrenceKey, resolution, entry);
  }
  return { projectIdentity: locationIndex.projectIdentity, byOccurrenceKey };
}

const EMPTY_WORLDS_STATE = worldsAdapter.getInitialState();
const EMPTY_MANUSCRIPT: readonly StorySection[] = [];
const worldsSelectors = worldsAdapter.getSelectors();

const selectWorldsState = (state: RootState) =>
  state.project?.present?.data?.worlds ?? EMPTY_WORLDS_STATE;

const selectManuscriptSections = (state: RootState) =>
  state.project?.present?.data?.manuscript ?? EMPTY_MANUSCRIPT;

const selectProjectIdentity = (state: RootState): string | null =>
  getProjectTargetIdentity(state.project?.present);

// QNBS-v3: scoped to worlds + project identity so manuscript text edits never rebuild the index.
export const selectSceneLocationIndex = createSelector(
  [selectWorldsState, selectProjectIdentity],
  (worldsState, projectIdentity) =>
    buildSceneLocationIndex(worldsSelectors.selectAll(worldsState), projectIdentity),
);

export const selectLocationScenesIndex = createSelector(
  [selectManuscriptSections, selectSceneLocationIndex],
  (manuscript, locationIndex) => buildLocationScenesIndex(manuscript, locationIndex),
);
