// Evidence branch only (v1.29.12 qualification, #1520), never merged.
// old:     published 1.29.11 imports a whole novel with pictures, a sentence is typed and settings are changed in the app.
// record:  copies what the app stored. compare: checks every stored text, setting and picture against that copy.
// new:     the upgraded app shows the same project; restart: it also keeps an edit made after the upgrade.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import LZString from 'lz-string';

const [mode, out, dataDir, application] = process.argv.slice(2);
const TYPED = ' Größe, Straße, „Anführung“ – 日本語, عربي, 🌊 Aldermarker41c7.';
const AFTER = ' Zweitmarker9d02 nach dem Update.';
const FONT = '21';
const LINE = '2.1';

// ---- the project: 40 chapters, one of them very long, four real PNG pictures
function crc(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function png(seed, size = 320) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = y * (size * 3 + 1) + 1 + x * 3;
      rows[o] = (x * seed) & 255;
      rows[o + 1] = (y * (seed + 3)) & 255;
      rows[o + 2] = (x * y * seed) & 255;
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const picture = (seed) => `data:image/png;base64,${png(seed).toString('base64')}`;
const PICTURES = { 'char-jette': 7, 'char-marten': 11, 'world-watt': 13, 'world-husum': 17 };
const sentence = (c, n) =>
  `Kapitel ${c}, Absatz ${n}: Jette hörte das Wasser, bevor sie es sah, und „Marten“ schwieg – wie immer; 100 % Nebel & <Salz>.`;
const chapter = (c) =>
  Array.from({ length: c === 4 ? 700 : 25 + (c % 7) }, (_, n) => sentence(c, n + 1)).join('\n\n');
const project = {
  id: 'upgrade-novel-1520',
  title: 'Das Haus am Siel – Prüfprojekt',
  logline: 'Eine Straße taucht aus dem Watt auf.',
  author: 'Prüferin Müller',
  characters: ['jette', 'marten'].map((n) => ({
    id: `char-${n}`,
    name: n === 'jette' ? 'Jette Ø. Nissen' : 'Marten',
    backstory: `Herkunft von ${n}`,
    motivation: 'Wahrheit',
    appearance: 'grau',
    personalityTraits: 'still',
    flaws: 'stur',
    notes: 'Notiz äöüß',
    characterArc: '',
    relationships: '',
    avatarBase64: picture(PICTURES[`char-${n}`]),
  })),
  worlds: ['watt', 'husum'].map((n) => ({
    id: `world-${n}`,
    name: n,
    description: `Beschreibung ${n}`,
    geography: 'flach',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [{ id: `t-${n}`, era: '1362', title: 'Grote Mandränke', description: 'Flut' }],
    locations: [{ id: `l-${n}`, name: 'Siel', description: 'Tor', type: 'village' }],
    ambianceImageBase64: picture(PICTURES[`world-${n}`]),
  })),
  manuscript: Array.from({ length: 40 }, (_, i) => ({
    id: `sec-${i + 1}`,
    title: `Kapitel ${i + 1} – Ebbe`,
    content: chapter(i + 1),
    notes: `Notiz ${i + 1}`,
    status: 'revised',
    act: (i % 3) + 1,
    characterIds: ['char-jette'],
  })),
  projectGoals: { totalWordCount: 80000, targetDate: '2027-06-01' },
};

// ---- what is on disk
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const full = path.join(dir, e.name);
        return e.isDirectory() ? walk(full) : [full];
      })
    : [];
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const LZ = '\x00lz1\x00';
const decode = (file) => {
  const raw = readFileSync(file, 'utf8');
  return JSON.parse(raw.startsWith(LZ) ? LZString.decompressFromUTF16(raw.slice(LZ.length)) : raw);
};
const projectFile = (root) => {
  const files = walk(path.join(root, 'projects')).filter(
    (f) => path.basename(f) === 'project.json',
  );
  const hit = files.filter((f) => JSON.stringify(decode(f)).includes('Prüfprojekt'));
  if (hit.length !== 1)
    throw new Error(`expected one stored project, found ${files.join(', ') || 'none'}`);
  return hit[0];
};
const settingsFile = (root) => path.join(root, 'config', 'settings.json');
const pictures = (root) =>
  Object.fromEntries(walk(path.join(root, 'images')).map((f) => [path.relative(root, f), sha(f)]));
/** Every value of the old record that is missing or different in the new one. */
function changes(before, after, at = '') {
  if (before === null || typeof before !== 'object')
    return Object.is(before, after)
      ? []
      : [
          `${at}: ${JSON.stringify(before)?.slice(0, 80)} -> ${JSON.stringify(after)?.slice(0, 80)}`,
        ];
  if (after === null || typeof after !== 'object') return [`${at}: missing`];
  if (Array.isArray(before) && before.length !== after.length)
    return [`${at}: length ${before.length} -> ${after.length}`];
  return Object.keys(before).flatMap((k) => changes(before[k], after[k], `${at}/${k}`));
}
const added = (before, after) => Object.keys(after).filter((k) => !(k in before));
const RESULT = (line) => console.log(`RESULT ${line}`);

