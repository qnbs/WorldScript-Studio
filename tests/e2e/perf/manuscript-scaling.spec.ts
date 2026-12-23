import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type CDPSession, expect, type Page, test } from '@playwright/test';

import type { FeatureFlagsState } from '../../../features/featureFlags/featureFlagsSlice';
import {
  clickNavItem,
  ensureBlankProject,
  selectEnglish,
  setFeatureFlags,
  waitForSpaReady,
} from '../helpers';
import { manuscriptFixture } from './fixture';

// Evidence only (#1323, #332, manuscript audit): how the cost of pasting, typing and persisting scales with
// the size of one manuscript chapter in the production web build. Per size and phase it records the
// main-thread blocking seen by a 10 ms heartbeat, IndexedDB put/add calls with the characters they carry,
// and JSON.stringify calls with more than 50,000 characters of output (main thread only). Chromium also
// records a sampled CPU profile per phase. After typing, the page is reloaded and the stored chapter is
// compared character for character with what was entered.

const SIZES = (process.env['PERF_WORDS'] ?? '')
  .split(',')
  .map(Number)
  .filter((n) => n > 0);
const SETTLE_MAX_MS = Number(process.env['PERF_SETTLE_MAX_S'] ?? '600') * 1000;
const QUIET_MS = 5000;
const OUT = process.env['PERF_OUT'] ?? 'test-results/perf';
const FLAGS = process.env['PERF_FLAGS']
  ? (JSON.parse(process.env['PERF_FLAGS']) as Partial<FeatureFlagsState>)
  : undefined;
const TYPED = 'qualification';
// Control: "off" removes the highlight layer from layout and paint, so the rest is the textarea and the scripts.
const MIRROR = process.env['PERF_MIRROR'] === 'off' ? 'off' : 'on';

function hideMirror(): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('[data-testid="manuscript-editor-mirror"]{display:none!important}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

interface Probe {
  last: number;
  lastGapEnd: number;
  maxGap: number;
  blocked: number;
  gaps: number;
  puts: number;
  putChars: number;
  bigJson: number;
  bigJsonChars: number;
}
interface CallFrame {
  functionName: string;
  url: string;
  lineNumber: number;
}
interface ProfileNode {
  id: number;
  callFrame: CallFrame;
  hitCount?: number;
  children?: number[];
}
interface CpuProfile {
  nodes: ProfileNode[];
  startTime: number;
  endTime: number;
  samples?: number[];
}

/** Installed before any app script: the heartbeat and the write and serialization counters. */
function installProbe(): void {
  const probe: Probe = {
    last: performance.now(),
    lastGapEnd: performance.now(),
    maxGap: 0,
    blocked: 0,
    gaps: 0,
    puts: 0,
    putChars: 0,
    bigJson: 0,
    bigJsonChars: 0,
  };
  Object.assign(window, { __perf: probe });
  setInterval(() => {
    const now = performance.now();
    const gap = now - probe.last;
    probe.last = now;
    if (gap > 100) {
      probe.blocked += gap;
      probe.gaps += 1;
      probe.lastGapEnd = now;
    }
    if (gap > probe.maxGap) probe.maxGap = gap;
  }, 10);
  const charsOf = (value: unknown): number => {
    if (typeof value === 'string') return value.length;
    if (!value || typeof value !== 'object') return 0;
    let n = 0;
    for (const field of Object.values(value)) if (typeof field === 'string') n += field.length;
    return n;
  };
  for (const method of ['put', 'add'] as const) {
    const original = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function (
      this: IDBObjectStore,
      ...args: [unknown, IDBValidKey?]
    ) {
      probe.puts += 1;
      probe.putChars += charsOf(args[0]);
      return original.apply(this, args);
    } as IDBObjectStore['put'];
  }
  const stringify = JSON.stringify as (...args: unknown[]) => string | undefined;
  JSON.stringify = ((...args: unknown[]) => {
    const out = stringify.apply(JSON, args);
    if (typeof out === 'string' && out.length > 50_000) {
      probe.bigJson += 1;
      probe.bigJsonChars += out.length;
    }
    return out;
  }) as typeof JSON.stringify;
}

/** Zeroes the counters at the start of a phase; returns the page clock. */
const resetProbe = (page: Page) =>
  page.evaluate(() => {
    const p = (window as unknown as { __perf: Probe }).__perf;
    Object.assign(p, {
      maxGap: 0,
      blocked: 0,
      gaps: 0,
      puts: 0,
      putChars: 0,
      bigJson: 0,
      bigJsonChars: 0,
    });
    p.lastGapEnd = performance.now();
    return performance.now();
  });

/** Waits until the main thread has had no gap over 100 ms for QUIET_MS; returns the phase's counters. */
async function settle(page: Page, phaseStart: number) {
  return page.evaluate(
    ({ start, quiet, max }) =>
      new Promise<Probe & { busyUntilMs: number; settled: boolean }>((resolve) => {
        const p = (window as unknown as { __perf: Probe }).__perf;
        const tick = () => {
          const now = performance.now();
          const done = now - p.lastGapEnd >= quiet && now - start >= quiet;
          if (done || now - start > max) {
            resolve({ ...p, busyUntilMs: Math.round(p.lastGapEnd - start), settled: done });
          } else setTimeout(tick, 250);
        };
        tick();
      }),
    { start: phaseStart, quiet: QUIET_MS, max: SETTLE_MAX_MS },
  );
}

async function startProfile(cdp: CDPSession | undefined): Promise<void> {
  if (!cdp) return;
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 2000 });
  await cdp.send('Profiler.start');
}

