// Evidence branch only (#1472, v1.29.11 qualification), never merged. Drives the installed .deb through tauri-driver.
// old:   published 1.29.10. Types a marker into the manuscript and waits until the app itself stores it in the failed-task log.
// new:   candidate started on that profile. The marker must be gone from the log and still be in the manuscript.
// voice: opens the microphone through the local engine and turns voice off; the audio server is the witness.
// probe: which speech engines and which microphone access the packaged app offers.
import { execFileSync } from 'node:child_process';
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

// On Windows the workflow starts the app with a fixed debugging port and the driver attaches to it.
const capabilities =
  process.platform === 'win32'
    ? { browserName: 'webview2', 'ms:edgeOptions': { debuggerAddress: '127.0.0.1:9222' } }
    : { 'tauri:options': { application } };
const session = await call('POST', '/session', { capabilities: { alwaysMatch: capabilities } });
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
const focused = () =>
  run(
    'const e = document.activeElement; return e ? e.tagName + " " + (e.dataset?.testid ?? e.id) : null;',
  );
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
  // The app moves focus to <main> after a view change; typing before that ends in the wrong element, so let it settle first.
  await sleep(3000);
  await click('manuscript editor', editor);
  step('focus before typing', await focused());
  const before = await readLog();
  step('log before typing', before.exists ? summary(before) : 'no database');
  await call('POST', `/session/${id}/element/${editor[ELEMENT]}/value`, {
    text: ` ${MARKER} the lighthouse keeper hides the letter.`,
  });
  const typed = 'the lighthouse keeper hides the letter.';
  for (let i = 0; i < 20 && !(await editorText())?.includes(typed); i++) await sleep(500);
  step('focus after typing', await focused());
  if (!(await editorText())?.includes(`${MARKER} ${typed}`))
    throw new Error('the editor did not receive the whole sentence');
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
  // Whether browser speech recognition really runs here, not only whether the interface exists.
  step(
    'browser speech recognition',
    await runAsync(
      `const done = arguments[arguments.length - 1];
     const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
     if (!Ctor) return done('no interface');
     const events = []; const r = new Ctor(); const from = performance.now();
     for (const n of ['start', 'audiostart', 'soundstart', 'result', 'error', 'audioend', 'end']) r.addEventListener(n, (e) => events.push(Math.round(performance.now() - from) + ' ms ' + n + (e.error ? ' ' + e.error : '')));
     r.continuous = true; try { r.start(); } catch (e) { events.push('start threw ' + e); }
     setTimeout(() => { r.abort(); done(events); }, 12000);`,
    ),
  );
}

// Microphone state as the audio server sees it, independent of the page.
// The synthetic microphone is itself a recorder of its sink; only other recorders count.
// Windows has no such witness on a hosted runner; there the state of the page's own audio tracks is the evidence.
const recorderList = () =>
  process.platform === 'win32'
    ? []
    : execFileSync('pactl', ['list', 'short', 'source-outputs'], { encoding: 'utf8' })
        .split('\n')
        .filter(Boolean);
const recorders = () =>
  recorderList().filter((line) => !line.includes('module-remap-source')).length;
async function microphone(label, want, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (recorders() > 0 !== want && Date.now() < end) await sleep(250);
  const open = recorders() > 0;
  step(`microphone ${label}`, { state: open ? 'open' : 'closed', recorders: recorderList() });
  return open;
}
const openSettings = async (page) => {
  await click('nav: settings', await byCss('#sidebar [data-tour="nav-settings"]'));
  await click(`settings: ${page}`, await byCss(`[data-testid="settings-nav-${page}"]`));
};
const setSwitch = async (label, on) => {
  const toggle = await flagSwitch(label);
  if ((await isOn(toggle)) !== on) await click(`${label} -> ${on ? 'on' : 'off'}`, toggle);
};
const VOICE = 'Voice commands & dictation';
const VOICE_WASM = 'Voice WASM engine (Whisper.cpp — offline)';
const masterSwitch = () =>
  waitFor(
    'voice master switch',
    `const p = [...document.querySelectorAll('p')].find((x) => x.textContent.trim() === 'Enable Voice Support');
     return p?.closest('.rounded-lg')?.querySelector('[role="switch"]') ?? null;`,
  );