if (mode === 'record') {
  cpSync(path.join(dataDir, 'projects'), path.join(out, 'saved', 'projects'), { recursive: true });
  cpSync(path.join(dataDir, 'images'), path.join(out, 'saved', 'images'), { recursive: true });
  cpSync(path.join(dataDir, 'config'), path.join(out, 'saved', 'config'), { recursive: true });
  const stored = decode(projectFile(dataDir));
  const text = JSON.stringify(stored);
  if (!text.includes('Aldermarker41c7'))
    throw new Error('CONTROL: the typed sentence was not stored by the old version');
  // Chapters other than the edited one must equal the imported file, or the starting point would already be wrong.
  for (const s of project.manuscript.slice(1)) {
    if (stored.manuscript?.find((x) => x.id === s.id)?.content !== s.content)
      throw new Error(`CONTROL: ${s.id} differs from the imported file already in the old version`);
  }
  const settings = JSON.parse(readFileSync(settingsFile(dataDir), 'utf8'));
  if (String(settings.fontSize) !== FONT || String(settings.lineSpacing) !== LINE)
    throw new Error(
      `CONTROL: settings were not stored: ${settings.fontSize} ${settings.lineSpacing}`,
    );
  const found = pictures(dataDir);
  const files = Object.keys(found).filter((f) => f.endsWith('.png'));
  if (files.length !== 4) throw new Error(`CONTROL: ${files.length} pictures stored instead of 4`);
  RESULT(
    `recorded: ${stored.manuscript.length} chapters, ${text.length} characters of project data, ${files.length} pictures, font ${settings.fontSize}, line ${settings.lineSpacing}`,
  );
  process.exit(0);
}

if (mode === 'compare') {
  const old = path.join(out, 'saved');
  const label = process.argv[5] ?? '';
  const a = decode(projectFile(old));
  const b = decode(projectFile(dataDir));
  const inProject = changes(a, b);
  const sa = JSON.parse(readFileSync(settingsFile(old), 'utf8'));
  const sb = JSON.parse(readFileSync(settingsFile(dataDir), 'utf8'));
  const inSettings = changes(sa, sb);
  const pa = pictures(old);
  const pb = pictures(dataDir);
  const inPictures = Object.keys(pa).filter((f) => pa[f] !== pb[f]);
  const bytes = sha(projectFile(old)) === sha(projectFile(dataDir));
  RESULT(
    `${label}: project file ${bytes ? 'byte-identical' : 'rewritten'}, changed values in the project ${inProject.length}, new fields ${JSON.stringify(added(a, b))}`,
  );
  RESULT(
    `${label}: chapters equal ${a.manuscript.filter((s, i) => s.content === b.manuscript[i]?.content).length} of ${a.manuscript.length}`,
  );
  RESULT(
    `${label}: changed settings ${inSettings.length}, new settings ${JSON.stringify(added(sa, sb))}`,
  );
  RESULT(
    `${label}: pictures equal ${Object.keys(pa).length - inPictures.length} of ${Object.keys(pa).length}`,
  );
  for (const line of [...inProject, ...inSettings, ...inPictures].slice(0, 40))
    RESULT(`${label}: DIFFERENT ${line}`);
  process.exit(inProject.length + inSettings.length + inPictures.length === 0 ? 0 : 1);
}

// ---- driving the installed app
const base = 'http://127.0.0.1:4444';
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function call(method, url, body) {
  const response = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(`${method} ${url} -> ${response.status} ${JSON.stringify(json).slice(0, 600)}`);
  return json.value;
}
const capabilities =
  process.platform === 'win32'
    ? { browserName: 'webview2', 'ms:edgeOptions': { debuggerAddress: '127.0.0.1:9222' } }
    : { 'tauri:options': { application } };
const { sessionId: id } = await call('POST', '/session', {
  capabilities: { alwaysMatch: capabilities },
});
const run = (script, ...args) => call('POST', `/session/${id}/execute/sync`, { script, args });
const shot = async (name) =>
  writeFileSync(
    path.join(out, `${mode}-${name}.png`),
    Buffer.from(await call('GET', `/session/${id}/screenshot`), 'base64'),
  );
async function waitFor(label, script, args = [], ms = 60000) {
  for (const end = Date.now() + ms; ; await sleep(400)) {
    const value = await run(script, ...args).catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
  }
}
const click = async (element) => run('arguments[0].click()', element);
const css = (selector) =>
  waitFor(selector, 'return document.querySelector(arguments[0]);', [selector]);
