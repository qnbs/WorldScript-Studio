import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PNG_SIGNATURE = '89504e470d0a1a0a';
const PNG_IEND_CHUNK = '0000000049454e44ae426082';

const RAW_BRAND_ASSETS = [
  {
    file: 'brand-lockup-dark.png',
    width: 1536,
    height: 864,
    sha256: '1497c8fa25d3943855732e3ed082d66aeb3fb5d9987d089857cf496bfd13b6a8',
  },
  {
    file: 'hero-dark.png',
    width: 1536,
    height: 864,
    sha256: '956a2d329ecf69cc90630dbdd3114966bce21710da5c55c44a5ade5d70691ade',
  },
  {
    file: 'hero-light.png',
    width: 1536,
    height: 864,
    sha256: '5641f16332a73613bbe359e0a08d40bc578c47f397b6f7c7b2b2a0473ba52265',
  },
  {
    file: 'poster-overview.png',
    width: 1152,
    height: 1536,
    sha256: '48a850b8be5610e2edc99ebb58abf5d5d64a0b7cca819ef94d6853b6c2c9d6b3',
  },
] as const;

function collectPublicFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectPublicFiles(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('Cosmic Indigo raw brand sources and packaging boundaries (#1039)', () => {
  it.each(RAW_BRAND_ASSETS)(
    'stores $file as an intact, SHA256-verified $width x $height PNG under docs/assets/brand/raw',
    ({ file, width, height, sha256 }) => {
      const path = `docs/assets/brand/raw/${file}`;
      const bytes = readFileSync(path);
      expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
      expect(bytes.subarray(-12).toString('hex')).toBe(PNG_IEND_CHUNK);
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([width, height]);
      expect(sha256Hex(bytes)).toBe(sha256);
    },
  );

  it('keeps raw source plates out of every subdirectory under public/', () => {
    const rawNames = new Set<string>(RAW_BRAND_ASSETS.map((asset) => asset.file));
    const rawHashes = new Set<string>(RAW_BRAND_ASSETS.map((asset) => asset.sha256));
    const publicFiles = collectPublicFiles('public');
    expect(publicFiles.length).toBeGreaterThan(0);

    for (const filePath of publicFiles) {
      const basename = filePath.split(/[\\/]/).at(-1) ?? '';
      expect(
        rawNames.has(basename),
        `unexpected raw plate filename under public/: ${filePath}`,
      ).toBe(false);
      if (basename.endsWith('.png')) {
        expect(
          rawHashes.has(sha256Hex(readFileSync(filePath))),
          `unexpected raw plate bytes under public/: ${filePath}`,
        ).toBe(false);
      }
    }
  });

  it('documents every raw source asset and prohibits recoloring the Atlas UI in docs/BRAND.md', () => {
    const guide = readFileSync('docs/BRAND.md', 'utf8');
    for (const { file } of RAW_BRAND_ASSETS) {
      expect(guide).toContain(`docs/assets/brand/raw/${file}`);
    }
    expect(guide).toContain('Atlas');
    expect(guide).toContain('docs/DESIGN.md');
    expect(guide).toContain('Do not recolor the application UI with the brand palette.');
    expect(guide).not.toMatch(/\/home\/|Downloads\/|private\/originals|private\/references/);
  });
});
