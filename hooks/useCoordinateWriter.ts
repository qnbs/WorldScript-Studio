import { useContext } from 'react';
import { ReactReduxContext } from 'react-redux';
import { useAppDispatch } from '../app/hooks';
import type { RootState } from '../app/store';
import { appStoreRef } from '../app/storeRef';
import { getProjectTargetIdentity, identityUnchanged } from '../features/project/projectIdentity';
import { projectActions } from '../features/project/projectSlice';
import type { GeoPoint } from '../features/worldAtlas/atlasRouteModel';
import {
  findCoordinateTarget,
  hasRepeatedId,
  withCoordinatesAt,
} from '../features/worldAtlas/locationCoordinates';
import type { World, WorldLocation } from '../types';

export type LiveStateReader = { getState(): RootState };

// QNBS-v3: read Provider store via context without throwing in isolated hook tests outside <Provider>, falling back to appStoreRef and failing closed if unbound.
export function useLiveStore(): LiveStateReader | null {
  const reduxContext = useContext(ReactReduxContext);
  return (reduxContext?.store as LiveStateReader | undefined) ?? appStoreRef.current;
}

/** The place whose fields are open, and the project it belongs to. */
export interface OpenCoordinates {
  readonly projectIdentity: string | null;
  readonly location: WorldLocation;
  /** Another place had the same id at that moment, so the id alone cannot find this one again. */
  readonly idRepeated: boolean;
}

export type CoordinateWriteResult =
  | { readonly status: 'saved' }
  | { readonly status: 'gone' }
  | { readonly status: 'changed'; readonly current: WorldLocation };

const GONE: CoordinateWriteResult = { status: 'gone' };

interface UseCoordinateWriterArgs {
  readonly selectedWorld: World | null;
  readonly onWrite: () => void;
  readonly onWorldChange: (world: World) => void;
}

/**
 * Writes the position of one place (#1562). The dialog works on a copy of the world, so the target
 * is looked up again in the store right before writing: same project, same world, same place, and
 * a position nobody changed in the meantime. In every other case nothing is written.
 */
export function useCoordinateWriter(args: UseCoordinateWriterArgs) {
  const { selectedWorld, onWrite, onWorldChange } = args;
  const store = useLiveStore();
  const dispatch = useAppDispatch();
  const liveProject = () => store?.getState().project.present;

  const liveWorld = (): World | undefined =>
    selectedWorld ? liveProject()?.data.worlds.entities[selectedWorld.id] : undefined;

  const openCoordinates = (location: WorldLocation): OpenCoordinates => ({
    projectIdentity: getProjectTargetIdentity(liveProject()),
    location,
    idRepeated: [selectedWorld, liveWorld()].some((world) =>
      hasRepeatedId(world?.locations ?? [], location.id),
    ),
  });

  const findLiveWorld = (open: OpenCoordinates): World | undefined =>
    identityUnchanged(open.projectIdentity, getProjectTargetIdentity(liveProject()))
      ? liveWorld()
      : undefined;

  const writeCoordinates = (
    open: OpenCoordinates,
    point: GeoPoint | null,
  ): CoordinateWriteResult => {
    const world = findLiveWorld(open);
    if (!world) return GONE;
    const target = findCoordinateTarget(world.locations, open.location, open.idRepeated);
    if (target.status === 'gone') return GONE;
    onWrite();
    if (target.status === 'changed') {
      onWorldChange(world);
      return target;
    }
    const locations = withCoordinatesAt(world.locations, target.index, point);
    onWorldChange({ ...world, locations });
    dispatch(projectActions.updateWorld({ id: world.id, changes: { locations } }));
    return { status: 'saved' };
  };

  return { openCoordinates, writeCoordinates };
}
