// Evidence only, never merged (#1520): the packaged Tauri app with a chapter of 15,000 words, measured like probes/qt/editor.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const [application, outDir, label, size = '15000', mode = ''] = process.argv.slice(2);
const WORDS = Number(size);
// In a very long chapter fewer keys give the same picture in a bearable time.
const KEYS = WORDS > 50_000 ? 28 : 84;
mkdirSync(outDir, { recursive: true });
const isWindows = process.platform === 'win32';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function call(method, path, body) {
  const response = await fetch(`http://127.0.0.1:4444${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(
      `${method} ${path} -> ${response.status} ${JSON.stringify(json).slice(0, 600)}`,
    );
  return json.value;
}

/** Start time and memory of the app and everything it started. */
function processes() {
  if (isWindows) {
    const script = `$all = Get-CimInstance Win32_Process; $app = $all | Where-Object { $_.ExecutablePath -eq '${application}' } | Select-Object -First 1
      $ids = @($app.ProcessId); do { $n = $ids.Count; $ids = @($all | Where-Object { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) } while ($ids.Count -ne $n)
      $sum = (Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum
      $start = [DateTimeOffset](Get-Process -Id $app.ProcessId).StartTime
      @{ memoryMb = $sum / 1MB; startedAt = $start.ToUnixTimeMilliseconds(); count = $ids.Count } | ConvertTo-Json`;
    return JSON.parse(
      execFileSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' }),
    );
  }
  const script = `
import json,os,subprocess
app=int(subprocess.check_output(['pgrep','-xo','worldscript-stu']).split()[0])
parent={}
for p in filter(str.isdigit,os.listdir('/proc')):
    try: parent[int(p)]=int(open(f'/proc/{p}/stat').read().rsplit(')',1)[1].split()[1])
    except OSError: pass
ids={app}
while True:
    more={p for p,q in parent.items() if q in ids}|ids
    if more==ids: break
    ids=more
pss=0
for p in ids:
    out=subprocess.run(['sudo','cat',f'/proc/{p}/smaps_rollup'],capture_output=True,text=True).stdout
    pss+=sum(int(l.split()[1]) for l in out.splitlines() if l.startswith('Pss:'))
ticks=int(open(f'/proc/{app}/stat').read().rsplit(')',1)[1].split()[19])
boot=[int(l.split()[1]) for l in open('/proc/stat') if l.startswith('btime')][0]
import time
boot=time.time()-float(open('/proc/uptime').read().split()[0])
print(json.dumps({'memoryMb':pss/1024,'startedAt':(boot+ticks/os.sysconf('SC_CLK_TCK'))*1000,'count':len(ids)}))`;
  return JSON.parse(execFileSync('python3', ['-c', script], { encoding: 'utf8' }));
}

const SENTENCE =
  'Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen, doch der Schlick lag grau und glänzend da, und kein einziger Priel füllte sich.'.split(
    ' ',
  );
const words = Array.from({ length: WORDS }, (_, i) => SENTENCE[i % SENTENCE.length]);
const paragraphs = [];
for (let i = 0; i < words.length; i += 60) paragraphs.push(words.slice(i, i + 60).join(' '));
const chapter = paragraphs.join(' \n\n');

const inApp = {
  firstPicture: `const e = performance.getEntriesByName('first-contentful-paint')[0]; return e ? performance.timeOrigin + e.startTime : null;`,
  click: `const [texts] = arguments; const all = [...document.querySelectorAll('button, a')].filter((b) => b.offsetParent);
    const hit = all.find((b) => texts.some((t) => (b.getAttribute('aria-label') ?? b.textContent).trim().toLowerCase().startsWith(t.toLowerCase())));
    if (hit) hit.click(); return hit ? true : all.map((b) => (b.getAttribute('aria-label') ?? b.textContent).trim()).slice(0, 40);`,
  fill: `const [text] = arguments; const f = document.querySelector('[data-testid=manuscript-editor-textarea]'); if (!f) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(f, text);
    f.dispatchEvent(new Event('input', { bubbles: true })); return true;`,
  // The visible letters are in the layer behind the field, so a key counts as shown when that layer has it and a frame followed.
  type: `const [share, keys, count, done] = arguments; (async () => {
    const f = document.querySelector('[data-testid=manuscript-editor-textarea]'); const mirror = document.querySelector('[data-testid=manuscript-editor-mirror]');
    const frame = () => new Promise((r) => requestAnimationFrame(r)); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const afterPaint = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
    f.focus(); const at = Math.round(share * f.value.length); f.setSelectionRange(at, at); await wait(1500);
    const times = []; const sync = []; const shown = [];
    for (let i = 0; i < count; i++) {
      const key = keys[i % keys.length]; const before = mirror.textContent.length; const start = performance.now();
      document.execCommand('insertText', false, key); sync.push(performance.now() - start);
      while (mirror.textContent.length === before) { if (performance.now() - start > 5000) return done('never shown at key ' + i); await frame(); }
      shown.push(performance.now() - start); await afterPaint(); times.push(performance.now() - start); await wait(25);
    }
    times.sort((a, b) => a - b); const q = (s) => times[Math.floor(s * (times.length - 1))];
    const mid = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
    done({ median: q(0.5), p95: q(0.95), max: times.at(-1), keys: count, sync: mid(sync), shown: mid(shown) });
  })().catch((e) => done('error: ' + e));`,
  style: `const [css] = arguments; let el = document.getElementById('evidence-css'); if (!el) { el = document.createElement('style'); el.id = 'evidence-css'; document.head.append(el); } el.textContent = css; return CSS.supports('content-visibility', 'auto');`,
  // What single reads cost right after a key, before the next picture.
  costs: `const [count, done] = arguments; (async () => {
    const f = document.querySelector('[data-testid=manuscript-editor-textarea]'); const mirror = document.querySelector('[data-testid=manuscript-editor-mirror]');
    const c = document.createElement('textarea'); c.value = f.value; c.style.cssText = getComputedStyle(f).cssText + ';position:fixed;left:0;top:0;width:' + f.clientWidth + 'px;height:' + f.clientHeight + 'px';
    document.body.append(c); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const mid = (v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
    const run = async (el, inApp) => { el.focus(); const at = Math.round(el.value.length / 2); el.setSelectionRange(at, at); await wait(1500); const all = {};
      const take = (name, work) => { const s = performance.now(); work(); (all[name] ??= []).push(performance.now() - s); };
      let react = 0; const early = () => { react = performance.now(); }; el.addEventListener('beforeinput', early);
      let input = 0; const note = () => { input = performance.now(); }; window.addEventListener('input', note, true);
      for (let i = 0; i < count; i++) { const s = performance.now(); document.execCommand('insertText', false, 'e'); const e = performance.now();
        (all['command until input event'] ??= []).push(input - s); (all['input event until return'] ??= []).push(e - input);
        take('read value', () => el.value.length); take('read selection', () => el.selectionStart); take('lay out field', () => el.scrollHeight);
        if (inApp) { take('read layer text', () => mirror.textContent.length); take('lay out layer', () => mirror.scrollHeight); }
        await wait(120); }
      el.removeEventListener('beforeinput', early); window.removeEventListener('input', note, true);
      return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, mid(v)])); };
    const app = await run(f, true); const plain = await run(c, false); c.remove(); done({ app, plain });
  })().catch((e) => done('error: ' + e));`,
  // A plain field with the same text and size, no app code: the floor of this web view.
  bare: `const [count, done] = arguments; (async () => {
    const f = document.querySelector('[data-testid=manuscript-editor-textarea]'); const c = document.createElement('textarea');
    c.value = f.value; const r = f.getBoundingClientRect(); c.style.cssText = getComputedStyle(f).cssText + ';position:fixed;z-index:9999;color:black;background:white;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    document.body.append(c); c.focus(); const at = Math.round(c.value.length / 2); c.setSelectionRange(at, at); await new Promise((r) => setTimeout(r, 1500));
    const t = []; for (let i = 0; i < count; i++) { const s = performance.now(); document.execCommand('insertText', false, 'e');
      await new Promise((r) => requestAnimationFrame(() => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0); })); t.push(performance.now() - s); await new Promise((r) => setTimeout(r, 25)); }
    c.remove(); t.sort((a, b) => a - b); done({ median: t[Math.floor(t.length / 2)], p95: t[Math.floor(t.length * .95)] });
  })().catch((e) => done('error: ' + e));`,
};

const VARIANTS = {
  'as shipped': '',
  'no opacity change':
    '[data-testid=manuscript-editor-mirror]{opacity:1!important;transition:none!important}',
  'paragraphs off screen skipped':
    '[data-testid=manuscript-editor-mirror]>div{content-visibility:auto;contain-intrinsic-size:auto 80px}',
  both: '[data-testid=manuscript-editor-mirror]{opacity:1!important;transition:none!important}[data-testid=manuscript-editor-mirror]>div{content-visibility:auto;contain-intrinsic-size:auto 80px}',
  'layer not laid out': '[data-testid=manuscript-editor-mirror]{display:none!important}',
  'field not laid out': '[data-testid=manuscript-editor-textarea]{white-space:pre!important}',
};

async function diagnose(js, jsLater, sessionId) {
  const rows = [];
  const supports = await js(inApp.style, '');
  for (const [name, css] of Object.entries(VARIANTS)) {
    await js(inApp.style, css);
    await sleep(2500);
    rows.push({ name, ...(await jsLater(inApp.type, 0.5, 'Größe über Äcker ', 28)) });
  }
  await js(inApp.style, '');
  console.log('```json\n' + JSON.stringify(await jsLater(inApp.costs, 28), null, 1) + '\n```');
  rows.push({ name: 'plain field, no app', ...(await jsLater(inApp.bare, 28)) });
  const cdp = (cmd, params = {}) =>
    call('POST', `/session/${sessionId}/ms/cdp/execute`, { cmd, params });
  if (isWindows) {
    try {
      await cdp('Profiler.enable');
      await cdp('Profiler.setSamplingInterval', { interval: 200 });
      await cdp('Profiler.start');
      await jsLater(inApp.type, 0.5, 'Größe über Äcker ', 28);
      const { profile } = await cdp('Profiler.stop');
      writeFileSync(`${outDir}/typing.cpuprofile`, JSON.stringify(profile));
    } catch (e) {
      console.log('no profile: ' + e.message);
    }
  }
  writeFileSync(`${outDir}/diagnose.json`, JSON.stringify(rows, null, 2));
  const n = (v) => (typeof v === 'number' ? v.toFixed(1) : '-');
  const text = [
    `### ${label}, ${WORDS} words, content-visibility ${supports}`,
    '',
    '| Variant | own code until return | letter in the layer | picture (median) | 95% |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows.map(
      (r) => `| ${r.name} | ${n(r.sync)} | ${n(r.shown)} | ${n(r.median)} | ${n(r.p95)} |`,
    ),
    '',
  ].join('\n');
  console.log(text);
}

