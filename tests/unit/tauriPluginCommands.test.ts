import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  collectPluginCommands,
  importedNames,
  LIST,
} from '../../scripts/tauri-plugin-commands.mjs';

describe('the plugin commands the app calls', () => {
  const commands = collectPluginCommands();

  it('are the ones in the list that is checked against the permissions', () => {
    const listed: unknown = JSON.parse(readFileSync(LIST, 'utf8'));
    expect(listed, 'run: node scripts/tauri-plugin-commands.mjs --write').toEqual(commands);
  });

  it.each([
    ['a function', 'process|restart'],
    ['a function that is imported as a module', 'http|fetch_send'],
    ['a method of a returned object', 'updater|install'],
    ['a method of an inherited class', 'menu|new'],
    ['a class taken from several imports at once', 'tray|new'],
    ['a function of the core library', 'path|resolve_directory'],
    ['a browser function that a plugin replaces', 'dialog|message'],
  ])('include %s', (_kind, command) => {
    expect(commands).toContain(command);
  });

  it('do not include methods nobody calls', () => {
    expect(commands).not.toContain('updater|download_and_install');
    expect(commands).not.toContain('window|set_title');
  });
});

describe('what a file takes from the libraries', () => {
  it('reads renamed names', () => {
    expect(
      importedNames("const { exit: end } = await import('@tauri-apps/plugin-process');"),
    ).toEqual([['@tauri-apps/plugin-process', 'exit']]);
  });

  it('reads both kinds of quotation marks', () => {
    expect(importedNames('const { exit } = await import("@tauri-apps/plugin-process");')).toEqual([
      ['@tauri-apps/plugin-process', 'exit'],
    ]);
  });

  it('pairs several imports at once with their names, also beside files of our own', () => {
    const text = `const [own, { exit, relaunch }, { check }] = await Promise.all([
      import('./own'), import('@tauri-apps/plugin-process'), import('@tauri-apps/plugin-updater'),
    ]);`;
    expect(importedNames(text)).toEqual([
      ['@tauri-apps/plugin-process', 'exit'],
      ['@tauri-apps/plugin-process', 'relaunch'],
      ['@tauri-apps/plugin-updater', 'check'],
    ]);
  });

  it.each([
    ['a string', "'a, (b'"],
    ['a template inside a template', `\`a\${\`(\`}, (b\``],
    ['a template with a price', '`$5, (b`'],
  ])('is not misled by commas and brackets inside %s', (_, label) => {
    const text = `const [label, { exit }, { relaunch }] = await Promise.all([
      ${label}, import('@tauri-apps/plugin-process'), import('@tauri-apps/plugin-os'),
    ]);`;
    expect(importedNames(text)).toEqual([
      ['@tauri-apps/plugin-process', 'exit'],
      ['@tauri-apps/plugin-os', 'relaunch'],
    ]);
  });

  it.each([
    "import('@tauri-apps/plugin-process').then(run);",
    'import("@tauri-apps/plugin-process").then(run);',
    "const [process] = await Promise.all([import('@tauri-apps/plugin-process')]);",
    "const [{ a }] = await Promise.all([import('./own'), import('@tauri-apps/plugin-process')]);",
    "const [{ exit }] = await Promise.all([a ? import('@tauri-apps/plugin-process') : import('@tauri-apps/plugin-os')]);",
    "import { exit } from '@tauri-apps/plugin-process';",
    "import * as process from '@tauri-apps/plugin-process';",
    "import '@tauri-apps/plugin-process';",
    "export { exit } from '@tauri-apps/plugin-process';",
  ])('refuses an import it cannot follow: %s', (text) => {
    expect(() => importedNames(text)).toThrow(
      'Cannot read what is taken from @tauri-apps/plugin-process',
    );
  });

  it('passes over types', () => {
    expect(importedNames("import type { Update } from '@tauri-apps/plugin-updater';")).toEqual([]);
  });
});
