#!/usr/bin/env node
/**
 * Lists the Tauri plugin commands the app can call, so that a test can compare them with
 * src-tauri/capabilities (a command without a permission fails only in the packaged app, as
 * `process|restart` did after an update).
 *
 * It starts from the names our desktop code imports from `@tauri-apps/*` and follows them through
 * the installed libraries down to their `invoke('plugin:<plugin>|<command>')` calls. A class counts
 * only with the methods that desktop code calls by name. An import it cannot read is an error, so
 * that no command goes missing unnoticed. The result is stored in src-tauri/plugin-commands.json, where
 * src-tauri/tests/plugin_permissions.rs checks every entry against the real permissions.
 *
 * Run: node scripts/tauri-plugin-commands.mjs [--write]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIST = path.join(root, 'src-tauri', 'plugin-commands.json');

/** Commands called by scripts that the plugins themselves put into the page, in place of browser functions. */
export const FROM_INJECTED_SCRIPTS = [
  'dialog|message', // window.alert and window.confirm
  'notification|is_permission_granted', // window.Notification
  'notification|notify',
  'notification|request_permission',
];

/** In the libraries on the way, but never run by the app. */
const NOT_CALLED = new Set([
  'window|create', // getCurrentWindow() only describes the window that is already there.
  // writeFile() opens a file handle only for a stream; ours always passes complete bytes (DesktopFilesystem.writeFile).
  'fs|create',
  'fs|open',
  'fs|truncate',
]);

const SOURCE_DIRS = [
  'app',
  'components',
  'config',
  'contexts',
  'features',
  'hooks',
  'packages',
  'services',
];
const SOURCE_FILES = ['App.tsx', 'index.tsx'];

const withoutComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function sourcesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return /^(node_modules|tests|dist)$/.test(entry.name) ? [] : sourcesIn(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

/** Our own code that holds objects of the Tauri libraries: it imports them, or is handed the menu and tray classes. */
function desktopSources() {
  const files = [
    ...SOURCE_DIRS.map((dir) => path.join(root, dir))
      .filter(existsSync)
      .flatMap(sourcesIn),
    ...SOURCE_FILES.map((file) => path.join(root, file)),
  ];
  return files
    .map((file) => ({ file, text: withoutComments(readFileSync(file, 'utf8')) }))
    .filter(({ text }) => /['"]@tauri-apps\/|load(Menu|Tray)Builder/.test(text));
}

const IMPORT = String.raw`import\(\s*['"\x60](@tauri-apps\/[^'"\x60]+)['"\x60]\s*\)`;
const every = (pattern, text) => [...text.matchAll(new RegExp(pattern, 'g'))];
/** `{ a, b: c }` takes a and b. */
const namesIn = (pattern) =>
  pattern
    .replace(/[{}\s]/g, '')
    .split(',')
    .filter(Boolean)
    .map((part) => part.split(':')[0]);
/** A whole string, also a template with another one in its `${}`, or else a single letter. */
const PIECES =
  /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|\$\{(?:`(?:\\.|[^`\\])*`|[^`}])*\}|\$(?!\{)|[^`\\$])*`|[\s\S]/g;
/** The items between the commas of a list, but not those inside brackets or strings. */
function itemsOf(list) {
  let depth = 0;
  const items = [''];
  for (const piece of list.match(PIECES) ?? []) {
    if ('{[('.includes(piece)) depth += 1;
    if ('}])'.includes(piece)) depth -= 1;
    if (piece === ',' && depth === 0) items.push('');
    else items[items.length - 1] += piece;
  }
  return items;
}
const importsAt = (match) => every(IMPORT, match[0]).map((found) => match.index + found.index);

/** The forms of a dynamic import in use: each gives the places it covers and pairs of module and name. */
const FORMS = [
  // const { a, b } = await import('…')
  (text) =>
    every(`const (\\{[^}]*\\}) = await ${IMPORT}`, text).map((match) => ({
      places: importsAt(match),
      names: namesIn(match[1]).map((name) => [match[2], name]),
    })),
  // const mod = await import('…'), then mod.a
  (text) =>
    every(`const (\\w+) = await ${IMPORT}`, text).map((match) => ({
      places: importsAt(match),
      names: every(`\\b${match[1]}\\.(\\w+)`, text).map(([, name]) => [match[2], name]),
    })),
  // const [{ a }, { b }] = await Promise.all([import('…'), import('…')])
  (text) =>
    every(String.raw`const \[([^\]]*)\]\s*=\s*await Promise\.all\(\[([^\]]*)\]\)`, text).map(
      (match) => {
        const targets = itemsOf(match[1]).map((target) => target.trim());
        // One item with several imports, such as a choice between two, has no target of its own for each.
        const imports = itemsOf(match[2]).flatMap((item, i) =>
          every(IMPORT, item).map(([, specifier], _, { length }) => ({
            specifier,
            target: (length === 1 && targets[i]) || '',
          })),
        );
        // A target other than { a, b } is left out here, so its import is reported as unreadable.
        const places = importsAt(match).filter((_, i) => imports[i].target.startsWith('{'));
        const names = imports
          .filter(({ target }) => target.startsWith('{'))
          .flatMap(({ specifier, target }) => namesIn(target).map((name) => [specifier, name]));
        return { places, names };
      },
    ),
];

/** Loads the library at once, also in the browser; `import type` only names a type. */
const STATIC_IMPORT =
  /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s+)?['"](@tauri-apps\/[^'"]+)['"]/m;
const unreadable = (specifier) =>
  new Error(
    `Cannot read what is taken from ${specifier}: write it as "const { name } = await import(...)".`,
  );

/** What a file takes from the Tauri libraries, as pairs of module and exported name. */
export function importedNames(text) {
  const fixed = STATIC_IMPORT.exec(text);
  if (fixed) throw unreadable(fixed[1]);
  const found = FORMS.flatMap((form) => form(text));
  const read = new Set(found.flatMap(({ places }) => places));
  const unread = every(IMPORT, text).find(
    (match) => !read.has(match.index) && !text.slice(0, match.index).endsWith('typeof '),
  );
  if (unread) throw unreadable(unread[1]);
  return found.flatMap(({ names }) => names);
}

const words = (text) => new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? []);
const calledMethods = (text) => [...text.matchAll(/\.([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]);

/** Splits the body of a printed class into its methods; the libraries are printed with four spaces. */
function methodsOf(lines) {
  const methods = new Map();
  let name = '';
  for (const line of lines) {
    const head = /^ {4}(?:static )?(?:async )?(?:get |set )?([A-Za-z_$][\w$]*)\(/.exec(line);
    if (head) name = head[1];
    if (name) methods.set(name, `${methods.get(name) ?? ''}${line}\n`);
    if (/^ {4}\}/.test(line)) name = '';
  }
  return methods;
}

/** One library file: its top-level functions, classes and values, and what it takes from other files. */
function parseLibrary(file) {
  const lines = withoutComments(readFileSync(file, 'utf8')).split('\n');
  const blocks = new Map();
  const imports = new Map();
  let open = null;
  for (const line of lines) {
    const from = /^(?:import|export) \{([^}]*)\} from '([^']+)';/.exec(line);
    if (from) {
      for (const part of from[1].split(',')) {
        const [taken, local = taken] = part.trim().split(/\s+as\s+/);
        imports.set(local, { name: taken, from: from[2] });
      }
      continue;
    }
    const head = /^(?:export )?(?:async )?(function|class|const|var|let) ([A-Za-z_$][\w$]*)/.exec(
      line,
    );
    if (head) {
      open = { kind: head[1], lines: [] };
      blocks.set(head[2], open);
    }
    open?.lines.push(line);
    if (/^\}/.test(line)) open = null;
  }
  return { file, blocks, imports };
}

