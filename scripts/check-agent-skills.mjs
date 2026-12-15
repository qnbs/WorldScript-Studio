#!/usr/bin/env node
// Validates the repository's Agent Skills layout (docs/AGENT-SKILLS.md): canonical skills live
// in .agents/skills/<name>/SKILL.md (read natively by Codex and other Agent Skills clients).
// Claude Code reads .claude/skills/<name>/SKILL.md, a generated adapter: the canonical
// frontmatter (so routing is identical) plus a pointer to the canonical skill. Adapters are
// plain files, never symlinks: the PR trust boundary refuses symlinks in untrusted archives,
// and plain files need no Developer Mode or repair step on Windows.
// `--write` regenerates the existing adapters; `--write <name>...` also creates new ones. A
// canonical skill without an adapter is allowed: it stays visible to Codex only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CANONICAL_DIR = '.agents/skills';
export const CLAUDE_DIR = '.claude/skills';
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const MAX_DESCRIPTION = 1024;
const MAX_SKILL_LINES = 500;
const BLOCK_SCALARS = new Set(['>', '|', '>-', '|-']);
// An unquoted YAML value may not start with an indicator or contain ": " or " #" (YAML 1.2.2
// §7.3.3). This checker reads only that safe subset plus quoted and block values, and rejects the
// rest instead of guessing, so it never copies frontmatter a real YAML parser would refuse.
const UNSAFE_PLAIN_SCALAR = /^[-?:,[\]{}#&*!|>%@`]|: | #|:$/;
const QUOTED_SCALAR = /^(['"])(.*)\1$/;

/**
 * A quoted scalar's value, or `undefined` when it is not one this checker reads safely: single
 * quotes escape a quote by doubling it; double-quoted escapes are left to a real parser.
 */
function quotedValue(raw) {
  const match = QUOTED_SCALAR.exec(raw);
  if (!match) return null;
  const [, quote, inner] = match;
  if (quote === "'")
    return inner.replace(/''/g, '').includes("'") ? undefined : inner.replace(/''/g, "'");
  return /["\\]/.test(inner) ? undefined : inner;
}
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

/** The frontmatter block of a SKILL.md, line-ending neutral, or null when there is none. */
export function frontmatterBlock(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  return match ? match[1].replace(/\r\n/g, '\n') : null;
}

function readBlockScalar(lines, start) {
  const block = [];
  let i = start;
  while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) {
    i += 1;
    block.push(lines[i].trim());
  }
  return { value: block.join(' '), end: i };
}

/** A single-line value, or `undefined` when this checker cannot read it the way YAML would. */
function lineScalar(raw) {
  const quoted = quotedValue(raw);
  if (quoted !== null) return quoted;
  return UNSAFE_PLAIN_SCALAR.test(raw) ? undefined : raw;
}

function frontmatterFields(text) {
  const block = frontmatterBlock(text);
  if (block === null) return null;
  const fields = {};
  const unsafe = [];
  const lines = block.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!field) continue;
    const [, key, raw] = field;
    if (BLOCK_SCALARS.has(raw)) {
      const scalar = readBlockScalar(lines, i);
      fields[key] = scalar.value;
      i = scalar.end;
      continue;
    }
    const value = lineScalar(raw);
    if (value === undefined) unsafe.push(key);
    fields[key] = value ?? raw;
  }
  return { fields, unsafe };
}

/** Reads the YAML frontmatter fields this check needs (single-line or folded `>` values). */
export function parseFrontmatter(text) {
  return frontmatterFields(text)?.fields ?? null;
}

function nameProblems(name, fields) {
  const problems = [];
  if (!NAME_PATTERN.test(name) || name.length > MAX_NAME) {
    problems.push(
      `${name}: folder name must be 1-${MAX_NAME} lowercase letters, digits and single hyphens`,
    );
  }
  if (fields.name !== name)
    problems.push(`${name}: frontmatter name "${fields.name ?? ''}" must equal the folder name`);
  return problems;
}

function descriptionProblems(name, description) {
  const problems = [];
  if (description.length === 0 || description.length > MAX_DESCRIPTION) {
    problems.push(
      `${name}: description must be 1-${MAX_DESCRIPTION} characters (has ${description.length})`,
    );
  }
  if (/[<>]/.test(description))
    problems.push(`${name}: description must not contain angle brackets`);
  return problems;
}

/** Checks one canonical skill folder against the Agent Skills specification limits. */
export function validateSkill(name, text) {
  const parsed = frontmatterFields(text);
  if (!parsed) return [`${name}: SKILL.md has no frontmatter`];
  const { fields, unsafe } = parsed;
  const yamlProblems = unsafe.map(
    (key) =>
      `${name}: frontmatter "${key}" is not plain YAML; quote it (it has ": ", " #" or a leading indicator)`,
  );
  const unknownKeys = Object.keys(fields)
    .filter((key) => !KNOWN_KEYS.has(key))
    .map((key) => `${name}: unknown frontmatter key "${key}" (lost indentation?)`);
  const lineCount = text.split(/\r?\n/).length;
  const tooLong =
    lineCount > MAX_SKILL_LINES
      ? [
          `${name}: SKILL.md has ${lineCount} lines; move detail to references/ (limit ${MAX_SKILL_LINES})`,
        ]
      : [];
  return [
    ...yamlProblems,
    ...nameProblems(name, fields),
    ...unknownKeys,
    ...descriptionProblems(name, fields.description ?? ''),
    ...tooLong,
  ];
}

/** The exact Claude Code adapter for a canonical SKILL.md: its frontmatter and a pointer. */
export function adapterFor(name, canonicalText) {
  const canonicalPath = `${CANONICAL_DIR}/${name}/SKILL.md`;
  return [
    '---',
    frontmatterBlock(canonicalText),
    '---',
    '',
    `<!-- Generated by scripts/check-agent-skills.mjs --write from ${canonicalPath}. Edit that file. -->`,
    '',
    `Read \`${canonicalPath}\` (from the repository root) and follow it. That file is this`,
    'skill; this copy only makes it discoverable to Claude Code.',
    '',
  ].join('\n');
}

function isSymlink(file) {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The repository-relative paths a skill check reads or writes that are symlinks. */
function linkedPaths(root, relativePaths) {
  return relativePaths.filter((relative) => isSymlink(path.join(root, relative)));
}

const skillPaths = (dir, name) => [`${dir}/${name}`, `${dir}/${name}/SKILL.md`];

function listDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() || d.isSymbolicLink())
    .map((d) => d.name);
}

