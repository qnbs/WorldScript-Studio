#!/usr/bin/env node
/**
 * Third-party inventory for the desktop release (#871, durable policy owner #575).
 *
 * Produces, for one Rust target triple:
 *   - `<prefix>.third-party-notices.txt` — human-readable notices with every license text found
 *     in the shipped packages (identical texts are printed once and referenced afterwards);
 *   - `<prefix>.cdx.json` — a CycloneDX 1.5 SBOM of the same component set.
 *
 * Scope (stated in both outputs, never implied as a legal conclusion):
 *   - Rust: crates reachable from the desktop crate through normal (non-dev, non-build)
 *     dependency edges for the target, excluding the project's own crates and proc-macro crates
 *     (compile-time only, not linked into the binary);
 *   - JavaScript: the production dependency graph in pnpm-lock.yaml (`dependencies` and
 *     `optionalDependencies` of the app and of the workspace packages it links, transitively) as
 *     installed on the build host, a documented superset of the modules Vite actually bundles;
 *   - copies of foreign code kept in this repository (VENDOR-FORKS.md) count as third-party.
 *
 * A component without any license metadata fails the run. Licenses outside the permissive
 * auto-accepted set, non-SPDX identifiers, and packages without a license text are listed for
 * human review instead of being silently classified.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// QNBS-v3: an OR-alternative from this set makes the component auto-accepted; anything else (weak/strong copyleft, font licenses, non-SPDX ids) is surfaced for human review rather than decided here.
export const AUTO_ACCEPTED_LICENSES = new Set([
  '0BSD',
  'Apache-2.0',
  'Apache-2.0 WITH LLVM-exception',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSL-1.0',
  'CC0-1.0',
  'CDLA-Permissive-2.0',
  'ISC',
  'MIT',
  'MIT-0',
  'Unicode-3.0',
  'Unicode-DFS-2016',
  'Unlicense',
  'Zlib',
]);

// Valid SPDX ids that still need review; used only so the SBOM emits `license.id` instead of `license.name`.
const REVIEWED_SPDX_IDS = new Set([
  'AFL-2.1',
  'BlueOak-1.0.0',
  'CC-BY-4.0',
  'GPL-2.0-or-later',
  'GPL-3.0-or-later',
  'LGPL-2.1-or-later',
  'LGPL-3.0-or-later',
  'MPL-2.0',
  'OFL-1.1',
  'Python-2.0',
]);

const LICENSE_FILE_PATTERN = /^(?:licen[cs]e|copying|notice|unlicense)(?:[-._].*)?$/i;
const NOTICE_FILE_PATTERN = /^notice(?:[-._].*)?$/i;

const SCOPE_STATEMENT = [
  'Rust scope: crates linked into the desktop binary for this target (normal dependencies;',
  '  the crates of this project and compile-time-only proc-macro crates excluded).',
  'JavaScript scope: the pnpm production dependency graph (including optional and workspace-package dependencies), a superset of the bundled modules.',
  'Copies of third-party code kept in the WorldScript Studio repository are included and marked as modified.',
  'Where a package ships no license file, the unmodified canonical SPDX text of each license in its',
  '  expression is included and marked as such, with the copyright holders from its metadata.',
  'Source code of the MPL-2.0 components is available from the homepages listed with them.',
  'This inventory is generated from package metadata and is not a legal opinion.',
];

// QNBS-v3 (#575): canonical texts are pinned, unmodified SPDX files (config/license-texts/SOURCE.json); a package's own license file always takes precedence over them.
const CANONICAL_TEXT_DIR = join(root, 'config', 'license-texts');
const SPDX_ID = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;

/** The license identifiers of an SPDX expression, without operators and without WITH exceptions. */
export function licenseIdsOf(expression) {
  const tokens = String(expression ?? '')
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return tokens.filter(
    (token, index) => !/^(?:AND|OR|WITH)$/i.test(token) && !/^WITH$/i.test(tokens[index - 1] ?? ''),
  );
}

function readCanonicalText(id) {
  const path = join(CANONICAL_TEXT_DIR, `${id}.txt`);
  return SPDX_ID.test(id) && existsSync(path) ? readNormalizedText(path) : null;
}

