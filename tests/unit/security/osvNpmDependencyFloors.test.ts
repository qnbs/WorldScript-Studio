import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  type AffectedRule,
  compareNumericVersionTriples,
  isAffected,
  type Lockfile,
  parentPackages,
  parseKey,
  productionReachable,
} from './lockfileGraph';

type PackageManifest = {
  dependencies?: Record<string, string>;
};

type WorkspaceConfig = {
  overrides?: Record<string, string>;
  patchedDependencies?: Record<string, string>;
};

function resolvedVersions(packageName: string): string[] {
  return Object.keys(lockfile.packages ?? {})
    .filter((key) => key.startsWith(`${packageName}@`))
    .map((key) => key.slice(packageName.length + 1));
}

function referencesResolvedVersion(reference: string, versions: string[]): boolean {
  return versions.some((version) => reference === version || reference.startsWith(`${version}(`));
}

// The expiry the owner approved for every remaining OSV waiver on 2026-12-23 (#1163, #1164).
const WAIVER_EXPIRY = '2027-04-30T00:00:00Z';
// The reviewed advisories; any other ID needs its own review before it may be waived.
// Requalified 2026-11-11, except RUSTSEC-2026-0543, which was reviewed and added on 2026-12-07 (#1163).
// GHSA-gcqx-w48m-w2h4 (deepmerge) left the set on 2026-12-07: the advisory was withdrawn on 2026-11-16.
// RUSTSEC-2024-0429 (glib) and RUSTSEC-2024-0370 (proc-macro-error) left it on 2026-12-08: the Tauri 2.13 line removed both crates' affected versions (#573).
// GHSA-c6wh-w8c3-cv3g (glob) left it on 2026-12-21: the advisory's range was narrowed to >=14.0.0 <14.0.6, and no locked copy is in it.
// GHSA-mrhx-c7xc-m3w5 (zod 3) left it on 2026-12-23 with the Codecov bundle plugin (#1163).
// The four glob and minimatch advisories left it on 2026-12-23: overrides moved every affected copy to a fixed major (#1163).
// RUSTSEC-2026-0370/-0371/-0372 left it on 2026-12-27: Core dropped keyring/zbus and Tauri Linux D-Bus plugins moved to zbus >= 6.9.0 (#1571).
const REQUALIFIED_WAIVER_IDS = ['RUSTSEC-2026-0543'];