const panelButton = (name) => byCss(`[aria-label="Voice Control"] button[aria-label="${name}"]`);

async function runVoice() {
  await boot();
  const en = await run(
    "return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'EN') ?? null;",
  );
  if (en) await click('portal language EN', en);
  await click('load demo project', await byText('button', 'Load demo project'));
  await byCss('#sidebar');
  await sleep(3000);
  await openSettings('experimental');
  await setSwitch(VOICE, true);
  await setSwitch(VOICE_WASM, true);
  await openSettings('voice');
  if (!(await isOn(await masterSwitch()))) await click('voice on', await masterSwitch());
  await click('download Whisper', await byText('button', 'Download STT (Whisper)'));
  const outcome = await waitFor(
    'model download',
    `const alert = document.querySelector('[role="dialog"] [role="alert"]'); if (alert) return alert.textContent;
     return document.body.textContent.includes('Downloaded and ready for local voice processing') ? 'ready' : null;`,
    [],
    420000,
  );
  step('model download', outcome);
  await shot('02-model');
  if (outcome !== 'ready')
    throw new Error(
      'NOT TESTABLE: the offline speech model could not be loaded in the packaged app',
    );
  if (await microphone('before any dictation', false, 1000))
    throw new Error('the microphone was already open');
  await watchTracks();

  await click('start dictation', await panelButton('Start dictation'));
  if (!(await until((t) => t.dictation > 0, 60000))) {
    await shot('03-no-dictation');
    step('NOT TESTABLE: dictation does not keep the microphone open in this app', await tracks());
    return listening();
  }
  // Hands off for longer than the listening timeout: whatever closes the microphone later is the switch, not a timer.
  await sleep(20000);
  step('after 20 s of dictation without touching anything', {
    ...(await tracks()),
    recorders: recorderList(),
  });
  if ((await tracks()).dictation === 0)
    throw new Error('POSITIVE CONTROL MISSING: dictation ended by itself');
  await click('voice off while dictating', await masterSwitch());
  const start = Date.now();
  const closed = await until((t) => t.dictation === 0, 25000);
  step('dictation microphone after turning voice off', {
    closed,
    afterMs: Date.now() - start,
    ...(await tracks()),
    recorders: recorderList(),
  });
  await shot('04-voice-off');
  if (BUS === '1.29.10') {
    if (closed)
      throw new Error(
        'CONTROL: 1.29.10 closes the microphone too, so this path does not show the defect of #1463',
      );
    return;
  }
  if (!closed || (await microphone('after turning voice off', false, 5000)))
    throw new Error('the microphone stayed open after voice was turned off');

  await click('voice on', await masterSwitch());
  await panelButton('Start dictation');
  await run(
    'document.querySelector(arguments[0]).click(); setTimeout(() => arguments[1].click(), 30);',
    ['[aria-label="Voice Control"] button[aria-label="Start dictation"]', await masterSwitch()],
  );
  await sleep(20000);
  step('20 s after start and off in quick succession', await tracks());
  if (await microphone('after start and off in quick succession', false, 1000))
    throw new Error('a start that was still running left the microphone open');
  await click('voice on', await masterSwitch());
  await listening();
}

