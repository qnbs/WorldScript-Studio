#!/usr/bin/env node
// QNBS-v3 (#1325): defense in depth beside GitHub's default pull_request_target restriction: that event only in the trust workflow, and no free-text input or untrusted event data expanded into script code.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDocument } from 'yaml';

export const TRUST_WORKFLOW = 'reviewer-governance-trust.yml';

// QNBS-v3 (#1325): GitHub validates these input types on dispatch, so their values cannot carry shell syntax; string, the default type, can.
const CONSTRAINED_INPUT_TYPES = new Set(['choice', 'boolean', 'number', 'environment']);
// QNBS-v3 (#1325): GitHub only checks that a choice is one of its options, which are free strings; a choice is constrained only when every option is a plain token.
const PLAIN_OPTION = /^[A-Za-z0-9._/@+-]+$/;
// One ${{ }} expression; a single-quoted literal ('' escapes a quote) may contain }} without closing it.
// (?!') makes a run of quotes parse one way only: without it, '''' is one literal or two and matching is exponential.
const EXPRESSION = /\$\{\{((?:'(?:[^']|'')*'(?!')|[^'}]|\}(?!\}))*)\}\}/g;
const EXPRESSION_OPEN = /\$\{\{/;
// A literal bracket index, github['event'] or inputs["mode"], read as the dot path it equals.
const LITERAL_INDEX = /\[\s*(?:'([^']*)'|"([^"]*)")\s*\]/g;
// A remaining string literal ('' escapes a quote) is data, not a context reference.
const STRING_LITERAL = /'(?:[^']|'')*'(?!')/g;
// A context path rooted at github or inputs, not a property of another context such as steps.github or secrets.GITHUB_TOKEN.
const CONTEXT_PATH = /(?<![.\w-])(github|inputs)\b((?:\s*\.\s*[\w*-]+|\s*\[[^\]]*\])*)/g;
const PATH_SEGMENT = /\.\s*([\w*-]+)|\[([^\]]*)\]/g;
// QNBS-v3 (#1325): event payloads an outside contributor can fill (GitHub Security Lab's untrusted-input list); inside them only the allow-listed fields below may reach script code.
const UNTRUSTED_PAYLOADS = new Set([
  'pull_request',
  'issue',
  'comment',
  'review',
  'review_comment',
  'discussion',
  'discussion_comment',
  'head_commit',
  'commits',
  'pages',
  'workflow_run',
  'check_suite',
  'check_run',
  'pusher',
]);
// QNBS-v3 (#1325): numbers, ids, hashes, timestamps, booleans, enums and GitHub-restricted names (login, owner/repo); every other field, such as a title, body, branch, label, description or default_branch, fails closed.
const SAFE_EVENT_FIELDS = new Set([
  'number',
  'id',
  'node_id',
  'sha',
  'head_sha',
  'before',
  'after',
  'login',
  'full_name',
  'html_url',
  'url',
  'created_at',
  'updated_at',
  'closed_at',
  'merged_at',
  'pushed_at',
  'timestamp',
  'merged',
  'draft',
  'locked',
  'fork',
  'private',
  'distinct',
  'site_admin',
  'maintainer_can_modify',
  'state',
  'status',
  'conclusion',
  'event',
  'type',
  'author_association',
  'mergeable',
  'mergeable_state',
  'rebaseable',
  'additions',
  'deletions',
  'changed_files',
  'commits',
  'comments',
  'review_comments',
  'run_id',
  'run_number',
  'run_attempt',
  'workflow_id',
  'check_suite_id',
  'size',
]);
// Git ref names may contain $( and backticks; whoever pushes or dispatches chooses them.
const REF_CONTEXTS = new Set(['head_ref', 'ref', 'ref_name', 'base_ref']);
const UNTRUSTED_EVENT_DATA = 'untrusted event data';
// GitHub resolves a `uses:` owner/repo case-insensitively, and the runner hands `with:` keys to the action upper-cased.
const GITHUB_SCRIPT = /^actions\/github-script@/i;

/** The checked repository: WORKFLOW_EVENT_POLICY_ROOT when the trusted base copy checks a PR workspace, else this script's checkout. */
export function resolveProjectRoot(env = process.env) {
  return env.WORKFLOW_EVENT_POLICY_ROOT || resolve(fileURLToPath(new URL('..', import.meta.url)));
}

