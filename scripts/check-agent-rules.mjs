#!/usr/bin/env node
// QNBS-v3: agent instruction files (Cursor rules, AGENTS.md, every CLAUDE.md, the Copilot adapter) steer every coding agent and are quoted by CodeRabbit as coding guidelines; this keeps their paths, globs, links and scripts pointing at real files and their text in English. It checks only what these files claim statically; it does not judge whether a rule is right.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const RULE_DIR = '.cursor/rules/';
const RULE_NAME = /^\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.mdc$/;
const FRONTMATTER_KEYS = new Set(['description', 'globs', 'alwaysApply']);
const MAX_DESCRIPTION = 120;
const MAX_RULE_LINES = 200;
const PATH_TOKEN =
  /^@?[\w.@-]+(?:\/[\w.@*<>[\]-]+)*\.(?:ts|tsx|mts|mjs|js|json|md|mdc|css|yml|yaml|toml|html|conf|rs)$/;
const DIR_TOKEN = /^[a-z][\w.-]*(?:\/[\w.-]+)*\/$/;
// German words that never occur in this repository's English prose; umlauts and ß are checked separately.
const GERMAN_WORD =
  /\b(?:und|nicht|oder|für|wird|werden|keine|siehe|über|nur|bei|Datei|Regeln?)\b/i;
const GERMAN_LETTER = /[äöüÄÖÜß]/;

/** True for every file that agents load as repository instructions. */
export function isInstructionFile(path) {
  return (
    path === '.cursorrules' ||
    path === 'AGENTS.md' ||
    path === '.github/copilot-instructions.md' ||
    path === '.cursor/index.mdc' ||
    (path.startsWith(RULE_DIR) &&
      path.endsWith('.mdc') &&
      !path.slice(RULE_DIR.length).includes('/')) ||
    path === 'CLAUDE.md' ||
    path.endsWith('/CLAUDE.md')
  );
}

/** Cursor-style glob: `**` spans directories (also none), `*` and `?` stay inside one segment. */
export function globToRegExp(glob) {
  let source = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (glob.startsWith('**/', i)) {
      source += '(?:.*/)?';
      i += 2;
    } else if (glob.startsWith('**', i)) {
      source += '.*';
      i += 1;
    } else if (ch === '*') source += '[^/]*';
    else if (ch === '?') source += '[^/]';
    else source += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

/** Splits `---` frontmatter of flat `key: value` lines; null when the file has none. */
export function parseFrontmatter(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end < 0) return null;
  const fields = new Map();
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (match) fields.set(match[1], match[2].trim());
    else if (line.trim() !== '') fields.set(`invalid line: ${line}`, '');
  }
  return { fields, body: lines.slice(end + 1).join('\n') };
}

/** Prose lines outside fenced code blocks, with their 1-based line numbers. */
function proseLines(text) {
  const out = [];
  let fenced = false;
  text.split('\n').forEach((line, index) => {
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    else if (!fenced) out.push({ line, number: index + 1 });
  });
  return out;
}