/** Canonical SPDX texts for every license of the expression that has one; unknown ids yield none. */
export function canonicalLicenseTexts(expression, readCanonical = readCanonicalText) {
  return licenseIdsOf(expression).flatMap((id) => {
    const text = readCanonical(id);
    return text
      ? [{ file: `canonical SPDX text of ${id}; the package ships no license file`, text }]
      : [];
  });
}

function depthDelta(token) {
  if (token === '(') return 1;
  if (token === ')') return -1;
  return 0;
}

/** True when the first character's parenthesis closes only at the last character. */
function isWrappedByOnePair(text) {
  if (!text.startsWith('(') || !text.endsWith(')')) return false;
  let depth = 0;
  for (const character of text.slice(0, -1)) {
    depth += depthDelta(character);
    if (depth === 0) return false;
  }
  return true;
}

/** Removes parentheses only when one balanced pair encloses the whole expression. */
function stripOuterParens(expression) {
  let text = expression.trim();
  while (isWrappedByOnePair(text)) text = text.slice(1, -1).trim();
  return text;
}

export function normalizeLicenseExpression(raw) {
  if (typeof raw !== 'string') return null;
  // Legacy Cargo manifests use "MIT/Apache-2.0"; pnpm may wrap expressions in parentheses.
  const text = raw
    .trim()
    .replace(/\s*\/\s*/g, ' OR ')
    .replace(/\s+/g, ' ');
  if (text === '' || /^(?:unknown|unlicensed|see license in .*)$/i.test(text)) return null;
  return stripOuterParens(text);
}

function splitTopLevel(expression, operator) {
  const parts = [];
  let depth = 0;
  let current = '';
  const tokens = expression.split(/(\(|\)|\s+)/).filter((token) => token !== '');
  for (const token of tokens) {
    depth += depthDelta(token);
    if (depth === 0 && token === operator) {
      parts.push(current.trim());
      current = '';
    } else {
      current += token;
    }
  }
  parts.push(current.trim());
  return parts.map(stripOuterParens);
}

/** Returns true when the expression is satisfiable using only auto-accepted licenses. */
export function isAutoAccepted(expression) {
  const alternatives = splitTopLevel(expression, 'OR');
  if (alternatives.length > 1) return alternatives.some((part) => isAutoAccepted(part));
  const conjuncts = splitTopLevel(expression, 'AND');
  if (conjuncts.length > 1) return conjuncts.every((part) => isAutoAccepted(part));
  return AUTO_ACCEPTED_LICENSES.has(expression);
}

export function packageUrl(ecosystem, name, version) {
  if (ecosystem === 'npm') {
    const encoded = name.startsWith('@') ? `%40${name.slice(1)}` : name;
    return `pkg:npm/${encoded}@${version}`;
  }
  return `pkg:cargo/${name}@${version}`;
}

function licenseFileNames(directory, extraFiles) {
  const matches = readdirSync(directory).filter((entry) => LICENSE_FILE_PATTERN.test(entry));
  return [...new Set([...extraFiles, ...matches])].sort();
}

function readNormalizedText(path) {
  if (!existsSync(path) || !statSync(path).isFile()) return '';
  // QNBS-v3: CRLF is normalized so Windows and Unix runners produce byte-identical notices.
  return readFileSync(path, 'utf8').replace(/\r\n?/g, '\n').trim();
}

export function readLicenseTexts(directory, extraFiles = []) {
  if (!directory || !existsSync(directory)) return [];
  return licenseFileNames(directory, extraFiles)
    .map((file) => ({ file, text: readNormalizedText(join(directory, file)) }))
    .filter(({ text }) => text !== '');
}

/** A pnpm store directory is `<name with + for />@<version>` followed by `_<peer suffix>` or `/`. */
function isStoreDirectoryFor(path, name, version) {
  const storeKey = `/${name.replace('/', '+')}@${version}`;
  const normalized = path.replaceAll('\\', '/');
  const at = normalized.indexOf(storeKey);
  return at !== -1 && /[_/]/.test(normalized.charAt(at + storeKey.length));
}

function storeDirectory(entry, version) {
  const match = entry.paths.find((path) => isStoreDirectoryFor(path, entry.name, version));
  if (match) return match;
  return entry.versions.length === 1 ? entry.paths[0] : undefined;
}

