// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const COMPONENTS = join(__dirname, '../../components');
/** The dots of a list stand at its start, which is the right side in Arabic, Hebrew and Persian. */
const STRINGS = /"[^"\n]*"|'[^'\n]*'|`[^`]*`/g;
const LIST_DOTS = /(?<![\w-])list-(?:disc|decimal)(?![\w-])/;
const FIXED_SIDE = /(?<![\w-])-?[pm][lr]-[\d[]/;

function fixedLists(source: string): string[] {
  const strings = source.match(STRINGS) ?? [];
  return strings.filter((text) => LIST_DOTS.test(text) && FIXED_SIDE.test(text));
}

it.each(['"list-disc pl-5"', "'mt-1 md:ml-4 list-decimal'", '`list-disc\n pr-[3px]`'])(
  'finds a fixed side in %s',
  (classes) => {
    expect(fixedLists(`<ul className={${classes}}>`)).toHaveLength(1);
  },
);

it('accepts sides that follow the direction of writing', () => {
  expect(fixedLists('<ul className="list-disc ps-5">')).toEqual([]);
});

it('makes room for list dots at the start of the line, not always on the left (#1582)', () => {
  const files = readdirSync(COMPONENTS, { recursive: true, encoding: 'utf8' });
  const wrong = files
    .filter((file) => file.endsWith('.tsx'))
    .flatMap((file) =>
      fixedLists(readFileSync(join(COMPONENTS, file), 'utf8')).map((names) => `${file} ${names}`),
    );
  expect(wrong).toEqual([]);
});
