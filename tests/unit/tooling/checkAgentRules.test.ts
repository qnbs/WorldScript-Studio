import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkAgentRules,
  fileInventory,
  globToRegExp,
  headingSlugs,
  isInstructionFile,
  parseFrontmatter,
} from '../../../scripts/check-agent-rules.mjs';

const TRACKED = [
  'services/logger.ts',
  'services/ai/index.ts',
  'components/ui/Spinner.tsx',
  'locales/en/settings.json',
  'docs/CI.md',
  '.cursor/index.mdc',
];
const SCRIPTS = new Set(['i18n:check']);

const RULE = '.cursor/rules/300-ui-components.mdc';
const rule = (frontmatter: string, body = '') =>
  `---\n${frontmatter}\n---\n\n# Rule\n\n${body}\n\n<example>\nok\n</example>\n\n<example type="invalid">\nbad\n</example>\n`;
const VALID_FM = 'description: Keep UI accessible\nglobs: components/**/*.tsx\nalwaysApply: false';

function check(files: Record<string, string>) {
  return checkAgentRules({
    files: new Map(Object.entries(files)),
    tracked: TRACKED,
    scripts: SCRIPTS,
  });
}

describe('the repository instruction files', () => {
  it('are all consistent', () => {
    const tracked = fileInventory((args) => execFileSync('git', args, { encoding: 'utf8' }));
    const files = new Map(
      tracked.filter(isInstructionFile).map((path) => [path, readFileSync(path, 'utf8')]),
    );
    const scripts = new Set(Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).scripts));
    const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);
    const result = checkAgentRules({ files, tracked, scripts, read });

    expect(result.errors).toEqual([]);
    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        'AGENTS.md',
        'CLAUDE.md',
        '.cursor/rules/000-cursor-rules.mdc',
        'tests/CLAUDE.md',
      ]),
    );
  });
});

describe('isInstructionFile', () => {
  it.each([
    ['AGENTS.md', true],
    ['services/voice/CLAUDE.md', true],
    ['.cursor/rules/150-i18n-and-content.mdc', true],
    ['.cursor/rules/drafts/old.mdc', false],
    ['.cursor/plans/plan.md', false],
    ['docs/CLAUDE-NOTES.md', false],
    ['packages/ai-core/AGENTS.md', true],
    ['.github/instructions/tests.instructions.md', true],
    ['.github/instructions/README.md', false],
    ['.agents/skills/x/SKILL.md', false],
  ])('%s → %s', (path, expected) => {
    expect(isInstructionFile(path)).toBe(expected);
  });
});

describe('globToRegExp', () => {
  it('lets ** span zero or more directories and keeps * inside one segment', () => {
    const glob = globToRegExp('services/**/*.ts');
    expect(glob.test('services/logger.ts')).toBe(true);
    expect(glob.test('services/ai/deep/x.ts')).toBe(true);
    expect(glob.test('services/logger.tsx')).toBe(false);
    expect(globToRegExp('components/*.tsx').test('components/ui/Spinner.tsx')).toBe(false);
    expect(globToRegExp('config/**/*').test('config/a/b.json')).toBe(true);
  });

  it('escapes regular-expression characters in literal parts', () => {
    expect(globToRegExp('index.css').test('indexXcss')).toBe(false);
  });
});

describe('parseFrontmatter', () => {
  it('reads flat key/value lines and reports anything else', () => {
    const parsed = parseFrontmatter('---\ndescription: x\nnot a field\ndescription: y\n---\nbody');
    expect(parsed?.fields.get('description')).toBe('x');
    expect(parsed?.invalid).toEqual(['not a field']);
    expect(parsed?.duplicates).toEqual(['description']);
    expect(parsed?.body).toBe('body');
  });

  it('returns null without an opening and closing ---', () => {
    expect(parseFrontmatter('# no frontmatter')).toBeNull();
    expect(parseFrontmatter('---\ndescription: x')).toBeNull();
  });
});

