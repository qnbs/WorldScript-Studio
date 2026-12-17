import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkAgentRules,
  globToRegExp,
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
    const tracked = execFileSync(
      'git',
      ['ls-files', '--cached', '--others', '--exclude-standard'],
      {
        encoding: 'utf8',
      },
    )
      .split('\n')
      .filter(Boolean);
    const files = new Map(
      tracked.filter(isInstructionFile).map((path) => [path, readFileSync(path, 'utf8')]),
    );
    const scripts = new Set(Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).scripts));
    const result = checkAgentRules({ files, tracked, scripts });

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
    const parsed = parseFrontmatter('---\ndescription: x\nnot a field\n---\nbody');
    expect(parsed?.fields.get('description')).toBe('x');
    expect([...(parsed?.fields.keys() ?? [])]).toContain('invalid line: not a field');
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
    const text = '[CI](../../docs/CI.md#tiers), [site](https://example.com), [here](#top)';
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
