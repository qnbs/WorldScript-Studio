/** The few WebDriver calls the update test needs, against the driver on port 4444. */
import { writeFileSync } from 'node:fs';

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Repeats `look` until it gives a value. */
export async function until(label, look, ms = 60000) {
  for (const end = Date.now() + ms; ; await sleep(500)) {
    const value = await Promise.resolve()
      .then(look)
      .catch(() => null);
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${label}`);
  }
}

async function call(method, url, body) {
  const response = await fetch(`http://127.0.0.1:4444${url}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(`${method} ${url} -> ${response.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json.value;
}

/** A session with the app; `capabilities` say how to reach it. */
export async function openPage(capabilities) {
  const { sessionId } = await call('POST', '/session', {
    capabilities: { alwaysMatch: capabilities },
  });
  const at = `/session/${sessionId}`;
  const run = (script, ...args) => call('POST', `${at}/execute/sync`, { script, args });
  const find = (selector, ms) =>
    until(selector, () => run('return document.querySelector(arguments[0]);', selector), ms);
  const button = (pattern, ms) =>
    until(
      `button ${pattern}`,
      () =>
        run(
          `return [...document.querySelectorAll('button')]
            .find((b) => !b.disabled && new RegExp(arguments[0]).test(b.textContent.trim())) ?? null;`,
          pattern,
        ),
      ms,
    );
  const click = (element) => run('arguments[0].click();', element);
  return {
    run,
    find,
    button,
    click,
    text: () => run('return document.body.innerText;'),
    version: () =>
      call('POST', `${at}/execute/async`, {
        script: `const done = arguments[0];
          window.__TAURI_INTERNALS__.invoke('plugin:app|version').then(done, (e) => done(String(e)));`,
        args: [],
      }),
    picture: async (file) =>
      writeFileSync(file, Buffer.from(await call('GET', `${at}/screenshot`), 'base64')),
    close: () => call('DELETE', at).catch(() => {}),
  };
}