describe('rule frontmatter and shape', () => {
  it('accepts a well-formed rule', () => {
    expect(check({ [RULE]: rule(VALID_FM) }).errors).toEqual([]);
  });

  it.each([
    [
      'a glob that matches nothing',
      VALID_FM.replace('components/**/*.tsx', 'app/**/*.tsx'),
      'glob matches no tracked file: app/**/*.tsx',
    ],
    [
      'a glob list with spaces',
      VALID_FM.replace('components/**/*.tsx', 'components/**/*.tsx, docs/*.md'),
      'without spaces or quotes',
    ],
    [
      'alwaysApply true',
      VALID_FM.replace('alwaysApply: false', 'alwaysApply: true'),
      'alwaysApply must be false',
    ],
    [
      'no description',
      VALID_FM.replace('description: Keep UI accessible', ''),
      'needs a description',
    ],
    [
      'a long description',
      VALID_FM.replace('Keep UI accessible', 'x'.repeat(121)),
      '121 characters (max 120)',
    ],
    ['an unknown key', `${VALID_FM}\nalways: true`, 'unknown frontmatter key "always"'],
  ])('rejects %s', (_name, frontmatter, message) => {
    const { ok, errors } = check({ [RULE]: rule(frontmatter) });
    expect(ok).toBe(false);
    expect(errors.join('\n')).toContain(message);
  });

  it('rejects a rule without frontmatter', () => {
    expect(check({ [RULE]: '# Rule' }).errors.join('\n')).toContain('missing --- frontmatter');
  });

  it('requires both examples, the naming scheme and the line limit', () => {
    const noExamples = `---\n${VALID_FM}\n---\n# Rule\n`;
    expect(check({ [RULE]: noExamples }).errors).toEqual([
      `${RULE}: needs an <example> block`,
      `${RULE}: needs an <example type="invalid"> block`,
    ]);
    expect(check({ '.cursor/rules/ui.mdc': rule(VALID_FM) }).errors.join('\n')).toContain(
      'three-digit prefix',
    );
    const long = rule(VALID_FM, 'line\n'.repeat(200));
    expect(check({ [RULE]: long }).errors.join('\n')).toMatch(/\d+ lines \(max 200\)/);
  });

  it('checks the frontmatter of .cursor/index.mdc but not the rule shape', () => {
    const index = '---\ndescription: Index\nalwaysApply: false\n---\n# Index\n';
    expect(check({ '.cursor/index.mdc': index }).errors).toEqual([]);
  });
});

describe('references and language in every instruction file', () => {
  it('resolves root, alias, anchored, bare-name, glob, placeholder and directory paths', () => {
    const text = [
      'See `services/logger.ts`, `@services/logger.ts`, `services/ai/index.ts#entry`, `Spinner.tsx`,',
      '`locales/*/settings.json`, `locales/<lang>/settings.json` and `services/ai/`.',
    ].join('\n');
    expect(check({ 'AGENTS.md': text }).errors).toEqual([]);
  });

  it('resolves a path relative to the file that names it', () => {
    expect(check({ 'services/CLAUDE.md': 'Uses `ai/index.ts`.' }).errors).toEqual([]);
  });

  it.each([
    ['a missing file', 'Read `services/ghost.ts`.', 'path does not exist: services/ghost.ts'],
    [
      'a missing bare name',
      'Split into `ManuscriptInspector.tsx`.',
      'path does not exist: ManuscriptInspector.tsx',
    ],
    [
      'a missing directory',
      'Canvas in `components/plotBoard/`.',
      'path does not exist: components/plotBoard/',
    ],
    [
      'a glob that matches nothing',
      'Keys in `locales/*/ghost.json`.',
      'path does not exist: locales/*/ghost.json',
    ],
    ['a broken link', 'See [CI](docs/GHOST.md).', 'link target does not exist: docs/GHOST.md'],
    [
      'an unknown script',
      'Run `pnpm run rules:ghost`.',
      'package.json has no script "rules:ghost"',
    ],
    ['German words', 'Keys nur in Englisch.', 'not English'],
    ['German letters', 'Schlüssel', 'not English'],
  ])('reports %s with its line number', (_name, text, message) => {
    const { ok, errors } = check({ 'CLAUDE.md': `# Guide\n\n${text}` });
    expect(ok).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('CLAUDE.md:3');
    expect(errors[0]).toContain(message);
  });

  it('resolves links relative to the file and ignores external links and anchors', () => {
    const text = '[CI](../../docs/CI.md#tiers), [site](https://example.com), [here](#rule)';
    expect(check({ '.cursor/rules/300-ui-components.mdc': rule(VALID_FM, text) }).errors).toEqual(
      [],
    );
  });

  it('ignores fenced code blocks', () => {
    const text = '```yaml\nglobs: `services/ghost.ts` und Schlüssel\n```';
    expect(check({ 'CLAUDE.md': text }).errors).toEqual([]);
  });

  it('accepts a known script', () => {
    expect(check({ 'CLAUDE.md': 'Run `pnpm run i18n:check`.' }).errors).toEqual([]);
  });
});

