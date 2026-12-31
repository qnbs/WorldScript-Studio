import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
/** The colors of a theme are measured at full strength only (atlasColors.test.ts). */
const FADED = {
  'text color with an alpha value': /(?<![\w-])text-\[var\(--[\w-]+\)\]\/\d+/g,
  'control that fades under the pointer': /(?<![\w-])hover:opacity-[1-9]\d?(?!\d)/g,
  // The text may start on a later line than the tag. Icons and inactive controls may be lighter.
  'element with text and opacity':
    /className="(?:[^"]* )?opacity-[1-9]\d?(?: [^"]*)?"(?:[^<>{}]|\{[^{}]*\})*>\s*(?:\{(?!\w*Icon\()|\p{L})/gu,
};

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (comment) => comment.replace(/[^\n]/g, ' '));

function findFaded(source: string): string[] {
  const code = withoutComments(source);
  return Object.entries(FADED).flatMap(([reason, pattern]) =>
    [...code.matchAll(pattern)].map(
      ({ index }) => `${code.slice(0, index).split('\n').length}: ${reason}`,
    ),
  );
}

describe('readable text (#1588)', () => {
  it.each([
    ['<p className="text-[var(--sc-accent)]/80">', '1: text color with an alpha value'],
    ['<button className="px-2 hover:opacity-80">', '1: control that fades under the pointer'],
    ['<p>\n<b className="mt-1 opacity-70" id="x">\n  {t("a")}', '2: element with text and opacity'],
    ['<b className="opacity-70">Beta</b>', '1: element with text and opacity'],
  ])('finds %s', (source, finding) => {
    expect(findFaded(source)).toEqual([finding]);
  });

  it('accepts icons, inactive controls, comments and what appears under the pointer', () => {
    const source = `
      <span className="opacity-60">{typeIcon(type)}</span>
      <Icon className="opacity-50" />
      <button className="disabled:opacity-50">{t('a')}</button>
      <button className="opacity-0 hover:opacity-100">{t('a')}</button>
      {/* text-[var(--sc-accent)]/80 */}`;
    expect(findFaded(source)).toEqual([]);
  });

  it('never fades a text of the app', () => {
    const files = globSync('components/**/*.tsx', { cwd: ROOT });
    expect(files.length).toBeGreaterThan(100);
    const faded = files.flatMap((file) =>
      findFaded(readFileSync(resolve(ROOT, file), 'utf8')).map((finding) => `${file}:${finding}`),
    );
    expect(faded).toEqual([]);
  });
});
