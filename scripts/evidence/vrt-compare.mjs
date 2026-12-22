// Evidence branch only (#1416). Compares captures of independent runs with Playwright's own comparator.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.resolve('@playwright/test'));
const { utils } = createRequire(require.resolve('playwright/package.json'))(
  'playwright-core/lib/coreBundle',
);
const compare = utils.getComparator('image/png');
const [root] = process.argv.slice(2);
const runs = readdirSync(root).sort();
const diff = (a, b, threshold) => {
  const r = compare(readFileSync(a), readFileSync(b), { threshold, maxDiffPixels: 0 });
  if (!r) return 0;
  const m = /(\d+) pixels/.exec(r.errorMessage ?? '');
  return m ? Number(m[1]) : `ERR ${r.errorMessage}`;
};
const T = [0.2, 0.1, 0.05];
const kinds = [
  ...new Set(readdirSync(`${root}/${runs[0]}`).map((f) => f.replace(/\.png$/, ''))),
].sort();
console.log(`runs: ${runs.length}`);
for (const kind of kinds) {
  const [view, variant] = kind.split('.');
  const file = (run, v) => `${root}/${run}/${view}.${v}.png`;
  const row = T.map((t) => {
    const values = [];
    if (variant === 'same') {
      for (let i = 0; i < runs.length; i++)
        for (let j = i + 1; j < runs.length; j++)
          values.push(diff(file(runs[i], 'same'), file(runs[j], 'same'), t));
    } else for (const run of runs) values.push(diff(file(run, 'same'), file(run, variant), t));
    return `${Math.min(...values)}..${Math.max(...values)}`;
  });
  const base = `tests/e2e/visual-regression.spec.ts-snapshots/${view}-chromium.png`;
  const vsBase =
    variant === 'same' && existsSync(base)
      ? ` | committed baseline: ${T.map((t) => diff(base, file(runs[0], 'same'), t)).join(' / ')}`
      : '';
  console.log(`RESULT ${kind.padEnd(34)} ${row.join('  |  ')}${vsBase}`);
}
