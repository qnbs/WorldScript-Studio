export const CANONICAL_DIR: string;
export const CLAUDE_DIR: string;

export function parseFrontmatter(text: string): Record<string, string> | null;

export function validateSkill(name: string, text: string): string[];

export type AdapterState = 'linked' | 'placeholder' | 'wrong-target' | 'not-a-link';

export function inspectAdapter(root: string, name: string): AdapterState;

export function checkAgentSkills(root: string, options?: { allowPlaceholders?: boolean }): string[];

export function repairAdapters(
  root: string,
  options?: { platform?: string; git?: (root: string, args: string[]) => void },
): string[];
