// @vitest-environment node
/**
 * QNBS-v3: staged (inactive) locale folders — modules committed before a locale is activated.
 * Pins that a folder without common.json is never discovered as a locale and that its modules are
 * validated per module against English (keys, value types, placeholders), failing closed.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCALE_CODES } from '../../../i18n/locales';
import { getActualLocaleCount } from '../../../scripts/check-doc-metrics.mjs';
import { getLocales } from '../../../scripts/i18n-locales.mjs';
import {
  getStagedLocales,
  validateStagedLocale,
  validateStagedLocales,
  validateStagedModule,
} from '../../../scripts/i18n-staged-locales.mjs';

const EN_PORTAL = { 'portal.greeting': 'Hello {{name}}', 'portal.title': 'Portal' };
const EN_COMMON = { 'common.save': 'Save' };

let dirs: string[] = [];

/** Builds `<root>/locales/{en,xx}` and returns the locales directory. */
function fixture(staged: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'ws-staged-'));
  dirs.push(root);
  const dir = join(root, 'locales');
  mkdirSync(join(dir, 'en'), { recursive: true });
  writeFileSync(join(dir, 'en', 'common.json'), JSON.stringify(EN_COMMON));
  writeFileSync(join(dir, 'en', 'portal.json'), JSON.stringify(EN_PORTAL));
  mkdirSync(join(dir, 'xx'));
  for (const [name, content] of Object.entries(staged)) {
    writeFileSync(join(dir, 'xx', name), content);
  }
  writeFileSync(join(dir, 'translation-glossary.json'), '{}');
  return dir;
}

/** The unchanged getLocales() of the shared bridge, evaluated against a fixture repository root. */
async function activeLocalesIn(localesDir: string): Promise<string[]> {
  vi.stubEnv('WORLDSCRIPT_REPOSITORY_ROOT', join(localesDir, '..'));
  vi.resetModules();
  const bridge = await import('../../../scripts/i18n-locales.mjs');
  return bridge.getLocales();
}

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

describe('staged locale discovery', () => {
  it('treats a folder without common.json as staged, never as a locale', async () => {
    const dir = fixture({ 'portal.json': JSON.stringify({ ...EN_PORTAL }) });
    expect(await activeLocalesIn(dir)).toEqual(['en']);
    expect(getStagedLocales(dir)).toEqual(['xx']);
  });

  it('a folder becomes a locale only once common.json exists', async () => {
    const dir = fixture({ 'common.json': JSON.stringify(EN_COMMON) });
    expect(await activeLocalesIn(dir)).toEqual(['en', 'xx']);
    expect(getStagedLocales(dir)).toEqual([]);
  });

  it('the repository has no unexpected staged folders and the doc locale count is the registry', () => {
    expect(validateStagedLocales().flatMap((s) => s.errors)).toEqual([]);
    expect(getLocales().sort()).toEqual([...LOCALE_CODES].sort());
    expect(getActualLocaleCount()).toBe(LOCALE_CODES.length);
  });
});