/** `name@version` of a lockfile reference; an alias reference already names its target package. */
function packageKey(name, reference) {
  const version = String(reference).split('(')[0];
  return version.lastIndexOf('@') > 0 ? version : `${name}@${version}`;
}

function runtimeDependencies(node) {
  return [
    ...Object.entries(node?.dependencies ?? {}),
    ...Object.entries(node?.optionalDependencies ?? {}),
  ];
}

/**
 * `name@version` of every package the app ships: reachable from the root importer through
 * `dependencies` and `optionalDependencies`, following `link:` references into the linked workspace
 * package's own importer. devDependencies are never entered.
 */
export function productionPackageKeys(lockfile) {
  return walkProductionGraph(lockfile).keys;
}

/** Directories of the workspace packages the app links, directly or through each other. */
export function linkedWorkspaceDirectories(lockfile) {
  return [...walkProductionGraph(lockfile).importers].filter((directory) => directory !== '.');
}

function walkProductionGraph(lockfile) {
  const snapshots = new Map(
    Object.entries(lockfile.snapshots ?? {}).map(([key, node]) => [key.split('(')[0], node]),
  );
  const keys = new Set();
  const importers = new Set();
  const stack = [{ importer: '.' }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (item.key !== undefined) {
      if (keys.has(item.key)) continue;
      keys.add(item.key);
      for (const [name, reference] of runtimeDependencies(snapshots.get(item.key))) {
        stack.push({ key: packageKey(name, reference) });
      }
      continue;
    }
    if (importers.has(item.importer)) continue;
    importers.add(item.importer);
    for (const [name, dependency] of runtimeDependencies(lockfile.importers?.[item.importer])) {
      const version = String(dependency.version);
      stack.push(
        version.startsWith('link:')
          ? { importer: posix.join(item.importer, version.slice('link:'.length)) }
          : { key: packageKey(name, version) },
      );
    }
  }
  return { keys, importers };
}

/**
 * Parses `pnpm -r licenses list --json` output into components (one per name@version), keeping
 * only the versions `isShipped` accepts.
 */
export function collectJsComponents(
  pnpmLicenses,
  readTexts = readLicenseTexts,
  isShipped = () => true,
) {
  return Object.values(pnpmLicenses)
    .flat()
    .flatMap((entry) =>
      entry.versions
        .filter((version) => isShipped(entry.name, version))
        .map((version) => ({
          ecosystem: 'npm',
          name: entry.name,
          version,
          license: normalizeLicenseExpression(entry.license),
          homepage: entry.homepage ?? null,
          authors: entry.author ? [String(entry.author)] : [],
          texts: readTexts(storeDirectory(entry, version)),
        })),
    );
}

function isProcMacro(pkg) {
  return pkg.targets.every((target) => target.kind.includes('proc-macro'));
}

/** Known crates are entered unless they are proc-macros (compile-time only). */
function isLinkable(pkg) {
  return pkg !== undefined && !isProcMacro(pkg);
}

function normalDependencies(node) {
  return (node?.deps ?? [])
    .filter((dependency) => dependency.dep_kinds.some((kind) => kind.kind === null))
    .map((dependency) => dependency.pkg);
}

/**
 * Package ids linked into the binary: reachable from the root through normal edges, never
 * through a proc-macro crate, whose own dependencies run only inside the compiler.
 */
function linkedPackageIds(metadata, packages) {
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const linked = new Set();
  const stack = [metadata.resolve.root];
  while (stack.length > 0) {
    const id = stack.pop();
    if (linked.has(id) || !isLinkable(packages.get(id))) continue;
    linked.add(id);
    stack.push(...normalDependencies(nodes.get(id)));
  }
  return linked;
}

const OWN_CRATE_DIRECTORIES = [/^src-tauri$/, /^crates\/[^/]+$/];
const FOREIGN_CRATE_DIRECTORY = /^src-tauri\/vendor\/[^/]+$/;

/**
 * The repository directory of a copied third-party crate, or null for the project's own crates.
 * cargo reports both without a source, so only the place of the code tells them apart (#1597). A
 * crate in any other place has no known origin and must not ship unnoticed.
 */
