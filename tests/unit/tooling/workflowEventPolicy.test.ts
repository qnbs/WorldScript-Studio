// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkAllWorkflowEvents,
  checkWorkflowSource,
  expressionFindings,
  normalizeExpression,
  resolveProjectRoot,
  TRUST_WORKFLOW,
} from '../../../scripts/workflow-event-policy.mjs';

// QNBS-v3: `\$` keeps the literal GitHub expression opener out of JS template interpolation.
const expr = (expression: string) => `\${{ ${expression} }}`;

const dispatchWorkflow = ({ inputs, run }: { inputs: string; run: string }) => `
on:
  workflow_dispatch:
    inputs:
${inputs}
permissions: read-all
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - name: Use input
        run: |
          ${run}
`;

const pullRequestWorkflow = (run: string) => `
on: pull_request
permissions: read-all
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - run: ${JSON.stringify(run)}
`;

const messages = (fileName: string, source: string) =>
  checkWorkflowSource(fileName, source).map((failure) => failure.message);

describe('pull_request_target scope', () => {
  it.each([
    ['map', 'on:\n  pull_request_target:\n    types: [opened]\njobs: {}\n'],
    ['list', 'on: [push, pull_request_target]\njobs: {}\n'],
    ['scalar', 'on: pull_request_target\njobs: {}\n'],
  ])('rejects the %s form outside the trust workflow', (_form, source) => {
    expect(messages('labeler.yml', source)).toEqual([
      expect.stringContaining(
        '`pull_request_target` is reserved for reviewer-governance-trust.yml',
      ),
    ]);
  });

  it('allows it in the trust workflow and leaves pull_request alone', () => {
    expect(
      messages(TRUST_WORKFLOW, 'on:\n  pull_request_target:\n    types: [opened]\njobs: {}\n'),
    ).toEqual([]);
    expect(messages('ci.yml', 'on: [push, pull_request]\njobs: {}\n')).toEqual([]);
  });
});

