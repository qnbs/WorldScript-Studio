#!/usr/bin/env node
// Validates the repository's Agent Skills layout (docs/AGENT-SKILLS.md):
// canonical skills live in .agents/skills/<name>/SKILL.md (read natively by Codex and other
// Agent Skills clients); Claude Code reads .claude/skills/<name>, which must be a symlink to
// the canonical folder. `--repair` turns symlinks that a checkout without symlink support
// wrote as plain text files into directory junctions (Windows) or symlinks, and hides that
// local change from git with skip-worktree.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CANONICAL_DIR = '.agents/skills';
export const CLAUDE_DIR = '.claude/skills';
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_SKILL_LINES = 500;
// Agent Skills specification keys plus the documented Claude Code extensions. An unknown
// top-level key usually means a nested block lost its indentation (formatters do this).
const KNOWN_KEYS = new Set([
  'name',
  'description',
  'license',
  'compatibility',
  'metadata',
  'allowed-tools',
  'when_to_use',
  'argument-hint',
  'arguments',
  'disable-model-invocation',
  'user-invocable',
  'disallowed-tools',
  'model',
  'effort',
  'context',
  'agent',
  'background',
  'hooks',
  'paths',
  'shell',
]);

/** Reads the YAML frontmatter fields this check needs (single-line or folded `>` values). */
export function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const fields = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!field) continue;
    const [, key, raw] = field;
    if (raw === '>' || raw === '|' || raw === '>-' || raw === '|-') {
      const block = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block.push(lines[++i].trim());
      fields[key] = block.join(' ');
    } else {
      fields[key] = raw.replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return fields;
}

/** Checks one canonical skill folder against the Agent Skills specification limits. */
export function validateSkill(name, text) {
  const problems = [];
  if (!NAME_PATTERN.test(name) || name.length > MAX_NAME) {
    problems.push(
      `${name}: folder name must be 1-${MAX_NAME} lowercase letters, digits and single hyphens`,
    );
  }
  const fields = parseFrontmatter(text);
  if (!fields) return [...problems, `${name}: SKILL.md has no frontmatter`];
  for (const key of Object.keys(fields)) {
    if (!KNOWN_KEYS.has(key))
      problems.push(`${name}: unknown frontmatter key "${key}" (lost indentation?)`);
  }
  if (fields.name !== name)
    problems.push(`${name}: frontmatter name "${fields.name ?? ''}" must equal the folder name`);
  const description = fields.description ?? '';
  if (description.length === 0 || description.length > MAX_DESCRIPTION) {
    problems.push(
      `${name}: description must be 1-${MAX_DESCRIPTION} characters (has ${description.length})`,
    );
  }
  if (/[<>]/.test(description))
    problems.push(`${name}: description must not contain angle brackets`);
  const lineCount = text.split(/\r?\n/).length;
  if (lineCount > MAX_SKILL_LINES) {
    problems.push(
      `${name}: SKILL.md has ${lineCount} lines; move detail to references/ (limit ${MAX_SKILL_LINES})`,
    );
  }
  return problems;
}

function linkTargetFor(name) {
  return path.posix.join('..', '..', CANONICAL_DIR, name);
}

/** Classifies a .claude/skills entry: a correct link, a plain-text placeholder, or wrong. */
export function inspectAdapter(root, name) {
  const entry = path.join(root, CLAUDE_DIR, name);
  const canonical = path.join(root, CANONICAL_DIR, name);
  const stat = fs.lstatSync(entry);
  if (stat.isSymbolicLink()) {
    const resolved = fs.realpathSync(entry);
    return resolved === fs.realpathSync(canonical) ? 'linked' : 'wrong-target';
  }
  if (stat.isFile() && fs.readFileSync(entry, 'utf8').trim() === linkTargetFor(name))
    return 'placeholder';
  if (stat.isDirectory() && fs.realpathSync(entry) === fs.realpathSync(canonical)) return 'linked';
  return 'not-a-link';
}

/** Returns every layout problem; an empty list means the layout is valid. */
export function checkAgentSkills(root, { allowPlaceholders = false } = {}) {
  const problems = [];
  const canonicalRoot = path.join(root, CANONICAL_DIR);
  const canonical = fs.existsSync(canonicalRoot)
    ? fs
        .readdirSync(canonicalRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];
  for (const name of canonical) {
    const file = path.join(canonicalRoot, name, 'SKILL.md');
    if (!fs.existsSync(file)) {
      problems.push(`${name}: missing ${CANONICAL_DIR}/${name}/SKILL.md`);
      continue;
    }
    problems.push(...validateSkill(name, fs.readFileSync(file, 'utf8')));
  }
  const claudeRoot = path.join(root, CLAUDE_DIR);
  const adapters = fs.existsSync(claudeRoot) ? fs.readdirSync(claudeRoot) : [];
  for (const name of adapters) {
    if (!canonical.includes(name)) {
      problems.push(
        `${CLAUDE_DIR}/${name}: no canonical ${CANONICAL_DIR}/${name}; author skills there and link them`,
      );
      continue;
    }
    const state = inspectAdapter(root, name);
    if (state === 'placeholder' && allowPlaceholders) continue;
    if (state === 'placeholder') {
      problems.push(
        `${CLAUDE_DIR}/${name}: checked out as a text file; run: node scripts/check-agent-skills.mjs --repair`,
      );
    } else if (state !== 'linked') {
      problems.push(
        `${CLAUDE_DIR}/${name}: must be a symlink to ${linkTargetFor(name)} (found ${state})`,
      );
    }
  }
  return problems;
}

/** Replaces text placeholders with directory links and hides them from git status. */
export function repairAdapters(root, { platform = process.platform, git = runGit } = {}) {
  const claudeRoot = path.join(root, CLAUDE_DIR);
  if (!fs.existsSync(claudeRoot)) return [];
  const repaired = [];
  for (const name of fs.readdirSync(claudeRoot)) {
    if (!fs.existsSync(path.join(root, CANONICAL_DIR, name))) continue;
    if (inspectAdapter(root, name) !== 'placeholder') continue;
    const entry = path.join(claudeRoot, name);
    fs.rmSync(entry);
    if (platform === 'win32') {
      // Junctions need no Developer Mode or elevation, unlike Windows symlinks.
      fs.symlinkSync(path.resolve(root, CANONICAL_DIR, name), entry, 'junction');
    } else {
      fs.symlinkSync(linkTargetFor(name), entry, 'dir');
    }
    git(root, ['update-index', '--skip-worktree', '--', `${CLAUDE_DIR}/${name}`]);
    repaired.push(name);
  }
  return repaired;
}

function runGit(root, args) {
  execFileSync('git', args, { cwd: root, stdio: 'ignore' });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  if (process.argv.includes('--repair')) {
    const repaired = repairAdapters(root);
    console.log(
      `[agent-skills] repaired ${repaired.length} adapter(s)${repaired.length ? `: ${repaired.join(', ')}` : ''}`,
    );
  }
  const problems = checkAgentSkills(root);
  for (const problem of problems) console.error(`[agent-skills] ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(
    '[agent-skills] OK — skills valid and every Claude adapter resolves to its canonical skill.',
  );
}