function frontmatterErrors(path, text, ctx) {
  const parsed = parseFrontmatter(text);
  if (!parsed) return [`${path}: missing --- frontmatter`];
  const errors = [];
  for (const key of parsed.fields.keys())
    if (!FRONTMATTER_KEYS.has(key)) errors.push(`${path}: unknown frontmatter key "${key}"`);
  const description = parsed.fields.get('description') ?? '';
  if (description === '') errors.push(`${path}: frontmatter needs a description`);
  if (description.length > MAX_DESCRIPTION)
    errors.push(
      `${path}: description is ${description.length} characters (max ${MAX_DESCRIPTION})`,
    );
  if (parsed.fields.get('alwaysApply') !== 'false')
    errors.push(`${path}: alwaysApply must be false (scope a rule with globs or its description)`);
  const globs = parsed.fields.get('globs');
  if (globs !== undefined) {
    if (/[\s"']/.test(globs))
      errors.push(`${path}: globs must be comma-separated without spaces or quotes`);
    for (const glob of globs.split(',').filter(Boolean)) {
      const pattern = globToRegExp(glob);
      if (!ctx.tracked.some((file) => pattern.test(file)))
        errors.push(`${path}: glob matches no tracked file: ${glob}`);
    }
  }
  return errors;
}

function ruleShapeErrors(path, text) {
  const errors = [];
  if (!RULE_NAME.test(path.slice(RULE_DIR.length)))
    errors.push(
      `${path}: name must be a three-digit prefix plus kebab-case, e.g. 300-ui-components.mdc`,
    );
  const lineCount = text.trimEnd().split('\n').length;
  if (lineCount > MAX_RULE_LINES)
    errors.push(`${path}: ${lineCount} lines (max ${MAX_RULE_LINES})`);
  if (!text.includes('<example>')) errors.push(`${path}: needs an <example> block`);
  if (!text.includes('<example type="invalid">'))
    errors.push(`${path}: needs an <example type="invalid"> block`);
  return errors;
}

function pathExists(token, dir, ctx) {
  const path = token.replace(/^@/, '').split('#')[0];
  if (path.includes('<')) return true;
  if (path.includes('*')) {
    const pattern = globToRegExp(path);
    return ctx.tracked.some((file) => pattern.test(file));
  }
  if (!path.includes('/') || path.startsWith('./')) {
    const name = posix.basename(path);
    return ctx.tracked.some((file) => posix.basename(file) === name);
  }
  const candidates = [path, posix.join(dir, path)].map((p) => p.replace(/\/$/, ''));
  return ctx.tracked.some((file) =>
    candidates.some((candidate) => file === candidate || file.startsWith(`${candidate}/`)),
  );
}

function referenceErrors(path, text, ctx) {
  const errors = [];
  const dir = posix.dirname(path);
  for (const { line, number } of proseLines(text)) {
    const where = `${path}:${number}`;
    if (GERMAN_LETTER.test(line) || GERMAN_WORD.test(line))
      errors.push(`${where}: not English (instruction files are English-only): ${line.trim()}`);
    for (const [, token] of line.matchAll(/`([^`\s]+)`/g))
      if ((PATH_TOKEN.test(token) || DIR_TOKEN.test(token)) && !pathExists(token, dir, ctx))
        errors.push(`${where}: path does not exist: ${token}`);
    for (const [, target] of line.matchAll(/\]\(([^)\s]+)\)/g)) {
      const file = target.split('#')[0];
      if (file === '' || /^[a-z]+:/i.test(file)) continue;
      const resolved = posix.normalize(posix.join(dir, file)).replace(/\/$/, '');
      if (!ctx.tracked.some((f) => f === resolved || f.startsWith(`${resolved}/`)))
        errors.push(`${where}: link target does not exist: ${target}`);
    }
    for (const [, script] of line.matchAll(/pnpm run ([\w:.-]+)/g))
      if (!ctx.scripts.has(script)) errors.push(`${where}: package.json has no script "${script}"`);
  }
  return errors;
}

/** Checks every instruction file in `files` (path → text) against the tracked tree. */
export function checkAgentRules({ files, tracked, scripts }) {
  const ctx = { tracked, scripts };
  const errors = [];
  for (const [path, text] of files) {
    if (path.endsWith('.mdc')) errors.push(...frontmatterErrors(path, text, ctx));
    if (path.startsWith(RULE_DIR)) errors.push(...ruleShapeErrors(path, text));
    errors.push(...referenceErrors(path, text, ctx));
  }
  return { ok: errors.length === 0, errors, checked: files.size };
}

function main() {
  const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean);
  const files = new Map(
    tracked.filter(isInstructionFile).map((path) => [path, readFileSync(path, 'utf8')]),
  );
  const scripts = new Set(
    Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).scripts ?? {}),
  );
  const result = checkAgentRules({ files, tracked, scripts });
  for (const error of result.errors) process.stderr.write(`agent-rules: ${error}\n`);
  if (result.ok)
    process.stdout.write(`agent-rules: ${result.checked} instruction files are consistent\n`);
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
