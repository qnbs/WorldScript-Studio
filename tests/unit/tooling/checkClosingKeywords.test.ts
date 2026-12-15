import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkAttributionText,
  checkCommitText,
  FORBIDDEN_CLOSING_PATTERNS,
} from '../../../scripts/check-commit-attribution.mjs';

const ROOT = process.cwd();
const CHECKER = resolve(ROOT, 'scripts/check-commit-attribution.mjs');
const HOOK = resolve(ROOT, 'scripts/hooks/commit-msg.mjs');
const PR_TEXT = resolve(ROOT, 'scripts/check-pr-text-attribution.mjs');

const dirs: string[] = [];
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'worldscript-closing-kw-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('checkCommitText: GitHub issue-closing keywords', () => {
  // Every form GitHub's parser treats as "close this issue when merged to the default branch".
  it.each([
    'Closes #1370',
    'closes #1370',
    'Close #12',
    'Closed #12',
    'Fix #3',
    'Fixes #3',
    'fixed #3',
    'Resolve #9',
    'Resolves #9',
    'RESOLVED #9',
    'Fixes: #44',
    'Closes:#44',
    'Closes qnbs/WorldScript-Studio#77',
    'Fixes https://github.com/qnbs/WorldScript-Studio/issues/77',
    "We can now close #553's writer concurrency item.",
    'feat(i18n): activate Vietnamese\n\nCloses #1370\n',
  ])('rejects %j', (text) => {
    const result = checkCommitText(text);
    expect(result.ok).toBe(false);
    expect(result.matches).toEqual(['issue-closing-keyword']);
  });

  // References that GitHub links but never closes, and prose that only resembles a keyword.
  it.each([
    'Part of #1380.',
    'Refs #1380',
    'fix(i18n): catch up Japanese translations (#1380)',
    'Fixed in 35796c10, see #1390.',
    'This closes the gap reported in #1391.',
    'prefixes #4 with a hash',
    'the unresolved #5 thread',
    'disclosed #3 to the maintainer',
    'Fixes https://github.com/other-org/other-repo/issues/77',
    'Closes other-org/other-repo#77',
    '(issue #1380, PR #1392)',
    'fix(agent): close final blocking guidance gaps',
  ])('passes %j', (text) => {
    expect(checkCommitText(text)).toEqual({ ok: true, matches: [] });
  });

  it('reports attribution and a closing keyword together', () => {
    const result = checkCommitText('fix: x\n\nFixes #1\n\nCo-Authored-By: Claude <x@y>\n');
    expect(result.matches).toEqual(['co-authored-by-claude', 'issue-closing-keyword']);
  });

  it('leaves checkAttributionText limited to attribution', () => {
    expect(checkAttributionText('Closes #1370').ok).toBe(true);
    expect(FORBIDDEN_CLOSING_PATTERNS.map((p) => p.name)).toEqual(['issue-closing-keyword']);
  });
});

describe('entry points that enforce the closing-keyword rule', () => {
  it('the CLI rejects a closing keyword in --message and names the alternative', () => {
    const result = spawnSync('node', [CHECKER, '--message', 'fix: x\n\nCloses #1'], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/issue-closing-keyword/);
    expect(result.stderr).toMatch(/Part of #N/);
  });

  it('the commit-msg hook rejects a message with a closing keyword and accepts "Part of"', () => {
    const dir = tempDir();
    const bad = join(dir, 'bad.txt');
    const good = join(dir, 'good.txt');
    writeFileSync(bad, 'fix(i18n): catch up\n\nFixes #1380\n');
    writeFileSync(good, 'fix(i18n): catch up\n\nPart of #1380.\n');
    const rejected = spawnSync('node', [HOOK, bad], { encoding: 'utf8' });
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toMatch(/issue-closing-keyword/);
    expect(spawnSync('node', [HOOK, good], { encoding: 'utf8' }).status).toBe(0);
  });

  it('range mode (the CI commit check) fails on a commit with a closing keyword', () => {
    const dir = tempDir();
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: dir, env }).toString();
    git('init', '--quiet', '--initial-branch=main');
    git('commit', '--quiet', '--allow-empty', '-m', 'chore: base');
    const base = git('rev-parse', 'HEAD').trim();
    git('commit', '--quiet', '--allow-empty', '-m', 'feat: a\n\nPart of #7');
    const clean = git('rev-parse', 'HEAD').trim();
    git('commit', '--quiet', '--allow-empty', '-m', 'feat: b\n\nResolves #7');
    const head = git('rev-parse', 'HEAD').trim();
    const run = (from: string, to: string) =>
      spawnSync('node', [CHECKER, from, to], { cwd: dir, encoding: 'utf8' });
    expect(run(base, clean).status).toBe(0);
    const failed = run(base, head);
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain(
      `${head.slice(0, 12)}: forbidden pattern(s) issue-closing-keyword`,
    );
  });

  it('the PR text check rejects a closing keyword in the PR body and passes "Part of"', () => {
    const dir = tempDir();
    const event = (body: string) => {
      const path = join(dir, `event-${dirs.length}-${body.length}.json`);
      writeFileSync(path, JSON.stringify({ pull_request: { title: 'fix: x', body } }));
      return spawnSync('node', [PR_TEXT], {
        encoding: 'utf8',
        env: { ...process.env, GITHUB_EVENT_PATH: path },
      });
    };
    const rejected = event('Closes #1370.\n\nActivates Vietnamese.');
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toMatch(/PR body: forbidden pattern\(s\) issue-closing-keyword/);
    expect(event('Part of #1370.\n\nActivates Vietnamese.').status).toBe(0);
  });
});
