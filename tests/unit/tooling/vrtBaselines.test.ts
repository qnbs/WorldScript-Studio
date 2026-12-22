// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyChanges,
  changedSinceBase,
  collectChanges,
  reportText,
  SNAPSHOTS,
  visualBaselineNotice,
} from '../../../scripts/vrt-baselines.mjs';

describe('visual test baselines', () => {
  let root = '';
  const put = (path: string, content: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'vrt-test-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('names the changed images and the command, and copies them on request', () => {
    put('results/visual-regression-home/home-actual.png', 'new');
    put('results/visual-regression-home/home-diff.png', 'diff');
    put('results/visual-regression-home-retry1/home-actual.png', 'new');
    put('results/other-test/export-actual.png', 'other');
    put('snapshots/home-chromium.png', 'old');
    const changes = collectChanges(join(root, 'results'));
    expect(changes.map((c) => [c.name, c.stable])).toEqual([['home', true]]);
    expect(reportText(changes, '42')).toContain('pnpm run vrt:review 42 --apply');
    applyChanges(changes, join(root, 'snapshots'));
    expect(readFileSync(join(root, 'snapshots/home-chromium.png'), 'utf8')).toBe('new');
  });

  it('refuses an image that differs between attempts and leaves every baseline alone', () => {
    put('results/visual-regression-a/home-actual.png', 'new');
    put('results/visual-regression-b/settings-actual.png', 'spinner');
    put('results/visual-regression-b-retry1/settings-actual.png', 'page');
    put('results/visual-regression-b-retry2/settings-actual.png', 'page');
    put('snapshots/home-chromium.png', 'old');
    const changes = collectChanges(join(root, 'results'));
    expect(reportText(changes, '42')).toContain('settings (differs between attempts)');
    expect(() => applyChanges(changes, join(root, 'snapshots'))).toThrow(/settings/);
    expect(readFileSync(join(root, 'snapshots/home-chromium.png'), 'utf8')).toBe('old');
  });

  it('does not blame the baselines when no image changed', () => {
    const text = reportText(collectChanges(join(root, 'missing')), '42');
    expect(text).toContain('another reason');
    expect(text).not.toContain('--apply');
  });

  it.each([
    ['components/Sidebar.tsx', 'MAY_CHANGE'],
    ['constants/icons.tsx', 'MAY_CHANGE'],
    ['index.css', 'MAY_CHANGE'],
    ['locales/en/common.json', 'MAY_CHANGE'],
    ['locales/de/common.json', 'NONE'],
    ['services/dbService.ts', 'NONE'],
    ['components/CLAUDE.md', 'NONE'],
  ])('reminds before the push when the look can change: %s', (file, status) => {
    expect(visualBaselineNotice([file]).status).toBe(status);
  });

  it('says when images are replaced or the base is unknown', () => {
    const files = ['components/Sidebar.tsx', `${SNAPSHOTS}/home-chromium.png`];
    expect(visualBaselineNotice(files).status).toBe('UPDATED');
    expect(visualBaselineNotice(changedSinceBase('refs/heads/does-not-exist')).status).toBe(
      'UNKNOWN',
    );
  });
});