describe('expressions in scripts', () => {
  it.each([
    ['an untyped input', "      mode:\n        default: 'a'", expr('inputs.mode')],
    ['a string input', '      mode:\n        type: string', expr('inputs.mode')],
    [
      'a string input via github.event.inputs',
      '      mode:\n        type: string',
      expr("github.event.inputs.mode || 'a'"),
    ],
    ['a bracketed string input', '      mode:\n        type: string', expr("inputs['mode']")],
    [
      'a dynamically indexed input',
      '      mode:\n        type: choice\n        options: [a]',
      expr('inputs[matrix.key]'),
    ],
    [
      'an undeclared input',
      '      mode:\n        type: choice\n        options: [a]',
      expr('inputs.other'),
    ],
    [
      'a choice whose option is free text',
      "      mode:\n        type: choice\n        options: ['$(id)', b]",
      expr('inputs.mode'),
    ],
    ['an input named in another case', '      mode:\n        type: string', expr('INPUTS.Mode')],
    [
      'the whole inputs object',
      '      mode:\n        type: choice\n        options: [a]',
      expr('toJSON(inputs)'),
    ],
  ])('rejects %s in run code', (_case, inputs, run) => {
    expect(messages('dispatch.yml', dispatchWorkflow({ inputs, run: `echo "${run}"` }))).toEqual([
      expect.stringMatching(
        /job `work`, Use input: .* is expanded into run code; pass it through `env:`/,
      ),
    ]);
  });

  it.each([
    ['choice', '      mode:\n        type: choice\n        options: [a, b]'],
    ['boolean', '      mode:\n        type: boolean'],
    ['number', '      mode:\n        type: number'],
    ['environment', '      mode:\n        type: environment'],
  ])('accepts a %s input, whose values GitHub constrains', (_type, inputs) => {
    expect(
      messages('dispatch.yml', dispatchWorkflow({ inputs, run: `echo "${expr('inputs.mode')}"` })),
    ).toEqual([]);
  });

  it('accepts a string input passed through env and expanded by the shell', () => {
    const source = `
on:
  workflow_dispatch:
    inputs:
      mode:
        type: string
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - env:
          MODE: ${expr('inputs.mode')}
        run: echo "$MODE"
`;
    expect(messages('dispatch.yml', source)).toEqual([]);
  });

  it('treats a name declared as choice and as string as the less constrained string', () => {
    const source = `
on:
  workflow_dispatch:
    inputs:
      mode:
        type: choice
        options: [a]
  workflow_call:
    inputs:
      mode:
        type: string
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - run: echo "${expr('inputs.mode')}"
`;
    expect(messages('reusable.yml', source)).toEqual([
      expect.stringContaining('input `mode` (string)'),
    ]);
  });

  it.each([
    'github.head_ref',
    'github.event.pull_request.title',
    'github.event.pull_request.head.ref',
    'github.event.pull_request.head.repo.name',
    'github.event.comment.body',
    'github.event.commits[0].message',
    'github.event.workflow_run.head_branch',
    "github['head_ref']",
    "github.event['pull_request']['title']",
    'GITHUB.EVENT.PULL_REQUEST.TITLE',
    'github.event.pull_request.labels.*.name',
    'github.ref_name',
    'github.base_ref',
    'github.event.pull_request.head.repo.description',
    'github.event.pull_request.head.repo.default_branch',
    'github.event.pull_request.head.repo.homepage',
    'github.event.check_suite.head_branch',
    'github.event.ref',
    "join(github.event.*.body, '')",
    "join(github.*.pull_request.title, '')",
    "format('}}', github.event.pull_request.title)",
  ])('rejects untrusted event data %s in run code', (context) => {
    expect(messages('pr.yml', pullRequestWorkflow(`echo "${expr(context)}"`))).toEqual([
      expect.stringContaining('untrusted event data is expanded into run code'),
    ]);
  });

  it.each([
    'github.event.pull_request.base.sha',
    'github.event.pull_request.number',
    'github.event.before',
    'secrets.GITHUB_TOKEN',
    "github.repository == 'qnbs/github'",
    'github.event.pull_request.labels[0].id',
    'github.event.pull_request.head.repo.full_name',
    'github.event.pull_request.user.login',
    'github.event.pull_request.head.repo.fork',
    'github.event.workflow_run.id',
  ])('accepts the non-textual context %s', (context) => {
    expect(messages('pr.yml', pullRequestWorkflow(`echo "${expr(context)}"`))).toEqual([]);
  });

  it.each(['needs.build.result', 'steps.github.outputs.ref'])(
    'leaves %s alone: step and job outputs are outside this check (docs/CI.md)',
    (context) => {
      // steps.github is a step id, not the github context; what a step writes to its outputs is not inspected.
      expect(messages('pr.yml', pullRequestWorkflow(`echo "${expr(context)}"`))).toEqual([]);
    },
  );

  it('reads a long run of quotes in linear time (CodeQL js/redos)', () => {
    // The ambiguous pattern took 0.45 s at 24 quote pairs and doubled with every pair; 4000 would never end.
    const started = performance.now();
    const run = `echo "\${{ ${"''".repeat(4000)} x"`;
    expect(messages('pr.yml', pullRequestWorkflow(run))).toEqual([
      expect.stringContaining('an expression the checker cannot parse'),
    ]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(normalizeExpression("'a''b' == x")).toBe("'' == x");
  });

  it('fails closed on an expression opener it cannot match to a close', () => {
    const run = `echo "${expr('github.sha')} \${{ github.event.pull_request.title"`;
    expect(messages('pr.yml', pullRequestWorkflow(run))).toEqual([
      'job `work`, step 1: an expression the checker cannot parse is expanded into run code; pass it through `env:` and quote the shell variable',
    ]);
  });

  it('checks actions/github-script code, not only run steps', () => {
    const source = `
on: pull_request
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/github-script@0123456789abcdef0123456789abcdef01234567
        with:
          script: core.info("${expr('github.event.pull_request.body')}")
`;
    expect(messages('pr.yml', source)).toEqual([
      'job `work`, step 1: untrusted event data is expanded into github-script code; pass it through `env:` and read it from `process.env`',
    ]);
  });

  // GitHub runs these spellings as actions/github-script with its `script` input, so the checker must read them too.
  it.each([
    ['Actions/GitHub-Script', 'script'],
    ['ACTIONS/GITHUB-SCRIPT', 'script'],
    ['actions/github-script', 'Script'],
    ['actions/github-script', 'SCRIPT'],
  ])('checks the script of `uses: %s` with the input spelled %s', (action, input) => {
    const source = `
on: pull_request
jobs:
  work:
    runs-on: ubuntu-latest
    steps:
      - uses: ${action}@0123456789abcdef0123456789abcdef01234567
        with:
          ${input}: core.info("${expr('github.event.pull_request.body')}")
`;
    expect(messages('pr.yml', source)).toEqual([
      'job `work`, step 1: untrusted event data is expanded into github-script code; pass it through `env:` and read it from `process.env`',
    ]);
  });

  it.each([
    ['toJSON(github.event.pull_request)', 'untrusted event data'],
    ['github.event.pull_request.head', 'untrusted event data'],
    ['toJSON(github.event)', 'the whole event payload'],
    ['toJSON(github)', 'the whole github context'],
    ['github[matrix.key]', 'a dynamically indexed github context'],
  ])('rejects %s, which serializes contributor text', (expression, finding) => {
    expect(expressionFindings(expression)).toEqual([finding]);
  });

  it('reads literal indexes as dot paths and string literals as data', () => {
    expect(normalizeExpression("GitHub['Event'][\"Pull_Request\"].Title == 'Head_Ref'")).toBe(
      "github.event.pull_request.title == ''",
    );
  });

  it('reports a YAML parse error instead of passing the file', () => {
    expect(messages('broken.yml', 'on: [push\njobs: {}\n')).toEqual([
      expect.stringContaining('YAML parse error'),
    ]);
  });
});

describe('checkAllWorkflowEvents', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it('fails closed when the workflow directory is missing or empty', () => {
    const root = mkdtempSync(join(tmpdir(), 'wep-'));
    roots.push(root);
    expect(checkAllWorkflowEvents(root)).toEqual([
      { file: '.github/workflows', message: 'workflow directory not found' },
    ]);
    mkdirSync(join(root, '.github', 'workflows'), { recursive: true });
    expect(checkAllWorkflowEvents(root)).toEqual([
      { file: '.github/workflows', message: 'no workflow files found' },
    ]);
  });

  it('reads every .yml and .yaml file in the directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'wep-'));
    roots.push(root);
    const directory = join(root, '.github', 'workflows');
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'a.yaml'), 'on: pull_request_target\njobs: {}\n');
    writeFileSync(join(directory, 'b.yml'), 'on: push\njobs: {}\n');
    writeFileSync(join(directory, 'notes.md'), 'on: pull_request_target\n');
    expect(checkAllWorkflowEvents(root).map((failure) => failure.file)).toEqual(['a.yaml']);
  });

  it('checks WORKFLOW_EVENT_POLICY_ROOT when the trusted base copy runs against a PR workspace', () => {
    expect(resolveProjectRoot({ WORKFLOW_EVENT_POLICY_ROOT: '/pr/workspace' })).toBe(
      '/pr/workspace',
    );
    expect(resolveProjectRoot({ WORKFLOW_EVENT_POLICY_ROOT: '' })).toBe(resolveProjectRoot({}));
    expect(resolveProjectRoot({})).toBe(
      resolve(fileURLToPath(new URL('../../../', import.meta.url))),
    );
  });

  it('passes on this repository', () => {
    expect(checkAllWorkflowEvents()).toEqual([]);
  });
});
