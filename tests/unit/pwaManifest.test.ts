import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rewriteDeployBase } from '../../scripts/deploy-base-patch.mjs';
import { filterModulePreloadDependencies } from '../../vite.config';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface ManifestScreenshot {
  src: string;
  sizes: string;
  type: string;
  form_factor?: string;
  label?: string;
}

interface Manifest {
  id: string;
  scope: string;
  start_url: string;
  orientation?: string;
  icons: ManifestIcon[];
  screenshots?: ManifestScreenshot[];
  shortcuts?: { url: string }[];
  share_target?: { action: string };
  protocol_handlers?: { url: string }[];
  prefer_related_applications?: boolean;
  related_applications?: { platform?: string; id?: string; url?: string }[];
  file_handlers?: { action?: string; accept?: Record<string, string[]> }[];
  iarc_rating_id?: string;
}

const manifestText = readFileSync('public/manifest.json', 'utf8');
const manifest = JSON.parse(manifestText) as Manifest;

/** Reads width, height and colour type from a PNG header; fails on anything that is not a PNG. */
function pngHeader(relativePath: string): { width: number; height: number; colorType: number } {
  const bytes = readFileSync(`public/${relativePath}`);
  expect(bytes.subarray(0, 8).toString('hex'), `${relativePath} is a PNG`).toBe('89504e470d0a1a0a');
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25] ?? -1,
  };
}

function declaredSize(sizes: string): { width: number; height: number } {
  const match = /^(\d+)x(\d+)$/.exec(sizes);
  expect(match, `size "${sizes}" is WIDTHxHEIGHT`).not.toBeNull();
  return { width: Number(match?.[1]), height: Number(match?.[2]) };
}

describe('PWA manifest icons', () => {
  const rasterIcons = manifest.icons.filter((icon) => icon.type === 'image/png');

  it('declares PNG icons whose files exist at exactly the declared size', () => {
    expect(rasterIcons.length).toBeGreaterThanOrEqual(4);
    for (const icon of rasterIcons) {
      const header = pngHeader(icon.src);
      expect({ width: header.width, height: header.height }, icon.src).toEqual(
        declaredSize(icon.sizes),
      );
    }
  });

  it('keeps the any, maskable and monochrome purposes', () => {
    const find = (purpose: string, size: string) =>
      manifest.icons.find((icon) => icon.purpose === purpose && icon.sizes === size);
    expect(find('any', '192x192')).toBeDefined();
    expect(find('any', '512x512')).toBeDefined();
    expect(find('maskable', '512x512')).toBeDefined();
    expect(find('monochrome', '512x512')).toBeDefined();
  });

  it('gives the maskable icon its own file with an opaque background up to the edge', () => {
    const maskable = manifest.icons.find((icon) => icon.purpose === 'maskable');
    const others = manifest.icons.filter((icon) => icon !== maskable).map((icon) => icon.src);
    expect(others).not.toContain(maskable?.src);
    // PNG colour type 2 = RGB without alpha: nothing can be transparent.
    expect(pngHeader(maskable?.src ?? '').colorType).toBe(2);
  });

  it('ships the monochrome icon with an alpha channel so the system can tint it', () => {
    const monochrome = manifest.icons.find((icon) => icon.purpose === 'monochrome');
    // PNG colour type 6 = RGBA, 4 = grey + alpha. Without alpha the system would tint a solid square.
    expect([4, 6]).toContain(pngHeader(monochrome?.src ?? '').colorType);
  });
});

describe('PWA manifest screenshots', () => {
  const screenshots = manifest.screenshots ?? [];
  const byFormFactor = (factor: string) => screenshots.filter((s) => s.form_factor === factor);

  it('offers both wide and narrow pictures within the browser limit of eight', () => {
    expect(byFormFactor('wide').length).toBeGreaterThanOrEqual(1);
    expect(byFormFactor('narrow').length).toBeGreaterThanOrEqual(1);
    expect(screenshots.length).toBeLessThanOrEqual(8);
  });

  it('declares each picture exactly as the file is: size, type, form factor and a label', () => {
    for (const shot of screenshots) {
      const header = pngHeader(shot.src);
      const size = declaredSize(shot.sizes);
      expect({ width: header.width, height: header.height }, shot.src).toEqual(size);
      expect(shot.type).toBe('image/png');
      expect(shot.label?.trim().length, `${shot.src} needs a label`).toBeGreaterThan(10);
      // Chromium rejects pictures under 320 px, over 3840 px or with an aspect ratio above 2.3.
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(320);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(3840);
      expect(
        Math.max(size.width, size.height) / Math.min(size.width, size.height),
      ).toBeLessThanOrEqual(2.3);
      // Only the two values browsers know: anything else would silently count as narrow.
      expect(['wide', 'narrow']).toContain(shot.form_factor);
      if (shot.form_factor === 'wide') expect(size.width).toBeGreaterThan(size.height);
      else expect(size.height).toBeGreaterThan(size.width);
    }
  });

  it('uses one size per form factor so the install dialog shows an even gallery', () => {
    for (const factor of ['wide', 'narrow']) {
      expect(new Set(byFormFactor(factor).map((s) => s.sizes)).size, factor).toBe(1);
    }
  });

  it('is kept out of the offline precache', () => {
    const viteConfig = readFileSync('vite.config.ts', 'utf8');
    const ignores = viteConfig.slice(viteConfig.indexOf('globIgnores'));
    expect(ignores.slice(0, ignores.indexOf(']'))).toContain("'**/screenshots/**'");
  });
});

