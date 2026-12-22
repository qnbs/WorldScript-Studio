/**
 * Baselines of the visual tests (tests/e2e/visual-regression.spec.ts).
 *   report                 CI, after a failure: names the changed images and the command to take them over
 *   review <run> [--apply] local: downloads the images of a failed run; --apply copies them over the baselines
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { isMainModule } from './ci-prepush-range-resolver.mjs';

const RESULTS = 'test-results';
export const SNAPSHOTS = 'tests/e2e/visual-regression.spec.ts-snapshots';
const ACTUAL = /^([a-z0-9-]+)-actual\.png$/;

const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** Changed images below a results folder. `stable` is false when repeated attempts produced different images. */
export function collectChanges(root) {
  if (!existsSync(root)) return [];
  const changes = new Map();
  for (const attempt of readdirSync(root).sort()) {
    if (!attempt.startsWith('visual-regression-')) continue;
    for (const file of readdirSync(join(root, attempt))) {
      const name = ACTUAL.exec(file)?.[1];
      if (!name) continue;
      const actual = join(root, attempt, file);
      const diff = join(root, attempt, `${name}-diff.png`);
      const known = changes.get(name);
      changes.set(name, {
        name,
        actual,
        diff: existsSync(diff) ? diff : null,
        stable: known ? known.stable && digest(known.actual) === digest(actual) : true,
      });
    }
  }
  return [...changes.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function reportText(changes, runId) {
  if (changes.length === 0)
    return 'No changed image was found, so the visual tests failed for another reason. Read the test output.';
  return [
    `Changed images: ${changes.map((c) => (c.stable ? c.name : `${c.name} (differs between attempts)`)).join(', ')}.`,
    'Not intended? Then this is a visual defect: fix the code, not the baseline.',
    `Intended? Look at the images with: pnpm run vrt:review ${runId}`,
    `Then take them over with: pnpm run vrt:review ${runId} --apply`,
  ].join('\n');
}

/** Copies the images over the baselines. Refuses everything when one image is not reproducible. */
export function applyChanges(changes, target = SNAPSHOTS) {
  const unstable = changes.filter((c) => !c.stable).map((c) => c.name);
  if (unstable.length > 0)
    throw new Error(
      `${unstable.join(', ')}: attempts of the same run differ. Make the test wait for the finished view first.`,
    );
  return changes.map((c) => {
    const file = join(target, `${c.name}-chromium.png`);
    copyFileSync(c.actual, file);
    return file;
  });
}

function report() {
  const text = reportText(collectChanges(RESULTS), process.env['GITHUB_RUN_ID'] ?? '<run id>');
  console.log(`::error title=Visual tests::${text.replaceAll('%', '%25').replaceAll('\n', '%0A')}`);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `### Visual tests\n\n${text.replaceAll('\n', '\n\n')}\n`);
}

function review(runId, apply) {
  if (!/^\d+$/.test(runId ?? '')) throw new Error('usage: pnpm run vrt:review <run id> [--apply]');
  const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
  const built = run('gh', ['run', 'view', runId, '--json', 'headSha', '--jq', '.headSha']);
  const head = run('git', ['rev-parse', 'HEAD']);
  if (apply && built !== head)
    throw new Error(`run ${runId} tested ${built}, but this checkout is at ${head}`);
  const folder = mkdtempSync(join(tmpdir(), 'vrt-'));
  run('gh', ['run', 'download', runId, '--name', 'vrt-screenshots', '--dir', folder]);
  const changes = collectChanges(join(folder, RESULTS));
  if (changes.length === 0) throw new Error(`run ${runId} has no changed image`);
  for (const c of changes) console.log(`${c.name}: ${c.diff ?? c.actual}`);
  if (apply) console.log(`Updated:\n${applyChanges(changes).join('\n')}`);
  else console.log('Every marked spot must belong to your change. Then run it again with --apply.');
}

if (isMainModule(process.argv[1], import.meta.url)) {
  const [mode, ...rest] = process.argv.slice(2);
  try {
    if (mode === 'report') report();
    else if (mode === 'review')
      review(
        rest.find((arg) => arg !== '--apply'),
        rest.includes('--apply'),
      );
    else throw new Error('usage: vrt-baselines.mjs report | review <run id> [--apply]');
  } catch (error) {
    console.error(`vrt: ${error.message}`);
    process.exit(1);
  }
}