function triggerNames(on) {
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.map(String);
  return on && typeof on === 'object' ? Object.keys(on) : [];
}

// YAML 1.1 readers turn a bare `on:` key into true; accept both spellings.
const workflowTriggers = (workflow) => workflow?.on ?? workflow?.true;

export function checkPullRequestTargetScope(fileName, workflow, failures) {
  if (fileName === TRUST_WORKFLOW) return;
  if (!triggerNames(workflowTriggers(workflow)).includes('pull_request_target')) return;
  failures.push({
    file: fileName,
    message: `\`pull_request_target\` is reserved for ${TRUST_WORKFLOW} (Actions event policy 26474); use \`pull_request\``,
  });
}

// A plain YAML mapping: not null, an array or a scalar.
const isMapping = (value) => Object.prototype.toString.call(value) === '[object Object]';

const plainOptions = (spec) =>
  Array.isArray(spec?.options) && spec.options.every((option) => PLAIN_OPTION.test(String(option)));

function inputTypeOf(spec) {
  const type = typeof spec?.type === 'string' ? spec.type : 'string';
  return type === 'choice' && !plainOptions(spec) ? 'choice with a free-text option' : type;
}

// A name declared under both triggers is only as safe as its least constrained declaration; GitHub compares input names case-insensitively.
function mergeInputTypes(types, inputs) {
  for (const [rawName, spec] of Object.entries(inputs ?? {})) {
    const name = rawName.toLowerCase();
    const type = inputTypeOf(spec);
    if (!types.has(name) || !CONSTRAINED_INPUT_TYPES.has(type)) types.set(name, type);
  }
}

function declaredInputTypes(workflow) {
  const on = workflowTriggers(workflow);
  const types = new Map();
  if (!isMapping(on)) return types;
  for (const trigger of ['workflow_dispatch', 'workflow_call']) {
    const inputs = on[trigger]?.inputs;
    if (isMapping(inputs)) mergeInputTypes(types, inputs);
  }
  return types;
}

function stepScripts(step) {
  const scripts = [];
  if (typeof step?.run === 'string') scripts.push({ kind: 'run', text: step.run });
  if (!GITHUB_SCRIPT.test(String(step?.uses ?? '').trim()) || !isMapping(step.with)) return scripts;
  for (const [input, value] of Object.entries(step.with)) {
    if (input.toLowerCase() === 'script' && typeof value === 'string')
      scripts.push({ kind: 'github-script', text: value });
  }
  return scripts;
}

/** Context names are case-insensitive in GitHub expressions, a literal index equals a dot path, and string literals are data. */
export function normalizeExpression(expression) {
  return expression
    .toLowerCase()
    .replace(LITERAL_INDEX, (_match, single, double) => `.${single ?? double}`)
    .replace(STRING_LITERAL, "''");
}

/** The segments after the root: names, or { index } for what a bracket holds. */
function pathSegments(rest) {
  return [...rest.matchAll(PATH_SEGMENT)].map(([, name, index]) =>
    name === undefined ? { index: index.trim() } : name,
  );
}

const isDynamic = (segment) => typeof segment === 'object' && !/^\d+$/.test(segment.index);
const names = (segments) => segments.filter((segment) => typeof segment === 'string');

function inputFinding(segments, inputTypes) {
  const [first] = segments;
  if (first === undefined) return 'the whole inputs object';
  if (typeof first === 'object') return 'a dynamically indexed input';
  const type = inputTypes.get(first);
  return CONSTRAINED_INPUT_TYPES.has(type) ? null : `input \`${first}\` (${type ?? 'undeclared'})`;
}

/** A path into a contributor-controlled payload passes only when it ends at an allow-listed field. */
function eventFinding(segments) {
  const [payload, ...fields] = names(segments);
  if (payload === undefined) return 'the whole event payload';
  // A wildcard at the payload level, github.event.*.body, reaches every payload.
  if (payload === '*' || REF_CONTEXTS.has(payload)) return UNTRUSTED_EVENT_DATA;
  if (!UNTRUSTED_PAYLOADS.has(payload)) return null;
  return SAFE_EVENT_FIELDS.has(fields.at(-1)) ? null : UNTRUSTED_EVENT_DATA;
}