async function run(index) {
  const caps = { alwaysMatch: { 'tauri:options': { application } } };
  const { sessionId } = await call('POST', '/session', { capabilities: caps });
  const js = (script, ...args) =>
    call('POST', `/session/${sessionId}/execute/sync`, { script, args });
  const jsLater = (script, ...args) =>
    call('POST', `/session/${sessionId}/execute/async`, { script, args });
  const picture = async (name) =>
    writeFileSync(
      `${outDir}/${name}.png`,
      Buffer.from(await call('GET', `/session/${sessionId}/screenshot`), 'base64'),
    );
  const click = async (...texts) => {
    let seen;
    for (let i = 0; i < 40; i++) {
      seen = await js(inApp.click, texts);
      if (seen === true) return;
      await sleep(500);
    }
    await picture(`stuck-${index}`);
    throw new Error(`no button ${texts}: ${JSON.stringify(seen)}`);
  };
  try {
    await call('POST', `/session/${sessionId}/timeouts`, { script: 300_000 });
    let shownAt = null;
    for (let i = 0; i < 40 && !shownAt; i++) {
      shownAt = await js(inApp.firstPicture);
      await sleep(250);
    }
    await sleep(4000);
    const empty = processes();
    if (await js(`return Boolean(document.querySelector('[data-testid=welcome-portal]'))`)) {
      await click(
        'Create New Project',
        'Create a new project',
        'New Project',
        'Start a new',
        'Neues Projekt',
      );
      await click('Blank', 'Start with a blank', 'Leer');
      await sleep(3000);
    }
    await click('Manuscript', 'Manuskript');
    await sleep(2000);
    if (!(await js(inApp.fill, chapter))) throw new Error('no editor');
    await sleep(6000);
    const loaded = processes();
    if (mode === 'diagnose') {
      await diagnose(js, jsLater, sessionId);
      return null;
    }
    const typingMs = {};
    for (const [place, share] of [
      ['end', 1],
      ['middle', 0.5],
      ['start', 0],
    ]) {
      typingMs[place] = await jsLater(inApp.type, share, 'Größe über Äcker, süße Öfen ', KEYS);
      if (typeof typingMs[place] === 'string') throw new Error(`${place}: ${typingMs[place]}`);
    }
    await picture(`tauri-${index + 1}`);
    await sleep(3000);
    const uncoverMs = null;
    return {
      uncoverMs,
      startMs: shownAt - empty.startedAt,
      processes: loaded.count,
      typingMs,
      memoryMb: { empty: empty.memoryMb, loaded: loaded.memoryMb, typed: processes().memoryMb },
    };
  } finally {
    await call('DELETE', `/session/${sessionId}`).catch(() => undefined);
    await sleep(2000);
  }
}

