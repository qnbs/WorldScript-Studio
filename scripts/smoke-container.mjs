#!/usr/bin/env node
// QNBS-v3 (#1313): run the built image and prove what it serves: config syntax, the NGINX security floor, health check, SPA routing, the nginx.conf headers, caching, the service worker and gzip.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// QNBS-v3 (#1313): oldest release per branch outside every nginx.org advisory range as of 2026-12-08; older branches fail, newer ones postdate those advisories.
export const NGINX_FLOORS = Object.freeze({ '1.30': '1.30.8', 1.31: '1.31.10' });
export const SPA_PROBE_PATH = '/worldscript-smoke/deep/route';
export const MISSING_ASSET_PATH = '/assets/worldscript-smoke-missing.js';
// The Cache-Control value NGINX derives from each `expires` value used in nginx.conf.
const EXPIRES_CACHE_CONTROL = Object.freeze({ '1y': 'max-age=31536000', '-1': 'no-cache' });

export function parseNginxVersion(output) {
  const match = /nginx\/(\d+)\.(\d+)\.(\d+)/.exec(String(output));
  return match ? match.slice(1, 4).join('.') : null;
}

export function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  const index = a.findIndex((part, i) => part !== b[i]);
  if (index === -1) return 0;
  return a[index] < b[index] ? -1 : 1;
}

/** null when the version meets the floor of its branch, otherwise the reason it does not. */
export function nginxFloorFailure(version) {
  if (!/^\d+\.\d+\.\d+$/.test(String(version))) return `unreadable NGINX version ${version}`;
  const branch = version.split('.').slice(0, 2).join('.');
  const floor = NGINX_FLOORS[branch];
  if (floor) {
    return compareVersions(version, floor) < 0 ? `NGINX ${version} is below ${floor}` : null;
  }
  const newest = Object.keys(NGINX_FLOORS).sort(compareVersions).at(-1) ?? '0.0';
  return compareVersions(`${branch}.0`, `${newest}.0`) > 0
    ? null
    : `NGINX ${version} is on a branch without a security floor (${Object.keys(NGINX_FLOORS).join(', ')})`;
}

function unquote(value) {
  return /^".*"$/.test(value) ? value.slice(1, -1) : value;
}

