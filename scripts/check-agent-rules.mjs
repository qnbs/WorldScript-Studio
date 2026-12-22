#!/usr/bin/env node
// QNBS-v3: agent instruction files steer every coding agent and CodeRabbit quotes them as coding guidelines; this keeps their paths, globs, links, anchors and scripts pointing at real files and their prose in English. It checks only these static claims, never whether a rule is right. Limits: the English check is a heuristic (German letters and common German words only, so other languages pass); anchors are checked against Markdown headings only (not HTML ids); skills are validated by check-agent-skills.mjs instead.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const RULE_DIR = '.cursor/rules/';
const RULE_NAME = /^\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.mdc$/;
const FRONTMATTER_KEYS = new Set(['description', 'globs', 'alwaysApply']);
const MAX_DESCRIPTION = 120;
const MAX_RULE_LINES = 200;
const PATH_TOKEN =
  /^@?[\w.@-]+(?:\/[\w.@*<>[\]-]+)*\.(?:ts|tsx|mts|mjs|js|json|md|mdc|css|yml|yaml|toml|html|conf|rs)(?:#[\w.-]+)?$/;
// QNBS-v3: Windows checkouts with core.autocrlf keep a trailing \r on every line, which broke the --- delimiters.
const LINE_BREAK = /\r?\n/;
const DIR_TOKEN = /^[a-z][\w.-]*(?:\/[\w.-]+)*\/$/;
const GERMAN_WORD =
  /\b(?:und|nicht|oder|für|wird|werden|keine|siehe|über|nur|bei|Datei|Regeln?)\b/i;
const GERMAN_LETTER = /[äöüÄÖÜß]/;
const SINGLE_FILES = new Set([
  '.cursorrules',
  '.cursor/index.mdc',
  '.github/copilot-instructions.md',
]);

/** True for every file that agents load as repository instructions (skills excluded, see header). */
export function isInstructionFile(path) {
  if (SINGLE_FILES.has(path) || INSTRUCTION_NAMES.has(posix.basename(path))) return true;
  const suffix = SUFFIX_BY_DIR.get(posix.dirname(path));
  return suffix !== undefined && path.endsWith(suffix);
}
const INSTRUCTION_NAMES = new Set(['AGENTS.md', 'CLAUDE.md']);
// Directories whose direct children are instruction files when they carry this suffix.
const SUFFIX_BY_DIR = new Map([
  [RULE_DIR.slice(0, -1), '.mdc'],
  ['.github/instructions', '.instructions.md'],
]);

/** Cursor-style glob: `**` spans directories (also none), `*` and `?` stay inside one segment. */
export function globToRegExp(glob) {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/|\*\*|\*|\?/g, (token) => GLOB_TOKENS[token]);
  return new RegExp(`^${source}$`);
}
const GLOB_TOKENS = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' };

/** Splits `---` frontmatter of flat `key: value` lines; null when the file has none. */
export function parseFrontmatter(text) {
  const lines = text.split(LINE_BREAK);
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  if (end < 0) return null;
  const fields = new Map();
  const duplicates = [];
  const invalid = [];
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (!match) {
      if (line.trim() !== '') invalid.push(line);
    } else if (fields.has(match[1])) duplicates.push(match[1]);
    else fields.set(match[1], match[2].trim());
  }
  return { fields, duplicates, invalid, body: lines.slice(end + 1).join('\n') };
}

function stripInlineMarkdown(text) {
  let out = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1');
  const emphasis = /(^|[^\p{L}\p{N}_])(__|\*\*|~~|[_*])(?=\S)(.+?)(?<=\S)\2(?=$|[^\p{L}\p{N}_])/gu;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(emphasis, '$1$3');
  }
  return out;
}

function uniqueSlug(base, slugs) {
  if (!slugs.has(base)) return base;
  let suffix = 1;
  while (slugs.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/** GitHub's heading anchors: lower case, inline markup/punctuation dropped, spaces to hyphens, collisions numbered. */
export function headingSlugs(text) {
  const slugs = new Set();
  for (const { line } of proseLines(text)) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!heading) continue;
    const base = stripInlineMarkdown(heading[1])
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    slugs.add(uniqueSlug(base, slugs));
  }
  return slugs;
}

