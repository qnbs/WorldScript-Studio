import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { faviconSvg } from '../../scripts/pwa-assets/logo.mjs';

const read = (file: string) => readFileSync(file, 'utf8');

describe('one source for the logo', () => {
  it('has a favicon made from the source', () => {
    // After a change in logo.mjs: node scripts/pwa-assets/render-icons.mjs
    expect(read('public/favicon.svg')).toBe(faviconSvg);
  });

  it('switches to the simple drawing up to 24 pixels and shows only the large one without styles', () => {
    const logo = new DOMParser().parseFromString(faviconSvg, 'image/svg+xml');
    expect(logo.querySelector('style')?.textContent).toContain('max-width:24px');
    expect(logo.querySelector('.large')?.getAttribute('display')).toBeNull();
    expect(logo.querySelector('.small')?.getAttribute('display')).toBe('none');
  });

  it.each([
    ['the start screen', 'index.html', '%BASE_URL%favicon.svg'],
    ['the offline page', 'public/offline.html', '/WorldScript-Studio/favicon.svg'],
  ])('is shown by %s', (_place, file, address) => {
    const page = new DOMParser().parseFromString(read(file), 'text/html');
    expect(page.querySelector('img')?.getAttribute('src')).toBe(address);
  });
});