function foreignCrateDirectory(pkg, repositoryRoot) {
  const directory = relative(repositoryRoot, dirname(pkg.manifest_path)).replaceAll('\\', '/');
  if (OWN_CRATE_DIRECTORIES.some((pattern) => pattern.test(directory))) return null;
  if (FOREIGN_CRATE_DIRECTORY.test(directory)) return directory;
  throw new Error(
    `cannot tell who owns the local crate ${pkg.name} in ${directory}: ` +
      'own crates live in src-tauri or crates/, copies of foreign ones in src-tauri/vendor/',
  );
}

function rustComponent(pkg, readTexts, repositoryRoot) {
  const directory = pkg.source === null ? foreignCrateDirectory(pkg, repositoryRoot) : null;
  return {
    ecosystem: 'cargo',
    name: pkg.name,
    version: pkg.version,
    license: normalizeLicenseExpression(pkg.license),
    homepage: pkg.homepage ?? pkg.repository ?? null,
    authors: Array.isArray(pkg.authors) ? pkg.authors.map(String) : [],
    texts: readTexts(dirname(pkg.manifest_path), pkg.license_file ? [pkg.license_file] : []),
    ...(directory && { copy: { directory, name: pkg.name, version: pkg.version } }),
  };
}

/** Components for the crates linked into the desktop binary for the metadata's target. */
export function collectRustComponents(
  metadata,
  readTexts = readLicenseTexts,
  repositoryRoot = root,
) {
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  return [...linkedPackageIds(metadata, packages)]
    .map((id) => packages.get(id))
    .filter((pkg) => pkg.source !== null || foreignCrateDirectory(pkg, repositoryRoot) !== null)
    .map((pkg) => rustComponent(pkg, readTexts, repositoryRoot));
}

/**
 * Copies of npm packages kept as workspace packages. pnpm lists no workspace package, so a copy
 * names its original in the `upstream` field of its own package.json.
 */
export function collectWorkspaceCopies(directories, readManifest, readTexts = readLicenseTexts) {
  return [...directories].flatMap((directory) => {
    const { license, upstream } = readManifest(directory);
    if (!upstream) return [];
    return [
      {
        ecosystem: 'npm',
        name: upstream.name,
        version: upstream.version,
        license: normalizeLicenseExpression(license),
        homepage: upstream.homepage ?? null,
        authors: [],
        texts: readTexts(join(root, directory)),
        copy: { directory, name: upstream.name, version: upstream.version },
      },
    ];
  });
}

export function compareComponents(a, b) {
  return (
    a.ecosystem.localeCompare(b.ecosystem) ||
    a.name.localeCompare(b.name) ||
    a.version.localeCompare(b.version, undefined, { numeric: true })
  );
}

/** A NOTICE file carries attribution, not license terms, so a package that ships only a NOTICE still gets the canonical text. */
function shipsOwnLicense(component) {
  return component.texts.some(
    ({ file }) => !NOTICE_FILE_PATTERN.test(posix.basename(file.replaceAll('\\', '/'))),
  );
}

export function classifyComponents(components, readCanonical = readCanonicalText) {
  const unclassified = [];
  const review = [];
  const missingText = [];
  const withoutAnyText = [];
  for (const component of components) {
    const id = `${component.ecosystem}:${component.name}@${component.version}`;
    if (!component.license) {
      unclassified.push(id);
      continue;
    }
    const entry = `${id} (${component.license})`;
    if (!isAutoAccepted(component.license)) review.push(entry);
    if (shipsOwnLicense(component)) continue;
    missingText.push(entry);
    if (canonicalLicenseTexts(component.license, readCanonical).length === 0) {
      withoutAnyText.push(entry);
    }
  }
  return { unclassified, review, missingText, withoutAnyText };
}

function scopeLines(context) {
  return [
    `Product: WorldScript Studio ${context.version}`,
    `Commit: ${context.commit}`,
    `Target: ${context.target}`,
    ...SCOPE_STATEMENT,
  ];
}

function bulletList(title, entries) {
  const items = entries.length > 0 ? entries.map((entry) => `  - ${entry}`) : ['  (none)'];
  return [`${title} (${entries.length}):`, ...items, ''];
}

/** Prints each distinct license text once; later identical texts reference the first owner. */
function licenseTextLines(id, texts, firstSeen) {
  return texts.flatMap(({ file, text }) => {
    const digest = createHash('sha256').update(text).digest('hex');
    const earlier = firstSeen.get(digest);
    if (earlier) return ['', `[${file}: identical to the text printed for ${earlier}]`];
    firstSeen.set(digest, id);
    return ['', `[${file}]`, text];
  });
}