export function collectPluginCommands() {
  const sources = desktopSources();
  const methodNames = new Set(sources.flatMap(({ text }) => calledMethods(text)));
  const libraries = new Map();
  const seen = new Set();
  const commands = new Set(FROM_INJECTED_SCRIPTS);

  const library = (file) => {
    if (!libraries.has(file)) libraries.set(file, parseLibrary(file));
    return libraries.get(file);
  };
  const resolveFrom = (file, specifier) => {
    if (specifier.startsWith('.')) return path.resolve(path.dirname(file), specifier);
    return createRequire(file)
      .resolve(specifier)
      .replace(/\.cjs$/, '.js');
  };

  const follow = (lib, text) => {
    for (const [, plugin, command] of text.matchAll(/plugin:([\w-]+)\|(\w+)/g))
      commands.add(`${plugin}|${command}`);
    for (const word of words(text)) visit(lib, word);
  };
  const visitClass = (lib, block) => {
    follow(lib, block.lines[0]);
    const methods = methodsOf(block.lines);
    const wanted = [...methods.keys()].filter((m) => m === 'constructor' || methodNames.has(m));
    for (const name of wanted) {
      for (const [, own] of methods.get(name).matchAll(/this\.(\w+)\(/g))
        if (methods.has(own) && !wanted.includes(own)) wanted.push(own);
      follow(lib, methods.get(name));
    }
  };
  function visit(lib, name) {
    const taken = lib.imports.get(name);
    if (taken) {
      const file = resolveFrom(lib.file, taken.from);
      if (!/tslib/.test(file)) visit(library(file), taken.name);
      return;
    }
    const block = lib.blocks.get(name);
    if (!block || seen.has(`${lib.file}#${name}`)) return;
    seen.add(`${lib.file}#${name}`);
    if (block.kind === 'class') visitClass(lib, block);
    else follow(lib, block.lines.join('\n'));
  }

  for (const { file, text } of sources) {
    for (const [specifier, name] of importedNames(text)) {
      const lib = library(resolveFrom(file, specifier));
      if (!lib.blocks.has(name) && !lib.imports.has(name))
        throw new Error(`${specifier} has no ${name}.`);
      visit(lib, name);
    }
  }
  return [...commands].filter((command) => !NOT_CALLED.has(command)).sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const commands = collectPluginCommands();
  if (process.argv.includes('--write'))
    writeFileSync(LIST, `${JSON.stringify(commands, null, 2)}\n`);
  console.log(commands.join('\n'));
}
