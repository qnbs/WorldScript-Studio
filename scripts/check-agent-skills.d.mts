export const CANONICAL_DIR: string;
export const CLAUDE_DIR: string;
export const SKILL_PREFIX: string;

export interface SkillFrontmatter {
  name?: string;
  description?: string;
  [key: string]: string | undefined;
}

export function frontmatterBlock(text: string): string | null;

export function parseFrontmatter(text: string): SkillFrontmatter | null;

export function validateSkill(name: string, text: string): string[];

export function adapterFor(name: string, canonicalText: string): string;

export function checkAgentSkills(root: string): string[];

export function hashSkillFiles(
  files: ReadonlyArray<{ path: string; content: string | Uint8Array }>,
): string;

export function skillFolderHash(dir: string): string | null;

export function writeAdapters(root: string, extraNames?: string[]): string[];
