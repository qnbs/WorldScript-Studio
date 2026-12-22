export interface ImageChange {
  name: string;
  actual: string;
  diff: string | null;
  stable: boolean;
}
export const SNAPSHOTS: string;
export function collectChanges(root: string): ImageChange[];
export function reportText(changes: readonly ImageChange[], runId: string): string;
export function applyChanges(changes: readonly ImageChange[], target?: string): string[];
