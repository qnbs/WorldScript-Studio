#!/usr/bin/env node
/**
 * Walks an update through real packages (#1217): installs the old version, writes in it, updates it
 * from inside the app, and checks from the outside that the new version runs with the same project.
 *
 * --kind deb|appimage|nsis  --old FILE --from VERSION  --new FILE --to VERSION
 * --serve     offer the new package on 127.0.0.1:8787 (needs FILE.sig); without it the app asks the
 *             address built into it
 * --expect restart   the app comes back by itself (default)
 * --expect refused   the app stays open with a message and has to be opened again by hand
 *
 * Run by .github/workflows/desktop-update.yml. It installs software: never run it on your own machine.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { digest, PACKAGES } from './packages.mjs';
import { losses, PROJECT, stored, TYPED } from './project.mjs';
import { openPage, sleep, until } from './webdriver.mjs';

const text = (value = '') => ({ type: 'string', default: value });
const { values: options } = parseArgs({
  options: {
    kind: text(),
    old: text(),
    from: text(),
    new: text(),
    to: text(),
    expect: text('restart'),
    out: text('out'),
    serve: { type: 'boolean', default: false },
  },
});
if (!process.env.CI) throw new Error('This installs packages; it runs only in CI.');

const app = PACKAGES[options.kind];
const known = new Map([
  [digest(options.old), options.from],
  [digest(options.new), options.to],
]);
const EDITOR = '[data-testid="manuscript-editor-textarea"]';
const isLinux = process.platform === 'linux';
const report = (line) => console.log(`RESULT ${options.kind}: ${line}`);
const check = (condition, message) => {
  if (!condition) throw new Error(message);
  report(message.replace(/^expected: /, ''));
};
mkdirSync(options.out, { recursive: true });
const picture = (page, name) => page.picture(path.join(options.out, `${options.kind}-${name}.png`));

function serve() {
  const manifest = {
    version: options.to,
    pub_date: new Date().toISOString(),
    platforms: {
      [app.target]: {
        url: 'http://127.0.0.1:8787/package',
        signature: readFileSync(`${options.new}.sig`, 'utf8'),
      },
    },
  };
  createServer((request, response) => {
    if (request.url === '/latest.json') response.end(JSON.stringify(manifest));
    else createReadStream(options.new).pipe(response);
  })
    .listen(8787, '127.0.0.1')
    .unref();
}

async function open() {
  if (app.processes().size === 0) app.start(app.exe());
  return until('the app', () => openPage(app.capabilities(app.exe())), 90000);
}

async function goTo(page, name) {
  const entry = await until(name, () =>
    page.run(
      `return [...document.querySelectorAll('#sidebar button')]
        .find((b) => b.textContent.trim() === arguments[0]) ?? null;`,
      name,
    ),
  );
  await page.click(entry);
}

async function writeInOldVersion(page) {
  await page.click(await page.button('^(Open|Import).*[Pp]roject', 90000));
  const input = await page.find('input[type=file][accept=".json"]');
  await page.run(
    `const files = new DataTransfer();
    files.items.add(new File([arguments[1]], 'novel.json', { type: 'application/json' }));
    arguments[0].files = files.files;
    arguments[0].dispatchEvent(new Event('change', { bubbles: true }));`,
    input,
    JSON.stringify(PROJECT),
  );
  await page.find('#sidebar');
  await goTo(page, 'Manuscript');
  const editor = await page.find(EDITOR);
  await sleep(3000);
  // The drivers cannot send every script and emoji as keys; for the app this is ordinary input.
  await page.run(
    `const e = arguments[0]; e.focus(); e.setSelectionRange(e.value.length, e.value.length);
    if (!document.execCommand('insertText', false, arguments[1])) throw new Error('typing refused');`,
    editor,
    TYPED,
  );
  await until('the typed text on disk', () =>
    stored(app.data).project.manuscript.some((section) => section.content.endsWith(TYPED)),
  );
  await picture(page, '1-written');
}

const alertText = (page) =>
  page.run(
    "return [...document.querySelectorAll('[role=alert]')].map((a) => a.textContent).join(' ').trim();",
  );

async function offerUpdate(page) {
  await page.click(await page.find('#sidebar [data-tour="nav-settings"]'));
  await page.click(await page.find('[data-testid="settings-nav-about"]'));
  const install = await page.button('^Install update$', 90000);
  check((await page.text()).includes(options.to), `expected: ${options.from} offers ${options.to}`);
  await picture(page, '2-offered');
  return install;
}

/** Nothing may be installed while the work cannot be stored. */
async function refuseWhileSavingFails(page, install) {
  const mayWrite = (sign) => execFileSync('chmod', ['-R', `u${sign}w`, app.data]);
  mayWrite('-');
  try {
    await page.click(install);
    await until('the note that saving failed', async () =>
      (await alertText(page)).includes('could not be saved'),
    );
    await picture(page, '3-not-saved');
    check(app.version(known) === options.from, 'expected: nothing is installed while saving fails');
  } finally {
    mayWrite('+');
  }
  return page.button('^Install update$');
}

