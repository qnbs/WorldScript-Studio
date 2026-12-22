/**
 * Baselines of the visual tests (tests/e2e/visual-regression.spec.ts).
 *   report                 CI, after a failure: names the changed images and the command to take them over
 *   review <run> [--apply] local: downloads the images of a failed run; --apply copies them over the baselines
 */
import { execFileSync, spawnSync } from 'node:child_process';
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
import { basename, dirname, join } from 'node:path';
import process from 'node:process';
import { isMainModule } from './ci-prepush-range-resolver.mjs';

const RESULTS = 'test-results';
export const SNAPSHOTS = 'tests/e2e/visual-regression.spec.ts-snapshots';
// QNBS-v3: one try plus the two CI retries of playwright.config.ts; a comparison that failed less often passed at least once.
const ATTEMPTS = 3;
const ACTUAL = /^([a-z0-9-]+)-actual\.png$/;

const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// QNBS-v3: the visual tests run in English, so other locales cannot change their images.
const canChangeLook = (file) =>
  /^(components|constants|contexts|styles)\/.+\.(tsx?|css)$/.test(file) ||
  /^(App\.tsx|index\.(css|html|tsx)|tailwind\.config\.\w+)$/.test(file) ||
  file.startsWith('locales/en/') ||
  file.startsWith('public/fonts/');

/** Files the whole branch changes. The push evidence is not used: it lists every file on the first push of a branch. */
export function changedSinceBase(base = process.env['PR_BUDGET_BASE'] || 'origin/main') {
  const result = spawnSync('git', ['diff', '--no-renames', '--name-only', '-z', `${base}...HEAD`], {
    encoding: 'utf8',
  });
  return result.status === 0 ? result.stdout.split('\0').filter(Boolean) : null;
}

export function visualBaselineNotice(files) {
  if (files === null)
    return { status: 'UNKNOWN', detail: 'could not compare with the base; set PR_BUDGET_BASE' };
  if (files.some((file) => file.startsWith(`${SNAPSHOTS}/`)))
    return {
      status: 'UPDATED',
      detail: 'this branch replaces reference images; name the reason in the PR',
    };
  if (!files.some(canChangeLook))
    return { status: 'NONE', detail: 'no changed file can change the look' };
  return {
    status: 'MAY_CHANGE',
    detail:
      'home, writer, characters, settings or the navigation may look different; if so, Browser Quality fails and names the command (pnpm run vrt:review)',
  };
}

/** Every picture a failed attempt left below a results folder, in the order of the attempts. */
function failedPictures(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((attempt) => attempt.startsWith('visual-regression-'))
    .sort()
    .flatMap((attempt) => readdirSync(join(root, attempt)).map((file) => join(root, attempt, file)))
    .filter((file) => ACTUAL.test(basename(file)));
}

function describeChange(name, pictures) {
  const actual = pictures.at(-1);
  const diff = join(dirname(actual), `${name}-diff.png`);
  // Without a baseline the first attempt writes one and has no diff, so the retries pass.
  const isNew = !existsSync(diff);
  const alwaysSame = new Set(pictures.map(digest)).size === 1;
  return {
    name,
    actual,
    diff: isNew ? null : diff,
    stable: alwaysSame && (isNew || pictures.length === ATTEMPTS),
  };
}

/** Changed images below a results folder. `stable` is false when attempts differ or one of them passed. */
export function collectChanges(root) {
  const byName = new Map();
  for (const picture of failedPictures(root)) {
    const name = basename(picture).replace(ACTUAL, '$1');
    byName.set(name, [...(byName.get(name) ?? []), picture]);
  }
  return [...byName]
    .map(([name, pictures]) => describeChange(name, pictures))
    .sort((a, b) => a.name.localeCompare(b.name));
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

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).trim();

function assertSameCommit(runId) {
  const built = run('gh', ['run', 'view', runId, '--json', 'headSha', '--jq', '.headSha']);
  const head = run('git', ['rev-parse', 'HEAD']);
  if (built !== head)
    throw new Error(`run ${runId} tested ${built}, but this checkout is at ${head}`);
}

function review(runId, apply) {
  if (!/^\d+$/.test(runId ?? '')) throw new Error('usage: pnpm run vrt:review <run id> [--apply]');
  if (apply) assertSameCommit(runId);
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
