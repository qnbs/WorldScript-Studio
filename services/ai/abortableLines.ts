/**
 * Yields the lines of one network read and stops with an AbortError as soon as the request is cancelled.
 * One read can carry several events, so checking the signal only between reads would still deliver the rest (#1488).
 */
export function* abortableLines(lines: string[], signal?: AbortSignal | null): Generator<string> {
  for (const line of lines) {
    if (signal?.aborted) throw Object.assign(new Error('Stream aborted'), { name: 'AbortError' });
    yield line;
  }
}
