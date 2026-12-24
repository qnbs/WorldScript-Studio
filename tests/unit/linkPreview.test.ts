import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { PRODUCTION_URL } from '../../constants/brand';

const pngSize = (file: string) => {
  const bytes = readFileSync(`public/${file}`);
  expect(bytes.subarray(1, 4).toString(), `${file} is a PNG`).toBe('PNG');
  return { size: [bytes.readUInt32BE(16), bytes.readUInt32BE(20)], colorType: bytes[25] };
};

describe('link preview and home-screen icon in index.html', () => {
  let page: Document;
  beforeAll(() => {
    page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');
  });
  const meta = (key: string) =>
    page.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content');

  it('names the production address', () => {
    expect(meta('og:url')).toBe(PRODUCTION_URL);
  });

  it('points to a PNG of 1200x630 with a full address', () => {
    expect(meta('og:image')).toBe(`${PRODUCTION_URL}og-image.png`);
    expect(meta('twitter:image')).toBe(meta('og:image'));
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(pngSize('og-image.png').size).toEqual([1200, 630]);
    expect([Number(meta('og:image:width')), Number(meta('og:image:height'))]).toEqual([1200, 630]);
  });

  it('gives iOS an opaque PNG of 180 pixels', () => {
    const href = page.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href');
    expect(href).toBe('%BASE_URL%apple-touch-icon.png');
    // Colour type 2 = RGB without alpha; iOS shows transparent parts in black.
    expect(pngSize('apple-touch-icon.png')).toEqual({ size: [180, 180], colorType: 2 });
  });
});
