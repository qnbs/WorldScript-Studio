// @vitest-environment node
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';
import type {
  CargoMetadata,
  InventoryComponent,
  InventoryContext,
  PnpmLockfile,
} from '../../../scripts/generate-third-party-inventory.d.mts';
import {
  canonicalLicenseTexts,
  classifyComponents,
  collectJsComponents,
  collectRustComponents,
  collectWorkspaceCopies,
  isAutoAccepted,
  licenseEntry,
  licenseIdsOf,
  linkedWorkspaceDirectories,
  normalizeLicenseExpression,
  packageUrl,
  productionPackageKeys,
  renderNotices,
  renderSbom,
} from '../../../scripts/generate-third-party-inventory.mjs';

const REPOSITORY = resolve(__dirname, '../../..');

const context: InventoryContext = {
  version: '1.29.0',
  license: 'MIT',
  commit: 'a'.repeat(40),
  target: 'x86_64-unknown-linux-gnu',
  timestamp: '2026-09-29T00:00:00.000Z',
};

/** SHA-256 of the license files as published by the original projects, see VENDOR-FORKS.md. */
const APACHE_2 = '0cec06e0e55fbc3dc5cee4fca9b607f66cb8f4e4dbcf3b3c013594dd156732e9';
const UPSTREAM_LICENSES: Record<string, Record<string, string>> = {
  'packages/collab-transport': {
    LICENSE: '9fb04eb84bfd2267cc3153612920ef6d895fb56151131181cf22a5fdb6f77e29',
  },
  'src-tauri/vendor/tauri-plugin-notification': {
    'LICENSE_APACHE-2.0': APACHE_2,
    LICENSE_MIT: '89ff9689dcf9dd53968785d05a26f7898bb169dbfcada8d032b3e68cf0d55607',
  },
  'src-tauri/vendor/tauri-plugin-single-instance': {
    'LICENSE_APACHE-2.0': APACHE_2,
    LICENSE_MIT: 'b7f455413bfe5f9d7da501a4468d4c5f866a432c325947e98cc9535e8b26cd6d',
  },
};

function licenseHashes(directory: string): Record<string, string> {
  const files = readdirSync(join(REPOSITORY, directory)).filter((name) => /^LICENSE/.test(name));
  return Object.fromEntries(
    files.map((name) => {
      const bytes = readFileSync(join(REPOSITORY, directory, name));
      return [name, createHash('sha256').update(bytes).digest('hex')];
    }),
  );
}

function component(overrides: Partial<InventoryComponent>): InventoryComponent {
  return {
    ecosystem: 'npm',
    name: 'demo',
    version: '1.0.0',
    license: 'MIT',
    homepage: null,
    texts: [{ file: 'LICENSE', text: 'MIT text' }],
    ...overrides,
  };
}