// A package without its own license file gets the canonical texts of its licenses and the copyright holders its metadata names.
function fallbackLines(component, readCanonical) {
  if (shipsOwnLicense(component)) return { holders: [], texts: [] };
  const authors = component.authors ?? [];
  return {
    holders:
      authors.length > 0 ? [`Copyright holders (package metadata): ${authors.join('; ')}`] : [],
    texts: canonicalLicenseTexts(component.license, readCanonical),
  };
}

function componentLines(component, firstSeen, readCanonical) {
  const id = `${component.ecosystem}:${component.name}@${component.version}`;
  const homepage = component.homepage ? [`Homepage: ${component.homepage}`] : [];
  const copy = component.copy
    ? [`Modified copy, kept in the WorldScript Studio repository: ${component.copy.directory}`]
    : [];
  const fallback = fallbackLines(component, readCanonical);
  return [
    '-'.repeat(78),
    id,
    `License: ${component.license}`,
    ...homepage,
    ...copy,
    ...fallback.holders,
    ...licenseTextLines(id, [...component.texts, ...fallback.texts], firstSeen),
    '',
  ];
}

export function renderNotices(components, context, readCanonical = readCanonicalText) {
  const sorted = [...components].sort(compareComponents);
  const { review, missingText, withoutAnyText } = classifyComponents(sorted, readCanonical);
  const firstSeen = new Map();
  const lines = [
    'THIRD-PARTY SOFTWARE NOTICES',
    '============================',
    '',
    ...scopeLines(context),
    '',
    `Components: ${sorted.length}`,
    '',
    ...bulletList('Licenses flagged for human review', review),
    ...bulletList(
      'Components whose package ships no license file (canonical SPDX text included below where one is pinned)',
      missingText,
    ),
    ...bulletList(
      'Components without any license text (no canonical text for their license)',
      withoutAnyText,
    ),
    ...sorted.flatMap((component) => componentLines(component, firstSeen, readCanonical)),
  ];
  return `${lines.join('\n')}\n`;
}

function deterministicUuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex');
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function licenseEntry(expression) {
  if (/\s(?:OR|AND|WITH)\s/.test(expression)) return [{ expression }];
  const known = AUTO_ACCEPTED_LICENSES.has(expression) || REVIEWED_SPDX_IDS.has(expression);
  // QNBS-v3: a non-SPDX string such as "BSD" must not be emitted as a license id, or the SBOM would assert an identifier that does not exist.
  return [{ license: known ? { id: expression } : { name: expression } }];
}

export function renderSbom(components, context) {
  const sorted = [...components].sort(compareComponents);
  const bomComponents = sorted.map((component) => {
    const purl = packageUrl(component.ecosystem, component.name, component.version);
    return {
      type: 'library',
      'bom-ref': purl,
      name: component.name,
      version: component.version,
      purl,
      licenses: licenseEntry(component.license),
      ...(component.copy && {
        pedigree: {
          ancestors: [
            {
              type: 'library',
              name: component.copy.name,
              version: component.copy.version,
              purl,
            },
          ],
          notes: `Modified copy, kept in the WorldScript Studio repository: ${component.copy.directory}`,
        },
      }),
    };
  });
  const body = JSON.stringify(bomComponents);
  return `${JSON.stringify(
    {
      bomFormat: 'CycloneDX',
      specVersion: '1.5',
      serialNumber: `urn:uuid:${deterministicUuid(`${context.commit}\n${context.target}\n${body}`)}`,
      version: 1,
      metadata: {
        timestamp: context.timestamp,
        tools: {
          components: [
            {
              type: 'application',
              name: 'worldscript-generate-third-party-inventory',
              version: '1',
            },
          ],
        },
        component: {
          type: 'application',
          'bom-ref': 'worldscript-studio',
          name: 'worldscript-studio',
          version: context.version,
          licenses: licenseEntry(normalizeLicenseExpression(context.license)),
        },
        properties: [
          { name: 'worldscript:commit', value: context.commit },
          { name: 'worldscript:target', value: context.target },
          { name: 'worldscript:scope', value: SCOPE_STATEMENT.join(' ').replace(/\s+/g, ' ') },
        ],
      },
      components: bomComponents,
    },
    null,
    2,
  )}\n`;
}