// Active `ignoreUntil` values of one [[IgnoredVulns]] block. OSV reads only uncommented keys, so a commented-out line must not satisfy the expiry check.
// The waiver file uses single-line strings only. A multi-line string (""" or ''') could hide a key-like line or an escaped delimiter, so the guard fails closed instead of parsing TOML string escapes.
const MULTILINE_STRING = /"""|'''/;

function activeIgnoreUntil(block: string): string[] {
  if (MULTILINE_STRING.test(block)) {
    throw new Error('multi-line TOML strings are not supported in OSV waiver blocks');
  }
  return block
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !line.startsWith('#'))
    .flatMap((line) => {
      const value = /^ignoreUntil\s*=\s*"([^"]*)"\s*(?:#.*)?$/.exec(line)?.[1];
      return value === undefined ? [] : [value];
    });
}

const projectRoot = process.cwd();
const packageManifest = JSON.parse(
  readFileSync(resolve(projectRoot, 'package.json'), 'utf8'),
) as PackageManifest;
const workspace = parse(
  readFileSync(resolve(projectRoot, 'pnpm-workspace.yaml'), 'utf8'),
) as WorkspaceConfig;
const lockfile = parse(readFileSync(resolve(projectRoot, 'pnpm-lock.yaml'), 'utf8')) as Lockfile;

const fixedFloors = [
  { name: 'undici', minimumVersion: '7.30.4', major: '7', override: '>=7.30.4 <8' },
  { name: 'body-parser', minimumVersion: '1.20.9', major: '1', override: '>=1.20.9 <2' },
  { name: 'fast-uri', minimumVersion: '3.1.9', major: '3', override: '>=3.1.9 <4' },
  { name: 'follow-redirects', minimumVersion: '1.16.2', major: '1', override: '>=1.16.2 <2' },
  { name: 'joi', minimumVersion: '18.3.1', major: '18', override: '>=18.3.1 <19' },
  { name: 'qs', minimumVersion: '6.16.1', major: '6', override: '>=6.16.1 <7' },
  { name: 'serialize-javascript', minimumVersion: '7.1.3', major: '7', override: '>=7.1.3 <8' },
  // 2026-12-07 (#1163): GHSA-ghv9-86vm-4v8m / -m6qr-m48x-3xhh / -w3gc-668g-rf8f, -6jpm-p5cq-9q44,
  // -hrxw-jjj6-2g2j / -qm7q-q8h9-jg8q.
  { name: 'cross-spawn', minimumVersion: '7.1.1', major: '7', override: '>=7.1.1 <8' },
  { name: 'terser', minimumVersion: '5.51.3', major: '5', override: '>=5.51.3 <6' },
  { name: 'dompurify', minimumVersion: '3.5.0', major: '3', override: '>=3.5.0 <4' },
  // 2026-12-21: GHSA-wp8c-jm64-5g84.
  { name: 'parse5', minimumVersion: '8.1.1', major: '8', override: '>=8.1.1 <9' },
  // 2026-12-22, found by Snyk and unknown to OSV: CVE-2026-142183, and CVE-2026-139876 with its siblings (undici above: CVE-2026-139849 and others).
  { name: 'fflate', minimumVersion: '0.8.4', major: '0', override: '>=0.8.4 <1' },
  { name: 'axios', minimumVersion: '1.21.0', major: '1', override: '>=1.21.0 <2' },
  // 2026-12-22: GHSA-mc5p-3gj7-h877.
  { name: 'es-toolkit', minimumVersion: '1.53.1', major: '1', override: '>=1.53.1 <2' },
  // 2026-12-30: GHSA-rx28-c24h-x234 / -w7p6-25gg-jppr (ws, above -37g9-w4hg-h9qr) and -2xrw-5p2q-h55j.
  { name: 'ws', minimumVersion: '8.23.2', major: '8', override: '>=8.23.2 <9' },
  { name: 'js-yaml', minimumVersion: '4.3.3', major: '4', override: '>=4.3.3 <5' },
  // 2027-01-02: CVE-2026-119025 (PowerShell command injection in open >=7.2.0 <11.0.0; dev-only via @lhci/cli, lighthouse, storybook).
  { name: 'open', minimumVersion: '11.0.4', major: '11', override: '>=11.0.4 <12' },
];

// Reviewed 2026-11-05 (#1146). OSV filters an IgnoredVulns entry for the whole advisory, not per
// version or lockfile; these records are the fail-closed guard around that wider waiver. None is active since 2026-12-23.
const waivedAdvisories: Array<
  AffectedRule & {
    id: string;
    reviewedCopies: string[];
    reviewedParents: Record<string, string[]>;
    affectedSamples: string[];
    unaffectedSamples: string[];
  }
> = [];

// Waivers retired on 2026-12-23 (#1163). For glob and minimatch no parent's range admits the fixed major yet, so only the overrides keep these copies out.
const overriddenAdvisories: Array<
  AffectedRule & {
    id: string;
    override: [selector: string, range: string];
    affectedSamples: string[];
    unaffectedSamples: string[];
  }
> = [
  {
    id: 'GHSA-3g3m-2fjr-6pw4',
    name: 'glob',
    introduced: '9.0.0',
    fixed: '14.0.2',
    override: ['glob@>=9', '>=15.0.14 <16'],
    affectedSamples: ['9.0.0', '10.5.0', '13.0.6', '14.0.1'],
    unaffectedSamples: ['7.2.3', '8.1.0', '14.0.2', '14.0.6'],
  },
  {
    id: 'GHSA-qxr8-q827-836c',
    name: 'glob',
    introduced: '13.0.5',
    fixed: '14.0.6',
    override: ['glob@>=9', '>=15.0.14 <16'],
    affectedSamples: ['13.0.5', '13.0.6', '14.0.5'],
    unaffectedSamples: ['7.2.3', '11.1.0', '13.0.4', '14.0.6'],
  },
  {
    id: 'GHSA-ph72-6qx5-m2gq',
    name: 'glob',
    introduced: '10.4.0',
    fixed: '15.0.5',
    override: ['glob@>=9', '>=15.0.14 <16'],
    affectedSamples: ['10.4.0', '10.5.0', '14.0.9', '15.0.4'],
    unaffectedSamples: ['7.2.3', '10.3.9', '15.0.5', '15.0.10'],
  },
  {
    id: 'GHSA-w4g8-mp59-hhc3',
    name: 'glob',
    introduced: '9.2.0',
    fixed: '15.0.14',
    override: ['glob@>=9', '>=15.0.14 <16'],
    affectedSamples: ['9.2.0', '10.5.0', '14.0.6', '15.0.10', '15.0.13'],
    unaffectedSamples: ['7.2.3', '9.1.0', '15.0.14'],
  },
  {
    id: 'GHSA-g3hv-75wg-m249',
    name: 'minimatch',
    introduced: '7.0.0',
    fixed: '11.0.1',
    override: ['minimatch@>=7', '>=11.0.26 <12'],
    affectedSamples: ['7.0.0', '9.0.9', '10.2.6', '11.0.0'],
    unaffectedSamples: ['3.1.5', '5.1.9', '6.2.0', '11.0.1'],
  },
  {
    id: 'GHSA-c859-jr93-m5j4',
    name: 'minimatch',
    introduced: '7.4.0',
    fixed: '11.0.8',
    override: ['minimatch@>=7', '>=11.0.26 <12'],
    affectedSamples: ['7.4.0', '9.0.9', '10.2.6', '11.0.7'],
    unaffectedSamples: ['3.1.5', '5.1.9', '7.3.0', '11.0.8'],
  },
  {
    id: 'GHSA-p9q2-3w37-w9wr',
    name: 'minimatch',
    introduced: '11.0.0',
    fixed: '11.0.25',
    override: ['minimatch@>=7', '>=11.0.26 <12'],
    affectedSamples: ['11.0.0', '11.0.13', '11.0.24'],
    unaffectedSamples: ['3.1.5', '5.1.9', '11.0.25'],
  },
  {
    id: 'GHSA-mrhx-c7xc-m3w5',
    name: 'zod',
    introduced: '0.0.0',
    fixed: '4.6.6',
    override: ['zod@^4', '>=4.6.6 <5'],
    affectedSamples: ['3.25.76', '4.6.5'],
    unaffectedSamples: ['4.6.6', '4.6.7'],
  },
];

describe('OSV npm dependency floors', () => {
  it('keeps each patched package at its fixed floor within a bounded major', () => {
    for (const { name, minimumVersion, major, override } of fixedFloors) {
      expect(workspace.overrides?.[name]).toBe(override);
      const resolved = resolvedVersions(name);
      expect(resolved.length).toBeGreaterThan(0);
      for (const version of resolved) {
        expect(version).toMatch(/^\d+\.\d+\.\d+$/);
        expect(version.split('.')[0]).toBe(major);
        expect(compareNumericVersionTriples(version, minimumVersion)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('keeps the unfixable domutils 1.x chain of the Storybook test-runner out of the lockfile', () => {
    // GHSA-42h4-gpjh-8xhf, -5pwf-qwq7-cwxj, -f3vc-4w2g-4762, -pvqx-4ghw-x6gp: the parser is removed and test-runner-jest.config.js does not load the serializer.
    expect(workspace.overrides?.['jest-serializer-html>diffable-html']).toBe('-');
    for (const name of ['diffable-html', 'htmlparser2', 'domutils'])
      expect(resolvedVersions(name)).toEqual([]);
  });

  it('keeps shipped AI SDK provider snapshots off unpatched undici releases', () => {
    expect(packageManifest.dependencies?.['@ai-sdk/google']).toBeDefined();
    expect(packageManifest.dependencies?.['@ai-sdk/openai']).toBeDefined();
    const providers = Object.entries(lockfile.snapshots ?? {}).filter(([key]) =>
      key.startsWith('@ai-sdk/provider-utils@'),
    );
    const undiciVersions = resolvedVersions('undici');
    expect(providers.length).toBeGreaterThan(0);
    expect(undiciVersions.length).toBeGreaterThan(0);
    // QNBS-v3 (#1332): provider-utils 5.0.86 dropped undici; any undici a snapshot still lists, required or optional, must be a resolved, floor-checked release.
    type Snapshot = NonNullable<Lockfile['snapshots']>[string];
    const listsOnlyResolvedUndici = (snapshot: Snapshot) =>
      [snapshot.dependencies?.['undici'], snapshot.optionalDependencies?.['undici']].every(
        (reference) =>
          reference === undefined ||
          (typeof reference === 'string' && referencesResolvedVersion(reference, undiciVersions)),
      );
    const resolved = undiciVersions[0] ?? '';
    expect(listsOnlyResolvedUndici({})).toBe(true);
    expect(listsOnlyResolvedUndici({ optionalDependencies: { undici: resolved } })).toBe(true);
    expect(listsOnlyResolvedUndici({ dependencies: { undici: '7.0.0' } })).toBe(false);
    expect(listsOnlyResolvedUndici({ optionalDependencies: { undici: '7.0.0' } })).toBe(false);
    expect(providers.every(([, snapshot]) => listsOnlyResolvedUndici(snapshot))).toBe(true);
  });

  it('does not patch Zod locally', () => {
    expect(workspace.patchedDependencies ?? {}).not.toHaveProperty('zod@4.4.3');
  });

  it('retires the SNYK-JS-OPEN-22112123 waiver and unwraps ESM open in @lhci/cli', () => {
    const snykPolicy = readFileSync(resolve(projectRoot, '.snyk'), 'utf8');
    expect(snykPolicy).not.toContain('SNYK-JS-OPEN-22112123');
    const lhciOpenSource = readFileSync(
      resolve(projectRoot, 'node_modules/@lhci/cli/src/open/open.js'),
      'utf8',
    );
    expect(lhciOpenSource).toContain('openModule.default');
  });

  it('keeps Lighthouse on its supported Puppeteer range with a Zod 4 BiDi parent', () => {
    expect(workspace.overrides?.['puppeteer-core']).toBe('>=25.16.0 <26');
    const puppeteerVersions = resolvedVersions('puppeteer-core');
    const chromiumBidiVersions = resolvedVersions('chromium-bidi');
    const zod4Versions = resolvedVersions('zod').filter((version) => version.startsWith('4.'));
    expect(puppeteerVersions.length).toBeGreaterThan(0);
    expect(
      puppeteerVersions.every(
        (version) =>
          version.startsWith('25.') && compareNumericVersionTriples(version, '25.16.0') >= 0,
      ),
    ).toBe(true);
    expect(chromiumBidiVersions.length).toBeGreaterThan(0);
    const puppeteerSnapshots = Object.entries(lockfile.snapshots ?? {}).filter(([key]) =>
      puppeteerVersions.some((version) => key.startsWith(`puppeteer-core@${version}(`)),
    );
    expect(puppeteerSnapshots.length).toBeGreaterThan(0);
    expect(
      puppeteerSnapshots.every(([, snapshot]) => {
        const reference = snapshot.dependencies?.['chromium-bidi'];
        return (
          typeof reference === 'string' &&
          referencesResolvedVersion(reference, chromiumBidiVersions)
        );
      }),
    ).toBe(true);

    const bidiSnapshots = Object.entries(lockfile.snapshots ?? {}).filter(([key]) =>
      chromiumBidiVersions.some((version) => key.startsWith(`chromium-bidi@${version}(`)),
    );
    expect(bidiSnapshots.length).toBeGreaterThan(0);
    expect(
      bidiSnapshots.every(([, snapshot]) => {
        const reference = snapshot.dependencies?.['zod'];
        return typeof reference === 'string' && referencesResolvedVersion(reference, zod4Versions);
      }),
    ).toBe(true);
  });

  it('classifies versions against the exact affected range of each advisory', () => {
    for (const rule of [...waivedAdvisories, ...overriddenAdvisories]) {
      for (const version of rule.affectedSamples) {
        expect(isAffected(version, rule), `${rule.name}@${version} must be affected`).toBe(true);
      }
      for (const version of rule.unaffectedSamples) {
        expect(isAffected(version, rule), `${rule.name}@${version} must be unaffected`).toBe(false);
      }
    }
  });

  it.each(overriddenAdvisories)('keeps every copy affected by $id out of the lockfile', (rule) => {
    const [selector, range] = rule.override;
    expect(workspace.overrides?.[selector]).toBe(range);
    const resolved = resolvedVersions(rule.name);
    expect(resolved.length).toBeGreaterThan(0);
    expect(resolved.filter((version) => isAffected(version, rule))).toEqual([]);
  });

  it('keeps every waived advisory tied to its affected copies and parent packages', () => {
    const toml = readFileSync(resolve(projectRoot, 'src-tauri/osv-scanner.toml'), 'utf8');
    for (const rule of waivedAdvisories) {
      const block = toml
        .split('[[IgnoredVulns]]')
        .find((part) => part.includes(`id = "${rule.id}"`));
      expect(block, `${rule.id} needs its ignore entry`).toBeDefined();
      expect(activeIgnoreUntil(block ?? ''), `${rule.id} expiry`).toEqual([WAIVER_EXPIRY]);

      // Fail-closed: the waiver is advisory-wide for OSV, so the test pins what it was reviewed for.
      // A stale waiver (no affected copy left) or a new affected copy / parent must re-open it.
      const affected = resolvedVersions(rule.name).filter((version) => isAffected(version, rule));
      expect(affected.sort(), `${rule.id} affected copies`).toEqual(
        [...rule.reviewedCopies].sort(),
      );
      for (const version of affected) {
        expect(
          parentPackages(lockfile, { name: rule.name, version }),
          `${rule.name}@${version} parents`,
        ).toEqual(rule.reviewedParents[version]);
      }
    }
  });

  // #1233 review: every waiver, Rust ones included, carries exactly one active expiry.
  // #1233 review: the reviewed advisory set is pinned, so swapping, adding or removing an ID cannot keep a waiver green.
  it(`gives exactly the ${REQUALIFIED_WAIVER_IDS.length} reviewed advisories one active expiry each`, () => {
    const toml = readFileSync(resolve(projectRoot, 'src-tauri/osv-scanner.toml'), 'utf8');
    const blocks = toml.split('[[IgnoredVulns]]').slice(1);
    const ids = blocks.map((block) => {
      const active = [...block.matchAll(/^id\s*=\s*"([^"]+)"\s*(?:#.*)?$/gm)].map(
        (match) => match[1],
      );
      expect(active, 'exactly one active id per waiver').toHaveLength(1);
      expect(activeIgnoreUntil(block), `${active[0]} expiry`).toEqual([WAIVER_EXPIRY]);
      return active[0];
    });
    expect(ids.sort()).toEqual([...REQUALIFIED_WAIVER_IDS].sort());
    // A waived npm advisory is only guarded through its record above, so one without a record fails here.
    expect(ids.filter((id) => id?.startsWith('GHSA-'))).toEqual(
      waivedAdvisories.map(({ id }) => id),
    );
  });

  it('does not count a commented-out ignoreUntil as an active expiry', () => {
    const commented = `\nid = "GHSA-test"\n# ignoreUntil = "${WAIVER_EXPIRY}"\nreason = "fixture"\n`;
    expect(activeIgnoreUntil(commented)).toEqual([]);
    expect(activeIgnoreUntil(`${commented}ignoreUntil = "${WAIVER_EXPIRY}" # reviewed\n`)).toEqual([
      WAIVER_EXPIRY,
    ]);
    expect(activeIgnoreUntil(`${commented}ignoreUntil = 2027-04-30T00:00:00Z\n`)).toEqual([]);
  });

  // #1233 review: a key-like line or an escaped delimiter inside a multi-line string must not pass; the guard refuses multi-line strings.
  it.each([
    [
      'a """ string with a key-like line',
      `reason = """first\nignoreUntil = "${WAIVER_EXPIRY}"\n"""`,
    ],
    [
      "a ''' string with a key-like line",
      `reason = '''first\nignoreUntil = "${WAIVER_EXPIRY}"\n'''`,
    ],
    [
      'an escaped delimiter inside a """ string',
      `reason = """a \\""" b\nignoreUntil = "${WAIVER_EXPIRY}"\n"""`,
    ],
    ['a one-line """ string', `reason = """one line"""\nignoreUntil = "${WAIVER_EXPIRY}"`],
  ])('fails closed on %s', (_name, body) => {
    expect(() => activeIgnoreUntil(`\nid = "GHSA-test"\n${body}\n`)).toThrow(
      'multi-line TOML strings are not supported',
    );
  });

  it('keeps the shipped waiver file free of multi-line strings', () => {
    const toml = readFileSync(resolve(projectRoot, 'src-tauri/osv-scanner.toml'), 'utf8');
    expect(toml).not.toMatch(MULTILINE_STRING);
  });

  it('keeps every waived package out of the production dependency graph', () => {
    // Lockfile-graph evidence only. It follows dependencies and optionalDependencies from every
    // workspace importer. It does not inspect the built bundle and does not prove that no
    // attacker-controlled pattern or file tree reaches a development-time caller; that boundary is
    // argued in AUDIT.md.
    const reachable = productionReachable(lockfile);
    for (const rule of waivedAdvisories) {
      const hits = [...reachable].filter((key) => {
        const { name, version } = parseKey(key);
        return name === rule.name && isAffected(version, rule);
      });
      expect(hits, `${rule.name} reachable from production roots`).toEqual([]);
    }
    expect([...reachable].some((key) => key.startsWith('zod@4.'))).toBe(true);

    // pnpm records resolved peer dependencies inside the snapshot's own dependencies, which the
    // walk follows. Pin that assumption on a known peer relationship (react-dom -> react).
    const reactDom = Object.entries(lockfile.snapshots ?? {}).find(([key]) =>
      key.startsWith('react-dom@'),
    );
    expect(reactDom?.[1].dependencies?.['react']).toBeDefined();
  });

  it('keeps vulnerable zbus (<6.9.0) and retired zbus 4/5 sub-crates out of both Rust lockfiles (#1571)', () => {
    const extractCrateVersions = (cargoLock: string, crateName: string): string[] => {
      const normalized = cargoLock.replace(/\r\n/g, '\n');
      const pattern = new RegExp(`^name = "${crateName}"\\nversion = "([^"]+)"`, 'gm');
      return [...normalized.matchAll(pattern)].map((match) => match[1] ?? '');
    };
    const coreLock = readFileSync(resolve(projectRoot, 'crates/Cargo.lock'), 'utf8');
    const tauriLock = readFileSync(resolve(projectRoot, 'src-tauri/Cargo.lock'), 'utf8');

    for (const retired of ['zbus', 'zvariant', 'zbus_names', 'zvariant_derive']) {
      expect(extractCrateVersions(coreLock, retired), `crates/Cargo.lock ${retired}`).toEqual([]);
    }
    for (const retired of ['zvariant', 'zbus_names', 'zvariant_derive']) {
      expect(extractCrateVersions(tauriLock, retired), `src-tauri/Cargo.lock ${retired}`).toEqual(
        [],
      );
    }
    const tauriZbus = extractCrateVersions(tauriLock, 'zbus');
    expect(tauriZbus.length).toBeGreaterThan(0);
    for (const version of tauriZbus) {
      expect(compareNumericVersionTriples(version, '6.9.0')).toBeGreaterThanOrEqual(0);
    }
  });
});