function matchFenceOpen(line) {
  const match = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) return null;
  if (match[1][0] === '`' && match[2].includes('`')) return null;
  return { char: match[1][0], length: match[1].length };
}

function isFenceClose(line, fence) {
  const match = /^[ ]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return match !== null && match[1][0] === fence.char && match[1].length >= fence.length;
}

/** Prose lines outside CommonMark fenced code blocks (backticks or tildes), with 1-based line numbers. */
function proseLines(text) {
  const out = [];
  let fence = null;
  text.split(LINE_BREAK).forEach((line, index) => {
    if (fence) {
      if (isFenceClose(line, fence)) fence = null;
      return;
    }
    const opened = matchFenceOpen(line);
    if (opened) fence = opened;
    else out.push({ line, number: index + 1 });
  });
  return out;
}

const keyErrors = (parsed) => [
  ...[...parsed.fields.keys()]
    .filter((k) => !FRONTMATTER_KEYS.has(k))
    .map((k) => `unknown frontmatter key "${k}"`),
  ...parsed.duplicates.map((k) => `duplicate frontmatter key "${k}"`),
  ...parsed.invalid.map((line) => `frontmatter line is not "key: value": ${line}`),
];

function descriptionErrors(description = '') {
  if (description === '') return ['frontmatter needs a description'];
  return description.length > MAX_DESCRIPTION
    ? [`description is ${description.length} characters (max ${MAX_DESCRIPTION})`]
    : [];
}

const alwaysApplyErrors = (value) =>
  value === 'false'
    ? []
    : ['alwaysApply must be false (scope a rule with globs or its description)'];

function globErrors(globs, ctx) {
  if (globs === undefined) return [];
  const errors = /[\s"']/.test(globs)
    ? ['globs must be comma-separated without spaces or quotes']
    : [];
  for (const glob of globs.split(',').filter(Boolean))
    if (!matchesAny(globToRegExp(glob), ctx.tracked))
      errors.push(`glob matches no tracked file: ${glob}`);
  return errors;
}

function frontmatterErrors(text, ctx) {
  const parsed = parseFrontmatter(text);
  if (!parsed) return ['missing --- frontmatter'];
  const { fields } = parsed;
  return [
    ...keyErrors(parsed),
    ...descriptionErrors(fields.get('description')),
    ...alwaysApplyErrors(fields.get('alwaysApply')),
    ...globErrors(fields.get('globs'), ctx),
  ];
}

function ruleShapeErrors(path, text) {
  const lineCount = text.trimEnd().split('\n').length;
  const checks = [
    [
      RULE_NAME.test(posix.basename(path)),
      'name must be a three-digit prefix plus kebab-case, e.g. 300-ui-components.mdc',
    ],
    [lineCount <= MAX_RULE_LINES, `${lineCount} lines (max ${MAX_RULE_LINES})`],
    [text.includes('<example>'), 'needs an <example> block'],
    [text.includes('<example type="invalid">'), 'needs an <example type="invalid"> block'],
  ];
  return checks.filter(([ok]) => !ok).map(([, message]) => message);
}

const matchesAny = (pattern, files) => files.some((file) => pattern.test(file));
const isFileOrDir = (path, ctx) =>
  ctx.files.has(path) || ctx.tracked.some((file) => file.startsWith(`${path}/`));

/** Resolves a path as written: relative to the naming file, then from the repository root; otherwise a bare file name must exist in the naming file's own directory subtree. */
export function resolvePath(token, dir, ctx) {
  const path = token.replace(/^@/, '').split('#')[0].replace(/\/$/, '');
  if (path.includes('<')) return path;
  if (path.includes('*')) return matchesAny(globToRegExp(path), ctx.tracked) ? path : null;
  const candidates = [posix.join(dir, path), path];
  const direct = candidates.find((candidate) => isFileOrDir(candidate, ctx));
  if (direct || path.includes('/')) return direct ?? null;
  const prefix = dir === '.' ? '' : `${dir}/`;
  return (
    ctx.tracked.find((file) => file.startsWith(prefix) && posix.basename(file) === path) ?? null
  );
}

function anchorError(target, slugsOf) {
  const [file, anchor] = target.split('#');
  if (anchor === undefined || !/\.mdc?$/.test(file)) return null;
  const slugs = slugsOf(file);
  return slugs && !slugs.has(anchor) ? `anchor #${anchor} is not a heading in ${file}` : null;
}

function pathErrors(line, dir, ctx) {
  const errors = [];
  for (const [, token] of line.matchAll(/`([^`\s]+)`/g)) {
    if (!(PATH_TOKEN.test(token) || DIR_TOKEN.test(token))) continue;
    const resolved = resolvePath(token, dir, ctx);
    if (!resolved) errors.push(`path does not exist: ${token}`);
    else if (token.includes('#'))
      errors.push(
        ...[anchorError(`${resolved}#${token.split('#')[1]}`, ctx.slugsOf)].filter(Boolean),
      );
  }
  return errors;
}

