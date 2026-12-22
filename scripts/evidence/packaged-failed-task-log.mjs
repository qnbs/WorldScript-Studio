// Evidence branch only (#1472, v1.29.11 qualification), never merged. Drives the installed .deb through tauri-driver.
// old:   published 1.29.10. Types a marker into the manuscript and waits until the app itself stores it in the failed-task log.
// new:   candidate started on that profile. The marker must be gone from the log and still be in the manuscript.
// probe: which speech engines and which microphone access the packaged app offers.
import { readFileSync, writeFileSync } from 'node:fs';

const [application, outDir = '.', mode, BUS = 'on'] = process.argv.slice(2);
const MARKER = 'Quillmarker7f3a91c4';
const NAME = `${mode}-bus-${BUS}`;
const base = 'http://127.0.0.1:4444';
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

async function call(method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(json)}`);
  return json.value;
}

const report = { application, steps: [] };
const step = (name, value) => {
  report.steps.push({ name, value, at: Date.now() / 1000 });
  console.log(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const session = await call('POST', '/session', {
  capabilities: { alwaysMatch: { 'tauri:options': { application } } },
});
const id = session.sessionId;
const run = (script, args = []) => call('POST', `/session/${id}/execute/sync`, { script, args });
const runAsync = (script, args = []) =>
  call('POST', `/session/${id}/execute/async`, { script, args });
const shot = async (name) => {
  const png = await call('GET', `/session/${id}/screenshot`);
  writeFileSync(`${outDir}/${NAME}-${name}.png`, Buffer.from(png, 'base64'));
};

/** Waits until the predicate script returns a truthy value; fails with the label after the timeout. */
async function waitFor(label, script, args = [], timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await run(script, args).catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
    await sleep(500);
  }
}
const byCss = (css) => waitFor(css, 'return document.querySelector(arguments[0]);', [css]);
const byText = (tag, text) =>
  waitFor(
    `${tag} "${text}"`,
    'return [...document.querySelectorAll(arguments[0])].find((el) => el.textContent.trim() === arguments[1] && !el.disabled) ?? null;',
    [tag, text],
  );
async function click(label, element) {
  await call('POST', `/session/${id}/element/${element[ELEMENT]}/click`, {}).catch(
    async (error) => {
      step(`native click failed for ${label}, using a DOM click`, String(error).slice(0, 200));
      await run('arguments[0].click();', [element]);
    },
  );
  step('clicked', label);
}

const readLog = () =>
  runAsync(
    `const done = arguments[arguments.length - 1]; const marker = arguments[0];
     (async () => {
       const name = 'worldscript-dead-letter-db';
       if (!(await indexedDB.databases()).some((d) => d.name === name)) return { exists: false, records: [] };
       const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
       try {
         const rows = await new Promise((ok, no) => { const r = db.transaction('dead_letters').objectStore('dead_letters').getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
         return { exists: true, version: db.version, records: rows.map((r) => ({
           id: r.task?.taskId, type: r.task?.taskType, code: r.result?.error?.code, message: String(r.result?.error?.message ?? '').slice(0, 120),
           hasPayload: r.task?.payload !== undefined, hasResult: r.result?.result !== undefined, hasMarker: JSON.stringify(r).includes(marker) })) };
       } finally { db.close(); }
     })().then(done, (e) => done({ error: String(e) }));`,
    [MARKER],
  );
async function pollLog(label, ok, timeoutMs) {
  const end = Date.now() + timeoutMs;
  let last;
  for (;;) {
    last = await readLog().catch((e) => ({ error: String(e), records: [] }));
    if (last.records && ok(last)) return last;
    if (Date.now() > end) {
      step(`last log state (${label})`, last);
      return null;
    }
    await sleep(1000);
  }
}
const summary = (log) => ({
  version: log.version,
  records: log.records.length,
  withMarker: log.records.filter((r) => r.hasMarker).length,
  withPayload: log.records.filter((r) => r.hasPayload).length,
  withResult: log.records.filter((r) => r.hasResult).length,
  kinds: [...new Set(log.records.map((r) => `${r.type} ${r.code}: ${r.message}`))].slice(0, 5),
});
const navigate = async (text) =>
  click(
    `nav: ${text}`,
    await waitFor(
      `sidebar "${text}"`,
      "return [...document.querySelectorAll('#sidebar button')].find((b) => b.textContent.trim() === arguments[0]) ?? null;",
      [text],
    ),
  );
const EDITOR = '[data-testid="manuscript-editor-textarea"]';
const editorText = () =>
  run('return document.querySelector(arguments[0])?.value ?? null;', [EDITOR]);
const flagSwitch = (label) =>
  waitFor(
    `switch "${label}"`,
    `const span = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === arguments[0]);
     return span?.id ? document.querySelector('[role="switch"][aria-labelledby="' + span.id + '"]') : null;`,
    [label],
  );
const isOn = (element) =>
  run("return arguments[0].getAttribute('aria-checked') === 'true';", [element]);
const BUS_LABEL = 'WorkerBus v2 (typed worker orchestration — Phase 2)';
async function busSwitch() {
  await click('nav: settings', await byCss('#sidebar [data-tour="nav-settings"]'));
  await click('settings: experimental', await byCss('[data-testid="settings-nav-experimental"]'));
  return flagSwitch(BUS_LABEL);
}
async function boot() {
  await waitFor(
    'app',
    'return document.querySelector(\'[data-testid="welcome-portal"], #sidebar\');',
    [],
    60000,
  );
  await shot('01-boot');
}

async function runOld() {
  await boot();
  const en = await run(
    "return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'EN') ?? null;",
  );
  if (en) await click('portal language EN', en);
  await click('load demo project', await byText('button', 'Load demo project'));
  await byCss('#sidebar');
  await navigate('Manuscript');
  const editor = await byCss(EDITOR);
  await click('manuscript editor', editor);
  const before = await readLog();
  step('log before typing', before.exists ? summary(before) : 'no database');
  await call('POST', `/session/${id}/element/${editor[ELEMENT]}/value`, {
    text: ` ${MARKER} the lighthouse keeper hides the letter.`,
  });
  await waitFor(
    'marker in the editor',
    'return document.querySelector(arguments[0])?.value.includes(arguments[1]);',
    [EDITOR, MARKER],
  );
  await shot('02-typed');
  let log = await pollLog('after typing', (l) => l.records.some((r) => r.hasMarker), 120000);
  step('stored by typing alone', Boolean(log));
  if (!log)
    throw new Error(
      'POSITIVE CONTROL MISSING: 1.29.10 did not store the marker, so an upgrade would prove nothing',
    );
  await sleep(8000); // autosave and the remaining chunks
  log = await readLog();
  step('log of 1.29.10', summary(log));
  report.ids = log.records.map((r) => r.id);
  if (BUS === 'off') {
    const toggle = await busSwitch();
    if (!(await isOn(toggle)))
      throw new Error('background tasks were expected to be on by default');
    await click('turn background tasks off', toggle);
    await waitFor('switch off', "return arguments[0].getAttribute('aria-checked') === 'false';", [
      toggle,
    ]);
    await sleep(8000);
    const after = await readLog();
    step('log after turning background tasks off', summary(after));
    if (!after.records.some((r) => r.hasMarker))
      throw new Error('POSITIVE CONTROL MISSING after turning background tasks off');
    report.ids = after.records.map((r) => r.id);
  }
}

async function runNew() {
  await boot();
  await byCss('#sidebar');
  const log = await pollLog(
    'after the first start',
    (l) => l.exists && l.records.every((r) => !r.hasMarker && !r.hasPayload && !r.hasResult),
    60000,
  );
  if (!log) throw new Error('the candidate left content in the failed-task log');
  step('log after the first start of the candidate', summary(log));
  const old = JSON.parse(readFileSync(`${outDir}/old-bus-${BUS}.json`, 'utf8')).ids;
  const kept = old.filter((x) => log.records.some((r) => r.id === x)).length;
  step('old entries still present', { kept, of: old.length });
  if (BUS === 'off') {
    if (kept !== old.length || kept === 0)
      throw new Error('entries disappeared instead of being cleaned');
    if (await isOn(await busSwitch()))
      throw new Error('background tasks were turned on by the upgrade');
    step('background tasks', 'still off');
  }
  await navigate('Manuscript');
  await byCss(EDITOR);
  const text = await editorText();
  step('marker still in the manuscript', Boolean(text?.includes(MARKER)));
  await shot('02-manuscript');
  if (!text?.includes(MARKER)) throw new Error('the manuscript lost the typed text');
}

async function runProbe() {
  await boot();
  step(
    'speech and microphone interfaces',
    await run(
      `return { userAgent: navigator.userAgent, secure: isSecureContext, origin: location.origin,
      SpeechRecognition: 'SpeechRecognition' in window, webkitSpeechRecognition: 'webkitSpeechRecognition' in window,
      mediaDevices: !!navigator.mediaDevices, getUserMedia: !!navigator.mediaDevices?.getUserMedia, MediaRecorder: 'MediaRecorder' in window };`,
    ),
  );
  step(
    'audio inputs',
    await runAsync(
      `const done = arguments[arguments.length - 1];
     Promise.resolve(navigator.mediaDevices?.enumerateDevices?.() ?? []).then((d) => done(d.filter((x) => x.kind === 'audioinput').map((x) => x.label || 'unnamed')), (e) => done('error: ' + e));`,
    ),
  );
  step(
    'getUserMedia',
    await runAsync(
      `const done = arguments[arguments.length - 1];
     const timer = setTimeout(() => done('no answer within 15 s'), 15000);
     Promise.resolve().then(() => navigator.mediaDevices.getUserMedia({ audio: true })).then((s) => {
       const t = s.getAudioTracks()[0]; const live = t?.readyState; s.getTracks().forEach((x) => x.stop());
       clearTimeout(timer); done({ granted: true, label: t?.label, live, afterStop: t?.readyState });
     }, (e) => { clearTimeout(timer); done({ granted: false, error: e.name + ': ' + e.message }); });`,
    ),
  );
}

let failure = null;
try {
  step('session', { mode, bus: BUS, browserVersion: session.capabilities?.browserVersion ?? null });
  await { old: runOld, new: runNew, probe: runProbe }[mode]();
} catch (error) {
  failure = error;
  step('FAILURE', String(error?.stack ?? error));
  await shot('99-failure').catch(() => {});
} finally {
  await call('DELETE', `/session/${id}`).catch((e) => step('deleteSession', String(e)));
  writeFileSync(`${outDir}/${NAME}.json`, `${JSON.stringify(report, null, 2)}\n`);
}
if (failure) process.exit(1);
