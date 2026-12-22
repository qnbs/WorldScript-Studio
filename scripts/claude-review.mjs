#!/usr/bin/env node
/**
 * On-demand Claude review (docs/CLAUDE-REVIEW.md).
 *
 * In the workflow, always from trusted main:
 *   prepare           fetch the pull request as data
 *   extract           validate Claude's result, or record why there is none
 *   assert-completed  fail the job unless a review was completed
 * Locally, with the maintainer's own gh login:
 *   --pr <number> [--run <id>]   start a review (or reuse a run), wait, and post its result
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const WORKFLOW_PATH = '.github/workflows/claude-review.yml';
export const MAX_FINDINGS = 25;
const MAX_FILES = 300;
const MAX_DIFF_BYTES = 400_000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_BODY = 60_000;
const MAX_LIMITS = 8000;
const WAIT_MS = 35 * 60_000;
const POLL_MS = 20_000;
const SHA = /^[0-9a-f]{40}$/;
const SEVERITIES = ['critical', 'major', 'minor'];
const INPUT_DIR = '.claude-review/input';
const RESULT_FILE = '.claude-review/result.json';
// QNBS-v3: generated files would use up the diff limit; they are named in limits.txt, never dropped silently.
const GENERATED = [/^public\/locales\/[^/]+\/bundle\.json$/, /^pnpm-lock\.yaml$/, /Cargo\.lock$/];
const SECRET = /sk-ant-|\bgh[opsur]_[A-Za-z0-9]{20}|\bgithub_pat_/;

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => Number.isSafeInteger(value) && value >= 1;

/** Model text is untrusted: no HTML, no forged receipt, no mention, bounded length. */
export function sanitize(text, max) {
  return String(text)
    .replace(/</g, '&lt;')
    .replace(/@(?=[A-Za-z0-9])/g, '(at)')
    .slice(0, max)
    .trim();
}

export function isSafePath(path) {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    path.length <= 300 &&
    !/[\\`<>\p{Cc}]/u.test(path) &&
    !path.split('/').some((part) => part === '' || part === '.' || part === '..')
  );
}

const FINDING_RULES = [
  isRecord,
  (finding) => isSafePath(finding.path),
  (finding) => isId(finding.line),
  (finding) => SEVERITIES.includes(finding.severity),
  (finding) => typeof finding.title === 'string',
  (finding) => typeof finding.body === 'string',
];
const isValidFinding = (finding) => FINDING_RULES.every((rule) => rule(finding));
const REVIEW_RULES = [
  isRecord,
  (review) => typeof review.summary === 'string',
  (review) => Array.isArray(review.findings),
  (review) => review.findings.length <= MAX_FINDINGS,
  (review) => review.findings.every(isValidFinding),
];

/** Checks the structured output again; the schema passed to Claude is not a guarantee. */
export function parseReview(value) {
  if (!REVIEW_RULES.every((rule) => rule(value))) {
    throw new Error('the review does not match the schema');
  }
  return {
    summary: sanitize(value.summary, 4000),
    findings: value.findings.map(({ path, line, severity, title, body }) => ({
      path,
      line,
      severity,
      title: sanitize(title, 200),
      body: sanitize(body, 3000),
    })),
  };
}

const FAILURE_STATES = [
  [/credit balance|billing|payment/i, 'PROVIDER_BILLING_BLOCKED'],
  [/(usage|session|weekly|opus|5-hour) limit|limit reached|out of extra usage/i, 'PROVIDER_QUOTA'],
  [/rate.?limit|\b429\b/i, 'PROVIDER_RATE_LIMIT'],
  [/overloaded|\b5\d\d\b|timed? ?out|ECONN|network/i, 'TRANSIENT'],
];

/** Names why there is no review. Unknown reasons, login trouble included, are "unavailable". */
export function classifyFailure(text) {
  return FAILURE_STATES.find(([pattern]) => pattern.test(text))?.[1] ?? 'PROVIDER_UNAVAILABLE';
}

function lastResult(raw) {
  try {
    return JSON.parse(raw).findLast((message) => message?.type === 'result');
  } catch {
    return undefined;
  }
}

function validated(output) {
  // QNBS-v3: artifacts of a public repository are public and GitHub masks only logs, so a result carrying a credential is discarded here.
  if (SECRET.test(JSON.stringify(output ?? ''))) return { state: 'REJECTED' };
  try {
    return { state: 'COMPLETED', review: parseReview(output) };
  } catch {
    return { state: 'REJECTED' };
  }
}

/** Turns the action's message log into a review, or into the state that explains its absence. */
export function readExecution(raw, outcome) {
  const last = lastResult(raw);
  if (!last) return { state: 'PROVIDER_UNAVAILABLE' };
  const succeeded = [outcome, last.subtype].every((value) => value === 'success');
  if (succeeded && !last.is_error) return validated(last.structured_output);
  return { state: classifyFailure(JSON.stringify([last.subtype, last.result, last.errors])) };
}

/** The new-file lines a review comment may point at. */
export function commentableLines(patch) {
  const lines = new Set();
  let next = 0;
  for (const line of String(patch ?? '').split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) next = Number(hunk[1]);
    else if (next > 0 && /^[+ ]/.test(line)) lines.add(next++);
  }
  return lines;
}

function listOutside(findings, budget) {
  if (findings.length === 0) return '';
  const heading = '\n\n### Findings outside the diff\n\n';
  const share = Math.floor((budget - heading.length) / findings.length) - 1;
  const items = findings.map((finding) => {
    const head = `- **${finding.severity}** \`${finding.path}:${finding.line}\` ${finding.title}: `;
    const room = Math.max(0, share - head.length - 3);
    return finding.body.length <= room
      ? head + finding.body
      : `${head}${finding.body.slice(0, room)}...`;
  });
  return heading + items.join('\n');
}