const EDITOR = '[data-testid="manuscript-editor-textarea"]';
const value = () => run('return document.querySelector(arguments[0])?.value ?? null;', EDITOR);
const openManuscript = async () => {
  await click(
    await waitFor(
      'sidebar',
      "return [...document.querySelectorAll('#sidebar button')].find((b) => /^(Manuscript|Manuskript)$/.test(b.textContent.trim())) ?? null;",
    ),
  );
  await css(EDITOR);
  await sleep(3000);
};
const type = async (text) => {
  const editor = await css(EDITOR);
  // Text goes in through the page, because the drivers cannot send every script and emoji as keys; the app sees an ordinary input event.
  await run(
    `const e = arguments[0]; e.focus(); e.setSelectionRange(e.value.length, e.value.length);
    if (!document.execCommand('insertText', false, arguments[1])) throw new Error('typing refused');`,
    editor,
    text,
  );
  await sleep(1500);
  if (!(await value())?.endsWith(text)) throw new Error('the editor did not keep the typed text');
};
const boot = () =>
  waitFor(
    'app',
    'return document.querySelector(\'[data-testid="welcome-portal"], #sidebar\');',
    [],
    90000,
  );

async function runOld() {
  await boot();
  await shot('01-start');
  await click(
    await waitFor(
      'open project',
      'return [...document.querySelectorAll("button")].find((b) => /Open|öffnen/.test(b.textContent) && /Project|Projekt/i.test(b.textContent)) ?? null;',
    ),
  );
  const input = await css('input[type=file][accept=".json"]');
  const json = JSON.stringify(project);
  await run('window.__p = ""');
  for (let i = 0; i < json.length; i += 200000)
    await run('window.__p += arguments[0]', json.slice(i, i + 200000));
  await run(
    `const t = new DataTransfer(); t.items.add(new File([window.__p], 'novel.json', { type: 'application/json' }));
    arguments[0].files = t.files; arguments[0].dispatchEvent(new Event('change', { bubbles: true }));`,
    input,
  );
  await css('#sidebar');
  await openManuscript();
  await type(TYPED);
  await shot('02-typed');
  await sleep(6000);
  await click(await css('#sidebar [data-tour="nav-settings"]'));
  await click(await css('[data-testid="settings-nav-editor"]'));
  for (const [field, wanted] of [
    ['#font-size-input', FONT],
    ['#line-height-input', LINE],
  ]) {
    await run(
      `const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(arguments[0], arguments[1]);
      arguments[0].dispatchEvent(new Event('input', { bubbles: true })); arguments[0].dispatchEvent(new Event('change', { bubbles: true }));`,
      await css(field),
      wanted,
    );
    await sleep(800);
  }
  await shot('03-settings');
  await sleep(10000);
}
async function shown(expected) {
  await boot();
  await css('#sidebar');
  await openManuscript();
  const text = await value();
  if (!text?.includes(expected)) throw new Error(`the editor does not show ${expected}`);
  if (
    (await run('return document.querySelector(arguments[0]).style.fontSize;', EDITOR)) !==
    `${FONT}px`
  )
    throw new Error('the font size is not applied');
  RESULT(`${mode}: the editor shows the typed text in ${FONT}px`);
  await shot('01-manuscript');
}
async function showPictures() {
  await click(
    await waitFor(
      'characters',
      "return [...document.querySelectorAll('#sidebar button')].find((b) => /^(Characters|Charaktere)$/.test(b.textContent.trim())) ?? null;",
    ),
  );
  await sleep(4000);
  const sizes = await waitFor(
    'portraits',
    "const p = [...document.querySelectorAll('main img')].filter((i) => i.naturalWidth === 320); return p.length >= 1 ? p.map((i) => i.naturalWidth + 'x' + i.naturalHeight) : null;",
    [],
    20000,
  );
  RESULT(`${mode}: pictures drawn in the character view ${JSON.stringify(sizes)}`);
  await shot('02-characters');
}
let failed = false;
try {
  if (mode === 'old') await runOld();
  if (mode === 'new') {
    await shown('Aldermarker41c7');
    await showPictures();
    await sleep(6000);
  }
  if (mode === 'edit') {
    await shown('Aldermarker41c7');
    await type(AFTER);
    await sleep(8000);
    await shot('03-edited');
  }
  if (mode === 'restart') {
    await shown('Zweitmarker9d02');
    await shown('Aldermarker41c7');
  }
  RESULT(`${mode}: ok`);
} catch (error) {
  failed = true;
  RESULT(`${mode}: FAILED ${error?.stack ?? error}`);
  await shot('99-failure').catch(() => {});
} finally {
  await call('DELETE', `/session/${id}`).catch(() => {});
}
process.exit(failed ? 1 : 0);
