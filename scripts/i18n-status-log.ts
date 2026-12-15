// QNBS-v3: the Review & Elevation Log in TRANSLATION_STATUS.md is hand-maintained and append-only; the dashboard generator must carry it over verbatim, whatever the file's line endings.
export const ELEVATION_LOG_HEADING = '## Review & Elevation Log';

const HEADING_LINE = /^## Review & Elevation Log[ \t]*$/m; // `$` with the m flag also matches before \r, so CRLF headings are found.

/**
 * Returns the log section (from its heading to the end of the file, line endings normalized to LF),
 * or '' when the document has no log. Throws when the heading text is present but not as its own
 * heading line, so a malformed file fails the run instead of silently losing the log.
 */
export function extractElevationLog(previous: string): string {
  const match = HEADING_LINE.exec(previous);
  if (!match) {
    if (previous.includes(ELEVATION_LOG_HEADING)) {
      throw new Error(
        `TRANSLATION_STATUS.md mentions "${ELEVATION_LOG_HEADING}" but not as a heading line; refusing to drop the log.`,
      );
    }
    return '';
  }
  return previous.slice(match.index).replace(/\r\n/g, '\n');
}