describe('license expressions', () => {
  it('normalizes legacy slash syntax and a wrapping parenthesis pair only', () => {
    expect(normalizeLicenseExpression('MIT/Apache-2.0')).toBe('MIT OR Apache-2.0');
    expect(normalizeLicenseExpression('(MPL-2.0 OR Apache-2.0)')).toBe('MPL-2.0 OR Apache-2.0');
    expect(normalizeLicenseExpression('(MIT OR Apache-2.0) AND Unicode-3.0')).toBe(
      '(MIT OR Apache-2.0) AND Unicode-3.0',
    );
    expect(normalizeLicenseExpression('(MIT) AND (ISC)')).toBe('(MIT) AND (ISC)');
  });

  it('treats absent, unknown and UNLICENSED metadata as unclassified', () => {
    expect(normalizeLicenseExpression(undefined)).toBeNull();
    expect(normalizeLicenseExpression('  ')).toBeNull();
    expect(normalizeLicenseExpression('UNLICENSED')).toBeNull();
    expect(normalizeLicenseExpression('SEE LICENSE IN LICENSE.md')).toBeNull();
  });

  it('auto-accepts only expressions satisfiable with permissive licenses', () => {
    expect(isAutoAccepted('MIT OR GPL-3.0-or-later')).toBe(true);
    expect(isAutoAccepted('(MIT OR Apache-2.0) AND Unicode-3.0')).toBe(true);
    expect(isAutoAccepted('Apache-2.0 WITH LLVM-exception')).toBe(true);
    expect(isAutoAccepted('MIT AND LGPL-3.0-or-later')).toBe(false);
    expect(isAutoAccepted('MPL-2.0')).toBe(false);
    expect(isAutoAccepted('BSD')).toBe(false);
  });

  it('emits SPDX ids only for known identifiers', () => {
    expect(licenseEntry('MIT')).toEqual([{ license: { id: 'MIT' } }]);
    expect(licenseEntry('OFL-1.1')).toEqual([{ license: { id: 'OFL-1.1' } }]);
    expect(licenseEntry('BSD')).toEqual([{ license: { name: 'BSD' } }]);
    expect(licenseEntry('MIT OR Apache-2.0')).toEqual([{ expression: 'MIT OR Apache-2.0' }]);
  });

  it('encodes scoped npm package URLs', () => {
    expect(packageUrl('npm', '@ai-sdk/gateway', '4.0.81')).toBe('pkg:npm/%40ai-sdk/gateway@4.0.81');
    expect(packageUrl('cargo', 'serde', '1.0.0')).toBe('pkg:cargo/serde@1.0.0');
  });
});

const pkg = (id: string, overrides: Partial<CargoMetadata['packages'][number]> = {}) => ({
  id,
  name: id,
  version: '1.0.0',
  source: 'registry+https://github.com/rust-lang/crates.io-index',
  license: 'MIT',
  manifest_path: `/registry/${id}/Cargo.toml`,
  targets: [{ kind: ['lib'] }],
  ...overrides,
});