const LOCATION = /^location\s+(.+?)\s*\{$/;
const ADD_HEADER = /^add_header\s+(\S+)\s+(".*?"|\S+)(?:\s+always)?\s*;$/;
const EXPIRES = /^expires\s+(\S+)\s*;$/;

const newBlock = () => ({ headers: new Map(), expires: null });

function applyDirective(block, line) {
  const header = ADD_HEADER.exec(line);
  if (header) block.headers.set(header[1].toLowerCase(), unquote(header[2]));
  const expires = EXPIRES.exec(line);
  if (expires) block.expires = expires[1];
}

/** One config line: open a location block, close it, or record a directive in the open block. */
function parseLine(state, raw) {
  const line = raw.replace(/#.*$/, '').trim();
  const location = LOCATION.exec(line);
  if (location) {
    state.current = newBlock();
    state.locations.set(location[1], state.current);
  } else if (line === '}') {
    state.current = state.server;
  } else {
    applyDirective(state.current, line);
  }
}

/** add_header and expires per block: the server and each `location <match>`. */
export function parseNginxConf(text) {
  const server = newBlock();
  const state = { server, locations: new Map(), current: server };
  for (const raw of String(text).split('\n')) parseLine(state, raw);
  return { server, locations: state.locations };
}

/** Every response must carry the server-level headers plus its location's own, which win by name; NGINX drops the server set for a location with any add_header, so such a location has to repeat it. */
export function expectedFor(blocks, locationMatch) {
  const block = locationMatch === null ? blocks.server : blocks.locations.get(locationMatch);
  if (!block) return null;
  return { headers: new Map([...blocks.server.headers, ...block.headers]), expires: block.expires };
}

function locationRegex(key) {
  const regex = /^(~\*?)\s+(.+)$/.exec(key);
  if (!regex) return null;
  try {
    return new RegExp(regex[2], regex[1] === '~*' ? 'i' : '');
  } catch {
    return null;
  }
}

/** The location NGINX picks for a path among the regex ones: the first `~` or `~*` match in file order. */
export function regexLocationFor(blocks, path) {
  return [...blocks.locations.keys()].find((key) => locationRegex(key)?.test(path)) ?? null;
}

/** NGINX sends Cache-Control twice when expires and add_header both set it; fetch joins repeated headers with ", ". */
export function headerMatches(actual, expected) {
  if (typeof actual !== 'string') return false;
  return `, ${actual}, `.includes(`, ${expected}, `);
}

function headerFailures(label, response, expectation) {
  const failures = [];
  for (const [name, value] of expectation.headers) {
    const actual = response.headers.get(name);
    if (!headerMatches(actual, value)) {
      failures.push(
        `${label}: ${name} is ${JSON.stringify(actual)}, expected ${JSON.stringify(value)}`,
      );
    }
  }
  if (expectation.expires === null) return failures;
  const directive = EXPIRES_CACHE_CONTROL[expectation.expires];
  if (directive === undefined) {
    failures.push(`${label}: no expected Cache-Control for expires ${expectation.expires}`);
  } else if (!headerMatches(response.headers.get('cache-control'), directive)) {
    failures.push(`${label}: cache-control lacks ${directive} from expires ${expectation.expires}`);
  }
  return failures;
}

// A script element's src in any HTML attribute quoting: double, single or none, with optional spaces around `=`.
const SCRIPT_SRC = /<script\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;
const ROOT_ASSET = /^(?:\.?\/)?(assets\/[^?#]+\.js)(?:[?#].*)?$/;

function scriptSources(indexHtml) {
  return [...String(indexHtml).matchAll(SCRIPT_SRC)].map(
    ([, double, single, bare]) => double ?? single ?? bare,
  );
}

/** The first script src of a document, whatever its path, to show what the image actually references. */
export function firstScriptSrc(indexHtml) {
  return scriptSources(indexHtml)[0] ?? null;
}

/** The first script the document loads from the root /assets/ folder, as an absolute path. */
export function firstScriptAsset(indexHtml) {
  const match = scriptSources(indexHtml)
    .map((src) => ROOT_ASSET.exec(src))
    .find(Boolean);
  return match ? `/${match[1]}` : null;
}

function documentFailures(blocks, { root, spa }) {
  const failures = [];
  if (root.status !== 200) failures.push(`GET /: status ${root.status}`);
  if (!String(root.headers.get('content-type')).startsWith('text/html')) {
    failures.push('GET /: content-type is not text/html');
  }
  failures.push(...headerFailures('GET /', root, expectedFor(blocks, null)));
  if (spa.status !== 200 || spa.body !== root.body) {
    failures.push(`GET ${SPA_PROBE_PATH}: no SPA fallback to index.html (status ${spa.status})`);
  }
  return failures;
}

function serviceWorkerFailures(blocks, sw) {
  const expectation = expectedFor(blocks, '= /sw.js');
  if (!expectation) return ['nginx.conf: no `location = /sw.js` block'];
  const failures = sw.status === 200 ? [] : [`GET /sw.js: status ${sw.status}`];
  return [...failures, ...headerFailures('GET /sw.js', sw, expectation)];
}

function assetFailures(blocks, responses, assetPath) {
  const { asset, missing } = responses;
  if (!assetPath) {
    return [
      `index.html: no assets/*.js script (first script src: ${firstScriptSrc(responses.root.body) ?? 'none'})`,
    ];
  }
  const match = regexLocationFor(blocks, assetPath);
  if (!match) return [`nginx.conf: no regex location matches ${assetPath}`];
  const failures = asset.status === 200 ? [] : [`GET ${assetPath}: status ${asset.status}`];
  failures.push(...headerFailures(`GET ${assetPath}`, asset, expectedFor(blocks, match)));
  if (asset.headers.get('content-encoding') !== 'gzip') {
    failures.push(`GET ${assetPath}: not gzip-encoded for Accept-Encoding: gzip`);
  }
  // A 404 status is not enough: `error_page 404 /index.html` would answer with the document itself.
  const spaBody = missing.body === responses.root.body;
  if (missing.status !== 404 || spaBody) {
    const served = spaBody ? ' and the SPA document' : '';
    failures.push(
      `GET ${MISSING_ASSET_PATH}: status ${missing.status}${served}, expected 404 without SPA fallback`,
    );
  }
  return failures;
}

/** Pure verdict over the fetched responses ({ status, headers: Headers, body } each) against nginx.conf. */
export function evaluateResponses(conf, responses, assetPath) {
  const blocks = parseNginxConf(conf);
  const parserFailure =
    blocks.server.headers.size === 0 ? ['nginx.conf: no server-level add_header was parsed'] : [];
  return [
    ...parserFailure,
    ...documentFailures(blocks, responses),
    ...serviceWorkerFailures(blocks, responses.sw),
    ...assetFailures(blocks, responses, assetPath),
  ];
}

function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, out: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
}

// Docker health states after which polling cannot change the verdict.
const FINAL_HEALTH = new Set(['healthy', 'unhealthy']);

/** The verdict plus Docker's last probe result, so a failing HEALTHCHECK says why. */
export function describeHealth(health, healthJson) {
  let last = null;
  try {
    last = JSON.parse(healthJson)?.Log?.at(-1) ?? null;
  } catch {
    last = null;
  }
  const probe = last
    ? `; last probe exit ${last.ExitCode}: ${JSON.stringify(
        String(last.Output ?? '')
          .trim()
          .slice(0, 300),
      )}`
    : '; no probe result recorded';
  return `HEALTHCHECK: container is ${health || 'unknown'}${probe}`;
}

function healthFailure(container, health) {
  return describeHealth(
    health,
    docker(['inspect', '--format', '{{json .State.Health}}', container]).out,
  );
}

async function waitForHealth(container, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = docker(['inspect', '--format', '{{.State.Health.Status}}', container]).out;
    if (FINAL_HEALTH.has(state) || Date.now() > deadline) return state;
    await new Promise((done) => setTimeout(done, 2000));
  }
}

async function probe(base, path, headers = {}) {
  const response = await fetch(`${base}${path}`, { headers, redirect: 'manual' });
  return { status: response.status, headers: response.headers, body: await response.text() };
}

async function probeAll(base) {
  const root = await probe(base, '/');
  const assetPath = firstScriptAsset(root.body);
  const responses = {
    root,
    spa: await probe(base, SPA_PROBE_PATH),
    sw: await probe(base, '/sw.js'),
    asset: assetPath ? await probe(base, assetPath, { 'accept-encoding': 'gzip' }) : null,
    missing: await probe(base, MISSING_ASSET_PATH),
  };
  return { responses, assetPath };
}

/** The probe verdict, or one finding when a probe cannot complete, so the findings collected before it still print. */
export async function probeFindings(base, conf) {
  let probed;
  try {
    probed = await probeAll(base);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { assetPath: null, failures: [`HTTP probes failed against ${base}: ${reason}`] };
  }
  // Outside the try: an error in the verdict itself must surface as an error, not as a probe failure.
  const { responses, assetPath } = probed;
  return { assetPath, failures: evaluateResponses(conf, responses, assetPath) };
}

async function inspectContainer(container, conf) {
  const health = await waitForHealth(container, 120_000);
  const failures = health === 'healthy' ? [] : [healthFailure(container, health)];
  const syntax = docker(['exec', container, 'nginx', '-t']);
  if (syntax.status !== 0) failures.push(`nginx -t failed: ${syntax.out}`);
  const version = parseNginxVersion(docker(['exec', container, 'nginx', '-v']).out);
  const floor = nginxFloorFailure(version);
  if (floor) failures.push(floor);
  const port = docker(['port', container, '80/tcp']).out.split('\n')[0]?.split(':').pop();
  const probed = await probeFindings(`http://127.0.0.1:${port}`, conf);
  failures.push(...probed.failures);
  const assetPath = probed.assetPath;
  console.log(`[smoke-container] NGINX ${version}, health ${health}, asset ${assetPath ?? '-'}`);
  return failures;
}

export async function main(image = process.argv[2]) {
  if (!image) {
    console.error('usage: node scripts/smoke-container.mjs <image-id>');
    return 2;
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const conf = readFileSync(resolve(root, 'nginx.conf'), 'utf8');
  const started = docker(['run', '-d', '-p', '127.0.0.1::80', image]);
  if (started.status !== 0) throw new Error(`docker run failed: ${started.out}`);
  const container = started.out.split('\n').at(-1) ?? '';
  let failures;
  try {
    failures = await inspectContainer(container, conf);
  } finally {
    docker(['rm', '-f', container]);
  }
  for (const failure of failures) console.error(`  - ${failure}`);
  console.log(
    failures.length === 0
      ? '[smoke-container] PASS: config, NGINX floor, health, routing, headers, caching, service worker and gzip'
      : `[smoke-container] FAIL: ${failures.length} finding(s)`,
  );
  return failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main();
}
