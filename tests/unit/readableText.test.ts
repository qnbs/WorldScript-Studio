import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const FADED = [
  // A text token with an alpha value: the tokens are measured at full strength only (atlasColors.test.ts).
  /(?<![\w-])text-\[var\(--[\w-]+\)\]\/\d+/,
  // The same by opacity on an element that holds nothing but text.
  /className="(?:[^"]* )?opacity-[1-8]\d(?: [^"]*)?">\{/,
];

const isComment = (line: string) => /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line);

describe('readable text (#1588)', () => {
  it('never fades a text color below its measured contrast', () => {
    const files = globSync('components/**/*.tsx', { cwd: ROOT });
    expect(files.length).toBeGreaterThan(100);
    const faded = files.flatMap((file) =>
      readFileSync(resolve(ROOT, file), 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          !isComment(line) && FADED.some((pattern) => pattern.test(line))
            ? [`${file}:${index + 1}`]
            : [],
        ),
    );
    expect(faded).toEqual([]);
  });
});