describe('staged module validation', () => {
  it('accepts a complete translated module', () => {
    const dir = fixture({
      'portal.json': JSON.stringify({
        'portal.greeting': 'Xin chào {{name}}',
        'portal.title': 'Cổng',
      }),
    });
    expect(validateStagedLocale('xx', dir)).toEqual({
      code: 'xx',
      modules: ['portal'],
      total: 2,
      errors: [],
    });
  });

  it.each([
    ['missing key', { 'portal.greeting': 'Xin chào {{name}}' }, 'missing key "portal.title"'],
    ['extra key', { ...EN_PORTAL, 'portal.extra': 'x' }, 'extra key "portal.extra"'],
    [
      'renamed placeholder',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{ten}}' },
      'placeholders [ten]',
    ],
    ['dropped placeholder', { ...EN_PORTAL, 'portal.greeting': 'Xin chào' }, 'placeholders []'],
    [
      'duplicated placeholder',
      { ...EN_PORTAL, 'portal.greeting': '{{name}} {{name}}' },
      'placeholders',
    ],
    ['single brace', { ...EN_PORTAL, 'portal.greeting': 'Chào {name} {{name}}' }, 'single-brace'],
    [
      'malformed placeholder',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{name}} {{123}}' },
      'malformed placeholder(s) {{123}}',
    ],
    [
      'spaced placeholder',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{name}} {{ name }}' },
      'malformed placeholder(s) {{ name }}',
    ],
    [
      'tripled-brace placeholder',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{{name}}}' },
      'malformed placeholder(s) {{{name}}}',
    ],
    [
      'quadrupled-brace placeholder',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{{{name}}}}' },
      'malformed placeholder(s) {{{{name}}}}',
    ],
    [
      'extra closing brace',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{name}}}' },
      'malformed placeholder(s) {{name}}}',
    ],
    [
      'stray brace run',
      { ...EN_PORTAL, 'portal.greeting': 'Chào {{name}} extra}}}' },
      'malformed placeholder(s) }}}',
    ],
    ['empty value', { ...EN_PORTAL, 'portal.title': '  ' }, 'non-empty string'],
    ['non-string value', { ...EN_PORTAL, 'portal.title': 3 }, 'non-empty string'],
  ])('rejects a %s', (_label, staged, message) => {
    const errors = validateStagedModule('xx', 'portal', EN_PORTAL, staged);
    expect(errors).toEqual([expect.stringContaining(message)]);
  });

  it('rejects a non-object top level', () => {
    expect(validateStagedModule('xx', 'portal', EN_PORTAL, ['a'])).toEqual([
      expect.stringContaining('JSON object'),
    ]);
  });

  it('fails closed on invalid JSON and unknown files', () => {
    const dir = fixture({
      'portal.json': '{ not json',
      'bundle.json': '{}',
      'notes.txt': 'x',
    });
    const result = validateStagedLocale('xx', dir);
    expect(result.modules).toEqual([]);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('portal.json: invalid JSON'),
        expect.stringContaining('bundle.json: not an English module file'),
        expect.stringContaining('notes.txt: not an English module file'),
      ]),
    );
    expect(result.errors).toHaveLength(3);
  });
});

/** Runs a copy of the checker inside the fixture tree, so it checks exactly that tree's locales/. */
function runIsolatedChecker(staged: Record<string, string>) {
  const root = join(fixture(staged), '..');
  mkdirSync(join(root, 'scripts'));
  for (const name of ['check-i18n-keys.mjs', 'i18n-locales.mjs', 'i18n-staged-locales.mjs']) {
    copyFileSync(join('scripts', name), join(root, 'scripts', name));
  }
  return spawnSync(process.execPath, [join(root, 'scripts', 'check-i18n-keys.mjs')], {
    encoding: 'utf8',
    env: { PATH: process.env['PATH'] ?? '' },
  });
}

describe('check-i18n-keys staged check', () => {
  it('fails on an invalid staged module in the tree it checks', () => {
    const result = runIsolatedChecker({ 'portal.json': '{}' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Staged locale problems');
    expect(result.stderr).toContain('xx');
  });

  it('passes a valid staged module and reports it as inactive', () => {
    const result = runIsolatedChecker({ 'portal.json': JSON.stringify(EN_PORTAL) });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('staged (inactive): xx');
  });

  it('validates the staged folders of the tree it checks, not of WORLDSCRIPT_REPOSITORY_ROOT', () => {
    const dir = fixture({ 'portal.json': JSON.stringify({ 'portal.greeting': 'Xin chào' }) });
    const result = spawnSync(process.execPath, ['scripts/check-i18n-keys.mjs'], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', WORLDSCRIPT_REPOSITORY_ROOT: join(dir, '..') },
    });
    expect(result.stdout).not.toContain('staged (inactive): xx');
    expect(result.status).toBe(0);
  });
});