describe('hardening', () => {
  it('reports duplicate frontmatter keys instead of keeping the last one silently', () => {
    const errors = check({ [RULE]: rule(`${VALID_FM}\ndescription: second`) }).errors;
    expect(errors).toContain(`${RULE}: duplicate frontmatter key "description"`);
  });

  it("resolves a bare file name from the naming file's directory, the repo root, or its own subtree", () => {
    const withRoot = [...TRACKED, 'README.md'];
    const run = (files: Record<string, string>) =>
      checkAgentRules({
        files: new Map(Object.entries(files)),
        tracked: withRoot,
        scripts: SCRIPTS,
      }).errors;
    expect(run({ 'AGENTS.md': 'See `Spinner.tsx` and `README.md`.' })).toEqual([]);
    expect(run({ 'components/CLAUDE.md': 'See `Spinner.tsx`.' })).toEqual([]);
    expect(run({ 'services/CLAUDE.md': 'See `README.md`.' })).toEqual([]);
    expect(run({ 'services/CLAUDE.md': 'See `Spinner.tsx`.' })).toEqual([
      'services/CLAUDE.md:1: path does not exist: Spinner.tsx',
    ]);
  });

  it('resolves leading-slash links from the repository root', () => {
    expect(check({ 'services/CLAUDE.md': 'See [CI](/docs/CI.md).' }).errors).toEqual([]);
    expect(check({ 'services/CLAUDE.md': 'See [Ghost](/docs/GHOST.md).' }).errors).toEqual([
      'services/CLAUDE.md:1: link target does not exist: /docs/GHOST.md',
    ]);
  });

  it('tracks opening fence character and length (CommonMark backtick and tilde fences)', () => {
    const text = [
      '````markdown',
      '```yaml',
      'globs: `services/ghost.ts` und Schlüssel',
      '```',
      'still inside four-backtick fence: `services/ghost.ts`',
      '````',
      '~~~yaml',
      'globs: `services/ghost.ts` und Schlüssel',
      '~~~',
    ].join('\n');
    expect(check({ 'CLAUDE.md': text }).errors).toEqual([]);
  });

  it('resolves a slash path relative to the file first, then from the root', () => {
    expect(
      check({ 'services/CLAUDE.md': '`ai/index.ts` and `services/logger.ts`' }).errors,
    ).toEqual([]);
    expect(check({ 'services/CLAUDE.md': '`ui/Spinner.tsx`' }).errors).toEqual([
      'services/CLAUDE.md:1: path does not exist: ui/Spinner.tsx',
    ]);
  });

  it('accepts CRLF line endings in frontmatter and keeps the fields clean', () => {
    const crlf = (text: string) => text.replaceAll('\n', '\r\n');
    expect(check({ [RULE]: crlf(rule(VALID_FM)) }).errors).toEqual([]);
    const parsed = parseFrontmatter(crlf('---\ndescription: x\nglobs: a.ts\n---\nbody\nmore'));
    expect(parsed?.fields.get('description')).toBe('x');
    expect(parsed?.fields.get('globs')).toBe('a.ts');
    expect(parsed?.body).toBe('body\nmore');
  });

  it('checks a file path that carries a dotted symbol fragment', () => {
    expect(check({ 'AGENTS.md': 'Use `services/logger.ts#log.warn`.' }).errors).toEqual([]);
    expect(check({ 'AGENTS.md': 'Use `services/ghost.ts#log.warn`.' }).errors).toEqual([
      'AGENTS.md:1: path does not exist: services/ghost.ts#log.warn',
    ]);
  });

  describe('anchors', () => {
    const read = (path: string) =>
      path === 'docs/CI.md' ? '# CI\n\n## Local tiers\n## Local tiers' : undefined;
    const run = (text: string) =>
      checkAgentRules({
        files: new Map([['CLAUDE.md', `# Guide\n${text}`]]),
        tracked: TRACKED,
        scripts: SCRIPTS,
        read,
      }).errors;

    it('accepts links and inline paths to existing headings, including repeated ones', () => {
      expect(
        run(
          '[t](docs/CI.md#local-tiers) [t](docs/CI.md#local-tiers-1) `docs/CI.md#ci` [g](#guide)',
        ),
      ).toEqual([]);
    });

    it.each([
      [
        'a link to a missing heading',
        '[t](docs/CI.md#gone)',
        'anchor #gone is not a heading in docs/CI.md',
      ],
      [
        'an inline path to a missing heading',
        '`docs/CI.md#gone`',
        'anchor #gone is not a heading in docs/CI.md',
      ],
      [
        'a same-file anchor to a missing heading',
        '[t](#gone)',
        'anchor #gone is not a heading in CLAUDE.md',
      ],
    ])('reports %s', (_name, text, message) => {
      expect(run(text)).toEqual([`CLAUDE.md:2: ${message}`]);
    });

    it('skips anchors of files it cannot read and of non-Markdown targets', () => {
      expect(run('[t](services/logger.ts#L1)')).toEqual([]);
    });
  });

  it('slugs headings the way GitHub does and ignores headings inside code fences', () => {
    const slugs = headingSlugs(
      '# Hello, World!\n## Hello, World!\n```\n# Not a heading\n```\n### `code` & Co.\n## _Setup_\n## foo_bar\n## API\n## API\n## API-1',
    );
    expect([...slugs]).toEqual([
      'hello-world',
      'hello-world-1',
      'code--co',
      'setup',
      'foo_bar',
      'api',
      'api-1',
      'api-1-1',
    ]);
  });

  it('lists tracked and untracked files but not files deleted from the working tree', () => {
    const git = (args: string[]) =>
      args.includes('--deleted') ? 'gone.md\0' : 'kept.md\0gone.md\0new-untracked.md\0';
    expect(fileInventory(git)).toEqual(['kept.md', 'new-untracked.md']);
  });
});
