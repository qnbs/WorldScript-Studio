import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PNG_SIGNATURE = '89504e470d0a1a0a';

const RAW_BRAND_ASSETS = [
  { file: 'brand-lockup-dark.png', width: 1536, height: 864 },
  { file: 'hero-dark.png', width: 1536, height: 864 },
  { file: 'hero-light.png', width: 1536, height: 864 },
  { file: 'poster-overview.png', width: 1152, height: 1536 },
] as const;

describe('Cosmic Indigo raw brand sources and packaging boundaries (#1039)', () => {
  it.each(RAW_BRAND_ASSETS)(
    'stores $file as a valid $width x $height PNG under docs/assets/brand/raw',
    ({ file, width, height }) => {
      const path = `docs/assets/brand/raw/${file}`;
      const bytes = readFileSync(path);
      expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height]);
    },
  );

  it('keeps raw source plates out of public/ so they never enter app bundles or SW precache', () => {
    for (const { file } of RAW_BRAND_ASSETS) {
      expect(existsSync(`public/${file}`)).toBe(false);
      expect(existsSync(`public/brand/${file}`)).toBe(false);
      expect(existsSync(`public/screenshots/${file}`)).toBe(false);
    }
  });

  it('documents every raw source asset and the Atlas UI preservation boundary in docs/BRAND.md', () => {
    const guide = readFileSync('docs/BRAND.md', 'utf8');
    for (const { file } of RAW_BRAND_ASSETS) {
      expect(guide).toContain(`docs/assets/brand/raw/${file}`);
    }
    expect(guide).toContain('Atlas');
    expect(guide).toContain('docs/DESIGN.md');
    expect(guide).not.toMatch(/\/home\/|Downloads\/|private\/originals|private\/references/);
  });
});