/** Lists limits up to a length and counts the rest, so an omission is never silent. */
function listLimits(limits) {
  const items = limits.map((limit) => `- ${sanitize(limit, 400)}`);
  let used = 0;
  const shown = items.filter((item) => {
    used += item.length + 1;
    return used <= MAX_LIMITS;
  });
  const rest = items.length - shown.length;
  return [
    ...shown,
    ...(rest > 0 ? [`- and ${rest} more, listed in the run's result file`] : []),
  ].join('\n');
}

export const receiptMarker = (runId) => `<!-- claude-review-receipt:v1 run=${runId} `;

/** One COMMENT review bound to the reviewed commit; it can neither approve nor block. */
export function buildReview({ result, files, runId, inline = true }) {
  const lines = new Map(files.map((file) => [file.filename, commentableLines(file.patch)]));
  const onDiff = (finding) => inline && Boolean(lines.get(finding.path)?.has(finding.line));
  const { findings, summary } = result.review;
  const limits = listLimits(result.limits);
  const intro = [
    '## Claude review (on demand)',
    `Reviewed commit \`${result.head}\`, read-only. Findings are suggestions and need checking.`,
    summary || 'No summary.',
    limits && `**Not fully reviewed:**\n${limits}`,
    findings.length === 0 && 'No findings.',
  ]
    .filter(Boolean)
    .join('\n\n');
  const receipt = `\n\n${receiptMarker(runId)}head=${result.head} findings=${findings.length} -->`;
  const outside = findings.filter((finding) => !onDiff(finding));
  return {
    commit_id: result.head,
    event: 'COMMENT',
    body: intro + listOutside(outside, MAX_BODY - intro.length - receipt.length) + receipt,
    comments: findings.filter(onDiff).map((finding) => ({
      path: finding.path,
      line: finding.line,
      side: 'RIGHT',
      body: `**${finding.severity}:** ${finding.title}\n\n${finding.body}`,
    })),
  };
}

/** Every reason a run or its result must not be posted; an empty list means it may be. */
export function postingBlockers({ run, result, pull, pr, repo, reviews }) {
  const checks = [
    [run.path?.split('@')[0] === WORKFLOW_PATH, 'the run is not the Claude review workflow'],
    [run.event === 'workflow_dispatch', 'the run was not started on demand'],
    [run.head_branch === 'main', 'the run did not use main'],
    [run.head_repository?.full_name === repo, 'the run belongs to another repository'],
    [run.conclusion === 'success', 'the run did not succeed'],
    [result.state === 'COMPLETED', `the result is ${result.state}, not a completed review`],
    [result.pr === pr, 'the result belongs to another pull request'],
    [SHA.test(result.head ?? '') && pull.head.sha === result.head, 'the pull request has moved on'],
    [pull.state === 'open', 'the pull request is not open'],
    [
      !reviews.some((review) => review.body?.includes(receiptMarker(run.id))),
      'this run was already posted',
    ],
  ];
  return checks.filter(([ok]) => !ok).map(([, reason]) => reason);
}

const git = (args, options = {}) =>
  execFileSync('git', args, { maxBuffer: 256 * 1024 * 1024, ...options });

/** Entries of `git diff --raw -z --no-renames`. */
export function parseRawEntries(raw) {
  const fields = raw.split('\0');
  const entries = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const [, mode, , blob, status] = fields[index].split(' ');
    entries.push({ mode, blob, status, path: fields[index + 1] });
  }
  return entries;
}