/** Self and inclusive time per function and source line (inclusive counts recursion more than once). */
async function stopProfile(cdp: CDPSession | undefined) {
  if (!cdp) return undefined;
  const { profile } = (await cdp.send('Profiler.stop')) as unknown as { profile: CpuProfile };
  const msPerSample =
    (profile.endTime - profile.startTime) / 1000 / Math.max(1, profile.samples?.length ?? 1);
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const keyOf = (f: CallFrame) =>
    `${f.functionName || '(anonymous)'} ${f.url.split('/').pop() ?? ''}:${f.lineNumber + 1}`;
  const inclusive = new Map<number, number>();
  const total = (id: number): number => {
    const cached = inclusive.get(id);
    if (cached !== undefined) return cached;
    const node = byId.get(id);
    const ms =
      (node?.hitCount ?? 0) * msPerSample +
      (node?.children ?? []).reduce((sum, child) => sum + total(child), 0);
    inclusive.set(id, ms);
    return ms;
  };
  const self = new Map<string, number>();
  const incl = new Map<string, number>();
  let sampledMs = 0;
  for (const node of profile.nodes) {
    const key = keyOf(node.callFrame);
    const ms = (node.hitCount ?? 0) * msPerSample;
    sampledMs += ms;
    self.set(key, (self.get(key) ?? 0) + ms);
    incl.set(key, (incl.get(key) ?? 0) + total(node.id));
  }
  const top = (map: Map<string, number>) =>
    [...map]
      .filter(
        ([key]) =>
          !key.startsWith('(idle)') && !key.startsWith('(root)') && !key.startsWith('(program)'),
      )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30)
      .map(([fn, ms]) => ({ fn, ms: Math.round(ms) }));
  return {
    sampledMs: Math.round(sampledMs),
    idleMs: Math.round(self.get('(idle) :0') ?? 0),
    topSelf: top(self),
    topInclusive: top(incl),
  };
}

async function openManuscript(page: Page) {
  await clickNavItem(page, /Manuscript/i);
  const textarea = page.getByTestId('manuscript-editor-textarea').first();
  if (!(await textarea.isVisible({ timeout: 15_000 }).catch(() => false))) {
    await page.getByText('Chapter 1', { exact: true }).first().click();
  }
  await expect(textarea).toBeVisible({ timeout: 180_000 });
  return textarea;
}