describe('component collection', () => {
  it('follows only normal edges, never through a proc-macro, and skips first-party crates', () => {
    const normal = [{ kind: null }];
    const metadata: CargoMetadata = {
      packages: [
        pkg('app', { source: null, manifest_path: '/repo/src-tauri/Cargo.toml' }),
        pkg('linked'),
        pkg('transitive', { license: 'MIT/Apache-2.0' }),
        pkg('macro', { targets: [{ kind: ['proc-macro'] }] }),
        pkg('macro-helper'),
        pkg('shared'),
        pkg('dev-only'),
        pkg('build-only'),
        pkg('first-party', { source: null, manifest_path: '/repo/crates/first/Cargo.toml' }),
      ],
      resolve: {
        root: 'app',
        nodes: [
          {
            id: 'app',
            deps: [
              { pkg: 'linked', dep_kinds: normal },
              { pkg: 'macro', dep_kinds: normal },
              { pkg: 'first-party', dep_kinds: normal },
              { pkg: 'dev-only', dep_kinds: [{ kind: 'dev' }] },
              { pkg: 'build-only', dep_kinds: [{ kind: 'build' }] },
            ],
          },
          {
            id: 'linked',
            deps: [
              { pkg: 'transitive', dep_kinds: normal },
              { pkg: 'shared', dep_kinds: normal },
            ],
          },
          { id: 'transitive', deps: [] },
          {
            id: 'macro',
            deps: [
              { pkg: 'macro-helper', dep_kinds: normal },
              { pkg: 'shared', dep_kinds: normal },
            ],
          },
          { id: 'macro-helper', deps: [] },
          { id: 'shared', deps: [] },
          { id: 'dev-only', deps: [] },
          { id: 'build-only', deps: [] },
          { id: 'first-party', deps: [] },
        ],
      },
    };
    const seen: Array<string | undefined> = [];
    const result = collectRustComponents(
      metadata,
      (directory) => {
        seen.push(directory);
        return [];
      },
      '/repo',
    );
    // macro-helper is reachable only through the proc-macro; shared is also linked via `linked`.
    expect(result.map((entry) => entry.name).sort()).toEqual(['linked', 'shared', 'transitive']);
    expect(result.find((entry) => entry.name === 'transitive')?.license).toBe('MIT OR Apache-2.0');
    expect(seen.sort()).toEqual(['/registry/linked', '/registry/shared', '/registry/transitive']);
  });

  const localCrates = (manifestPath: string): CargoMetadata => ({
    packages: [
      pkg('app', { source: null, manifest_path: '/repo/src-tauri/Cargo.toml' }),
      pkg('local', { source: null, manifest_path: manifestPath, version: '2.5.5' }),
    ],
    resolve: {
      root: 'app',
      nodes: [
        { id: 'app', deps: [{ pkg: 'local', dep_kinds: [{ kind: null }] }] },
        { id: 'local', deps: [] },
      ],
    },
  });

  // #1597: cargo reports a copied plugin exactly like the project's own crates, without a source.
  it('lists a copied foreign crate, leaves out an own one, and refuses an unknown place', () => {
    const texts = () => [{ file: 'LICENSE_MIT', text: 'Copyright Tauri' }];
    const collect = (path: string) => collectRustComponents(localCrates(path), texts, '/repo');
    expect(collect('/repo/crates/local/Cargo.toml')).toEqual([]);
    const [copy, ...others] = collect('/repo/src-tauri/vendor/local/Cargo.toml');
    expect(others).toEqual([]);
    expect(copy?.copy?.directory).toBe('src-tauri/vendor/local');
    expect(() => collect('/repo/somewhere/local/Cargo.toml')).toThrow(/who owns the local crate/);

    const notices = renderNotices(copy ? [copy] : [], context);
    expect(notices).toContain('Modified copy, kept in the WorldScript Studio repository');
    expect(notices).toContain('Copyright Tauri');
    const [entry] = JSON.parse(renderSbom(copy ? [copy] : [], context)).components;
    expect(entry.purl).toBe('pkg:cargo/local@2.5.5');
    expect(entry.pedigree.notes).toContain('src-tauri/vendor/local');
  });

  it('names the original of every copied package in this repository, with its license text', () => {
    const read = (file: string) => readFileSync(join(REPOSITORY, file), 'utf8');
    const lockfile = parseAllDocuments(read('pnpm-lock.yaml'))
      .map((document) => document.toJS() as PnpmLockfile)
      .find((document) => document?.importers);
    const linked = linkedWorkspaceDirectories(lockfile ?? {});
    expect(linked).toContain('packages/collab-transport');
    const copies = collectWorkspaceCopies(linked, (directory) =>
      JSON.parse(read(`${directory}/package.json`)),
    );
    expect(copies.map(({ name, version, license }) => [name, version, license])).toEqual([
      ['y-webrtc', '10.3.0', 'MIT'],
    ]);
    expect(copies[0]?.texts[0]?.text).toContain('Copyright (c) 2014 Kevin Jahns');

    const vendored = readdirSync(join(REPOSITORY, 'src-tauri/vendor'));
    expect(vendored.length).toBeGreaterThan(0);
    for (const directory of [
      'packages/collab-transport',
      ...vendored.map((name) => `src-tauri/vendor/${name}`),
    ]) {
      expect(read('VENDOR-FORKS.md')).toContain(`\`${directory}\``);
      expect(licenseHashes(directory)).toEqual(UPSTREAM_LICENSES[directory]);
    }
  });

  it('reads each npm version from its own store directory', () => {
    const read: Array<string | undefined> = [];
    const result = collectJsComponents(
      {
        MIT: [
          {
            name: '@scope/pkg',
            versions: ['1.0.0', '2.0.0'],
            paths: [
              '/nm/.pnpm/@scope+pkg@1.0.0-beta/node_modules/@scope/pkg',
              '/nm/.pnpm/@scope+pkg@2.0.0_peer/node_modules/@scope/pkg',
              '/nm/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg',
            ],
            license: 'MIT',
          },
        ],
      },
      (directory) => {
        read.push(directory);
        return [];
      },
    );
    expect(result.map((entry) => entry.version)).toEqual(['1.0.0', '2.0.0']);
    expect(read).toEqual([
      '/nm/.pnpm/@scope+pkg@1.0.0/node_modules/@scope/pkg',
      '/nm/.pnpm/@scope+pkg@2.0.0_peer/node_modules/@scope/pkg',
    ]);
  });

  it('keeps only the npm versions the shipped set accepts', () => {
    const result = collectJsComponents(
      {
        MIT: [
          { name: 'kept', versions: ['1.0.0', '2.0.0'], paths: [], license: 'MIT' },
          { name: 'dev-only', versions: ['1.0.0'], paths: [], license: 'MIT' },
        ],
      },
      () => [],
      (name, version) => `${name}@${version}` === 'kept@2.0.0',
    );
    expect(result.map((entry) => `${entry.name}@${entry.version}`)).toEqual(['kept@2.0.0']);
  });
});

