import type { Character, StorySection } from '../../types';
import type { SceneLocationResolution } from '../project/sceneLocationResolver';

export const ROOM_WIDTH = 10;
export const ROOM_DEPTH = 8;
export const ROOM_HALF_W = ROOM_WIDTH / 2;
export const ROOM_HALF_D = ROOM_DEPTH / 2;
export const MOVE_STEP_M = 0.5;
export const ROTATE_STEP_DEG = 15;
export const MAX_STAGE_ITEMS = 24;
export const MAX_UNDO_STEPS = 50;

export type StagePropType = 'table' | 'chair' | 'door' | 'pillar';
export type StageCameraPreset = 'perspective' | 'overhead' | 'front' | 'corner';

export interface StagePoint {
  readonly x: number;
  readonly z: number;
}

export interface StageDelta {
  readonly dx: number;
  readonly dz: number;
}

export interface StageDimensions {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

export interface StageItem extends StagePoint, StageDimensions {
  readonly id: string;
  readonly kind: 'character' | 'prop';
  readonly propType?: StagePropType;
  readonly label: string;
  readonly rotationDeg: number;
}

export interface StageState {
  readonly scopeKey: string;
  readonly items: readonly StageItem[];
  readonly initialItems: readonly StageItem[];
  readonly selectedId: string | null;
  readonly undoStack: readonly (readonly StageItem[])[];
  readonly isDirty: boolean;
  readonly nextPropSeq: number;
}

export interface StageCameraPose {
  readonly eye: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fovDeg: number;
}

export interface StagePlaceContext {
  readonly resolution: SceneLocationResolution;
  readonly fallbackRoomLabel: string;
  readonly untitledLocationLabel: string;
}

export interface InitialStageOptions {
  readonly projectIdentity: string | null;
  readonly section: StorySection;
  readonly characters: readonly Character[];
  readonly fallbackActorLabels: readonly [string, string];
  readonly defaultTableLabel: string;
}

export interface StageMutationTarget {
  readonly state: StageState;
  readonly id: string;
}

const PROP_DIMENSIONS: Record<StagePropType, StageDimensions> = {
  table: { width: 1.8, depth: 1.0, height: 0.78 },
  chair: { width: 0.6, depth: 0.6, height: 0.9 },
  door: { width: 1.1, depth: 0.25, height: 2.1 },
  pillar: { width: 0.7, depth: 0.7, height: 2.6 },
};

const ACTOR_DIMENSIONS: StageDimensions = { width: 0.6, depth: 0.6, height: 1.72 };

function clamp(value: number, bounds: readonly [number, number]): number {
  return Math.max(bounds[0], Math.min(bounds[1], value));
}

function roundQuarter(value: number): number {
  return Math.round(value * 4) / 4;
}

function floorQuarter(value: number): number {
  return Math.floor((Math.max(0, value) + 1e-9) * 4) / 4;
}

export function normalizeAngle(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function computeRotatedHalfExtents(
  dims: StageDimensions,
  rotationDeg: number,
): { readonly halfW: number; readonly halfD: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    halfW: (dims.width * c + dims.depth * s) / 2,
    halfD: (dims.width * s + dims.depth * c) / 2,
  };
}

function clampPosition(point: StagePoint, dims: StageDimensions, rotationDeg = 0): StagePoint {
  const { halfW, halfD } = computeRotatedHalfExtents(dims, rotationDeg);
  const maxX = floorQuarter(ROOM_HALF_W - halfW);
  const maxZ = floorQuarter(ROOM_HALF_D - halfD);
  return {
    x: clamp(roundQuarter(point.x), [-maxX, maxX]),
    z: clamp(roundQuarter(point.z), [-maxZ, maxZ]),
  };
}

function itemsEqual(a: readonly StageItem[], b: readonly StageItem[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => {
    const other = b[idx];
    return (
      other !== undefined &&
      item.id === other.id &&
      item.x === other.x &&
      item.z === other.z &&
      item.rotationDeg === other.rotationDeg &&
      item.label === other.label
    );
  });
}

function resolveSceneCast(options: InitialStageOptions): readonly { id: string; label: string }[] {
  const { section, characters, fallbackActorLabels } = options;
  const byId = new Map(characters.map((c) => [c.id, c]));
  const ids = new Set<string>();
  if (section.povCharacterId) ids.add(section.povCharacterId);
  for (const id of section.characterIds ?? []) ids.add(id);

  const cast: { id: string; label: string }[] = [];
  for (const id of ids) {
    const found = byId.get(id);
    if (found) cast.push({ id: `char:${found.id}`, label: found.name || found.id });
    if (cast.length >= MAX_STAGE_ITEMS - 1) break;
  }
  if (cast.length === 0) {
    return [
      { id: 'temp:actor-1', label: fallbackActorLabels[0] },
      { id: 'temp:actor-2', label: fallbackActorLabels[1] },
    ];
  }
  return cast;
}

export function buildStageScopeKey(scope: {
  readonly projectIdentity: string | null;
  readonly sectionId: string;
}): string {
  return JSON.stringify([scope.projectIdentity ?? 'local', scope.sectionId]);
}

export function resolveStagePlaceLabel(context: StagePlaceContext): string {
  const { resolution, fallbackRoomLabel, untitledLocationLabel } = context;
  if (resolution.status === 'unique') {
    const name = resolution.match.location.name || untitledLocationLabel;
    return `${name} · ${resolution.match.world.name}`;
  }
  return fallbackRoomLabel;
}

export function createInitialStageState(options: InitialStageOptions): StageState {
  const cast = resolveSceneCast(options);
  const items: StageItem[] = [
    {
      id: 'prop:table-0',
      kind: 'prop',
      propType: 'table',
      label: options.defaultTableLabel,
      x: 0,
      z: 0,
      rotationDeg: 0,
      ...PROP_DIMENSIONS.table,
    },
  ];

  const radius = 2.0;
  cast.forEach((actor, idx) => {
    const angleRad = cast.length === 1 ? Math.PI : (idx / cast.length) * Math.PI * 2 + Math.PI;
    const pos = clampPosition(
      { x: Math.cos(angleRad) * radius, z: Math.sin(angleRad) * radius },
      ACTOR_DIMENSIONS,
    );
    const facingDeg = normalizeAngle(Math.round((Math.atan2(pos.x, -pos.z) * 180) / Math.PI));
    items.push({
      id: actor.id,
      kind: 'character',
      label: actor.label,
      ...pos,
      rotationDeg: facingDeg,
      ...ACTOR_DIMENSIONS,
    });
  });

  return {
    scopeKey: buildStageScopeKey({
      projectIdentity: options.projectIdentity,
      sectionId: options.section.id,
    }),
    items,
    initialItems: items,
    selectedId: items[1]?.id ?? items[0]?.id ?? null,
    undoStack: [],
    isDirty: false,
    nextPropSeq: 1,
  };
}

function commitMutation(
  state: StageState,
  update: {
    readonly items: readonly StageItem[];
    readonly selectedId?: string | null;
    readonly nextPropSeq?: number;
  },
): StageState {
  if (itemsEqual(state.items, update.items)) return state;
  const nextUndo = [...state.undoStack.slice(-(MAX_UNDO_STEPS - 1)), state.items];
  return {
    ...state,
    items: update.items,
    selectedId: update.selectedId !== undefined ? update.selectedId : state.selectedId,
    undoStack: nextUndo,
    isDirty: !itemsEqual(update.items, state.initialItems),
    nextPropSeq: update.nextPropSeq ?? state.nextPropSeq,
  };
}

export function selectStageItem(state: StageState, id: string | null): StageState {
  if (id !== null && !state.items.some((item) => item.id === id)) return state;
  return { ...state, selectedId: id };
}

export function setStageItemPosition(target: StageMutationTarget, point: StagePoint): StageState {
  const next = target.state.items.map((item) => {
    if (item.id !== target.id) return item;
    const pos = clampPosition(point, item, item.rotationDeg);
    return { ...item, ...pos };
  });
  return commitMutation(target.state, { items: next });
}

export function moveStageItem(target: StageMutationTarget, delta: StageDelta): StageState {
  const found = target.state.items.find((item) => item.id === target.id);
  if (!found) return target.state;
  return setStageItemPosition(target, { x: found.x + delta.dx, z: found.z + delta.dz });
}

export function rotateStageItem(target: StageMutationTarget, deltaDeg: number): StageState {
  const next = target.state.items.map((item) => {
    if (item.id !== target.id) return item;
    const rotationDeg = normalizeAngle(item.rotationDeg + deltaDeg);
    const pos = clampPosition(item, item, rotationDeg);
    return { ...item, ...pos, rotationDeg };
  });
  return commitMutation(target.state, { items: next });
}

export function centerStageItem(target: StageMutationTarget): StageState {
  return setStageItemPosition(target, { x: 0, z: 0 });
}

export function addStageProp(
  state: StageState,
  prop: { readonly propType: StagePropType; readonly label: string },
): StageState {
  if (state.items.length >= MAX_STAGE_ITEMS) return state;
  const dims = PROP_DIMENSIONS[prop.propType];
  const offset = ((state.nextPropSeq % 5) - 2) * 0.75;
  const pos = clampPosition({ x: offset, z: 1.5 }, dims);
  const newItem: StageItem = {
    id: `prop:${prop.propType}-${state.nextPropSeq}`,
    kind: 'prop',
    propType: prop.propType,
    label: prop.label,
    ...pos,
    rotationDeg: 0,
    ...dims,
  };
  return commitMutation(state, {
    items: [...state.items, newItem],
    selectedId: newItem.id,
    nextPropSeq: state.nextPropSeq + 1,
  });
}

export function removeStageProp(target: StageMutationTarget): StageState {
  const found = target.state.items.find((item) => item.id === target.id && item.kind === 'prop');
  if (!found) return target.state;
  const next = target.state.items.filter((item) => item.id !== target.id);
  const nextSelected =
    target.state.selectedId === target.id ? (next[0]?.id ?? null) : target.state.selectedId;
  return commitMutation(target.state, { items: next, selectedId: nextSelected });
}

export function undoStage(state: StageState): StageState {
  const previous = state.undoStack[state.undoStack.length - 1];
  if (!previous) return state;
  const nextSelected = previous.some((item) => item.id === state.selectedId)
    ? state.selectedId
    : (previous[0]?.id ?? null);
  return {
    ...state,
    items: previous,
    selectedId: nextSelected,
    undoStack: state.undoStack.slice(0, -1),
    isDirty: !itemsEqual(previous, state.initialItems),
  };
}

export function resetStage(state: StageState): StageState {
  if (itemsEqual(state.items, state.initialItems)) return state;
  const nextSelected = state.initialItems.some((item) => item.id === state.selectedId)
    ? state.selectedId
    : (state.initialItems[1]?.id ?? state.initialItems[0]?.id ?? null);
  return commitMutation(state, { items: state.initialItems, selectedId: nextSelected });
}

function computeItemsCenter(items: readonly StageItem[]): { cx: number; cz: number; span: number } {
  if (items.length === 0) return { cx: 0, cz: 0, span: 4 };
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    minX = Math.min(minX, item.x - item.width / 2);
    maxX = Math.max(maxX, item.x + item.width / 2);
    minZ = Math.min(minZ, item.z - item.depth / 2);
    maxZ = Math.max(maxZ, item.z + item.depth / 2);
  }
  const span = Math.max(4, maxX - minX + 2, maxZ - minZ + 2);
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, span };
}