function readText(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function canonicalProblems(root, name) {
  const links = linkedPaths(root, skillPaths(CANONICAL_DIR, name));
  if (links.length > 0)
    return links.map((link) => `${link}: must be a plain file or folder, not a symlink`);
  const text = readText(path.join(root, CANONICAL_DIR, name, 'SKILL.md'));
  if (text === null) return [`${name}: missing ${CANONICAL_DIR}/${name}/SKILL.md`];
  return validateSkill(name, text);
}

function adapterProblem(root, name) {
  const adapterDir = path.join(root, CLAUDE_DIR, name);
  const [link] = linkedPaths(root, skillPaths(CLAUDE_DIR, name));
  if (link) return `${link}: must be a generated folder, not a symlink`;
  const canonical = readText(path.join(root, CANONICAL_DIR, name, 'SKILL.md'));
  if (canonical === null || frontmatterBlock(canonical) === null) return null;
  const adapter = readText(path.join(adapterDir, 'SKILL.md'));
  if (adapter?.replace(/\r\n/g, '\n') === adapterFor(name, canonical)) return null;
  return `${CLAUDE_DIR}/${name}/SKILL.md: out of date; run: node scripts/check-agent-skills.mjs --write`;
}

/** Returns every layout problem; an empty list means the layout is valid. */
export function checkAgentSkills(root) {
  const linkedRoots = linkedPaths(root, [CANONICAL_DIR, CLAUDE_DIR]);
  if (linkedRoots.length > 0)
    return linkedRoots.map((link) => `${link}: must be a plain folder, not a symlink`);
  const canonical = listDirs(path.join(root, CANONICAL_DIR));
  const adapters = listDirs(path.join(root, CLAUDE_DIR));
  const orphans = adapters
    .filter((name) => !canonical.includes(name))
    .map(
      (name) => `${CLAUDE_DIR}/${name}: no canonical ${CANONICAL_DIR}/${name}; author skills there`,
    );
  const stale = adapters
    .filter((name) => canonical.includes(name))
    .map((name) => adapterProblem(root, name))
    .filter((problem) => problem !== null);
  return [...canonical.flatMap((name) => canonicalProblems(root, name)), ...orphans, ...stale];
}

function writeRefusals(root, names) {
  const invalid = names
    .filter((name) => !NAME_PATTERN.test(name) || name.length > MAX_NAME)
    .map((name) => `"${name}" is not a skill name`);
  const links = linkedPaths(root, [
    CANONICAL_DIR,
    CLAUDE_DIR,
    ...names
      .filter((name) => NAME_PATTERN.test(name))
      .flatMap((name) => [...skillPaths(CANONICAL_DIR, name), ...skillPaths(CLAUDE_DIR, name)]),
  ]).map((link) => `${link} is a symlink`);
  return [...invalid, ...links];
}

/**
 * Regenerates the existing adapters plus `extraNames` from their canonical skills. Every name and
 * path is checked before the first write: a name with path segments, or a symlink anywhere on a
 * path, could otherwise make the write replace a canonical skill.
 */
export function writeAdapters(root, extraNames = []) {
  const names = [...new Set([...listDirs(path.join(root, CLAUDE_DIR)), ...extraNames])];
  const refusals = writeRefusals(root, names);
  if (refusals.length > 0) throw new Error(`refusing to write adapters: ${refusals.join('; ')}`);
  const written = [];
  for (const name of names) {
    const canonical = readText(path.join(root, CANONICAL_DIR, name, 'SKILL.md'));
    if (canonical === null || frontmatterBlock(canonical) === null) continue;
    const dir = path.join(root, CLAUDE_DIR, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), adapterFor(name, canonical));
    written.push(name);
  }
  return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  const writeAt = process.argv.indexOf('--write');
  if (writeAt !== -1) {
    try {
      const written = writeAdapters(root, process.argv.slice(writeAt + 1));
      console.log(`[agent-skills] wrote ${written.length} adapter(s)`);
    } catch (error) {
      console.error(`[agent-skills] ${error.message}`);
      process.exit(1);
    }
  }
  const problems = checkAgentSkills(root);
  for (const problem of problems) console.error(`[agent-skills] ${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log(
    '[agent-skills] OK — skills valid and every Claude adapter matches its canonical skill.',
  );
}
