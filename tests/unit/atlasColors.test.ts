import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../services/themeCustomization';

/** Colors of the atlas (#1583): readable in every theme, and never in the approved manuscript view. */

const read = (file: string) => readFileSync(resolve(__dirname, '../../', file), 'utf8');
const atlas = read('styles/atlas.css').replace(/\/\*[\s\S]*?\*\//g, '');
const base = read('index.css');

const colors = (body: string): Record<string, string> =>
  Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi)].map(([, name = '', hex = '']) => [
      name,
      hex,
    ]),
  );
const block = (css: string, selector: string): Record<string, string> => {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return colors(css.slice(start, css.indexOf('\n}', start)));
};

const NIGHT = 'body:not(.writing-page, .light-theme, .appearance-sepia)';
const DAY = 'body.light-theme:not(.writing-page, .appearance-sepia)';
const SEPIA = 'body.light-theme.appearance-sepia:not(.writing-page)';
const CONTRAST =
  'body.accessibility-high-contrast:not(.writing-page, .light-theme, .appearance-sepia)';

const root = block(base, ':root');
const nightTones = block(atlas, 'body:not(.writing-page)');
const dayTones = block(atlas, 'body.light-theme:not(.writing-page)');
const light = { ...root, ...block(base, '.light-theme') };
const themes: Record<string, Record<string, string>> = {
  night: { ...root, ...block(atlas, NIGHT), ...nightTones },
  day: { ...light, ...block(atlas, DAY), ...dayTones },
  sepia: { ...light, ...block(base, '.appearance-sepia'), ...block(atlas, SEPIA), ...dayTones },
  'dark sepia': {
    ...root,
    ...block(base, '.appearance-sepia'),
    ...nightTones,
    ...block(base, '.dark-theme.appearance-sepia'),
    ...block(atlas, 'body.dark-theme.appearance-sepia:not(.writing-page)'),
  },
  contrast: { ...root, ...block(atlas, NIGHT), ...nightTones, ...block(atlas, CONTRAST) },
};

describe.each(Object.entries(themes))('atlas colors, %s', (_name, tokens) => {
  const ratio = ({ text, on }: { text: string; on: string }) =>
    contrastRatio({
      foreground: tokens[text] ?? '#000000',
      background: tokens[on] ?? '#000000',
    });

  it('keeps every text color at 4.5 to 1 or better on every surface', () => {
    const texts = ['text-primary', 'text-secondary', 'text-muted', 'accent'].concat(
      ['danger', 'success', 'warning', 'info'].map((status) => `${status}-fg`),
      ['write', 'people', 'place', 'plan'].map((tone) => `tone-${tone}`),
    );
    const weak = texts.flatMap((text) =>
      ['base', 'raised', 'overlay']
        .filter((surface) => ratio({ text: `--sc-${text}`, on: `--sc-surface-${surface}` }) < 4.5)
        .map((surface) => `${text} on ${surface}`),
    );
    expect(weak).toEqual([]);
  });

  it('keeps labels readable on filled buttons and on the active menu item', () => {
    expect(ratio({ text: '--sc-text-on-accent', on: '--sc-accent' })).toBeGreaterThanOrEqual(4.5);
    expect(ratio({ text: '--sc-text-on-accent', on: '--sc-accent-hover' })).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      ratio({ text: '--nav-text-active', on: '--nav-background-active' }),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

interface HexColor {
  readonly hex: string;
  readonly rgb: readonly number[];
}
const hexColors = (css: string): HexColor[] =>
  [...css.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi)].map(([hex, ...rgb]) => ({
    hex,
    rgb: rgb.map((part) => Number.parseInt(part, 16)),
  }));
// Violet: clearly colored, blue leads and red is well above green. The blue-gray surfaces are not.
const isViolet = ({ rgb: [r = 0, g = 0, b = 0] }: HexColor) => b > r && r - g > 8 && b - g > 60;
/** The color at 15 percent on a card, like the small labels of objects. */
const tintOn = (card: HexColor, { rgb }: HexColor): string =>
  `#${rgb
    .map((part, at) => Math.round(part * 0.15 + (card.rgb[at] ?? 0) * 0.85))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('')}`;

describe('violet', () => {
  it('is no color of the atlas', () => {
    expect(hexColors(atlas).filter(isViolet)).toEqual([]);
    expect(atlas).toContain('#6cc6d9');
  });

  it('is no fixed color class, except in the old menu beside the approved manuscript view', () => {
    const files = globSync(['App.tsx', 'components/**/*.tsx', 'constants/**/*.tsx'], {
      cwd: resolve(__dirname, '../../'),
    });
    expect(files.length).toBeGreaterThan(100);
    const found = files.filter((file) =>
      /-(?:indigo|violet|purple|fuchsia)-\d/.test(
        read(file).replace(/^\s*(?:colorClass|textColor): .*$/gm, ''),
      ),
    );
    expect(found).toEqual([]);
  });
});

describe('data colors', () => {
  it.each(Object.entries(themes))('contain no violet and no indigo, %s', (_name, tokens) => {
    const data = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => tokens[`--sc-data-${n}`] ?? 'missing');
    expect(data).not.toContain('missing');
    expect(hexColors(data.join(' ')).filter(isViolet)).toEqual([]);
  });

  it.each(Object.entries(themes))(
    'stay readable as text on their own tint, %s',
    (_name, tokens) => {
      const [card, ...data] = hexColors(
        [tokens['--sc-surface-raised'], tokens['--sc-data-2'], tokens['--sc-data-6']].join(' '),
      );
      if (!card) throw new Error('no card color');
      expect(data).toHaveLength(2);
      const weak = data.filter(
        (color) => contrastRatio({ foreground: color.hex, background: tintOn(card, color) }) < 4.5,
      );
      expect(weak).toEqual([]);
    },
  );
});

describe('labels on the accent color', () => {
  it('use the text color made for it, because white is too weak on the light accent at night', () => {
    const files = globSync(['App.tsx', 'components/**/*.tsx'], {
      cwd: resolve(__dirname, '../../'),
    });
    const white = /text-(?:white|\[white\])/;
    const found = files.flatMap((file) =>
      read(file)
        .split(/['"`]/)
        .filter((part) => /bg-\[var\(--sc-accent\)\]/.test(part) && white.test(part))
        .map((part) => `${file}: ${part}`),
    );
    expect(found).toEqual([]);
  });
});

describe('approved manuscript view', () => {
  it('is left out by every rule of the atlas', () => {
    const selectors = [...atlas.matchAll(/([^{};]+)\{\s*--/g)]
      .flatMap(([, list = '']) => list.split(/,(?![^(]*\))/))
      .map((selector) => selector.trim());
    expect(selectors.length).toBeGreaterThan(6);
    expect(selectors.filter((s) => !/^body\S*:not\(\.writing-page[,)]/.test(s))).toEqual([]);
  });
});

describe('names on picture cards', () => {
  // The label color of filled buttons is dark at night, so it must not be used on a card.
  it.each(['CharacterView', 'WorldView'])('%s uses the normal text color', (view) => {
    const source = read(`components/${view}.tsx`);
    const card = source.slice(source.indexOf('absolute bottom-0 left-0 right-0'));
    expect(card.slice(0, 400)).toContain('text-[var(--sc-text-primary)] truncate');
    expect(source).not.toContain('text-lg text-[var(--sc-text-on-accent)]');
  });
});