describe('PWA manifest deployment parity', () => {
  it('uses image paths relative to the manifest, so one file serves a subpath and a root deployment', () => {
    const manifestUrl = new URL('https://example.test/app/manifest.json');
    for (const asset of [...manifest.icons, ...(manifest.screenshots ?? [])]) {
      expect(asset.src, asset.src).not.toMatch(/^(\/|[a-z]+:)/i);
      // A parent segment would leave the folder the manifest is served from.
      expect(asset.src, asset.src).not.toContain('..');
      expect(new URL(asset.src, manifestUrl).pathname.startsWith('/app/'), asset.src).toBe(true);
    }
  });

  it('keeps identity, scope and every entry URL inside the scope', () => {
    expect(manifest.id).toBe(manifest.scope);
    const urls = [
      manifest.start_url,
      manifest.share_target?.action,
      ...(manifest.shortcuts ?? []).map((s) => s.url),
      ...(manifest.protocol_handlers ?? []).map((p) => p.url),
    ];
    for (const url of urls) expect(url?.startsWith(manifest.scope), String(url)).toBe(true);
  });

  it('stays valid after the root-deployment rewrite that scripts/sync-deploy-base.mjs applies', () => {
    // Same function the script calls, so a change to the rewrite rule is caught here.
    const rooted = JSON.parse(rewriteDeployBase(manifestText, '/')) as Manifest;
    expect(rooted.id).toBe('/');
    expect(rooted.scope).toBe('/');
    expect(rooted.start_url.startsWith('/')).toBe(true);
    expect(JSON.stringify(rooted)).not.toContain('WorldScript-Studio');
    expect(rooted.icons).toEqual(manifest.icons);
    expect(rooted.screenshots).toEqual(manifest.screenshots);
  });
});

describe('PWA manifest declares only what the product honours', () => {
  it('allows any orientation and prefers the web app', () => {
    expect(manifest.orientation).toBe('any');
    expect(manifest.prefer_related_applications).toBe(false);
  });

  it('has no empty placeholder metadata', () => {
    // An empty related_applications or iarc_rating_id is a declaration without substance.
    if (manifest.related_applications !== undefined) {
      expect(manifest.related_applications.length).toBeGreaterThan(0);
      for (const app of manifest.related_applications) {
        expect(app.platform, 'related application needs a platform').toBeTruthy();
        expect(app.id ?? app.url, 'related application needs a real id or url').toBeTruthy();
      }
    }
    if (manifest.iarc_rating_id !== undefined) expect(manifest.iarc_rating_id).not.toBe('');
  });

  it('only declares file handlers that point inside the scope and accept something', () => {
    for (const handler of manifest.file_handlers ?? []) {
      expect(handler.action?.startsWith(manifest.scope)).toBe(true);
      expect(Object.keys(handler.accept ?? {}).length).toBeGreaterThan(0);
    }
  });
});

describe('Optional 3D rehearsal chunk precache and modulePreload policy (#1561)', () => {
  it('excludes Rolldown webgl2StageRenderer and scene-rehearsal-3d chunks from default PWA precache while keeping 2D offline', () => {
    const viteConfig = readFileSync('vite.config.ts', 'utf8');
    const ignoresBlock = viteConfig.slice(viteConfig.indexOf('globIgnores'));
    const ignores = ignoresBlock.slice(0, ignoresBlock.indexOf(']'));
    expect(ignores).toContain("'**/scene-rehearsal-3d*'");
    expect(ignores).toContain("'**/webgl2StageRenderer*'");
    expect(ignores).toContain("'**/webgl2GlobeRenderer*'");
    expect(ignores).toContain("'**/webgl2Canvas*'");
    expect(ignores).not.toContain('SceneRehearsalModal');
  });

  it('prevents speculative modulePreload of lazy 2D/3D scene rehearsal chunks', () => {
    const filtered = filterModulePreloadDependencies('assets/ManuscriptView-abc.js', [
      'assets/index-123.js',
      'assets/SceneRehearsalModal-BQkCd_Jt.js',
      'assets/webgl2StageRenderer-D7bb1C9A.js',
      'assets/scene-rehearsal-3d-xyz.js',
      'assets/webgl2Canvas-abc.js',
      'assets/webgl2GlobeRenderer-abc.js',
    ]);
    expect(filtered).toEqual(['assets/index-123.js']);
  });
});
