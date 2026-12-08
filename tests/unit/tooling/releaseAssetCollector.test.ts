// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  name?: string;
  run?: string;
}

const STEP = 'Collect and require the complete installer, updater, SBOM, and notices matrix';
const workflow = parse(readFileSync('.github/workflows/tauri-build.yml', 'utf8')) as {
  jobs: Record<string, { steps?: Step[] }>;
};
const run = String(workflow.jobs['release']?.steps?.find((step) => step.name === STEP)?.run);

const BUNDLE = 'src-tauri/target/release/bundle';
const LINUX = 'downloaded/tauri-bundle-ubuntu-22.04';
const WINDOWS = 'downloaded/tauri-bundle-windows-latest';
const MAC = 'downloaded/tauri-bundle-macos-latest';

// What the three bundle legs publish for v9.9.9, as artifact path → release asset name.
const PUBLISHED = {
  [`${LINUX}/${BUNDLE}/appimage/WorldScript Studio_9.9.9_amd64.AppImage`]:
    'WorldScript Studio_9.9.9_amd64.AppImage',
  [`${LINUX}/${BUNDLE}/appimage/WorldScript Studio_9.9.9_amd64.AppImage.sig`]:
    'WorldScript Studio_9.9.9_amd64.AppImage.sig',
  [`${LINUX}/${BUNDLE}/deb/WorldScript Studio_9.9.9_amd64.deb`]:
    'WorldScript Studio_9.9.9_amd64.deb',
  [`${LINUX}/${BUNDLE}/rpm/WorldScript Studio-9.9.9-1.x86_64.rpm`]:
    'WorldScript Studio-9.9.9-1.x86_64.rpm',
  [`${LINUX}/third-party/worldscript-studio-9.9.9-x86_64-unknown-linux-gnu.cdx.json`]:
    'worldscript-studio-9.9.9-x86_64-unknown-linux-gnu.cdx.json',
  [`${WINDOWS}/${BUNDLE}/msi/WorldScript Studio_9.9.9_x64_en-US.msi`]:
    'WorldScript Studio_9.9.9_x64_en-US.msi',
  [`${WINDOWS}/${BUNDLE}/nsis/WorldScript Studio_9.9.9_x64-setup.exe`]:
    'WorldScript Studio_9.9.9_x64-setup.exe',
  [`${WINDOWS}/${BUNDLE}/nsis/WorldScript Studio_9.9.9_x64-setup.exe.sig`]:
    'WorldScript Studio_9.9.9_x64-setup.exe.sig',
  [`${MAC}/${BUNDLE}/dmg/WorldScript Studio_9.9.9_aarch64.dmg`]:
    'WorldScript Studio_9.9.9_aarch64.dmg',
  [`${MAC}/${BUNDLE}/macos/WorldScript Studio.app.tar.gz`]: 'WorldScript Studio.app.tar.gz',
  [`${MAC}/${BUNDLE}/macos/WorldScript Studio.app.tar.gz.sig`]: 'WorldScript Studio.app.tar.gz.sig',
  [`${MAC}/third-party/worldscript-studio-9.9.9-aarch64-apple-darwin.third-party-notices.txt`]:
    'worldscript-studio-9.9.9-aarch64-apple-darwin.third-party-notices.txt',
};

// Files the bundlers leave below a bundle/<kind>/ directory; none of them is a release asset.
const SCRATCH = [
  // Tauri 2.13 keeps the AppImage bundler's tools next to the AppImage.
  `${LINUX}/${BUNDLE}/appimage/tools/linuxdeploy-07333c6-x86_64.AppImage`,
  `${LINUX}/${BUNDLE}/appimage/tools/linuxdeploy-plugin-appimage.AppImage`,
  `${LINUX}/${BUNDLE}/appimage/WorldScript Studio.AppDir/usr/lib/plugin.so`,
  `${LINUX}/${BUNDLE}/deb/WorldScript Studio_9.9.9_amd64/data/usr/bin/worldscript-studio`,
  `${MAC}/${BUNDLE}/macos/WorldScript Studio.app/Contents/MacOS/worldscript-studio`,
];

// Runs the shipped step for tag v9.9.9; `node` is a stand-in for the asset guard that records what was collected.
function runStep(files: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'release-collect-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'node'),
    `#!/bin/sh\necho "$*" > "${root}/guard-args.log"\nls -1 "${root}/release-assets" > "${root}/assets.log"\n`,
  );
  chmodSync(join(bin, 'node'), 0o755);
  for (const file of files) {
    const path = join(root, file);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, 'x');
  }
  try {
    const result = spawnSync('bash', ['--noprofile', '--norc', '-c', run], {
      cwd: root,
      env: { PATH: `${bin}:/usr/bin:/bin`, GITHUB_REF_NAME: 'v9.9.9' },
      encoding: 'utf8',
    });
    const read = (name: string) => {
      try {
        return readFileSync(join(root, name), 'utf8').trim();
      } catch {
        return '';
      }
    };
    return {
      status: result.status,
      stdout: result.stdout,
      guardArgs: read('guard-args.log'),
      assets: read('assets.log').split('\n').filter(Boolean).sort(),
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('the release collects only the bundles Tauri writes into bundle/<kind>/', () => {
  it('collects every installer, signature, SBOM and notices file, and no bundler scratch file', () => {
    const result = runStep([...Object.keys(PUBLISHED), ...SCRATCH]);
    expect(result.status).toBe(0);
    expect(result.assets).toEqual(Object.values(PUBLISHED).sort());
    expect(result.guardArgs).toBe('scripts/release-assets-guard.mjs assets 9.9.9 release-assets');
  });

  // The guard checks names only, so a same-named file elsewhere in an artifact must not stand in for a missing bundle output.
  it('collects no installer from outside bundle/<kind>/', () => {
    const deb = `${LINUX}/${BUNDLE}/deb/WorldScript Studio_9.9.9_amd64.deb`;
    const strays = [
      `${LINUX}/WorldScript Studio_9.9.9_amd64.deb`,
      `${LINUX}/third-party/WorldScript Studio_9.9.9_amd64.deb`,
      `${LINUX}/${BUNDLE}/WorldScript Studio_9.9.9_amd64.deb`,
    ];
    const result = runStep([...Object.keys(PUBLISHED).filter((file) => file !== deb), ...strays]);
    expect(result.status).toBe(0);
    expect(result.assets).not.toContain('WorldScript Studio_9.9.9_amd64.deb');
    expect(result.assets).toEqual(
      Object.values(PUBLISHED)
        .filter((name) => name !== 'WorldScript Studio_9.9.9_amd64.deb')
        .sort(),
    );
  });

  it('still refuses two legs that publish the same asset name', () => {
    const result = runStep([
      `${MAC}/${BUNDLE}/dmg/WorldScript Studio_9.9.9_aarch64.dmg`,
      `downloaded/tauri-bundle-macos-26-intel/${BUNDLE}/dmg/WorldScript Studio_9.9.9_aarch64.dmg`,
    ]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      '::error::duplicate release asset name: WorldScript Studio_9.9.9_aarch64.dmg',
    );
  });
});

describe('the bundler builds exactly the formats the release publishes', () => {
  // `"all"` would follow every format a Tauri release adds; Tauri 2.13 added pacman, which no release ships.
  it('lists the targets explicitly', () => {
    const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      bundle: { targets: unknown };
    };
    expect(config.bundle.targets).toEqual(['appimage', 'deb', 'rpm', 'msi', 'nsis', 'app', 'dmg']);
  });
});
