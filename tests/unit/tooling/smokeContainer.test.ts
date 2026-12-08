// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  describeHealth,
  evaluateResponses,
  expectedFor,
  firstScriptAsset,
  firstScriptSrc,
  headerMatches,
  MISSING_ASSET_PATH,
  nginxFloorFailure,
  type ProbeResponse,
  parseNginxConf,
  parseNginxVersion,
  probeFindings,
  regexLocationFor,
  SPA_PROBE_PATH,
} from '../../../scripts/smoke-container.mjs';

// A Windows checkout with core.autocrlf=true has CRLF line endings; compare on LF.
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const conf = read('nginx.conf');
const blocks = parseNginxConf(conf);
const ASSET_LOCATION = regexLocationFor(blocks, '/assets/index-abc.js') ?? '';
const CACHE_CONTROL_FROM_EXPIRES: Record<string, string> = {
  '1y': 'max-age=31536000',
  '-1': 'no-cache',
};
const INDEX =
  '<!doctype html><script type="module" crossorigin src="/assets/index-abc.js"></script>';

/** What a correct server sends for one block: its add_header set plus the Cache-Control of its expires. */
function responseFor(
  locationMatch: string | null,
  extra: Record<string, string> = {},
  body = INDEX,
) {
  const expectation = expectedFor(blocks, locationMatch);
  const headers = new Headers(extra);
  for (const [name, value] of expectation?.headers ?? []) headers.append(name, value);
  const expires = expectation?.expires;
  if (expires) headers.append('cache-control', CACHE_CONTROL_FROM_EXPIRES[expires] ?? '');
  return { status: 200, headers, body } satisfies ProbeResponse;
}

function passingResponses() {
  return {
    root: responseFor(null, { 'content-type': 'text/html' }),
    spa: responseFor(null, { 'content-type': 'text/html' }),
    sw: responseFor('= /sw.js', {}, 'self.addEventListener'),
    asset: responseFor(ASSET_LOCATION, { 'content-encoding': 'gzip' }, 'export{}'),
    missing: { status: 404, headers: new Headers(), body: '' },
  };
}

const without = (response: ProbeResponse, name: string) => {
  const headers = new Headers(response.headers as Headers);
  headers.delete(name);
  return { ...response, headers };
};