function storeHeadFile(entry, limits) {
  if (entry.status === 'D') return;
  if (entry.mode === '160000') return void limits.push(`${entry.path}: submodule, not included`);
  const content = git(['cat-file', 'blob', entry.blob]);
  if (content.includes(0)) return void limits.push(`${entry.path}: binary, not included`);
  if (content.length > MAX_FILE_BYTES) limits.push(`${entry.path}: cut at ${MAX_FILE_BYTES} bytes`);
  // QNBS-v3: the added .txt keeps a pull request's CLAUDE.md or settings from being loaded as instructions.
  const target = join(INPUT_DIR, 'head', `${entry.path}.txt`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content.subarray(0, MAX_FILE_BYTES));
}

async function readPull(repo, pr, token) {
  const response = await fetch(`https://api.github.com/repos/${repo}/pulls/${pr}`, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`reading the pull request failed: HTTP ${response.status}`);
  return response.json();
}

/** Fetches the exact head and returns its merge base with the target branch. */
function fetchHead(pull, pr) {
  const head = pull.head.sha;
  git(['fetch', '--quiet', '--no-tags', 'origin', `refs/pull/${pr}/head`]);
  if (!SHA.test(head) || String(git(['rev-parse', 'FETCH_HEAD'])).trim() !== head) {
    throw new Error('the pull request moved while it was being read; start the review again');
  }
  return { head, base: String(git(['merge-base', pull.base.sha, head])).trim() };
}

const diffRange = ({ base, head }) => [
  '--no-renames',
  '--no-ext-diff',
  '--no-textconv',
  base,
  head,
];

function changedEntries(range) {
  const entries = parseRawEntries(String(git(['diff', '--raw', '-z', '--abbrev=40', ...range])));
  if (entries.length > MAX_FILES) throw new Error(`more than ${MAX_FILES} changed files`);
  if (!entries.every((entry) => isSafePath(entry.path))) throw new Error('unsafe changed path');
  return entries;
}

function readDiff(range, paths, limits) {
  if (paths.length === 0) return '';
  const diff = git(['--literal-pathspecs', 'diff', ...range, '--', ...paths]);
  if (diff.length > MAX_DIFF_BYTES) {
    limits.push(`diff: cut at ${MAX_DIFF_BYTES} of ${diff.length} bytes`);
  }
  return diff.subarray(0, MAX_DIFF_BYTES);
}

/** Writes the review input and returns what was cut or left out. */
function storeInput(entries, identity) {
  rmSync('.claude-review', { recursive: true, force: true });
  mkdirSync(INPUT_DIR, { recursive: true });
  const isGenerated = (entry) => GENERATED.some((pattern) => pattern.test(entry.path));
  const limits = entries.filter(isGenerated).map((entry) => `${entry.path}: generated, left out`);
  const reviewed = entries.filter((entry) => !isGenerated(entry));
  for (const entry of reviewed) storeHeadFile(entry, limits);
  const paths = reviewed.map((entry) => entry.path);
  const put = (name, content) => writeFileSync(join(INPUT_DIR, name), content);
  put('diff.patch', readDiff(diffRange(identity), paths, limits));
  put('files.txt', entries.map(({ status, path }) => `${status}\t${path}\n`).join(''));
  put('meta.json', JSON.stringify(identity));
  if (limits.length > 0) put('limits.txt', `${limits.join('\n')}\n`);
  return limits;
}

export async function prepare(env) {
  const repo = env.GITHUB_REPOSITORY;
  const pr = Number(env.PR_NUMBER);
  if (!isId(pr)) throw new Error('a pull request number is required');
  const pull = await readPull(repo, pr, env.GH_TOKEN);
  if (pull.state !== 'open' || pull.head.repo?.full_name !== repo) {
    throw new Error('only open pull requests from this repository are reviewed');
  }
  const identity = { pr, ...fetchHead(pull, pr) };
  const entries = changedEntries(diffRange(identity));
  const limits = storeInput(entries, identity);
  // QNBS-v3: identity and limits are stored before Claude runs, so its output cannot alter them.
  const pending = { state: 'PROVIDER_UNAVAILABLE', ...identity, limits };
  writeFileSync(RESULT_FILE, JSON.stringify(pending));
  console.log(
    `prepared #${pr} at ${identity.head}: ${entries.length} files, ${limits.length} limits`,
  );
}