function githubFinding(segments, inputTypes) {
  if (segments.some(isDynamic)) return 'a dynamically indexed github context';
  const [first, ...rest] = segments;
  if (first === undefined) return 'the whole github context';
  // github.*.pull_request.title filters through every github property, the event payload included.
  if (first === '*' || REF_CONTEXTS.has(first)) return UNTRUSTED_EVENT_DATA;
  if (first !== 'event') return null;
  return rest[0] === 'inputs' ? inputFinding(rest.slice(1), inputTypes) : eventFinding(rest);
}

/** Every unsafe github or inputs reference in one ${{ }} expression. */
export function expressionFindings(expression, inputTypes = new Map()) {
  return [...normalizeExpression(expression).matchAll(CONTEXT_PATH)]
    .map(([, root, rest]) => {
      const segments = pathSegments(rest);
      return root === 'inputs'
        ? inputFinding(segments, inputTypes)
        : githubFinding(segments, inputTypes);
    })
    .filter((finding) => finding !== null);
}

function scriptFindings(text, inputTypes) {
  const findings = [...text.matchAll(EXPRESSION)].flatMap(([, expression]) =>
    expressionFindings(expression, inputTypes),
  );
  // Fail closed: an opener left after every complete expression is one this scanner cannot read.
  const unread = EXPRESSION_OPEN.test(text.replace(EXPRESSION, ''));
  return unread ? [...findings, 'an expression the checker cannot parse'] : findings;
}

const REMEDY = {
  run: 'pass it through `env:` and quote the shell variable',
  'github-script': 'pass it through `env:` and read it from `process.env`',
};

function workflowSteps(workflow) {
  const jobs = isMapping(workflow?.jobs) ? workflow.jobs : {};
  return Object.entries(jobs).flatMap(([jobId, job]) =>
    (Array.isArray(job?.steps) ? job.steps : []).map((step, index) => ({
      jobId,
      step,
      label: step?.name ?? step?.id ?? `step ${index + 1}`,
    })),
  );
}

export function checkScriptExpressions(fileName, workflow, failures) {
  const inputTypes = declaredInputTypes(workflow);
  for (const { jobId, step, label } of workflowSteps(workflow)) {
    for (const { kind, text } of stepScripts(step)) {
      for (const finding of new Set(scriptFindings(text, inputTypes))) {
        failures.push({
          file: fileName,
          message: `job \`${jobId}\`, ${label}: ${finding} is expanded into ${kind} code; ${REMEDY[kind]}`,
        });
      }
    }
  }
}

export function checkWorkflowSource(fileName, source) {
  const doc = parseDocument(source, { uniqueKeys: true });
  if (doc.errors.length > 0) {
    return doc.errors.map((error) => ({
      file: fileName,
      message: `YAML parse error: ${error.message}`,
    }));
  }
  const workflow = doc.toJS({ maxAliasCount: 100 });
  const failures = [];
  checkPullRequestTargetScope(fileName, workflow, failures);
  checkScriptExpressions(fileName, workflow, failures);
  return failures;
}

export function checkAllWorkflowEvents(root = resolveProjectRoot()) {
  const directory = join(root, '.github', 'workflows');
  if (!existsSync(directory))
    return [{ file: '.github/workflows', message: 'workflow directory not found' }];
  const files = readdirSync(directory)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort();
  if (files.length === 0)
    return [{ file: '.github/workflows', message: 'no workflow files found' }];
  return files.flatMap((name) =>
    checkWorkflowSource(name, readFileSync(join(directory, name), 'utf8')),
  );
}

export function main() {
  const root = resolveProjectRoot();
  const failures = checkAllWorkflowEvents(root);
  if (failures.length > 0) {
    console.error(`[workflow-event-policy] ${failures.length} finding(s) in ${root}:`);
    for (const { file, message } of failures) console.error(`  - ${file}: ${message}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    '[workflow-event-policy] OK: pull_request_target only in the trust workflow; no free-text input or untrusted event data in script code.',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
