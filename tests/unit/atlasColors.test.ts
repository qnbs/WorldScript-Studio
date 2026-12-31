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
    [...body.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6}|rgba\([^)]+\));/gi)].map(
      ([, name = '', value = '']) => [name, value],
    ),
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
type Theme = Record<string, string>;
const themes: Record<string, Theme> = {
  night: { ...root, ...block(atlas, NIGHT), ...nightTones },
  day: { ...light, ...block(atlas, DAY), ...nightTones, ...dayTones },
  sepia: {
    ...light,
    ...block(base, '.appearance-sepia'),
    ...block(atlas, SEPIA),
    ...nightTones,
    ...dayTones,
  },
  'dark sepia': {
    ...root,
    ...block(base, '.appearance-sepia'),
    ...nightTones,
    ...block(base, '.dark-theme.appearance-sepia'),
    ...block(atlas, 'body.dark-theme.appearance-sepia:not(.writing-page)'),
  },
  contrast: { ...root, ...block(atlas, NIGHT), ...nightTones, ...block(atlas, CONTRAST) },
};

type Rgb = readonly number[];
const fromHex = (hex: string): Rgb =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const toHex = (rgb: Rgb): string =>
  `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
interface Mix {
  readonly color: Rgb;
  readonly share: number;
  readonly under: Rgb;
}
const mix = ({ color, share, under }: Mix): Rgb =>
  color.map((part, at) => part * share + (under[at] ?? 0) * (1 - share));
/** The color a theme really shows; a see-through one lies on a card. A name without a value fails. */
type Token = `--${string}`;
const solid = (tokens: Theme, name: Token): Rgb => {
  const value = tokens[name];
  if (!value) throw new Error(`${name} has no value`);
  if (value.startsWith('#')) return fromHex(value);
  const [r = 0, g = 0, b = 0, share = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
  return mix({ color: [r, g, b], share, under: solid(tokens, '--sc-surface-raised') });
};

describe.each(Object.entries(themes))('atlas colors, %s', (_name, tokens) => {
  const ratio = ({ text, on }: { text: Token; on: Token }) =>
    contrastRatio({
      foreground: toHex(solid(tokens, text)),
      background: toHex(solid(tokens, on)),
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

const hexColors = (css: string): Rgb[] => (css.match(/#[0-9a-f]{6}\b/gi) ?? []).map(fromHex);
// Violet: clearly colored, blue leads and red is well above green. The blue-gray surfaces are not.
const isViolet = ([r = 0, g = 0, b = 0]: Rgb) => b > r && r - g > 8 && b - g > 60;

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

  it.each(Object.entries(themes))('stay readable on small labels, %s', (_name, tokens) => {
    const [, text, tint] =
      /\.data-label \{\s*color: color-mix\(in srgb, var\(--label-color\) (\d+)%, var\(--sc-text-primary\)\);\s*background-color: color-mix\(in srgb, var\(--label-color\) (\d+)%, transparent\);/.exec(
        atlas,
      ) ?? [];
    expect([text, tint]).not.toContain(undefined);
    const names: Token[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `--sc-data-${n}` as const);
    names.push('--sc-text-muted');
    const weak = names.filter((name) => {
      const color = solid(tokens, name);
      const primary = solid(tokens, '--sc-text-primary');
      const card = solid(tokens, '--sc-surface-raised');
      const foreground = toHex(mix({ color, share: Number(text) / 100, under: primary }));
      const background = toHex(mix({ color, share: Number(tint) / 100, under: card }));
      return contrastRatio({ foreground, background }) < 4.5;
    });
    expect(weak).toEqual([]);
  });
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
