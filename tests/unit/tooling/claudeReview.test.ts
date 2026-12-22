// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import {
  buildReview,
  classifyFailure,
  commentableLines,
  isSafePath,
  MAX_FINDINGS,
  parseRawEntries,
  parseReview,
  postingBlockers,
  prepare,
  readExecution,
  receiptMarker,
  WORKFLOW_PATH,
} from '../../../scripts/claude-review.mjs';

const HEAD = 'a'.repeat(40);
const finding = {
  path: 'src/a.ts',
  line: 2,
  severity: 'major',
  title: 'Lost write',
  body: 'The second save wins.',
};
const review = { summary: 'One problem.', findings: [finding] };
const log = (result: object) =>
  JSON.stringify([{ type: 'system' }, { type: 'result', subtype: 'success', ...result }]);

describe('claude review result', () => {
  it('accepts a completed review and an empty one', () => {
    expect(readExecution(log({ structured_output: review }), 'success')).toEqual({
      state: 'COMPLETED',
      review,
    });
    const empty = { summary: 'Fine.', findings: [] };
    expect(readExecution(log({ structured_output: empty }), 'success').state).toBe('COMPLETED');
  });

  it.each([
    ['no log', '', 'failure', 'PROVIDER_UNAVAILABLE'],
    ['no result message', '[{"type":"system"}]', 'success', 'PROVIDER_UNAVAILABLE'],
    ['a failed step', log({ structured_output: review }), 'failure', 'PROVIDER_UNAVAILABLE'],
    [
      'a usage limit',
      log({ is_error: true, result: "You've hit your weekly limit" }),
      'failure',
      'PROVIDER_QUOTA',
    ],
    ['no structured output', log({}), 'success', 'REJECTED'],
    [
      'a credential in the text',
      log({ structured_output: { summary: 'sk-ant-oat01-abc', findings: [] } }),
      'success',
      'REJECTED',
    ],
  ])('never reports a review for %s', (_name, raw, outcome, state) => {
    expect(readExecution(raw, outcome)).toEqual({ state });
  });

  it.each([
    ['Credit balance is too low', 'PROVIDER_BILLING_BLOCKED'],
    ['5-hour limit reached', 'PROVIDER_QUOTA'],
    ['API Error 429 rate_limit_error', 'PROVIDER_RATE_LIMIT'],
    ['529 overloaded_error', 'TRANSIENT'],
    ['OAuth token has expired', 'PROVIDER_UNAVAILABLE'],
  ])('classifies "%s"', (text, state) => {
    expect(classifyFailure(text)).toBe(state);
  });

  it('rejects findings outside the schema', () => {
    for (const change of [
      { path: '../x' },
      { path: '/etc/passwd' },
      { line: 0 },
      { severity: 'blocker' },
      { body: 1 },
    ]) {
      expect(() => parseReview({ summary: '', findings: [{ ...finding, ...change }] })).toThrow();
    }
    const tooMany = Array.from({ length: MAX_FINDINGS + 1 }, () => finding);
    expect(() => parseReview({ summary: '', findings: tooMany })).toThrow();
  });

  it('removes markup and mentions from model text', () => {
    const parsed = parseReview({ summary: '<!-- x --> @codex review', findings: [] });
    expect(parsed.summary).toBe('&lt;!-- x --> (at)codex review');
  });

  it('refuses a path that carries the marker of an already posted run', () => {
    const forged = { ...finding, path: `src/${receiptMarker(7).replaceAll('/', '')}.ts` };
    expect(() => parseReview({ summary: 'x', findings: [forged] })).toThrow();
  });

  it('refuses paths that leave the input folder', () => {
    expect(['a/../b', 'a//b', './a', 'a\\b', 'a`b', 'a\nb', ''].some(isSafePath)).toBe(false);
    expect(isSafePath('.github/workflows/ci.yml')).toBe(true);
  });

  it('reads raw git entries', () => {
    const raw = `:100644 100644 ${HEAD} ${HEAD} M\0src/a b.ts\0:100644 000000 ${HEAD} ${HEAD} D\0c.ts\0`;
    expect(parseRawEntries(raw).map(({ status, path }) => [status, path])).toEqual([
      ['M', 'src/a b.ts'],
      ['D', 'c.ts'],
    ]);
  });
});