describe('smoke-container verdict (#1313)', () => {
  it('reads the NGINX version from nginx -v output', () => {
    expect(parseNginxVersion('nginx version: nginx/1.30.8')).toBe('1.30.8');
    expect(parseNginxVersion('nginx: [emerg] something')).toBeNull();
  });

  it.each([
    ['1.30.8', true],
    ['1.31.10', true],
    ['1.31.11', true],
    ['1.32.0', true],
    ['1.30.7', false],
    ['1.31.9', false],
    ['1.29.9', false],
    ['1.27.5', false],
  ])('applies the per-branch security floor to NGINX %s', (version, passes) => {
    expect(nginxFloorFailure(version) === null).toBe(passes);
  });

  it('fails closed on an unreadable version', () => {
    expect(nginxFloorFailure(null)).toMatch(/unreadable/);
    expect(nginxFloorFailure('1.30')).toMatch(/unreadable/);
  });

  it('parses the server and location header sets of the real nginx.conf', () => {
    expect(blocks.server.headers.get('content-security-policy')).toMatch(/^default-src 'self'/);
    expect(blocks.server.headers.get('x-content-type-options')).toBe('nosniff');
    expect(blocks.locations.get('= /sw.js')?.expires).toBe('-1');
    expect(ASSET_LOCATION).toMatch(/js/);
    expect(blocks.locations.get(ASSET_LOCATION)?.expires).toBe('1y');
    // A location with its own add_header does not inherit the server's set, so it must repeat it.
    for (const location of [ASSET_LOCATION, '= /sw.js']) {
      const own = blocks.locations.get(location)?.headers;
      for (const [name, value] of blocks.server.headers) expect(own?.get(name)).toBe(value);
    }
    expect(expectedFor(blocks, ASSET_LOCATION)?.headers.get('cache-control')).toBe(
      'public, immutable',
    );
  });

  it('matches a header value inside a joined repeated header and nowhere else', () => {
    expect(headerMatches('max-age=31536000, public, immutable', 'public, immutable')).toBe(true);
    expect(headerMatches('no-cache, no-store, no-cache, must-revalidate', 'no-cache')).toBe(true);
    expect(headerMatches('public, immutable-ish', 'public, immutable')).toBe(false);
    expect(headerMatches(null, 'nosniff')).toBe(false);
  });

  it.each([
    ['<script src="/assets/a.js">', '/assets/a.js'],
    ['<script type="module" src="./assets/b.js">', '/assets/b.js'],
    ['<script src="assets/c.js">', '/assets/c.js'],
    ['<link href="/assets/d.css">', null],
  ])('finds the first script asset in %s', (html, expected) => {
    expect(firstScriptAsset(html)).toBe(expected);
  });

  it('passes responses that match nginx.conf', () => {
    expect(evaluateResponses(conf, passingResponses(), '/assets/index-abc.js')).toEqual([]);
  });

  it.each([
    [
      'a missing CSP on the document',
      (r: ReturnType<typeof passingResponses>) => ({
        ...r,
        root: without(r.root, 'content-security-policy'),
      }),
      /GET \/: content-security-policy/,
    ],
    [
      'no SPA fallback',
      (r: ReturnType<typeof passingResponses>) => ({ ...r, spa: { ...r.spa, status: 404 } }),
      new RegExp(SPA_PROBE_PATH),
    ],
    [
      'a cacheable service worker',
      (r: ReturnType<typeof passingResponses>) => ({ ...r, sw: without(r.sw, 'cache-control') }),
      /GET \/sw\.js: cache-control/,
    ],
    [
      'an uncompressed asset',
      (r: ReturnType<typeof passingResponses>) => ({
        ...r,
        asset: without(r.asset, 'content-encoding'),
      }),
      /not gzip-encoded/,
    ],
    [
      'a missing immutable asset cache',
      (r: ReturnType<typeof passingResponses>) => ({
        ...r,
        asset: without(r.asset, 'cache-control'),
      }),
      /cache-control/,
    ],
    [
      'an asset 404 served as the SPA',
      (r: ReturnType<typeof passingResponses>) => ({
        ...r,
        missing: { ...r.missing, status: 200 },
      }),
      new RegExp(MISSING_ASSET_PATH),
    ],
    [
      'an asset 404 that carries the SPA document (error_page 404 /index.html)',
      (r: ReturnType<typeof passingResponses>) => ({
        ...r,
        missing: { ...r.missing, status: 404, body: r.root.body },
      }),
      /status 404 and the SPA document, expected 404 without SPA fallback/,
    ],
  ])('rejects %s', (_label, mutate, expected) => {
    const failures = evaluateResponses(conf, mutate(passingResponses()), '/assets/index-abc.js');
    expect(
      failures.some((failure) => expected.test(failure)),
      failures.join('\n'),
    ).toBe(true);
  });

  it('requires the server headers on a location that forgot to repeat one', () => {
    // NGINX drops the server set for a location with its own add_header; this conf loses nosniff on assets.
    const assetHeader = '        add_header X-Content-Type-Options "nosniff" always;\n';
    const dropped = conf.replace(assetHeader, '');
    expect(dropped).not.toBe(conf);
    const responses = passingResponses();
    const asset = without(responses.asset, 'x-content-type-options');
    expect(evaluateResponses(dropped, { ...responses, asset }, '/assets/index-abc.js')).toContain(
      'GET /assets/index-abc.js: x-content-type-options is null, expected "nosniff"',
    );
  });

  it('picks the static-asset location the way NGINX does, by matching the regex', () => {
    const decoy = conf.replace('server {', 'server {\n    location ~ ^/api/json-proxy/ {\n    }');
    const parsed = parseNginxConf(decoy);
    expect(regexLocationFor(parsed, '/assets/index-abc.js')).toBe(ASSET_LOCATION);
    expect(regexLocationFor(parsed, '/assets/INDEX-ABC.JS')).toBe(ASSET_LOCATION);
    expect(regexLocationFor(parsed, '/api/json-proxy/x')).toBe('~ ^/api/json-proxy/');
    expect(regexLocationFor(parsed, '/index.html')).toBeNull();
  });

  it.each([
    ['<script type="module" src="/assets/a.js"></script>', '/assets/a.js', '/assets/a.js'],
    ["<script src='./assets/b.js'></script>", './assets/b.js', '/assets/b.js'],
    ['<script defer src = assets/c.js></script>', 'assets/c.js', '/assets/c.js'],
    [
      '<script src="/sw-register.js"></script><script src="/assets/d.js?v=1"></script>',
      '/sw-register.js',
      '/assets/d.js',
    ],
    ['<script data-src="/assets/e.js"></script>', null, null],
  ])('reads the script src of %s in any quoting', (html, src, asset) => {
    expect(firstScriptSrc(html)).toBe(src);
    expect(firstScriptAsset(html)).toBe(asset);
  });

  it('rejects an index.html without a root script asset and names the src it found', () => {
    const responses = passingResponses();
    const pagesBase =
      '<script type="module" src="/WorldScript-Studio/assets/index-abc.js"></script>';
    const root = { ...responses.root, body: pagesBase };
    expect(firstScriptAsset(pagesBase)).toBeNull();
    expect(evaluateResponses(conf, { ...responses, root }, null)).toContain(
      'index.html: no assets/*.js script (first script src: /WorldScript-Studio/assets/index-abc.js)',
    );
    expect(firstScriptSrc('<p>no script</p>')).toBeNull();
  });

  it('turns a probe that cannot connect into a finding instead of an exception', async () => {
    // Port 1 is closed, like a container whose NGINX exited on a bad config.
    const probed = await probeFindings('http://127.0.0.1:1', conf);
    expect(probed.assetPath).toBeNull();
    expect(probed.failures).toEqual([
      expect.stringMatching(/^HTTP probes failed against http:\/\/127\.0\.0\.1:1: /),
    ]);
  });

  it('reports the last health probe of an unhealthy container', () => {
    const log = JSON.stringify({
      Status: 'unhealthy',
      Log: [
        { ExitCode: 1, Output: 'old' },
        { ExitCode: 1, Output: "wget: can't connect to remote host: Connection refused\n" },
      ],
    });
    expect(describeHealth('unhealthy', log)).toBe(
      'HEALTHCHECK: container is unhealthy; last probe exit 1: "wget: can\'t connect to remote host: Connection refused"',
    );
    expect(describeHealth('', 'not json')).toBe(
      'HEALTHCHECK: container is unknown; no probe result recorded',
    );
  });
});