test.describe('Manuscript scaling (evidence only)', () => {
  test.skip(SIZES.length === 0, 'set PERF_WORDS to run the scaling scenario');

  for (const wanted of SIZES) {
    test(`${wanted} words`, async ({ page, browserName }) => {
      const { text, words } = manuscriptFixture(wanted);
      if (FLAGS) await setFeatureFlags(page, FLAGS);
      await page.addInitScript(installProbe);
      if (MIRROR === 'off') await page.addInitScript(hideMirror);
      await page.goto('/');
      await waitForSpaReady(page);
      await selectEnglish(page);
      await ensureBlankProject(page);
      const textarea = await openManuscript(page);
      const mirror = page.getByTestId('manuscript-editor-mirror').first();
      await expect(mirror).toHaveCSS('display', MIRROR === 'off' ? 'none' : 'block');
      const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : undefined;
      const result: Record<string, unknown> = {
        browser: browserName,
        words,
        mirror: MIRROR,
        chars: text.length,
        flags: FLAGS ?? 'defaults',
      };
      await settle(page, await resetProbe(page));

      // Phase 1: the whole chapter arrives at once, as from the clipboard.
      await startProfile(cdp);
      let start = await resetProbe(page);
      const fillStart = Date.now();
      await textarea.fill(text);
      result['paste'] = {
        fillMs: Date.now() - fillStart,
        ...(await settle(page, start)),
        profile: await stopProfile(cdp),
      };

      // Phase 2: one character at the very end.
      await textarea.focus();
      await textarea.press('Control+End');
      await startProfile(cdp);
      start = await resetProbe(page);
      await page.keyboard.type('Z');
      result['keystroke'] = { ...(await settle(page, start)), profile: await stopProfile(cdp) };

      // Phase 3: sustained typing, one character every 100 ms.
      start = await resetProbe(page);
      await page.keyboard.type(TYPED, { delay: 100 });
      result['typing'] = await settle(page, start);

      // Phase 4: reload and compare what the app stored with what was entered.
      const expected = `${text}Z${TYPED}`;
      await page.reload();
      await waitForSpaReady(page);
      await settle(page, await resetProbe(page));
      await startProfile(cdp);
      const openStart = Date.now();
      start = await resetProbe(page);
      const reopened = await openManuscript(page);
      const visibleMs = Date.now() - openStart;
      result['open'] = {
        visibleMs,
        ...(await settle(page, start)),
        profile: await stopProfile(cdp),
      };
      const stored = await reopened.inputValue();
      result['reload'] = {
        exact: stored === expected,
        storedChars: stored.length,
        expectedChars: expected.length,
        firstDiffAt: [...expected].findIndex((ch, i) => stored[i] !== ch),
      };
      if (browserName === 'chromium') {
        result['jsHeapMb'] = await page.evaluate(() =>
          Math.round(
            ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
              ?.usedJSHeapSize ?? 0) / 1048576,
          ),
        );
      }

      mkdirSync(OUT, { recursive: true });
      writeFileSync(
        join(OUT, `${browserName}-mirror-${MIRROR}-${words}.json`),
        JSON.stringify(result, null, 2),
      );
      const phase = (name: string) =>
        result[name] as {
          busyUntilMs: number;
          blocked: number;
          maxGap: number;
          puts: number;
          putChars: number;
          bigJson: number;
          bigJsonChars: number;
        };
      const line = ['paste', 'keystroke', 'typing', 'open']
        .map((name) => {
          const p = phase(name);
          return `${name}: busy ${p.busyUntilMs} ms, blocked ${Math.round(p.blocked)} ms, max gap ${Math.round(p.maxGap)} ms, ${p.puts} puts/${p.putChars} chars, ${p.bigJson} big JSON/${p.bigJsonChars} chars`;
        })
        .join(' | ');
      process.stdout.write(
        `PERF ${browserName} mirror=${MIRROR} ${words}w | ${line} | reload exact=${String((result['reload'] as { exact: boolean }).exact)}\n`,
      );
      expect(
        (result['reload'] as { exact: boolean }).exact,
        'the reloaded chapter equals what was entered',
      ).toBe(true);
    });
  }
});