// Command listening ends by itself after 8 s, so only a close clearly before that proves the switch.
async function listening() {
  const listen = async (label) => {
    await click(label, await panelButton('Start listening'));
    if (!(await until((t) => t.dictation > 0, 60000))) {
      step('tracks', await tracks());
      await shot('05-no-listening');
      throw new Error('NOT TESTABLE: command listening does not open the microphone either');
    }
  };
  await listen('start listening (control)');
  let from = Date.now();
  await until((t) => t.dictation === 0, 20000);
  const alone = Date.now() - from;
  step('listening ends by itself after ms', alone);
  if (alone < 5000)
    throw new Error('CONTROL: listening ends too early to tell the switch from the timer');
  await sleep(1000);
  await listen('start listening');
  await sleep(1000);
  await click('voice off while listening', await masterSwitch());
  from = Date.now();
  await until((t) => t.dictation === 0, 20000);
  const off = Date.now() - from;
  step('microphone closed after turning voice off, ms', {
    off,
    ...(await tracks()),
    recorders: recorderList(),
  });
  if (BUS === '1.29.10') {
    if (off < 3000) throw new Error('CONTROL: 1.29.10 closes the microphone at once too');
  } else if (off >= 3000) throw new Error('the microphone stayed open after voice was turned off');
}

// Dictation asks for a sample rate, the level meter for plain audio; that tells the two microphone users apart.
const watchTracks = () =>
  run(`window.__mic = []; window.__errors = []; window.__from = performance.now();
    const note = (what, e) => window.__errors.push(Math.round(performance.now() - window.__from) + ' ms ' + what + ': ' + (e?.name ?? '') + ' ' + String(e?.message ?? e).slice(0, 300));
    for (const level of ['error', 'warn']) { const old = console[level]; console[level] = (...args) => { note('console.' + level, args.map((x) => x?.message ?? (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')); old.apply(console, args); }; }
    addEventListener('unhandledrejection', (e) => note('unhandledrejection', e.reason));
    const wrap = (owner, name) => { const Old = owner[name]; if (!Old) return note('missing', name); owner[name] = new Proxy(Old, { construct(T, args, N) { try { return Reflect.construct(T, args, N); } catch (e) { note('new ' + name + '(' + JSON.stringify(args.slice(name === 'MediaRecorder' ? 1 : 0)) + ')', e); throw e; } } }); };
    wrap(window, 'AudioContext'); wrap(window, 'MediaRecorder');
    for (const [proto, method] of [[MediaRecorder.prototype, 'start'], [AudioContext.prototype, 'createMediaStreamSource']]) { const old = proto[method]; proto[method] = function (...args) { try { return old.apply(this, args); } catch (e) { note(method, e); throw e; } }; }
    const media = navigator.mediaDevices, original = media.getUserMedia.bind(media);
    media.getUserMedia = async (c) => { const s = await original(c); for (const t of s.getAudioTracks()) window.__mic.push({ at: Math.round(performance.now() - window.__from), kind: c?.audio?.sampleRate ? 'dictation' : 'meter', t }); return s; };`);
const tracks = () =>
  run(`const live = (k) => window.__mic.filter((m) => m.kind === k && m.t.readyState === 'live').length;
    return { dictation: live('dictation'), meter: live('meter'), openedSoFar: window.__mic.map((m) => m.kind + ' at ' + m.at + ' ms'), errors: window.__errors };`);
async function until(ok, timeoutMs) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if (ok(await tracks())) return true;
    if (Date.now() > end) return false;
    await sleep(200);
  }
}