function extract(env) {
  const file = env.EXECUTION_FILE;
  const raw = file && existsSync(file) ? readFileSync(file, 'utf8') : '';
  const { limits, pr, head, base } = JSON.parse(readFileSync(RESULT_FILE, 'utf8'));
  const result = { ...readExecution(raw, env.REVIEW_OUTCOME), pr, head, base, limits };
  writeFileSync(RESULT_FILE, JSON.stringify(result));
  const line = `Claude review of #${pr} at ${head}: ${result.state}, ${result.review?.findings.length ?? 'no'} findings`;
  console.log(line);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${line}\n`);
}

function assertCompleted() {
  const { state } = JSON.parse(readFileSync(RESULT_FILE, 'utf8'));
  if (state !== 'COMPLETED') throw new Error(`no review was completed: ${state}`);
}

const gh = (args, input) =>
  execFileSync('gh', args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
const api = (path, ...args) => JSON.parse(gh(['api', path, ...args]));
const apiPages = (path) => api(path, '--paginate', '--slurp').flat();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function startRun(repo, pr) {
  const request = randomUUID();
  const inputs = ['-f', `pr=${pr}`, '-f', `request=${request}`];
  gh(['workflow', 'run', 'claude-review.yml', '--repo', repo, '--ref', 'main', ...inputs]);
  const path = `repos/${repo}/actions/workflows/claude-review.yml/runs?event=workflow_dispatch&per_page=20`;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await pause(3000);
    const run = api(path).workflow_runs.find((item) => item.display_title.includes(request));
    if (run) return run.id;
  }
  throw new Error('the started run was not found; look at the Actions tab');
}

async function waitForRun(repo, id) {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    const run = api(`repos/${repo}/actions/runs/${id}`);
    if (run.status === 'completed') return run;
    await pause(POLL_MS);
  }
  throw new Error(`run ${id} is still going; post it later with --run ${id}`);
}

function downloadResult(repo, id) {
  const dir = mkdtempSync(join(tmpdir(), 'claude-review-'));
  try {
    gh([
      'run',
      'download',
      String(id),
      '--repo',
      repo,
      '--name',
      'claude-review-result',
      '--dir',
      dir,
    ]);
    const result = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
    const limits = Array.isArray(result.limits) ? result.limits.map(String) : [];
    return result.state === 'COMPLETED'
      ? { ...result, limits, review: parseReview(result.review) }
      : { ...result, limits };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function submit(repo, pr, build) {
  const post = (inline) =>
    JSON.parse(
      gh(
        ['api', `repos/${repo}/pulls/${pr}/reviews`, '--method', 'POST', '--input', '-'],
        JSON.stringify(build(inline)),
      ),
    );
  try {
    return post(true);
  } catch (error) {
    if (!String(error.stderr).includes('HTTP 422')) throw error;
    console.error('GitHub refused the inline comments; posting every finding in the review body.');
    return post(false);
  }
}

async function resolveRunId(repo, pr, run) {
  const id = run === undefined ? await startRun(repo, pr) : Number(run);
  if (!isId(id)) throw new Error('--run needs a run id');
  return id;
}

function requireResult(repo, run) {
  const { artifacts } = api(`repos/${repo}/actions/runs/${run.id}/artifacts`);
  if (artifacts.some((artifact) => artifact.name === 'claude-review-result')) return;
  throw new Error(
    run.conclusion === 'success'
      ? 'the reviewer is paused; nothing was reviewed'
      : `the run ended without a result: ${run.conclusion}`,
  );
}

function postResult(repo, pr, run) {
  const result = downloadResult(repo, run.id);
  const pull = api(`repos/${repo}/pulls/${pr}`);
  const reviews = apiPages(`repos/${repo}/pulls/${pr}/reviews?per_page=100`);
  const blockers = postingBlockers({ run, result, pull, pr, repo, reviews });
  if (blockers.length > 0) throw new Error(`nothing was posted: ${blockers.join('; ')}`);
  const files = apiPages(`repos/${repo}/pulls/${pr}/files?per_page=100`);
  const build = (inline) => buildReview({ result, files, runId: run.id, inline });
  const created = submit(repo, pr, build);
  console.log(`${result.review.findings.length} findings posted: ${created.html_url}`);
}

async function requestAndPost(options) {
  const pr = Number(options.pr);
  if (!isId(pr)) throw new Error('usage: pnpm run review:claude -- --pr <number> [--run <id>]');
  const repo = gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
  const id = await resolveRunId(repo, pr, options.run);
  console.log(`https://github.com/${repo}/actions/runs/${id}`);
  const run = await waitForRun(repo, id);
  requireResult(repo, run);
  postResult(repo, pr, run);
}

function parseOptions(args) {
  const options = {};
  const rest = args.filter((arg) => arg !== '--');
  for (let index = 0; index < rest.length; index += 2) {
    const name = /^--(pr|run)$/.exec(rest[index])?.[1];
    if (!name) throw new Error(`unknown argument: ${rest[index]}`);
    options[name] = rest[index + 1];
  }
  return options;
}

const COMMANDS = { prepare, extract, 'assert-completed': assertCompleted };

async function main() {
  const [command] = process.argv.slice(2);
  if (Object.hasOwn(COMMANDS, command ?? '')) return COMMANDS[command](process.env);
  return requestAndPost(parseOptions(process.argv.slice(2)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`claude-review: ${error.message}`);
    process.exitCode = 1;
  });
}
