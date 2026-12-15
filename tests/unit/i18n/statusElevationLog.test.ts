// QNBS-v3: pins the carry-over of the hand-maintained Review & Elevation Log across dashboard regenerations (#1390 review).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ELEVATION_LOG_HEADING, extractElevationLog } from '../../../scripts/i18n-status-log';

const LOG = `${ELEVATION_LOG_HEADING}\n\n| Date | Locale |\n|------|--------|\n| 2026-06-24 | ja |\n`;
const GENERATED = '# Translation Status Dashboard\n\n## Per-locale\n\n| en | 100% |\n\n';

describe('extractElevationLog', () => {
  it('returns the log section of an LF document', () => {
    expect(extractElevationLog(`${GENERATED}${LOG}`)).toBe(LOG);
  });

  it('finds the log in a CRLF document and normalizes it to LF', () => {
    const crlf = `${GENERATED}${LOG}`.replace(/\n/g, '\r\n');
    expect(extractElevationLog(crlf)).toBe(LOG);
  });

  it('keeps a log that starts the document', () => {
    expect(extractElevationLog(LOG)).toBe(LOG);
  });

  it('returns an empty string when there is no log', () => {
    expect(extractElevationLog(GENERATED)).toBe('');
    expect(extractElevationLog('')).toBe('');
  });

  it('fails closed when the heading text appears only inside a line', () => {
    expect(() =>
      extractElevationLog(`${GENERATED}See the ${ELEVATION_LOG_HEADING} below.\n`),
    ).toThrow(/refusing to drop the log/);
  });

  it('carries over the committed log of docs/i18n/TRANSLATION_STATUS.md', () => {
    const committed = readFileSync(
      join(process.cwd(), 'docs', 'i18n', 'TRANSLATION_STATUS.md'),
      'utf8',
    );
    const log = extractElevationLog(committed);
    expect(log.startsWith(`${ELEVATION_LOG_HEADING}\n`)).toBe(true);
    expect(log).toContain('| 2026-12-15 | vi');
  });
});