describe('production package set from the lockfile', () => {
  const lockfile: PnpmLockfile = {
    importers: {
      '.': {
        dependencies: {
          app: { version: '1.0.0(peer@2.0.0)' },
          core: { version: 'link:packages/core' },
          aliased: { version: 'target@3.0.0' },
        },
        devDependencies: { tool: { version: '1.0.0' } },
      },
      'packages/core': { optionalDependencies: { runtime: { version: '4.0.0' } } },
      'packages/unlinked': { dependencies: { stray: { version: '1.0.0' } } },
    },
    snapshots: {
      'app@1.0.0(peer@2.0.0)': {
        dependencies: { peer: '2.0.0' },
        optionalDependencies: { canvas: '5.0.0' },
      },
      'peer@2.0.0': {},
      'canvas@5.0.0': { dependencies: { deep: '6.0.0' } },
      'deep@6.0.0': {},
      'target@3.0.0': null,
      'runtime@4.0.0': {},
      'tool@1.0.0': { dependencies: { 'tool-dep': '1.0.0' } },
      'tool-dep@1.0.0': {},
      'stray@1.0.0': {},
    },
  };

  it('follows dependencies, optional dependencies and linked workspace packages only', () => {
    expect([...productionPackageKeys(lockfile)].sort()).toEqual([
      'app@1.0.0',
      'canvas@5.0.0',
      'deep@6.0.0',
      'peer@2.0.0',
      'runtime@4.0.0',
      'target@3.0.0',
    ]);
  });

  it('covers every runtime dependency the app and its linked workspace packages declare', () => {
    const root = join(__dirname, '..', '..', '..');
    const real = parseAllDocuments(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'))
      .map((document) => document.toJS())
      .find((document) => document?.importers) as PnpmLockfile;
    const shippedNames = new Set(
      [...productionPackageKeys(real)].map((key) => key.slice(0, key.lastIndexOf('@'))),
    );
    type Manifest = {
      name: string;
      dependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const readManifest = (path: string): Manifest =>
      JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8'));
    const workspace = new Map(
      readdirSync(join(root, 'packages')).map((dir) => {
        const manifest = readManifest(join('packages', dir));
        return [manifest.name, manifest] as const;
      }),
    );
    // Every workspace package the app links, transitively, and the external packages they declare.
    const linked = new Set<string>();
    const expected = new Set<string>();
    const visit = (manifest: Manifest) => {
      const runtime = { ...manifest.dependencies, ...manifest.optionalDependencies };
      for (const [name, spec] of Object.entries(runtime)) {
        const member = spec.startsWith('workspace:') ? workspace.get(name) : undefined;
        if (!member) expected.add(name);
        else if (!linked.has(name)) {
          linked.add(name);
          visit(member);
        }
      }
    };
    visit(readManifest('.'));
    expect([...linked]).toEqual(
      expect.arrayContaining(['@domain/ai-core', '@domain/collab-transport']),
    );
    expect(expected).toContain('@mlc-ai/web-llm');
    expect(expected).toContain('simple-peer');
    expect([...expected].filter((name) => !shippedNames.has(name))).toEqual([]);
  });
});

describe('classification and rendering', () => {
  const components = [
    component({ name: 'zeta', texts: [{ file: 'LICENSE', text: 'shared text' }] }),
    component({ name: 'alpha', texts: [{ file: 'LICENSE', text: 'shared text' }] }),
    component({ name: 'lib', ecosystem: 'cargo', license: 'LGPL-3.0-or-later', texts: [] }),
  ];

  it('separates unclassified, review and missing-text components', () => {
    expect(classifyComponents([...components, component({ name: 'bare', license: null })])).toEqual(
      {
        unclassified: ['npm:bare@1.0.0'],
        review: ['cargo:lib@1.0.0 (LGPL-3.0-or-later)'],
        missingText: ['cargo:lib@1.0.0 (LGPL-3.0-or-later)'],
        withoutAnyText: [],
      },
    );
  });

  it('renders sorted notices with each identical license text printed once', () => {
    const notices = renderNotices(components, context);
    expect(notices.indexOf('npm:alpha@1.0.0')).toBeLessThan(notices.indexOf('npm:zeta@1.0.0'));
    expect(notices.match(/shared text/g)).toHaveLength(1);
    expect(notices).toContain('[LICENSE: identical to the text printed for npm:alpha@1.0.0]');
    expect(notices).toContain('not a legal opinion');
    expect(renderNotices([...components].reverse(), context)).toBe(notices);
  });

  it('renders a deterministic CycloneDX document bound to commit and target', () => {
    const sbom = JSON.parse(renderSbom(components, context));
    expect(sbom.bomFormat).toBe('CycloneDX');
    expect(sbom.specVersion).toBe('1.5');
    expect(sbom.metadata.timestamp).toBe(context.timestamp);
    // The license of the app follows its metadata, so a change of license cannot miss the SBOM.
    expect(sbom.metadata.component.licenses).toEqual([{ license: { id: 'MIT' } }]);
    const legacy = JSON.parse(renderSbom(components, { ...context, license: 'MIT/Apache-2.0' }));
    expect(legacy.metadata.component.licenses).toEqual([{ expression: 'MIT OR Apache-2.0' }]);
    const relicensed = JSON.parse(renderSbom(components, { ...context, license: 'Apache-2.0' }));
    expect(relicensed.metadata.component.licenses).toEqual([{ license: { id: 'Apache-2.0' } }]);
    expect(sbom.metadata.properties).toContainEqual({
      name: 'worldscript:commit',
      value: context.commit,
    });
    expect(sbom.components.map((entry: { purl: string }) => entry.purl)).toEqual([
      'pkg:cargo/lib@1.0.0',
      'pkg:npm/alpha@1.0.0',
      'pkg:npm/zeta@1.0.0',
    ]);
    expect(renderSbom([...components].reverse(), context)).toBe(renderSbom(components, context));
    expect(
      JSON.parse(renderSbom(components, { ...context, target: 'aarch64-apple-darwin' }))
        .serialNumber,
    ).not.toBe(sbom.serialNumber);
  });
});

// #575: a package that ships no license file gets the pinned canonical SPDX text of its licenses.
describe('canonical license texts for packages without a license file (#575)', () => {
  const canonical: Record<string, string> = {
    MIT: 'canonical MIT text',
    'Apache-2.0': 'canonical Apache text',
  };
  const fakeCanonical = (id: string) => canonical[id] ?? null;

  it.each([
    ['MIT', ['MIT']],
    ['Zlib OR Apache-2.0 OR MIT', ['Zlib', 'Apache-2.0', 'MIT']],
    ['(MIT AND ISC)', ['MIT', 'ISC']],
    ['Apache-2.0 WITH LLVM-exception', ['Apache-2.0']],
  ])('reads the license ids of %s', (expression, ids) => {
    expect(licenseIdsOf(expression)).toEqual(ids);
  });

  it('adds the canonical text and metadata authors only where the package ships none', () => {
    const notices = renderNotices(
      [
        component({ name: 'bare-a', texts: [], authors: ['Jane Doe <jane@example.org>'] }),
        component({ name: 'bare-b', texts: [] }),
        component({ name: 'own', texts: [{ file: 'LICENSE', text: 'own MIT text' }] }),
      ],
      context,
      fakeCanonical,
    );
    expect(notices.match(/canonical MIT text/g)).toHaveLength(1);
    expect(
      notices.match(/\[canonical SPDX text of MIT; the package ships no license file/g),
    ).toHaveLength(2);
    expect(notices).toContain(
      '[canonical SPDX text of MIT; the package ships no license file: identical to the text printed for npm:bare-a@1.0.0]',
    );
    expect(notices).toContain('Copyright holders (package metadata): Jane Doe <jane@example.org>');
    expect(notices).toContain('own MIT text');
    expect(notices).toContain('Source code of the MPL-2.0 components is available');
  });

  it('still adds the canonical text when the package ships only a NOTICE file', () => {
    const noticeOnly = component({
      name: 'notice-only',
      license: 'Apache-2.0',
      texts: [{ file: 'NOTICE', text: 'notice-only attribution' }],
    });
    expect(classifyComponents([noticeOnly], fakeCanonical).missingText).toEqual([
      'npm:notice-only@1.0.0 (Apache-2.0)',
    ]);
    const notices = renderNotices([noticeOnly], context, fakeCanonical);
    expect(notices).toContain('notice-only attribution');
    expect(notices).toContain('canonical Apache text');
    expect(notices).toContain('canonical SPDX text included below where one is pinned');
  });

  it('lists a package whose license has no canonical text as without any license text', () => {
    const result = classifyComponents(
      [
        component({ name: 'bare', texts: [] }),
        component({ name: 'duckish', license: 'BSD', texts: [] }),
        component({ name: 'own' }),
      ],
      fakeCanonical,
    );
    expect(result.missingText).toEqual(['npm:bare@1.0.0 (MIT)', 'npm:duckish@1.0.0 (BSD)']);
    expect(result.withoutAnyText).toEqual(['npm:duckish@1.0.0 (BSD)']);
  });

  it('reads canonical texts only from the pinned directory', () => {
    expect(canonicalLicenseTexts('../../package.json')).toEqual([]);
    expect(canonicalLicenseTexts('MIT')[0]?.text).toContain('Permission is hereby granted');
    expect(canonicalLicenseTexts('Zlib OR Apache-2.0 OR MIT')).toHaveLength(3);
  });

  it('pins every vendored canonical text by SHA-256 to a tagged SPDX release', () => {
    const dir = join(__dirname, '../../../config/license-texts');
    const source = JSON.parse(readFileSync(join(dir, 'SOURCE.json'), 'utf8')) as {
      tag: string;
      sha256: Record<string, string>;
    };
    const ids = readdirSync(dir)
      .filter((file) => file.endsWith('.txt'))
      .map((file) => file.slice(0, -'.txt'.length))
      .sort();
    expect(ids).toEqual(Object.keys(source.sha256).sort());
    for (const id of ids) {
      const digest = createHash('sha256')
        .update(readFileSync(join(dir, `${id}.txt`)))
        .digest('hex');
      expect(digest, id).toBe(source.sha256[id]);
    }
    expect(source.tag).toMatch(/^v\d+\.\d+\.\d+$/);
  });
});
