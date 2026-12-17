export const RULE_DIR: string;
export function isInstructionFile(path: string): boolean;
export function globToRegExp(glob: string): RegExp;
export function parseFrontmatter(
  text: string,
): { fields: Map<string, string>; body: string } | null;
export function checkAgentRules(input: {
  files: Map<string, string>;
  tracked: string[];
  scripts: Set<string>;
}): { ok: boolean; errors: string[]; checked: number };
