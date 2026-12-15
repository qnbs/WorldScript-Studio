// Bulk translator (#1377) CLI guards, run as a child process with a temporary home directory.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

describe('bulk-translate CLI guards', () => {
  let home = '';
  afterEach(() => {
    if (home) rmSync(home, { recursive: true, force: true });
    home = '';
  });
  const cli = (args: string[]) => {
    home ||= mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    return spawnSync(process.execPath, ['scripts/bulk-translate-locales.mjs', ...args], {
      encoding: 'utf8',
      env: { PATH: process.env['PATH'] ?? '', HOME: home, USERPROFILE: home },
    });
  };

  it('refuses module names that are not English modules (no path traversal)', () => {
    const result = cli(['--lang=vi', '--files=../en/common', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('not English module name(s): ../en/common');
  });

  it('allows one translating run at a time and releases its lock on exit', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const lock = join(home, '.local', 'state', 'worldscript-studio', 'translator.lock');
    const unlocked = cli(['--lang=vi', '--files=tags']);
    expect(unlocked.status).toBe(2);
    expect(unlocked.stderr).toContain('AZURE_TRANSLATOR_KEY is not set');
    expect(existsSync(lock)).toBe(false);
    writeFileSync(lock, '12345\n');
    const locked = cli(['--lang=vi', '--files=tags']);
    expect(locked.status).toBe(2);
    expect(locked.stderr).toContain('another translation run holds');
    expect(readFileSync(lock, 'utf8')).toBe('12345\n');
  });

  it.each([['--monthly-limit'], ['--monthly-limit='], ['--dry-run=false']])(
    'refuses the malformed option %s',
    (arg) => {
      const result = cli(
        ['--lang=vi', '--files=tags', '--dry-run', arg].filter((a, i, all) => all.indexOf(a) === i),
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('invalid option');
    },
  );

  it.each([
    [['--lang=vi', '--files=tags', '--dry-run', 'toString'], 'invalid option toString'],
    [['--lang=vi', '--all', '--files=tags', '--dry-run'], 'Usage:'],
    [['--lang=vi', '--files=tags', '--dry-run', '--delay=3000000000'], '--delay must be at most'],
  ])('refuses the invocation %j', (args, message) => {
    const result = cli(args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(message);
  });

  it('validates every target language before translating any of them', () => {
    const result = cli(['--lang=vi,en', '--files=tags', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('en is hand-translated');
    expect(result.stdout).not.toContain('🌐 vi');
  });

  it('refuses a ledger row whose usage is not a count', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const ledger = join(home, '.local', 'state', 'worldscript-studio', 'translator-usage.json');
    mkdirSync(join(ledger, '..'), { recursive: true });
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const rows = {
      [now.toISOString().slice(0, 7)]: { azure: null },
      [next.toISOString().slice(0, 7)]: { azure: null },
    };
    writeFileSync(ledger, JSON.stringify(rows));
    const result = cli(['--lang=vi', '--files=tags', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('malformed usage ledger');
  });

  it('refuses a damaged usage ledger instead of resetting it', () => {
    home = mkdtempSync(join(tmpdir(), 'bulk-translate-home-'));
    const ledger = join(home, '.local', 'state', 'worldscript-studio', 'translator-usage.json');
    mkdirSync(join(ledger, '..'), { recursive: true });
    writeFileSync(ledger, '{"2026-12":');
    const result = cli(['--lang=vi', '--files=tags', '--dry-run']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unreadable usage ledger');
    expect(readFileSync(ledger, 'utf8')).toBe('{"2026-12":');
  });
});