// A short visit to every main view, an edit that is saved, the palette, provider settings and the analytics state.
const SECOND = 'Tourmarker2b8e55d1';
async function runTour() {
  await boot();
  await byCss('#sidebar');
  const names = await run(
    "return [...document.querySelectorAll('#sidebar button')].map((b) => b.textContent.trim()).filter(Boolean);",
  );
  step('sidebar', names);
  if (!names.includes('Story Overview'))
    throw new Error('Story Overview is missing from the sidebar');
  const problems = [];
  const crashed = () => run("return document.body.textContent.includes('Something went wrong.');");
  for (const name of names) {
    await navigate(name);
    await sleep(2500);
    const length = await run(
      "return document.querySelector('main')?.innerText.trim().length ?? 0;",
    );
    if ((await crashed()) || length < 20) problems.push(`${name}: ${length} characters`);
    if (name === 'Story Overview') await shot('02-story-overview');
  }
  step('views opened', { count: names.length, problems });

  await navigate('Manuscript');
  await sleep(3000);
  const editor = await byCss(EDITOR);
  await click('manuscript editor', editor);
  await call('POST', `/session/${id}/element/${editor[ELEMENT]}/value`, {
    text: ` ${SECOND} ends the tour.`,
  });
  for (let i = 0; i < 20 && !(await editorText())?.includes(`${SECOND} ends the tour.`); i++)
    await sleep(500);
  await waitFor(
    'save status',
    "return document.body.textContent.includes('All changes saved');",
    [],
    30000,
  );
  step('edit saved', true);

  await run(
    "document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));",
  );
  step(
    'palette opens',
    Boolean(await waitFor('palette', `return document.querySelector('[role="dialog"] input');`)),
  );
  await shot('03-palette');
  await run(
    "(document.querySelector('[role=\"dialog\"] input') ?? document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));",
  );
  await waitFor('palette closed', `return !document.querySelector('[role="dialog"]');`);

  await openSettings('ai');
  await sleep(2500);
  await shot('04-ai-provider');
  if (await crashed()) problems.push('settings: ai');
  await openSettings('experimental');
  // The build has no analytics, so its switch is hidden (#716); another switch proves that the list is loaded.
  await flagSwitch(BUS_LABEL);
  const analytics = await run(
    "return document.body.textContent.includes('Advanced analytics (fast story database)');",
  );
  step('analytics switch offered', analytics);
  if (analytics) problems.push('the analytics switch is offered');
  await shot('05-analytics');
  step(
    'databases',
    await runAsync(
      'const done = arguments[arguments.length - 1]; indexedDB.databases().then((d) => done(d.map((x) => x.name).sort()), (e) => done(String(e)));',
    ),
  );
  if (problems.length > 0) throw new Error(`views with problems: ${problems.join('; ')}`);
}
async function runRestart() {
  await boot();
  await byCss('#sidebar');
  await navigate('Manuscript');
  await byCss(EDITOR);
  const text = await editorText();
  step('text after the restart', {
    first: Boolean(text?.includes(MARKER)),
    second: Boolean(text?.includes(SECOND)),
  });
  await sleep(5000);
  if (!text?.includes(MARKER) || !text.includes(SECOND))
    throw new Error('text was lost by the restart');
}

// #1474/#1475: what a user sees when dictation cannot start. BUS is new-bare, new-plugins or old-bare.
const MESSAGE = 'This device cannot record audio. On Linux, install the GStreamer plugins';
const buttons = () =>
  run(`return [...document.querySelectorAll('button')].filter((b) => b.offsetParent && /dictation|voice input|listening/i.test(b.getAttribute('aria-label') ?? ''))
    .map((b) => (b.closest('[aria-label="Voice Control"]') ? 'panel: ' : 'field: ') + b.getAttribute('aria-label'));`);
const watchNotices = () =>
  run(`window.__seen = []; const look = () => { for (const e of document.querySelectorAll('[role="alert"],[role="status"],[aria-live]')) { const t = e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 260); if (t && !window.__seen.includes(t)) window.__seen.push(t); } };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true }); look();`);
