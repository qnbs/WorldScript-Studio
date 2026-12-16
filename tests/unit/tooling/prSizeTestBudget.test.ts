// QNBS-v3: owner decision 2026-12-16 — test lines have their own budget next to the code budget; absolute still counts every line.
import { describe, expect, it } from 'vitest';
import type { NumstatRow, PrSizeException } from '../../../scripts/check-pr-size.d.mts';
import {
  computeTestMeaningfulLines,
  evaluatePrSizeSnapshot,
  formatReport,
  isTestPath,
  PR_SIZE_TIERS,
  selectBudgetMode,
  selectSeverity,
} from '../../../scripts/check-pr-size.mjs';
import { hardLineFields } from '../../../scripts/pr-budget.mjs';

const normal = (lineCount: number, testLineCount: number) => ({
  fileCount: 10,
  lineCount,
  testLineCount,
  commitCount: 4,
  allDocs: false,
});

describe('isTestPath', () => {
  it.each([
    'tests/unit/ragChunker.test.ts',
    'tests/fixtures/project.json',
    'packages/worker-bus/tests/cancellation.test.ts',
    'src/__tests__/helper.ts',
    'components/Panel.spec.tsx',
    'scripts/lib/budget.test.mjs',
  ])('counts %s as a test', (path) => {
    expect(isTestPath(path)).toBe(true);
  });

  it.each([
    'services/localRagService.ts',
    'components/Testimony.tsx',
    'src/contests/entry.ts',
    'services/attestation.ts',
    'docs/testing.md',
    'scripts/test-runner.mjs',
  ])('counts %s as code', (path) => {
    expect(isTestPath(path)).toBe(false);
  });
});

describe('computeTestMeaningfulLines', () => {
  const rows: NumstatRow[] = [
    { path: 'services/a.ts', added: 100, removed: 20 },
    { path: 'tests/unit/a.test.ts', added: 60, removed: 10 },
    { path: 'tests/unit/b.test.ts', added: 30, removed: 0 },
    { path: 'public/locales/de/bundle.json', added: 500, removed: 500 },
  ];

  it('counts only test files', () => {
    expect(computeTestMeaningfulLines(rows)).toBe(100);
  });

  it("leaves out an exception's supplemental allowances", () => {
    const exception = {
      supplementalLineAllowances: [{ path: 'tests/unit/b.test.ts', maxMeaningfulLines: 50 }],
    } as unknown as PrSizeException;
    expect(computeTestMeaningfulLines(rows, exception)).toBe(70);
  });
});

describe('selectSeverity with a separate test budget', () => {
  it('keeps a PR whose code and tests each fit their budget under the hard tier', () => {
    // #1435 at e3760140: 1,314 meaningful lines, 590 of them tests.
    expect(selectSeverity(normal(1314, 590)).tier).toBe('target');
    expect(selectSeverity(normal(2400, 1200)).tier).toBe('target');
  });

  it('reaches the hard tier when tests alone exceed their budget', () => {
    expect(selectSeverity(normal(1500, 1201)).tier).toBe('hard');
  });

  it('reaches the hard tier when code exceeds its budget, however few tests there are', () => {
    expect(selectSeverity(normal(1301, 100)).tier).toBe('hard');
  });

  it('still blocks at the absolute ceiling, which counts tests too', () => {
    const result = selectSeverity(normal(3001, 1200));
    expect(result).toMatchObject({ tier: 'absolute', blocking: true });
  });

  it('measures the target tier on code alone', () => {
    // Five files, so that only the line count decides between ok and target.
    expect(selectSeverity({ ...normal(1300, 900), fileCount: 5 }).tier).toBe('ok');
    expect(selectSeverity({ ...normal(1300, 899), fileCount: 5 }).tier).toBe('target');
  });

  it('gives the docs/governance profile no test budget', () => {
    const input = { ...normal(2500, 1000), allDocs: true };
    expect(selectSeverity(input).tier).toBe('docsGovernance');
  });

  it('counts every line as code when no test lines are given', () => {
    expect(
      selectSeverity({ fileCount: 10, lineCount: 1201, commitCount: 4, allDocs: false }).tier,
    ).toBe('hard');
  });
});

describe('selectBudgetMode with a separate test budget', () => {
  it('converges when code or tests reach their own limit', () => {
    expect(selectBudgetMode(normal(2398, 1199))).toBe('CAUTION');
    expect(selectBudgetMode(normal(2400, 1200))).toBe('CONVERGENCE');
    expect(selectBudgetMode(normal(1300, 100))).toBe('CONVERGENCE');
  });

  it('saturates on the total at the absolute ceiling', () => {
    expect(selectBudgetMode(normal(3000, 1200))).toBe('SATURATED');
  });
});

describe('formatReport with test lines', () => {
  it('splits the line count and names both hard limits', () => {
    const input = normal(1500, 1300);
    const report = formatReport({ ...input, totalFileCount: 10, severity: selectSeverity(input) });
    expect(report).toContain('1500 meaningful lines (200 code, 1300 test)');
    expect(report).toContain(
      `≤${PR_SIZE_TIERS.hard.lines} code lines / ≤${PR_SIZE_TIERS.hard.testLines} test lines`,
    );
  });
});

// CodeAnt on #1442: a limit printed beside the total must say which lines it limits.
describe('limit labels', () => {
  const report = (input: ReturnType<typeof normal>) =>
    formatReport({ ...input, totalFileCount: input.fileCount, severity: selectSeverity(input) });

  it('labels the target limit as code lines in the normal profile', () => {
    expect(report({ ...normal(600, 300), fileCount: 5 })).toContain('/ ≤400 code lines /');
    expect(report({ ...normal(900, 300), fileCount: 5 })).toMatch(
      /over the target tier.*≤400 code lines/,
    );
  });

  it('labels the absolute ceiling and the docs/governance profile as every line', () => {
    expect(report(normal(3100, 1000))).toContain('≤3000 lines');
    expect(report({ ...normal(300, 0), fileCount: 5, allDocs: true })).toContain('/ ≤400 lines /');
  });

  it('prints one shared hard budget for a docs/governance PR', () => {
    expect(hardLineFields({ lineCount: 900, testLineCount: 200, allDocs: true })).toEqual([
      `hard_code_lines=900/${PR_SIZE_TIERS.docsGovernance.lines}`,
      'hard_test_lines=n/a (docs/governance profile counts every line together)',
    ]);
    expect(hardLineFields({ lineCount: 900, testLineCount: 200 })).toEqual([
      `hard_code_lines=700/${PR_SIZE_TIERS.hard.lines}`,
      `hard_test_lines=200/${PR_SIZE_TIERS.hard.testLines}`,
    ]);
  });
});

describe('evaluatePrSizeSnapshot with test lines', () => {
  it('reports the test lines and grades code and tests apart', () => {
    const numstat = [
      '700\t24\tservices/localRagService.ts\x00',
      '500\t90\ttests/unit/localRagService.test.ts\x00',
    ].join('');
    const result = evaluatePrSizeSnapshot('base', 'head', numstat, 4, { env: {} });
    expect(result).toMatchObject({ ok: true, lineCount: 1314, testLineCount: 590 });
    expect(result.severity?.tier).toBe('target');
    expect(result.report).toContain('(724 code, 590 test)');
  });
});