describe('posting a claude review', () => {
  const result = { state: 'COMPLETED' as const, pr: 7, head: HEAD, limits: [] as string[], review };
  const patch = '@@ -1,2 +1,2 @@\n one\n-old\n+new';
  const files = [{ filename: 'src/a.ts', patch }];

  it('maps patches to new-file lines', () => {
    expect([...commentableLines(patch)]).toEqual([1, 2]);
    expect(commentableLines(undefined).size).toBe(0);
  });

  it('comments on diff lines and never approves', () => {
    const built = buildReview({ result, files, runId: 5 });
    expect(built.event).toBe('COMMENT');
    expect(built.commit_id).toBe(HEAD);
    expect(built.comments).toHaveLength(1);
    expect(built.comments[0]).toMatchObject({ path: 'src/a.ts', line: 2, side: 'RIGHT' });
    expect(built.body).toContain(receiptMarker(5));
  });

  it('keeps every finding and every limit in the body when nothing fits inline', () => {
    const findings = Array.from({ length: MAX_FINDINGS }, (_, index) => ({
      ...finding,
      line: index + 100,
      body: 'x'.repeat(3000),
    }));
    const long = { ...result, limits: ['diff: cut'], review: { summary: 's', findings } };
    const built = buildReview({ result: long, files, runId: 5 });
    expect(built.comments).toEqual([]);
    expect(built.body.length).toBeLessThanOrEqual(60_000);
    expect(built.body).toContain('diff: cut');
    for (const { line } of findings) expect(built.body).toContain(`src/a.ts:${line}\``);
    expect(built.body).toContain(receiptMarker(5));
  });

  it('counts the limits it cannot list', () => {
    const limits = Array.from({ length: 300 }, (_, index) => `file-${index}: ${'x'.repeat(100)}`);
    const { body } = buildReview({ result: { ...result, limits }, files, runId: 5 });
    const shown = body.match(/^- file-/gm)?.length ?? 0;
    expect(shown).toBeGreaterThan(0);
    expect(body).toContain(`- and ${300 - shown} more`);
  });

  const allowed = {
    run: {
      id: 5,
      path: WORKFLOW_PATH,
      event: 'workflow_dispatch',
      head_branch: 'main',
      head_repository: { full_name: 'o/r' },
      conclusion: 'success',
    },
    result,
    pull: { state: 'open', head: { sha: HEAD } },
    pr: 7,
    repo: 'o/r',
    reviews: [{ body: 'another review' }],
  };

  it('allows an exact, unposted result', () => {
    expect(postingBlockers(allowed)).toEqual([]);
  });

  it.each([
    ['another workflow', { run: { ...allowed.run, path: '.github/workflows/ci.yml' } }],
    ['another branch', { run: { ...allowed.run, head_branch: 'x' } }],
    ['another repository', { run: { ...allowed.run, head_repository: { full_name: 'x/r' } } }],
    ['another trigger', { run: { ...allowed.run, event: 'push' } }],
    ['a failed run', { run: { ...allowed.run, conclusion: 'failure' } }],
    [
      'an unfinished review',
      { result: { state: 'PROVIDER_QUOTA' as const, pr: 7, head: HEAD, limits: [] } },
    ],
    ['another pull request', { pr: 8 }],
    ['a moved head', { pull: { state: 'open', head: { sha: 'b'.repeat(40) } } }],
    ['a closed pull request', { pull: { state: 'closed', head: { sha: HEAD } } }],
    ['a second post', { reviews: [{ body: `x ${receiptMarker(5)}head=y -->` }] }],
  ])('refuses %s', (_name, change) => {
    expect(postingBlockers({ ...allowed, ...change })).toHaveLength(1);
  });
});

// A manual run names any pull request, and the action's own fork check does not apply to it, so this refusal is the one that counts.
describe('choosing the pull request', () => {
  afterEach(() => vi.unstubAllGlobals());

  const own = 'qnbs/WorldScript-Studio';
  it.each([
    ['comes from a fork', 'open', { full_name: 'someone/WorldScript-Studio' }],
    ['comes from a deleted fork', 'open', null],
    ['is closed', 'closed', { full_name: own }],
  ])('refuses one that %s before anything is fetched', async (_name, state, repo) => {
    const pull = { state, head: { sha: HEAD, repo }, base: { sha: HEAD, ref: 'main' } };
    const request = vi.fn(async () => new Response(JSON.stringify(pull)));
    vi.stubGlobal('fetch', request);
    await expect(
      prepare({ GITHUB_REPOSITORY: own, PR_NUMBER: '7', GH_TOKEN: 'test' }),
    ).rejects.toThrow('only open pull requests from this repository are reviewed');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('claude review workflow', () => {
  const source = readFileSync(resolve(WORKFLOW_PATH), 'utf8');
  const workflow = parse(source);
  const { gate, review: job } = workflow.jobs;
  const claude = job.steps.find((step: { id?: string }) => step.id === 'claude');

  it('starts only on demand and holds no write permission', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(source).not.toMatch(/:\s*write\b/);
    expect(gate.if).toBe("github.ref == 'refs/heads/main'");
  });

  it('keeps the token behind the exact switch', () => {
    expect(job.needs).toBe('gate');
    expect(job.if).toBe("needs.gate.outputs.enabled == 'true'");
    expect(JSON.stringify(gate)).not.toContain('secrets.');
    expect(gate.steps[0].run).toContain('[ "$SWITCH" = "true" ]');
    expect(source.match(/secrets\./g)).toHaveLength(1);
  });

  it('gives Claude reading tools only and never checks out the pull request', () => {
    expect(claude.with.claude_args).toContain('--allowedTools Read,Grep,Glob --disallowedTools');
    expect(claude.with.claude_args).toMatch(/--disallowedTools "Bash,Edit,Write,/);
    const checkouts = job.steps.filter((step: { uses?: string }) =>
      step.uses?.startsWith('actions/checkout@'),
    );
    expect(checkouts).toHaveLength(1);
    expect(checkouts[0].with).toEqual({ 'fetch-depth': 0, 'persist-credentials': false });
  });
});