async function runMessage() {
  const isNew = BUS.startsWith('new');
  await boot();
  const en = await run(
    "return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'EN') ?? null;",
  );
  if (en) await click('portal language EN', en);
  await click('load demo project', await byText('button', 'Load demo project'));
  await byCss('#sidebar');
  await sleep(3000);
  await navigate('Manuscript');
  await byCss(EDITOR);
  await sleep(1500);
  const speech = await run(
    "return 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;",
  );
  const inFields = (await buttons()).filter((b) => b.startsWith('field: '));
  step('manuscript microphone buttons', { browserSpeechRecognition: speech, inFields });
  await shot('02-manuscript');
  await openSettings('experimental');
  await setSwitch(VOICE, true);
  await setSwitch(VOICE_WASM, true);
  await openSettings('voice');
  if (!(await isOn(await masterSwitch()))) await click('voice on', await masterSwitch());
  await click('download Whisper', await byText('button', 'Download STT (Whisper)'));
  const outcome = await waitFor(
    'model download',
    `const alert = document.querySelector('[role="dialog"] [role="alert"]'); if (alert) return alert.textContent;
     return document.body.textContent.includes('Downloaded and ready for local voice processing') ? 'ready' : null;`,
    [],
    420000,
  );
  step('model download', outcome);
  if (outcome !== 'ready')
    throw new Error('NOT TESTABLE: the offline speech model could not be loaded');
  await watchNotices();
  const attempt = async (kind) => {
    // An earlier message must be gone, otherwise it would count for this attempt.
    await waitFor(
      'the previous message to disappear',
      'return !document.body.textContent.includes(arguments[0]);',
      [MESSAGE],
      60000,
    );
    await run('window.__seen.length = 0;');
    await click(`start ${kind}`, await panelButton(`Start ${kind}`));
    // Listening records only once it hears something: a tone stands in for speech.
    if (kind === 'listening') {
      await microphone('while listening', true, 20000);
      execFileSync('paplay', ['--device=synthetic', 'tone.wav']);
      step('played a tone', { recorders: recorders() });
    }
    const end = Date.now() + 30000;
    let message = false;
    while (!message && Date.now() < end) {
      message = await run('return document.body.textContent.includes(arguments[0]);', [MESSAGE]);
      if (!message) await sleep(300);
    }
    await shot(`03-${kind}`);
    await sleep(1500);
    const result = {
      message,
      notices: await run('return window.__seen;'),
      panel: (await buttons()).filter((b) => b.startsWith('panel: ')),
      recorders: recorders(),
    };
    step(`after start ${kind}`, result);
    return result;
  };
  const dictation = await attempt('dictation');
  const stopped = dictation.panel.includes('panel: Start dictation');
  const problems = [];
  if (isNew && !speech && inFields.length)
    problems.push('a microphone button without speech recognition is still shown');
  if (!isNew && !speech && !inFields.length)
    problems.push('CONTROL: 1.29.11 shows no such button either');
  if (BUS === 'new-bare') {
    if (!dictation.message) problems.push('no message for a device that cannot record');
    if (!stopped) problems.push('dictation is still shown as active after the error');
    const listening = await attempt('listening');
    if (!listening.message) problems.push('no message when listening cannot start');
    if (!listening.panel.includes('panel: Start listening'))
      problems.push('listening is still shown as active after the error');
  }
  if (BUS === 'new-plugins' && (dictation.message || stopped))
    problems.push('dictation does not run although the plugins are installed');
  if (BUS === 'old-bare' && dictation.message)
    problems.push('CONTROL: 1.29.11 shows the message too');
  if (problems.length) throw new Error(problems.join('; '));
}

let failure = null;
try {
  step('session', { mode, bus: BUS, browserVersion: session.capabilities?.browserVersion ?? null });
  await {
    old: runOld,
    new: runNew,
    probe: runProbe,
    voice: runVoice,
    message: runMessage,
    tour: runTour,
    restart: runRestart,
  }[mode]();
} catch (error) {
  failure = error;
  step('FAILURE', String(error?.stack ?? error));
  await shot('99-failure').catch(() => {});
} finally {
  await call('DELETE', `/session/${id}`).catch((e) => step('deleteSession', String(e)));
  writeFileSync(`${outDir}/${NAME}.json`, `${JSON.stringify(report, null, 2)}\n`);
}
if (failure) process.exit(1);
