export const RULE_DIR: string;
export function isInstructionFile(path: string): boolean;
export function globToRegExp(glob: string): RegExp;
export function parseFrontmatter(text: string): {
  fields: Map<string, string>;
  duplicates: string[];
  invalid: string[];
  body: string;
} | null;
export function headingSlugs(text: string): Set<string>;
export function resolvePath(
  token: string,
  dir: string,
  ctx: { tracked: string[]; files: Set<string> },
): string | null;
export function fileInventory(git: (args: string[]) => string): string[];
export function checkAgentRules(input: {
  files: Map<string, string>;
  tracked: string[];
  scripts: Set<string>;
  read?: (path: string) => string | undefined;
}): { ok: boolean; errors: string[]; checked: number };