describe('Docker runner image pin (#1313)', () => {
  const dockerfile = read('Dockerfile');
  const from = /^FROM nginx:(\d+\.\d+\.\d+)-alpine(?:-slim)?@sha256:[0-9a-f]{64} AS runner\n/m.exec(
    dockerfile,
  );

  it('health-checks the IPv4 loopback that nginx.conf listens on', () => {
    // `localhost` resolved to ::1 in CI, where NGINX does not listen, and the probe was refused.
    expect(conf).toMatch(/^\s*listen 80;$/m);
    expect(dockerfile).toMatch(/^\s*CMD wget -qO- http:\/\/127\.0\.0\.1\/ \|\| exit 1$/m);
  });

  it('builds the web bundle with the root base the image serves and without the Claude relay (#1336)', () => {
    // NGINX serves dist at /; plain `build` uses the GitHub Pages base and every script 404s.
    // NGINX has no /api/claude-proxy, so the bundle must not offer Anthropic through it.
    expect(dockerfile).toMatch(/^RUN VITE_SERVERLESS_PROXY=false pnpm run build:edge$/m);
    expect(dockerfile).not.toMatch(/^RUN pnpm run build$/m);
  });

  it('pins the runner to an exact, digest-pinned NGINX release at or above its security floor', () => {
    expect(from, 'FROM nginx:<x.y.z>-alpine[-slim]@sha256:… AS runner').not.toBeNull();
    expect(nginxFloorFailure(from?.[1] ?? null)).toBeNull();
  });

  it('asserts at build time that the pinned digest runs the NGINX version of its tag', () => {
    const afterFrom = dockerfile.slice((from?.index ?? 0) + (from?.[0].length ?? 0));
    const assertion =
      /^RUN test "\$\(nginx -v 2>&1\)" = "nginx version: nginx\/(\d+\.\d+\.\d+)"$/m.exec(afterFrom);
    expect(
      assertion,
      'RUN test "$(nginx -v 2>&1)" = "nginx version: nginx/<x.y.z>"',
    ).not.toBeNull();
    expect(assertion?.[1]).toBe(from?.[1]);
    // Nothing but comments may come between FROM and the assertion, so no step can swap the binary it checks.
    expect(afterFrom.slice(0, assertion?.index ?? 0)).toMatch(/^(?:[ \t]*(?:#.*)?\n)*$/);
  });
});

describe('docker-build-check smoke step (#1313)', () => {
  interface Step {
    name?: string;
    run?: string;
    env?: Record<string, string>;
  }
  const workflow = parse(read('.github/workflows/docker-build-check.yml')) as {
    jobs: { 'build-check': { steps: Step[] } };
  };
  const steps = workflow.jobs['build-check'].steps;
  const indexOf = (script: string) => steps.findIndex((step) => step.run?.includes(script));
  const smoke = steps[indexOf('scripts/smoke-container.mjs')];

  it('smoke-tests the image after the bundle check', () => {
    expect(indexOf('scripts/check-image-bundle.mjs')).toBeGreaterThanOrEqual(0);
    expect(indexOf('scripts/smoke-container.mjs')).toBeGreaterThan(
      indexOf('scripts/check-image-bundle.mjs'),
    );
  });

  it('passes only the built image id and runs unconditionally', () => {
    // No if:, continue-on-error, shell or other key, like the canonical steps in docker-build-parity.mjs.
    expect(Object.keys(smoke ?? {}).sort()).toEqual(['env', 'name', 'run']);
    expect(smoke?.run).toBe('node scripts/smoke-container.mjs "$IMAGE_ID"');
    expect(Object.keys(smoke?.env ?? {})).toEqual(['IMAGE_ID']);
    expect(smoke?.env?.['IMAGE_ID']).toMatch(
      /^\$\{\{ steps\.image-check-build\.outputs\.imageid \}\}$/,
    );
  });
});
