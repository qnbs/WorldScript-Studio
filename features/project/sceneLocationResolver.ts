import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '../../app/store';
import type { World, WorldLocation } from '../../types';
import { worldsAdapter } from './adapters';
import { getProjectTargetIdentity } from './projectIdentity';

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
      occurrenceKey: `${world.id}:${location.id}:${idx}`,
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
  const locationId = sceneLocationId?.trim();
  if (!locationId) return { status: 'unassigned' };
  const matches = index.locationsById.get(locationId);
  if (!matches || matches.length === 0) {
    return { status: 'missing', locationId };
  }
  const [first] = matches;
  if (matches.length === 1 && first) {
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

const EMPTY_WORLDS_STATE = worldsAdapter.getInitialState();
const worldsSelectors = worldsAdapter.getSelectors();

const selectWorldsState = (state: RootState) =>
  state.project?.present?.data?.worlds ?? EMPTY_WORLDS_STATE;

const selectProjectIdentity = (state: RootState): string | null =>
  getProjectTargetIdentity(state.project?.present);

// QNBS-v3: scoped to worlds + project identity so manuscript text edits never rebuild the index.
export const selectSceneLocationIndex = createSelector(
  [selectWorldsState, selectProjectIdentity],
  (worldsState, projectIdentity) =>
    buildSceneLocationIndex(worldsSelectors.selectAll(worldsState), projectIdentity),
);