const runs = [];
if (mode === 'diagnose') {
  await run(0);
  process.exit(0);
}
for (let i = 0; i < 3; i++) runs.push(await run(i));
writeFileSync(`${outDir}/result.json`, JSON.stringify(runs, null, 2));
const m = (pick) => middle(runs.map(pick));
const line = (place, name) =>
  `| Key to finished picture, ${name} of the chapter | ${m((r) => r.typingMs[place].median).toFixed(1)} ms, 95 of 100 under ${m((r) => r.typingMs[place].p95).toFixed(1)} ms, worst ${m((r) => r.typingMs[place].max).toFixed(1)} ms |`;
const table = [
  `### ${label}, ${WORDS} words`,
  '',
  '| Measured (middle of three runs) | Result |',
  '| --- | --- |',
  `| Start until the first picture | ${m((r) => r.startMs).toFixed(0)} ms |`,
  line('start', 'start'),
  line('middle', 'middle'),
  line('end', 'end'),
  `| Own code, letter shown, picture (middle) | ${m((r) => r.typingMs.middle.sync).toFixed(1)}, ${m((r) => r.typingMs.middle.shown).toFixed(1)}, ${m((r) => r.typingMs.middle.median).toFixed(1)} ms |`,
  `| Memory: open, with the chapter, after typing | ${m((r) => r.memoryMb.empty).toFixed(0)}, ${m((r) => r.memoryMb.loaded).toFixed(0)}, ${m((r) => r.memoryMb.typed).toFixed(0)} MB in ${runs[0].processes} processes |`,
  '',
].join('\n');
console.log(table);
