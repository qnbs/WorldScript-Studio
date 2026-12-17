// Evidence branch only (#1444, v1.29.10 qualification), never merged. Drives the installed candidate .deb through
// tauri-driver: demo project, semantic model status, index rebuild without the model (negative phase), then an explicit
// model download as the positive control, and a second rebuild. Plain WebDriver HTTP, no client library.
// Phase boundaries go to the report as epoch seconds so the workflow can split the DNS capture by phase.
import { writeFileSync } from 'node:fs';

const [application, outDir = '.'] = process.argv.slice(2);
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

const report = { application, steps: [], phases: {} };
const step = (name, value) => {
  report.steps.push({ name, value, at: Date.now() / 1000 });
  console.log(`${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
};
const mark = (name) => {
  report.phases[name] = Date.now() / 1000;
  step(`phase ${name}`, report.phases[name]);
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
  writeFileSync(`${outDir}/${name}.png`, Buffer.from(png, 'base64'));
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
const statusText = () =>
  run(
    'return document.querySelector(\'[data-testid="semantic-model-status"]\')?.textContent ?? null;',
  );
const cacheInventory = () =>
  runAsync(
    `const done = arguments[arguments.length - 1];
     (async () => {
       const out = {};
       for (const key of await caches.keys()) {
         const urls = (await (await caches.open(key)).keys()).map((r) => r.url);
         out[key] = { entries: urls.length, modelHostEntries: urls.filter((u) => /huggingface|hf\\.co/.test(u)).length };
       }
       return out;
     })().then(done, (e) => done('error: ' + e));`,
  );
async function rebuildIndex(label) {
  await click('settings: advanced AI', await byCss('[data-testid="settings-nav-advanced-ai"]'));
  const before = await run(
    'return document.body.innerText.match(/Indexed \\d+ passages\\./g)?.length ?? 0;',
  );
  await click(`rebuild index (${label})`, await byText('button', 'Rebuild local search index'));
  const count = await waitFor(
    `index rebuilt (${label})`,
    `const all = document.body.innerText.match(/Indexed (\\d+) passages\\./g) ?? [];
     return all.length > arguments[0] ? Number(all.at(-1).match(/\\d+/)[0]) : null;`,
    [before],
    120000,
  );
  step(`indexed passages (${label})`, count);
  if (!(count >= 1)) throw new Error(`the ${label} rebuild indexed no passage`);
  return count;
}

let failure = null;
try {
  step('session', { id, browserName: session.capabilities?.browserName ?? null });
  mark('boot');
  await waitFor(
    'welcome portal or main chrome',
    'return document.querySelector(\'[data-testid="welcome-portal"], #sidebar\');',
    [],
    60000,
  );
  await shot('01-boot');
  const en = await run(
    "return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'EN') ?? null;",
  );
  if (en) await click('portal language EN', en);
  await click('load demo project', await byText('button', 'Load demo project'));
  await byCss('#sidebar');
  step('demo project title', await run('return document.title;'));
  await click('nav: settings', await byCss('#sidebar [data-tour="nav-settings"]'));
  await click('settings: local AI', await byCss('[data-testid="settings-nav-local-ai"]'));
  await waitFor(
    'model status settled',
    "const t = document.querySelector('[data-testid=\"semantic-model-status\"]')?.textContent ?? ''; return t && !t.startsWith('Checking') ? t : null;",
    [],
    60000,
  );
  const missing = await statusText();
  step('model status before any click', missing);
  if (!missing.startsWith('Not downloaded'))
    throw new Error(`expected the model to be absent, status: ${missing}`);
  await shot('02-model-missing');

  mark('negative-start');
  const lexical = await rebuildIndex('without the model');
  await shot('03-rebuilt-lexical');
  step('idle 30 s after the rebuild (no click)', 'waiting');
  await sleep(30000);
  const cachesNegative = await cacheInventory();
  step('Cache Storage before the download click', cachesNegative);
  await click('settings: local AI', await byCss('[data-testid="settings-nav-local-ai"]'));
  const stillMissing = await waitFor(
    'model status settled after the rebuild',
    "const t = document.querySelector('[data-testid=\"semantic-model-status\"]')?.textContent ?? ''; return t && !t.startsWith('Checking') ? t : null;",
    [],
    60000,
  );
  step('model status after the rebuild', stillMissing);
  if (!stillMissing.startsWith('Not downloaded'))
    throw new Error(`the rebuild changed the model status: ${stillMissing}`);
  if (
    typeof cachesNegative !== 'object' ||
    Object.values(cachesNegative).some((c) => c.modelHostEntries > 0)
  )
    throw new Error('model files were cached without a download click');
  mark('negative-end');

  // Positive control: the explicit click must download, so the DNS capture and the cache check can see a download.
  mark('positive-start');
  await click('download semantic model', await byText('button', 'Download semantic model'));
  const ready = await waitFor(
    'model downloaded or failed',
    "const t = document.querySelector('[data-testid=\"semantic-model-status\"]')?.textContent ?? ''; const f = document.body.innerText.includes('The download failed.'); return t.startsWith('Downloaded') ? t : f ? 'FAILED' : null;",
    [],
    300000,
  );
  step('model status after the download click', ready);
  await shot('04-after-download');
  if (ready === 'FAILED') throw new Error('the explicit model download failed in the packaged app');
  const cachesPositive = await cacheInventory();
  step('Cache Storage after the download click', cachesPositive);
  const semantic = await rebuildIndex('with the model');
  step('passages lexical vs with model', { lexical, semantic });
  await shot('05-rebuilt-semantic');
  mark('positive-end');
} catch (error) {
  failure = error;
  step('FAILURE', String(error?.stack ?? error));
  await shot('99-failure').catch(() => {});
} finally {
  await call('DELETE', `/session/${id}`).catch((e) => step('deleteSession', String(e)));
  writeFileSync(`${outDir}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
}
if (failure) process.exit(1);