function run(command, args) {
  // QNBS-v3: pnpm is a .cmd shim on Windows, which Node only launches through a shell; the arguments are constants, so no untrusted text reaches that shell.
  return execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    shell: process.platform === 'win32' && command === 'pnpm',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

const readManifestIn = (directory) =>
  JSON.parse(readFileSync(join(root, directory, 'package.json'), 'utf8'));

const OPTION_KEYS = { '--out': 'out', '--target': 'target' };

function parseArgs(argv) {
  const options = { out: 'third-party', target: null };
  for (let index = 0; index < argv.length; index += 2) {
    const key = OPTION_KEYS[argv[index]];
    if (!key || argv[index + 1] === undefined) throw new Error(`invalid argument: ${argv[index]}`);
    options[key] = argv[index + 1];
  }
  return options;
}

function resolveContext(requestedTarget) {
  const target = requestedTarget ?? /host: (\S+)/.exec(run('rustc', ['-vV']))?.[1];
  if (!target) throw new Error('cannot determine the Rust host target triple');
  const { version, license } = readManifestIn('.');
  if (!normalizeLicenseExpression(license)) throw new Error('package.json names no license');
  const commit = process.env.GITHUB_SHA || run('git', ['rev-parse', 'HEAD']).trim();
  const epoch = Number(run('git', ['log', '-1', '--format=%ct', commit]).trim());
  return { version, license, commit, target, timestamp: new Date(epoch * 1000).toISOString() };
}

function collectAllComponents(target) {
  const cargoArgs = ['metadata', '--locked', '--format-version', '1'];
  cargoArgs.push('--manifest-path', 'src-tauri/Cargo.toml', '--filter-platform', target);
  // QNBS-v3: pnpm 12's `licenses list --prod` omits optional and workspace-package dependencies (since #1110), so the shipped set comes from the lockfile and pnpm only supplies the metadata.
  const lockfile = parseAllDocuments(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'))
    .map((document) => document.toJS())
    .find((document) => document?.importers);
  const shipped = productionPackageKeys(lockfile);
  const pnpmLicenses = JSON.parse(run('pnpm', ['-r', 'licenses', 'list', '--json']));
  return [
    ...collectRustComponents(JSON.parse(run('cargo', cargoArgs))),
    ...collectWorkspaceCopies(linkedWorkspaceDirectories(lockfile), readManifestIn),
    ...collectJsComponents(pnpmLicenses, readLicenseTexts, (name, version) =>
      shipped.has(`${name}@${version}`),
    ),
  ];
}

function writeInventory(outDir, components, context) {
  mkdirSync(outDir, { recursive: true });
  const prefix = `worldscript-studio-${context.version}-${context.target}`;
  const notices = `${prefix}.third-party-notices.txt`;
  const sbom = `${prefix}.cdx.json`;
  writeFileSync(join(outDir, notices), renderNotices(components, context));
  writeFileSync(join(outDir, sbom), renderSbom(components, context));
  return { notices, sbom };
}

export function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const context = resolveContext(options.target);
  const components = collectAllComponents(context.target);
  const { unclassified, review, missingText, withoutAnyText } = classifyComponents(components);
  if (unclassified.length > 0) {
    const list = unclassified.map((id) => `  - ${id}`).join('\n');
    console.error(`::error::${unclassified.length} shipped component(s) lack license metadata:`);
    console.error(list);
    process.exitCode = 1;
    return;
  }
  const outDir = resolve(root, options.out);
  const files = writeInventory(outDir, components, context);
  console.log(
    `Third-party inventory for ${context.target}: ${components.length} components ` +
      `(review: ${review.length}, without own license text: ${missingText.length}, ` +
      `without any license text: ${withoutAnyText.length}) → ${outDir}`,
  );
  // Bare file names: the workflow composes platform-neutral relative paths from them.
  if (process.env.GITHUB_OUTPUT) {
    const output = `notices_file=${files.notices}\nsbom_file=${files.sbom}\n`;
    writeFileSync(process.env.GITHUB_OUTPUT, output, { flag: 'a' });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