async function comesBack(before) {
  const [oldBuild] = before.values();
  const [pid, build] = await until(
    'the restarted app',
    () => [...app.processes()].find(([id]) => !before.has(id)),
    240000,
  );
  check(build !== oldBuild, 'expected: a new process runs another build');
  await sleep(25000);
  check(app.processes().has(pid), 'expected: it still runs 25 seconds later');
  if (!isLinux) return;
  const windows = execFileSync('xdotool', [
    'search',
    '--onlyvisible',
    '--name',
    'WorldScript Studio',
  ]);
  check(windows.length > 0, 'expected: its window is visible');
  execFileSync('import', [
    '-window',
    'root',
    path.join(options.out, `${options.kind}-4-restarted.png`),
  ]);
}

async function staysOpen(page) {
  const message = await until('a message', () => alertText(page), 240000);
  report(`the app says: ${message}`);
  check(message.includes('not allowed by ACL'), 'expected: the restart was refused');
  await picture(page, '4-refused');
}

async function endApp() {
  for (const pid of app.processes().keys()) process.kill(pid);
  await until('the end of the app', () => app.processes().size === 0);
  await sleep(2000);
}

async function sameProject(before) {
  const page = await open();
  await page.find('#sidebar', 90000);
  check((await page.version()) === options.to, `expected: the app itself says ${options.to}`);
  await goTo(page, 'Manuscript');
  const shows = () => page.run('return document.querySelector(arguments[0])?.value ?? "";', EDITOR);
  await until('the typed text in the editor', async () => (await shows()).endsWith(TYPED));
  report('the editor shows the typed text');
  await picture(page, '5-new-version');
  await page.close();
  const after = stored(app.data);
  const lost = losses(before, after);
  for (const line of lost.slice(0, 20)) report(`DIFFERENT ${line}`);
  check(lost.length === 0, 'expected: project, settings and pictures on disk are unchanged');
  const changed = { ...after, project: { ...after.project, title: 'other' } };
  check(losses(before, changed).length === 1, 'expected: the comparison notices a change');
}

/** Presses "Install update" and waits until the new version is there; gives what was stored before. */
async function update(page) {
  let install = await offerUpdate(page);
  const comesBackItself = options.expect === 'restart';
  if (isLinux && comesBackItself) install = await refuseWhileSavingFails(page, install);
  const before = stored(app.data);
  const running = app.processes();
  await page.click(install);
  await (comesBackItself ? comesBack(running) : staysOpen(page));
  check(app.version(known) === options.to, `expected: ${options.to} is installed`);
  await page.close();
  if (!comesBackItself || !app.attachesToRunningApp) await endApp();
  return before;
}

async function main() {
  if (options.serve) serve();
  app.install(options.old);
  check(app.version(known) === options.from, `expected: ${options.from} is installed`);
  const page = await open();
  try {
    await writeInOldVersion(page);
    await sameProject(await update(page));
  } catch (error) {
    await picture(page, '9-failed').catch(() => {});
    await page.close();
    throw error;
  }
  report('ok');
}

await main().then(
  () => process.exit(0),
  (error) => {
    report(`FAILED ${error.stack}`);
    process.exit(1);
  },
);