export function computeCameraPose(input: {
  readonly preset: StageCameraPreset;
  readonly items: readonly StageItem[];
  readonly orbitYawDeg: number;
}): StageCameraPose {
  const { cx, cz, span } = computeItemsCenter(input.items);
  const rad = (input.orbitYawDeg * Math.PI) / 180;
  const dist = clamp(span * 1.15, [6.5, 13.5]);
  if (input.preset === 'overhead') {
    return {
      eye: [cx + Math.sin(rad) * 0.25, dist * 1.25, cz + Math.cos(rad) * 0.25],
      target: [cx, 0, cz],
      fovDeg: 45,
    };
  }
  if (input.preset === 'front') {
    return {
      eye: [cx + Math.sin(rad) * dist, 2.4, cz + Math.cos(rad) * dist],
      target: [cx, 0.9, cz],
      fovDeg: 46,
    };
  }
  if (input.preset === 'corner') {
    const cornerRad = rad + Math.PI / 4;
    return {
      eye: [cx + Math.sin(cornerRad) * dist, 5.2, cz + Math.cos(cornerRad) * dist],
      target: [cx, 0.7, cz],
      fovDeg: 46,
    };
  }
  const perspRad = rad + Math.PI / 7;
  return {
    eye: [cx + Math.sin(perspRad) * dist, 4.6, cz + Math.cos(perspRad) * dist],
    target: [cx, 0.75, cz],
    fovDeg: 46,
  };
}