function resolveLinkTarget(file, path) {
  if (file === '') return path;
  const joined = file.startsWith('/') ? file.slice(1) : posix.join(posix.dirname(path), file);
  return posix.normalize(joined).replace(/\/$/, '');
}

function linkErrors(line, path, ctx) {
  const errors = [];
  for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/i.test(target)) continue;
    const [file, anchor] = target.split('#');
    const resolved = resolveLinkTarget(file, path);
    if (file !== '' && !isFileOrDir(resolved, ctx))
      errors.push(`link target does not exist: ${target}`);
    else if (anchor !== undefined)
      errors.push(...[anchorError(`${resolved}#${anchor}`, ctx.slugsOf)].filter(Boolean));
  }
  return errors;
}

const scriptErrors = (line, ctx) =>
  [...line.matchAll(/pnpm run ([\w:.-]+)/g)]
    .filter(([, script]) => !ctx.scripts.has(script))
    .map(([, script]) => `package.json has no script "${script}"`);

const languageErrors = (line) =>
  GERMAN_LETTER.test(line) || GERMAN_WORD.test(line)
    ? [`not English (instruction files are English-only): ${line.trim()}`]
    : [];

function referenceErrors(path, text, ctx) {
  const dir = posix.dirname(path);
  return proseLines(text).flatMap(({ line, number }) =>
    [
      ...languageErrors(line),
      ...pathErrors(line, dir, ctx),
      ...linkErrors(line, path, ctx),
      ...scriptErrors(line, ctx),
    ].map((error) => `${path}:${number}: ${error}`),
  );
}

function fileErrors(path, text, ctx) {
  const local = [
    ...(path.endsWith('.mdc') ? frontmatterErrors(text, ctx) : []),
    ...(path.startsWith(RULE_DIR) ? ruleShapeErrors(path, text) : []),
  ].map((error) => `${path}: ${error}`);
  return [...local, ...referenceErrors(path, text, ctx)];
}

/**
 * Checks every instruction file in `files` (path → text) against the file inventory.
 * `read(path)` returns another file's text (for anchors) or undefined when unreadable.
 */
export function checkAgentRules({ files, tracked, scripts, read = () => undefined }) {
  const slugCache = new Map();
  const slugsOf = (file) => {
    if (!slugCache.has(file)) {
      const text = files.get(file) ?? read(file);
      slugCache.set(file, text === undefined ? null : headingSlugs(text));
    }
    return slugCache.get(file);
  };
  const ctx = { tracked, files: new Set(tracked), scripts, slugsOf };
  const errors = [...files].flatMap(([path, text]) => fileErrors(path, text, ctx));
  return { ok: errors.length === 0, errors, checked: files.size };
}

/** Tracked plus untracked (not ignored) files, minus files deleted in the working tree. */
export function fileInventory(git) {
  const list = (args) =>
    git(['ls-files', '-z', ...args])
      .split('\0')
      .filter(Boolean);
  const deleted = new Set(list(['--deleted']));
  return list(['--cached', '--others', '--exclude-standard']).filter((file) => !deleted.has(file));
}

function main() {
  const tracked = fileInventory((args) => execFileSync('git', args, { encoding: 'utf8' }));
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);
  const files = new Map(
    tracked.filter(isInstructionFile).map((path) => [path, readFileSync(path, 'utf8')]),
  );
  const scripts = new Set(
    Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {}),
  );
  const result = checkAgentRules({ files, tracked, scripts, read });
  for (const error of result.errors) process.stderr.write(`agent-rules: ${error}\n`);
  if (result.ok)
    process.stdout.write(`agent-rules: ${result.checked} instruction files are consistent\n`);
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
