#!/usr/bin/env node
// Validates the repository's Agent Skills layout (docs/AGENT-SKILLS.md): canonical skills live
// in .agents/skills/<name>/SKILL.md (read natively by Codex and other Agent Skills clients).
// Claude Code reads .claude/skills/<name>/SKILL.md, a generated adapter: the canonical
// frontmatter (so routing is identical) plus a pointer to the canonical skill. Adapters are
// plain files, never symlinks: the PR trust boundary refuses symlinks in untrusted archives,
// and plain files need no Developer Mode or repair step on Windows.
// `--write` regenerates the existing adapters; `--write <name>...` also creates new ones. A
// canonical skill without an adapter is allowed: it stays visible to Codex only.
import { createHash } from 'node:crypto';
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
const UNSAFE_PLAIN_SCALAR = /^[-?:,[\]{}#&*!|>'"%@`]|: | #|:$/;
// Plain values YAML 1.2 (core schema) reads as null, a boolean or a number, not as text.
const NON_STRING_PLAIN =
  /^(?:~|null|Null|NULL|true|True|TRUE|false|False|FALSE|[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+|[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const STRING_KEYS = new Set(['name', 'description']);
export const SKILL_PREFIX = 'worldscript-';
// QNBS-v3: the maintainer chose this short name so that /verify works; every other repository skill keeps the prefix.
const UNPREFIXED_SKILLS = new Set(['verify']);
const SKILLS_LOCK = 'skills-lock.json';
const LOCK_VERSION = 2;
// Excluded from computedHash by the skills CLI (vercel-labs/skills README, "Lock File Content Hash").
const LOCK_EXCLUDED_FILES = new Set(['metadata.json']);
const LOCK_EXCLUDED_DIRS = new Set(['.git', '__pycache__', '__pypackages__']);
const GIT_SOURCES = new Set(['github', 'gitlab', 'git']);
// Every sourceType the skills CLI writes (src/api/types.ts); anything else is refused, not guessed.
const SOURCE_TYPES = new Set([...GIT_SOURCES, 'local', 'well-known', 'download', 'node_modules']);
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

const indentOf = (line) => /^ */.exec(line)[0].length;

/** Folds block lines the way YAML `>` does: lines join with a space, a blank line is a newline. */
function fold(lines) {
  let value = '';
  let previousBlank = true;
  for (const line of lines) {
    if (line === '') value += '\n';
    else value += previousBlank ? line : ` ${line}`;
    previousBlank = line === '';
  }
  return value;
}

/**
 * Why this checker cannot read a block's lines exactly as YAML does, or null. YAML keeps
 * more-indented lines and trailing whitespace as content, reads a whitespace-only line by its
 * indentation, and forbids tabs in indentation; this checker reads none of those, so it refuses
 * them instead of measuring a different value than agents receive (#1400).
 */
function blockProblem(body) {
  const content = body.filter((line) => line !== '');
  if (content.some((line) => /[ \t]$/.test(line)))
    return 'has trailing whitespace inside a block value; remove it';
  if (content.some((line) => /^ *\t/.test(line))) return 'indents a block value with a tab';
  if (new Set(content.map(indentOf)).size > 1)
    return 'indents a block value unevenly; YAML keeps the extra indentation';
  return null;
}

/**
 * Reads a `>` or `|` block scalar, blank lines included, removing only the structural indentation.
 * Returns `value: undefined` and the reason when its lines cannot be read exactly (blockProblem).
 */
function readBlockScalar(lines, start, style) {
  let end = start;
  for (
    let i = start + 1;
    i < lines.length && (lines[i].trim() === '' || /^\s/.test(lines[i]));
    i += 1
  ) {
    if (lines[i].trim() !== '') end = i;
  }
  const body = lines.slice(start + 1, end + 1);
  const reason = blockProblem(body);
  if (reason) return { value: undefined, end, reason };
  const indent = Math.min(...body.filter((line) => line !== '').map(indentOf));
  const text = body.map((line) => line.slice(indent));
  return { value: style.startsWith('|') ? text.join('\n') : fold(text), end };
}

/** A single-line value, or `undefined` when this checker cannot read it the way YAML would. */
function lineScalar(raw) {
  const quoted = quotedValue(raw);
  if (quoted !== null) return quoted;
  return UNSAFE_PLAIN_SCALAR.test(raw) ? undefined : raw;
}

/** True for an unquoted text field that YAML would read as a number, boolean or null. */
const readsAsData = (key, raw) =>
  STRING_KEYS.has(key) && quotedValue(raw) === null && NON_STRING_PLAIN.test(raw);

/** Why a field cannot be trusted, or null: duplicate, unreadable, or text that YAML reads as data. */
function fieldProblem(key, raw, scalar, fields) {
  if (Object.hasOwn(fields, key)) return 'appears more than once';
  if (scalar.reason) return scalar.reason;
  if (scalar.value === undefined)
    return 'is not plain YAML; quote it (it has ": ", " #" or a leading indicator)';
  if (readsAsData(key, raw))
    return 'must be text; quote it (YAML reads it as a number, boolean or null)';
  return null;
}

function frontmatterFields(text) {
  const block = frontmatterBlock(text);
  if (block === null) return null;
  const fields = {};
  const problems = [];
  const lines = block.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    // Trailing whitespace ends a single-line value in YAML; it is never part of it.
    const field = /^([A-Za-z][\w-]*):\s*(.*?)[ \t]*$/.exec(lines[i]);
    if (!field) continue;
    const [, key, raw] = field;
    const scalar = BLOCK_SCALARS.has(raw)
      ? readBlockScalar(lines, i, raw)
      : { value: lineScalar(raw), end: i };
    const problem = fieldProblem(key, raw, scalar, fields);
    if (problem) problems.push(`frontmatter "${key}" ${problem}`);
    fields[key] = scalar.value ?? raw;
    i = scalar.end;
  }
  return { fields, problems };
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
  const { fields, problems } = parsed;
  const yamlProblems = problems.map((problem) => `${name}: ${problem}`);
  const unknownKeys = Object.keys(fields)
    .filter((key) => !KNOWN_KEYS.has(key))
    .map((key) => `${name}: unknown frontmatter key "${key}" (lost indentation?)`);
  // A final newline ends the last line; it does not start another one.
  const lineCount = text.replace(/\r?\n$/, '').split(/\r?\n/).length;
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

/** The first symlink on a repository-relative path, checking every ancestor from the root down. */
function firstLink(root, relative) {
  const segments = relative.split('/');
  for (let depth = 1; depth <= segments.length; depth += 1) {
    const prefix = segments.slice(0, depth).join('/');
    if (isSymlink(path.join(root, prefix))) return prefix;
  }
  return null;
}

/** The symlinks on the repository-relative paths a skill check reads or writes, ancestors included. */
function linkedPaths(root, relativePaths) {
  const links = relativePaths.map((relative) => firstLink(root, relative)).filter(Boolean);
  return [...new Set(links)];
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

/** Skills vendored from upstream and pinned in skills-lock.json keep their upstream names. */
/** CRLF to LF in text (no NUL byte), so a Windows checkout hashes like the pinned copy. */
function lfText(buffer) {
  if (buffer.includes(0) || !buffer.includes('\r\n')) return buffer;
  return Buffer.from(buffer.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
}

/**
 * The skills-lock.json v2 `computedHash`: SHA-256 over the files sorted by UTF-8 path bytes, each
 * framed as `path NUL byte-length NUL content`, with CRLF read as LF in text files.
 */
export function hashSkillFiles(files) {
  const entries = files.map((file) => ({
    path: Buffer.from(file.path, 'utf8'),
    content: lfText(Buffer.from(file.content)),
  }));
  entries.sort((a, b) => Buffer.compare(a.path, b.path));
  const hash = createHash('sha256');
  for (const entry of entries) {
    hash.update(entry.path);
    hash.update('\0');
    hash.update(String(entry.content.length));
    hash.update('\0');
    hash.update(entry.content);
  }
  return hash.digest('hex');
}

const isLockExcluded = (entry) =>
  (entry.isDirectory() ? LOCK_EXCLUDED_DIRS : LOCK_EXCLUDED_FILES).has(entry.name);

function collectSkillFiles(dir, prefix, found) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) found.links.push(relative);
    else if (isLockExcluded(entry)) continue;
    else if (entry.isDirectory()) collectSkillFiles(full, relative, found);
    else found.files.push({ path: relative, content: fs.readFileSync(full) });
  }
  return found;
}

/** The computedHash of a skill folder, or null when it holds a symlink (refused, not followed). */
export function skillFolderHash(dir) {
  const { files, links } = collectSkillFiles(dir, '', { files: [], links: [] });
  return links.length > 0 ? null : hashSkillFiles(files);
}

function readLock(root) {
  const text = readText(path.join(root, SKILLS_LOCK));
  if (text === null) return { skills: {} };
  let lock;
  try {
    lock = JSON.parse(text);
  } catch {
    return { problem: `${SKILLS_LOCK}: not valid JSON` };
  }
  if (lock?.version !== LOCK_VERSION)
    return {
      problem: `${SKILLS_LOCK}: version ${lock?.version} is not ${LOCK_VERSION}, which pins the upstream commit`,
    };
  return { skills: lock.skills ?? {} };
}

/** Refuses a lock entry this checker cannot vouch for: unknown source, unsupported scope, no commit. */
function entryProblem(name, entry) {
  if (typeof entry?.source !== 'string' || entry.source === '')
    return `${name}: ${SKILLS_LOCK} entry needs a source`;
  if (!SOURCE_TYPES.has(entry.sourceType))
    return `${name}: ${SKILLS_LOCK} sourceType "${entry.sourceType}" is not one the skills CLI writes`;
  if (entry.computedHashScope !== undefined)
    return `${name}: ${SKILLS_LOCK} computedHashScope is not supported; pin the whole skill folder`;
  if (GIT_SOURCES.has(entry.sourceType) && !/^[0-9a-f]{40}$/.test(entry.commit ?? ''))
    return `${name}: ${SKILLS_LOCK} must pin the upstream commit as a 40-character SHA`;
  return null;
}

/** A vendored skill must stay exactly the pinned copy: repository rules go in a worldscript- skill. */
function lockProblems(root, name, entry) {
  if (!isSkillName(name)) return [`${SKILLS_LOCK}: "${name}" is not a skill name`];
  const invalid = entryProblem(name, entry);
  if (invalid) return [invalid];
  const relative = `${CANONICAL_DIR}/${name}`;
  if (linkedPaths(root, [relative]).length > 0) return [];
  if (!fs.existsSync(path.join(root, relative)))
    return [`${SKILLS_LOCK}: "${name}" is pinned, but ${relative} is missing`];
  const hash = skillFolderHash(path.join(root, relative));
  if (hash === null) return [`${relative}: a vendored skill must not contain symlinks`];
  const drift =
    hash === entry.computedHash
      ? []
      : [
          `${relative}: differs from the copy pinned in ${SKILLS_LOCK} (now ${hash}); keep vendored files as pinned and put repository rules in a ${SKILL_PREFIX} skill`,
        ];
  return drift;
}

function prefixProblem(name, vendored) {
  const allowed =
    name.startsWith(SKILL_PREFIX) || UNPREFIXED_SKILLS.has(name) || vendored.has(name);
  if (allowed) return [];
  return [
    `${name}: repository skills are named ${SKILL_PREFIX}<topic>; only skills pinned in ${SKILLS_LOCK} keep an upstream name`,
  ];
}

function canonicalProblems(root, name, vendored) {
  const links = linkedPaths(root, skillPaths(CANONICAL_DIR, name));
  if (links.length > 0)
    return links.map((link) => `${link}: must be a plain file or folder, not a symlink`);
  const text = readText(path.join(root, CANONICAL_DIR, name, 'SKILL.md'));
  if (text === null) return [`${name}: missing ${CANONICAL_DIR}/${name}/SKILL.md`];
  return [...prefixProblem(name, vendored), ...validateSkill(name, text)];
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
  const lock = readLock(root);
  if (lock.problem) return [lock.problem];
  const vendored = new Set(Object.keys(lock.skills));
  return [
    ...canonical.flatMap((name) => canonicalProblems(root, name, vendored)),
    ...Object.entries(lock.skills).flatMap(([name, entry]) => lockProblems(root, name, entry)),
    ...orphans,
    ...stale,
  ];
}

const isSkillName = (name) => NAME_PATTERN.test(name) && name.length <= MAX_NAME;

function writeRefusals(root, names, requested) {
  const invalid = names
    .filter((name) => !isSkillName(name))
    .map((name) => `"${name}" is not a skill name`);
  // A requested name with no canonical skill is a typo, not a skill to leave Codex-only.
  const unknown = requested
    .filter(
      (name) =>
        isSkillName(name) && readText(path.join(root, CANONICAL_DIR, name, 'SKILL.md')) === null,
    )
    .map((name) => `"${name}" has no ${CANONICAL_DIR}/${name}/SKILL.md`);
  const links = linkedPaths(root, [
    CANONICAL_DIR,
    CLAUDE_DIR,
    ...names
      .filter(isSkillName)
      .flatMap((name) => [...skillPaths(CANONICAL_DIR, name), ...skillPaths(CLAUDE_DIR, name)]),
  ]).map((link) => `${link} is a symlink`);
  return [...invalid, ...links, ...unknown];
}

/**
 * Regenerates the existing adapters plus `extraNames` from their canonical skills. Every name and
 * path is checked before the first write: a name with path segments, or a symlink anywhere on a
 * path, could otherwise make the write replace a canonical skill.
 */
export function writeAdapters(root, extraNames = []) {
  const names = [...new Set([...listDirs(path.join(root, CLAUDE_DIR)), ...extraNames])];
  const refusals = writeRefusals(root, names, extraNames);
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
