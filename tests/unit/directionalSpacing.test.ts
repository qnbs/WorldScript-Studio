// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const COMPONENTS = join(__dirname, '../../components');
/** The dots of a list stand at its start, which is the right side in Arabic, Hebrew and Persian. */
const DOTS_WITH_FIXED_SIDE = /"[^"]*\blist-(disc|decimal)\b[^"]*"/g;

it('makes room for list dots at the start of the line, not always on the left (#1582)', () => {
  const files = readdirSync(COMPONENTS, { recursive: true, encoding: 'utf8' });
  const wrong = files
    .filter((file) => file.endsWith('.tsx'))
    .flatMap((file) => {
      const classes =
        readFileSync(join(COMPONENTS, file), 'utf8').match(DOTS_WITH_FIXED_SIDE) ?? [];
      return classes
        .filter((names) => /\b[pm][lr]-\d/.test(names))
        .map((names) => `${file} ${names}`);
    });
  expect(wrong).toEqual([]);
});
