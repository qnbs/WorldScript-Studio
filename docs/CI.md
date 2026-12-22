# CI Reference — WorldScript Studio

This document describes the **current** GitHub Actions pipeline (`/.github/workflows/ci.yml`) for WorldScript Studio: job graph, tooling, and how to approximate runs locally.

For historical optimization notes (targets may predate the live workflow), see [`.github/ACTIONS-OPTIMIZATIONS.md`](../.github/ACTIONS-OPTIMIZATIONS.md).

**Audit snapshot (inventory, risks, stabilization log):** [`.github/CI-AUDIT.md`](../.github/CI-AUDIT.md).

---

## Cloud CI-first vs local development

**Canonical quality gate:** GitHub Actions. Low-end local machines should **not** be expected to run the full heavy stack.

| Tier              | Where            | Commands / scope                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quick (local)** | Developer laptop | `pnpm run ci:prepush` (change-aware: single-checker typecheck and i18n/content-guard checks run only when the outgoing change classification requires them, see [`ci:prepush` change-aware routing](#ciprepush-change-aware-routing); release/doc truth and lightweight guardrails run unconditionally); the pre-commit hook runs staged Biome checks; optional targeted `pnpm exec vitest run <path>` for a fast smoke |
| **Heavy (CI)**    | `ci.yml`         | Vitest **with** `--coverage` and thresholds, Playwright E2E (`CI=true`) including **mobile emulation** (Pixel 5 / Chromium), Lighthouse CI, Storybook static build, bundle budget + analyze. Mutation testing (Stryker) is **not** part of this pipeline — see [Mutation testing status](#mutation-testing-status).                                                                                                     |

**Merge readiness:** A green workflow run on the PR/branch matters more than reproducing every E2E or LHCI step locally. Use CI **artifacts** (Playwright HTML report, coverage, Lighthouse output) to debug failures.

**Local deep dive:** E2E, full-suite coverage, Lighthouse, and Storybook are CI-only on constrained hardware. For a focused local investigation, use `pnpm exec vitest run <path>` or `pnpm exec vitest run <path> --coverage`; never invoke `pnpm test`, `npm run test`, or a bare Vitest wrapper.

### First-attempt failures and flake quarantine

The required Vitest CI step intentionally runs without `--retry`: a first-attempt failure is
authoritative evidence and must not be converted into a green result by an automatic retry. A
suspected flake remains merge-blocking until reproduced or dispositioned. Do not add `skip`, `todo`,
or a retry merely to hide it.

Temporary quarantine is allowed only when all of the following are present: a dedicated issue with
the `flaky-test` label, the test's owner and reproduction evidence, an adjacent one-line
`QNBS-v3` comment naming the issue and an expiry date no more than 14 days away, and a visible CI
summary entry. The quarantine must be removed or renewed explicitly with new evidence; it is not a
permanent suppression mechanism. The normal observation period is ten successful first-attempt
CI runs for the affected test path before removing a temporary quarantine.

### Gate authority

`✅ CI Success` is the required branch-protection status and aggregates `workflow-policy`, `pr-size`,
`security`, `signatures`, `quality`, `changes`, `rust-tauri`, `core-rust`,
`secure-store-platform`, `build`, `e2e`, and `browser-quality` (`pr-size` only runs on
`pull_request` events — legitimately skipped otherwise; the Rust jobs only when their paths are
untouched).
`e2e-deep` and `storybook` are explicitly advisory at job level while their stability criteria are
measured. The `deploy` job depends only on that aggregate and remains main-push-only.

`storybook` and `e2e-deep` are separately executed advisory jobs with explicit job-level
`continue-on-error: true`; their failures remain visible and must still be investigated before merge
under the repository's full-suite policy. `browser-quality` (VRT + Lighthouse, consolidated Wave 2
CI-performance work) is part of the required aggregate because VRT and Lighthouse's mobile
accessibility/CLS assertions are blocking; only the Lighthouse desktop step remains non-blocking
under the exit criteria documented below — each phase runs independently of the others' outcome
(`if: ${{ !cancelled() }}`), so one phase failing never skips a later phase's own evidence. The
coverage ratchet remains informational.

**Post-merge doc update workflow:**

1. Push the commit → CI starts automatically.
2. `gh run watch $(gh run list --limit 1 --json databaseId -q '.[0].databaseId')` — stream the live run.
3. When `quality` job completes, read the coverage summary from the CI logs or Codecov badge.
4. Whenever the test-case or test-file count changes, run `node scripts/sync-readme-metrics.mjs` to update README metrics and update the `AUDIT.md` quality-gate line separately when its documented count changes; do not put dynamic metrics in agent adapters.
5. Commit the doc update: `chore(docs): update metrics from CI vX.Y.Z`.

---

## Toolchain (CI parity)

| Requirement         | Source                                                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js             | [`.nvmrc`](../.nvmrc) (currently **22**)                                                                                                                                                                                                  |
| Package manager     | **pnpm** 12.x, exact version pinned by [`package.json`](../package.json) `packageManager`                                                                                                                                                 |
| Lint / format       | **Biome** (`pnpm run lint`, `lint:fix`)                                                                                                                                                                                                   |
| i18n parity         | **`pnpm run i18n:check`** — every locale must expose the same keys as `locales/en/*.json` (see [`scripts/check-i18n-keys.mjs`](../scripts/check-i18n-keys.mjs); optional `--fix` copies missing strings from EN)                          |
| Types               | **TypeScript 7** (`tsgo`) `pnpm run typecheck`                                                                                                                                                                                            |
| Unit tests          | **Vitest** with V8 coverage (`pnpm exec vitest run --coverage`)                                                                                                                                                                           |
| E2E                 | **Playwright** (`pnpm run test:e2e` with `CI=true`)                                                                                                                                                                                       |
| Performance budgets | **Lighthouse CI** via `@lhci/cli` (`.lighthouserc.cjs`) — **accessibility** asserted at **`error`** level `minScore: 0.95` (blocks CI); performance `warn` ≥ 0.4; SEO `warn` ≥ 0.8; CLS `error` ≤ 0.1; FCP `warn` ≤ 5 s; LCP `warn` ≤ 7 s |
| Bundle guardrails   | **`pnpm run bundle:budget`** (entry/vendor/JS/WASM ceilings) + **`pnpm run analyze`** (rollup visualizer → `dist/bundle-analysis.html`, artifact in CI)                                                                                   |

### Node.js runtimes and security patches (#1245)

`.nvmrc` names only the major (**22**), and `engines.node` is `>=22.19.0 <25`: the upper bound is the highest Quality Gate major plus one, because Vercel builds with the newest major the range allows and ignores its project setting when `engines` is set (with the open range it built with Node 26, #1277). `tests/unit/tooling/nodeRuntimePins.test.ts` keeps the bound and the matrix together. Where each runtime is installed decides how it gets a security patch:

| Runtime                                                                                                  | Major                                      | How it gets the newest security patch                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI jobs and Tauri bundles: `.github/actions/setup`, the workflow-policy gate, the Tauri parity preflight | `.nvmrc` 22; Quality Gate matrix 22 and 24 | `actions/setup-node` with `check-latest: true` installs the newest patch that `actions/node-versions` publishes, instead of the runner image's toolcache. `tests/unit/tooling/nodeRuntimePins.test.ts` enforces it. While the manifest lags a security release, the toolchain check prints a `::warning::` naming the floor from `scripts/node-security-floor.mjs`. `setup-node` does not verify checksums itself; it relies on HTTPS to its download sources. |
| Merge-admission and reviewer-governance preludes                                                         | 22                                         | Frozen: the merge-admission input to `node-version: '22'` by `scripts/workflow-policy-check.mjs`, the reviewer-governance workflow as a protected path of `scripts/check-protected-transitions.mjs`. Both follow the runner toolcache.                                                                                                                                                                                                                         |
| Docker builder stage                                                                                     | 22                                         | An exact patch tag plus digest in `Dockerfile`, at or above the floor in the same test. Raise both with each 22.x security release. The served image is nginx and contains no Node.                                                                                                                                                                                                                                                                            |
| Vercel build and `api/` functions                                                                        | **24.x** (Vercel project setting)          | Vercel rolls out patches within the major. Check the deployed runtime after a Node security release.                                                                                                                                                                                                                                                                                                                                                           |
| Desktop app                                                                                              | none                                       | Node only builds the frontend; the app ships no Node runtime.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Retention operator                                                                                       | 22, at least 22.19                         | `RETENTION_RUNTIME`, see [`docs/VERCEL-RETENTION-RUNNER.md`](VERCEL-RETENTION-RUNNER.md). Install the newest 22.x patch.                                                                                                                                                                                                                                                                                                                                       |

---

## Composite setup action

`.github/actions/setup/action.yml` centralises pnpm + Node.js bootstrap into one reusable step used by every job:

```
pnpm/setup (version: 12.13.0, install: false) → actions/setup-node (cache: pnpm) → toolchain check → pnpm install --frozen-lockfile
```

Each job that uses the composite must call `actions/checkout@v6` first (local composite actions are resolved from the workspace, so the repo must be checked out before `uses: ./.github/actions/setup` can be used). The `quality` job additionally passes `node-version: ${{ matrix.node-version }}` to cover the LTS matrix.

**`workflow-policy` deliberately does not use this composite.** It sets up pnpm/Node inline with the same external SHA-pinned actions instead, so a PR that tampers with `.github/actions/setup/action.yml` itself can't have that tampered content execute before `workflow-policy` evaluates it — see the job table above.

---

## Workflow triggers

- `push` to `main` and tags (`'*'`)
- `pull_request` to `main`
- `workflow_dispatch`

**Concurrency:** one run per workflow + branch/PR; `cancel-in-progress: true` **for PRs only** (main branch pushes are never cancelled — each push builds its own run so deploy history is clean).

---

## Job graph

```text
workflow-policy ─┬─► security ──► quality ──┬──► build ──┬──► lighthouse
                 │                          ├──► e2e     └──► vrt
                 └──► pr-size (pull_request  ├──► e2e-deep (advisory)
                      only)                  └──► storybook (advisory)

workflow-policy ─┐
pr-size (needs workflow-policy) ─┤ (pull_request only — skipped otherwise)
security ────────┤
signatures ──────┤
quality ─────────┼──► ci-success (required-status aggregator)
changes ─────────┤
rust ────────────┤
core-rust ───────┤
secure-store-platform (ubuntu/macos/windows) ─┤
build ───────────┤
e2e ─────────────┤
lighthouse ──────┤
vrt ─────────────┘

build (main, non-PR) ──► upload-pages-artifact
ci-success (main, non-PR) ──► deploy ──► GitHub Pages
```

Mutation testing (Stryker) is **not** in this graph — it runs only via manual `workflow_dispatch` on [`mutation.yml`](../.github/workflows/mutation.yml). See [Mutation testing status](#mutation-testing-status).

The scheduled OSV workflow is intentionally separate from this graph so an unchanged `main` is
scanned daily without running the full CI matrix. The existing `security` job remains the
authoritative PR/main vulnerability gate; `pnpm audit` remains advisory because of its documented
registry gzip-decoding failure mode, while OSV failures remain blocking.

| Job                     | Needs                                                                                                                                                               | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workflow-policy`       | —                                                                                                                                                                   | Structural (real-parser, not regex) validation of every `.github/workflows/*.yml` and `.github/actions/**/action.yml` — permissions, needs graph, SHA-pinned action references, publishing boundary (`scripts/workflow-policy-check.mjs`). Runs first, before any job invokes the governed `./.github/actions/setup` composite, using only external SHA-pinned actions directly (never that composite) and an `--ignore-scripts --ignore-pnpmfile` install, so a PR tampering with the composite (or its own install hooks) can't execute before the gate evaluates it.                                                                                                                                                                                                                                                                                                                                                                                      |
| `pr-size`               | `workflow-policy`                                                                                                                                                   | PR-size governance (`scripts/check-pr-size.mjs`) — tiered file/line/commit limits, advisory below the absolute ceiling and blocking only above it. `pull_request` only. Runs the **base ref's** own copy of the checker (never the PR's working-tree copy) when it exists there, so a PR touching it can't raise its own limits; falls back to the PR's own copy one time only, for the introducing PR whose base ref has no checker yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `security`              | `workflow-policy`                                                                                                                                                   | `pnpm audit --audit-level=high`; **OSV scanner** (`google/osv-scanner-action`) for npm + Rust lockfiles; `gitleaks` secrets scan; on PRs: `dependency-review-action`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `scheduled-osv`         | —                                                                                                                                                                   | Separate daily and manually triggerable (`workflow_dispatch`) `.github/workflows/security-scheduled.yml` scan of the same three lockfiles; `contents: read` only; fails closed and writes lockfile/package/advisory details to the step summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `snyk`                  | —                                                                                                                                                                   | Weekly and manually triggerable `.github/workflows/snyk.yml` scan of the npm lockfile including development dependencies, `main` only, `contents: read`. An additional signal, **not a merge gate**: it can find advisories OSV has not mapped yet. Fails on high findings or incomplete coverage, updates the Snyk account either way, and reports "skipped" without `SNYK_TOKEN`. Accepted findings are in `.snyk`, each with a reason and an expiry date. Cargo stays with OSV.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `quality`               | `security`                                                                                                                                                          | Matrix **Node 22** and **24** → Biome lint, **`pnpm run i18n:check`**, **`pnpm run docs:check`**, **`pnpm run csp:verify`**, **`pnpm run parity:check`**, `pnpm run typecheck`, Vitest + coverage (+ non-blocking coverage-ratchet suggestion), Codecov coverage (Node 22 only, optional token), Codecov Test Analytics per Node version (`unit-node22`/`unit-node24` flags), coverage + JUnit artifacts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `rust-tauri`            | `security`                                                                                                                                                          | Rust `cargo fmt --check`, `cargo check --locked`, `cargo clippy --locked --all-targets -- -D warnings`, and `cargo test --locked` on stable, then `cargo +1.94 check --locked --all-targets` at the declared `rust-version` of `src-tauri` (the Core keeps its own 1.77.2 build in `secure-store-platform`); compile/lint signal for Tauri changes without building installers on every PR                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `build`                 | `quality`                                                                                                                                                           | Production `pnpm run build`, **`bundle:budget`**, **`analyze`** (upload `bundle-analysis.html`; Codecov Bundle Analysis runs inside this same build — see below), **`pnpm run smoke:prod`** (headless-Chromium prod-build + CSP-runtime gate — see below), `dist` artifact; on `main` (non-PR): Pages artifact + **SLSA build provenance attestation**. No `if:` on the job itself — `smoke:prod` runs on every PR, not just `main` pushes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `e2e`                   | `quality`                                                                                                                                                           | Playwright **Chromium** + **Mobile Chrome** (Pixel 5) — `CI=true`, 2× retries, 50 min timeout; browser cache via `actions/cache@v6.1.0`. Firefox optional locally. `PLAYWRIGHT_SKIP_VRT=true` (VRT runs in `browser-quality` instead).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `browser-quality`       | `build`                                                                                                                                                             | **Consolidated (Wave 2 CI-performance)**: VRT then Lighthouse, sharing one checkout/setup/build-artifact download. VRT: visual regression against production `dist`, `toHaveScreenshot()` with committed PNG baselines (4 views × Chromium). Lighthouse (mobile): **accessibility error gate** `minScore: 0.95`; **CLS error** ≤ 0.1; performance/SEO warn — blocking. Lighthouse (desktop): accessibility/CLS are error-level LHCI assertions same as mobile and can fail the step itself, but the pre-existing `continue-on-error: true` (unchanged by this consolidation) keeps that failure from failing the job; promotion to blocking is gated on the 5-run exit criterion below. Each phase runs on `if: ${{ !cancelled() }}` relative to the others — a VRT or mobile-Lighthouse failure never skips a later phase's own evidence; only desktop Lighthouse's own failure is swallowed (job-level result). Artifacts uploaded always. Timeout 35 min. |
| `storybook`             | `quality`                                                                                                                                                           | Cloud-first — Storybook build + test-runner only run in CI (not locally); Playwright browser cache `v6.1.0`; `--maxWorkers=2 --junit` (non-blocking, `continue-on-error: true` — see [exit criteria](#non-blocking-gates--exit-criteria-f-13)); artifacts uploaded always. Debug: manual `storybook-debug.yml` workflow.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `signatures`            | `security`                                                                                                                                                          | Read-only GitHub API verification of every commit in the complete introduced range; pull-request commit pagination; and annotated release-tag plus target-commit verification.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `secure-store-platform` | `security`, `changes`                                                                                                                                               | R-15 Gate 1b-platform evidence (matrix **Ubuntu**, **macOS**, **Windows**; only when `crates/` or its helper changed; deliberately uncached): clippy and guard tests with `--features platform-keystore`, the real OS secure-store lifecycle (Linux in an isolated D-Bus session with a throwaway gnome-keyring via `scripts/secret-service-session.sh`), and on Linux the fail-closed run without any Secret Service plus the Rust 1.77.2 MSRV build with the feature.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `ci-success`            | `workflow-policy`, `pr-size`, `security`, `signatures`, `quality`, `changes`, `rust-tauri`, `core-rust`, `secure-store-platform`, `build`, `e2e`, `browser-quality` | Required-status **aggregator** — `if: always()`, fails if any required release-safety job does not resolve to `success`; signature verification is authoritative; Storybook and deep-E2E are explicitly advisory. Rust jobs are legitimately skipped when their paths are untouched; `pr-size` is legitimately skipped only on non-`pull_request` events.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `deploy`                | `ci-success`                                                                                                                                                        | **Only** `main` push (not PR), and only after the aggregate gate succeeds; the Pages artifact is resolved from the same workflow run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

> **Temporary Rust pin (#1274):** `core-rust` and `secure-store-platform` build with Rust `1.99.1` instead of `stable`. Rust 1.100 moved cargo's intermediate artifacts to a new build-directory layout, so `feature_isolation_compile_test` (R-15 Gate 4 H1a-2 evidence) no longer finds the library artifact under `deps/`. The pin is workflow-only. Both jobs return to `stable` once the test takes the artifact and its dependency directories from cargo's JSON messages, which is separate follow-up work. Gate 4 stays `PAUSED_BY_OWNER`; cryptography and secure-storage contracts are unchanged.
>
> **Desktop:** On-demand / tag-driven Tauri bundles live in [`tauri-build.yml`](../.github/workflows/tauri-build.yml); **`v*` tags** additionally publish installers on a **GitHub Release**. See [`docs/TAURI-CI.md`](TAURI-CI.md). Desktop CI does not block the web deploy graph above.
>
> **Release publication security gate (#911):** Tauri `release` (GitHub Release assets and the updater `latest.json`) and GHCR `build-push` (version, `major.minor` and `latest`, including metadata-action's `latest=auto`) each need a `security-audit` job inlined in the same workflow. GHCR additionally requires a real push to a `v*` tag and successful exact-tag GitHub signature verification; `workflow_dispatch` only runs the Docker audit and cannot publish. That audit job:
> 1. validates `EXPECTED_SHA: ${{ github.sha }}`;
> 2. checks out exactly that commit and proves `HEAD` equals it;
> 3. runs the same pinned OSV scanner and `src-tauri/osv-scanner.toml` over `pnpm-lock.yaml`, `src-tauri/Cargo.lock` and `crates/Cargo.lock`;
> 4. only then emits `audited-sha`.
>
> Each actual publish job's `if` requires `needs.security-audit.result == 'success'` and `needs.security-audit.outputs.audited-sha == github.sha`, with no status function. Docker and Tauri additionally require `needs.verify-release-tag.result == 'success'` and `needs.verify-release-tag.outputs.verified-tag-sha == github.sha`. They do not read `github.ref_protected`, which community reports describe as `false` for tag pushes: the verifier itself requires active tag rulesets that cover creation, update, deletion and non-fast-forward for the pushed ref. Their read-only `verify-release-tag` job verifies the real annotated `v*` tag and its target commit through the repository's GitHub signature verifier, which it runs from an immutable, GitHub-verified protected-`main` commit pinned in the workflow (never from the tag under verification), in a clean `env -i` environment with only the real push-event variables. The Tauri `release` job checks out `github.sha`, not the tag ref, so it publishes the audited commit; `bundle` signs only after the same proof. Both workflows' `workflow_dispatch` events may run the audit or a manual bundle for diagnosis, but the publishing job remains skipped for every manual dispatch, including when the dispatched ref is a tag. Rotating the pin is a reviewed change that must update `docker.yml`, `tauri-build.yml`, `tag-verifier-proof.yml`, `scripts/release-security-gate.mjs` and the gate test together. [`tag-verifier-proof.yml`](../.github/workflows/tag-verifier-proof.yml) is a dispatch-only, read-only proof that runs the pinned verifier with the production token against an existing tag, so the ruleset read is proven before a real release tag is pushed.
>
> **Why inlined, and where it is enforced:** the trusted workflow-policy checker on `main` rejects local reusable-workflow calls, and a PR cannot change that trusted root, so the audit job is inlined. [`scripts/release-security-gate.mjs`](../scripts/release-security-gate.mjs) checks exact conjunctive publish conditions, the pinned tag-verification job and dependency for Docker and Tauri, the exact-commit checkout of each publishing job, and the three identical audit jobs. Its unit tests run in the Quality Gate, with negative fixtures; promoting these rules into the trusted checker is an owner step.
>
> **Container build check without publishing (#1223):** [`docker-build-check.yml`](../.github/workflows/docker-build-check.yml) builds the same `Dockerfile` with the same pinned Buildx actions, read-only token, no registry login, `push: false` and a read-only GHA cache. It runs on every pull request (the image copies the whole build context), on every push to `main` (so every release-candidate SHA has a build) and on dispatch for the pre-tag rehearsal. Before its build it runs exactly three steps (checkout of the event commit, the context check, Buildx setup) with no other keys, so no other action or command can change the build context, `PATH` or environment that the build and the bundle check see; each job sets up Buildx exactly once before its build, and both setup steps are identical apart from their name, so the check runs on the release's builder configuration (`scripts/docker-build-parity.mjs`). Before #1223 the image was built only in the tag-gated `build-push` job, so the stale `COPY patches/` from #1149 first failed at the v1.29.4 tag. The build itself fails unless the active pnpm equals the `packageManager` pin (a `test` directly before `pnpm install`), however pnpm got onto the `PATH`. `pnpm run toolchain:check` requires that assertion and `corepack install` in the `Dockerfile` and, as a drift guard over the text, rejects other common pnpm installers there (an explicit `pnpm@<version>` pin, a global npm or yarn install, `npx`/`npm exec`/`dlx`, a Corepack prepare or use step, the standalone installer).
>
> **What the image serves, not what the lockfile says:** the check loads the image into the runner's local Docker only, copies `/usr/share/nginx/html` out of it, and runs [`scripts/check-image-bundle.mjs`](../scripts/check-image-bundle.mjs), which finds the DOMPurify builds in the shipped bundle and fails when there is none, when they differ in version, or when the version is older than 3.5.0. The publishing `build-push` job in `docker.yml` runs the same build, extraction and check **before** its push step and then pushes from the same builder's cache, so an image that fails the check is never published. [`scripts/docker-build-parity.mjs`](../scripts/docker-build-parity.mjs) keeps every build input equal between the three builds except the destination, cache and attestation settings (deny by default), keeps the action pins and the check steps equal between the two jobs, requires both jobs to contain the canonical extraction and bundle-check steps unchanged (exact command text under `set -euo pipefail`, no extra keys such as an `env` override), requires the check build, extraction, check and push to be consecutive steps, forbids job- and workflow-level `env` and `defaults` and any other `run` step before the check (which could rewrite `PATH` through `GITHUB_PATH`), pins the triggers of both workflows exactly (every pull request, every push to `main` and dispatch for the check; `v*` tags and dispatch for publishing), and keeps the check job read-only; its unit test rejects any drift. Every `pnpm install` in the `Dockerfile` must be the asserted instruction.
>
> **What the running image does (#1313):** after the bundle check the build check starts the image on loopback and runs [`scripts/smoke-container.mjs`](../scripts/smoke-container.mjs): `nginx -t` on the effective config, the NGINX release against a per-branch security floor (1.30 ≥ 1.30.8, 1.31 ≥ 1.31.10, older branches fail), the image `HEALTHCHECK`, the SPA fallback, the `add_header` set and `expires` Cache-Control that `nginx.conf` defines for the document, the service worker and the hashed assets, gzip for assets, and a 404 instead of the SPA for a missing asset. The release precheck requires a green run of this job, so a release cannot ship an image that fails it. The `Dockerfile` also fails its own build unless the pinned digest runs the NGINX version its tag names (`nginx -v`). This is a version match: it does not prove the digest is the one Docker Hub serves for the tag today, which moves when the image is rebuilt and which Dependabot refreshes. `tests/unit/tooling/smokeContainer.test.ts` requires the assertion and that its version equals the tag's. The header check requires the server-level `add_header` set on every response, with a location's own headers added; a location that sets any `add_header` must repeat the server set, because NGINX then drops it.
>
> **Pre-tag gate:** before pushing a `v*` tag, run `node scripts/release-container-precheck.mjs <candidate-sha>`. It reads the Actions API and passes only when the latest push or dispatch run of `docker-build-check.yml` on `main` for exactly that commit completed successfully, including its build-check job; a missing, running, skipped, cancelled or failed build is a FAIL. It also fails closed when the run list is incomplete: when the API's `total_count` differs from the runs it returned (at most 100) or is missing, a newer run could lie beyond that page, so the precheck does not decide on the runs it has. Pull-request runs never count, because they take their workflow definition from the PR merge ref rather than from the candidate commit. The published image itself is verified after the tag run by applying the same bundle check to the published digest. At tag time both publishing workflows run the same precheck as a required, read-only job (`container-precheck`, permissions `contents: read` and `actions: read`). GHCR `build-push` and the Tauri `release` job both need it and require its `prechecked-sha` output to equal `github.sha`, so a missing or failed build check of the tagged commit stops both channels together instead of leaving a partial release, as happened with v1.29.4 (#1219). Like the Tauri bundle job, it runs on a tag push only after the pinned verifier proved the tag, and on a manual dispatch without that proof, on the GitHub-hosted `ubuntu-latest` runner. The job waits up to 20 minutes (`--wait-seconds 1200`) while the build check of the commit is still queued or running; after that the same classifier decides. Residual: each workflow decides on its own, so re-running or dispatching the build check while a tag run is in progress could let the two channels see different newest runs; do not do that during a tag run. `scripts/release-security-gate.mjs` keeps the job identical and canonical in both workflows. Running the precheck before the tag is still the operator step, because it fails before anything is tagged; the publishing job's own pre-push image check stays in place.

> **Live proof without publishing:** [`release-gate-proof.yml`](../.github/workflows/release-gate-proof.yml) is dispatch-only. Its echo-only stand-in uses explicit inputs to model a valid `push` to a `v*` tag, a successful tag-signature-verification result, and the exact audited SHA. Those inputs are a simulation: the workflow has no registry credentials or write permission and does not claim to verify a real tag. A manual dispatch, even with a tag ref, can never publish; the actual Docker workflow requires the real push event and verifier job.

### Codecov integration

Three independent, additive analysis planes — none replaces an existing repository-native gate
(`bundle:budget`, coverage thresholds, the coverage ratchet, first-attempt-failure policy, or any
artifact upload already listed above).

**Coverage.** Unchanged: `quality` (Node 22 only) uploads `coverage/lcov.info` under flag `unit`.

**Statuses (#1178).** `codecov.yml` sets `github_checks: false`, so `codecov/patch` and
`codecov/project` arrive as commit statuses, like `codecov/bundles`. Codecov used to create
`codecov/patch` as a check run when the upload arrived and sometimes never completed it, so it showed
"in progress" for hours although the commit's coverage was processed (#1220, #1224). Both statuses are
`informational`: they report patch and project coverage but never fail. `notify.after_n_builds` and
`comment.after_n_builds` are 1, matching the single coverage upload per commit. None of them is a
required check; the blocking coverage gate is the Vitest thresholds in `quality`.

**Test Analytics.** Every suite that already produces a Playwright/Vitest JUnit file uploads it via
`codecov/codecov-action` with `report_type: test_results`, `disable_search: true`, and an explicit
`files:` path — never the deprecated `codecov/test-results-action`. Each upload runs on
`if: ${{ !cancelled() }}`, not the default `success()`, so a real test failure still uploads its
result instead of silently disappearing.

| Suite                | Flag          | JUnit source                                                                                                                                                                              |
| -------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (Node 22)       | `unit-node22` | `reports/junit.xml` (Vitest, `--reporter=junit`)                                                                                                                                          |
| Unit (Node 24)       | `unit-node24` | `reports/junit.xml` (Vitest, `--reporter=junit`)                                                                                                                                          |
| Required E2E         | `e2e`         | `tests/e2e/results/junit.xml` (Playwright)                                                                                                                                                |
| Deep E2E (advisory)  | `e2e-deep`    | `tests/e2e/results/junit.xml`, same runner as above                                                                                                                                       |
| Storybook (advisory) | `storybook`   | `test-results/storybook-junit.xml` (`JEST_JUNIT_OUTPUT_FILE` pins the path — `--junit`'s own default, jest-junit's `<cwd>/junit.xml`, was never captured by the existing artifact upload) |
| VRT                  | `vrt`         | `tests/e2e/results/junit.xml`, same runner as E2E                                                                                                                                         |

Vitest runs once per Node version with two reporters in the same invocation
(`--reporter=json --reporter=junit`) — never a second test run merely to get JUnit; the `junit`
reporter inherits `vitest.config.ts`'s own `reports/junit.xml` path, so only the `json` output needs
an explicit `--outputFile.json=`. The no-`--retry` policy is unchanged.

**Bundle Analysis.** `@codecov/vite-plugin` runs as the last plugin in `vite.config.ts`, gated by an
explicit `CODECOV_BUNDLE_ANALYSIS=true` env var set only on the `build` job's existing `analyze`
step — never on the plain `pnpm run build` step, and never merely because `CODECOV_TOKEN` happens to
be present. This reuses the existing ANALYZE build (no third Vite build). The upload never sees
`CODECOV_TOKEN` (#607): Codecov answered every token-authenticated bundle upload with
`404 - Not Found`, so `main` never got a bundle baseline and every PR compared against nothing
(+100%). `config/codecovBundleAnalysis.ts` instead turns on the plugin's GitHub OIDC mode when the
runner offers an ID token, which it does only for jobs granted `id-token: write`; the `build` job
already holds that permission for build provenance. Fork and Dependabot runs get no ID token and
upload tokenless, as they always did. The plugin's own log reads the same for both paths, so the
build log adds `[codecov-bundle] upload authentication: github-oidc` (or `tokenless`) for each
uploading build. Configured bundle name is the stable `worldscript-studio-web`
(no version/SHA/PR number, so Codecov tracks one bundle over time) — the plugin itself appends the
output format, so the name actually visible on Codecov's dashboard is `worldscript-studio-web-esm`
(this repo's build only ever emits `es` output). `uploadOverrides.sha` uses the PR's head SHA (not
GitHub's synthetic merge commit) via `CODECOV_BUNDLE_SHA`. `telemetry: false` disables the plugin's
own telemetry about itself — it does not disable the bundle upload. `codecov.yml`'s
`bundle_analysis.status: "informational"` keeps this non-blocking until a real size baseline exists;
`pnpm run bundle:budget`'s absolute ceilings remain the actual blocking gate.

`@codecov/vite-plugin@2.0.1` declares `peerDependencies: { vite: "4.x || 5.x || 6.x" }` — this repo
runs Vite 8 with Rolldown. Verified empirically (not merely assumed) against the real production
build, including PWA `injectManifest`, manual chunking, and every existing plugin: the build
succeeds cleanly with no plugin-order or chunk-graph regressions. This is an intentionally-accepted
gap against the plugin's own declared contract, not a false positive — tracked in
[#606](https://github.com/qnbs/WorldScript-Studio/issues/606) to revalidate once `@codecov/vite-plugin`
officially declares Vite 8 support.

Coverage and Test Analytics (`codecov/codecov-action`) use `fail_ci_if_error: false` — a Codecov
outage must never turn an otherwise-correct build into a false CI failure. Bundle Analysis has no
such input: `@codecov/vite-plugin` calls the underlying `Output.write()` without its optional
`emitError` argument, so provider-detection, auth, and upload failures are caught internally and
never fail the build — verified against the plugin's own source, not assumed from the coverage
upload's unrelated flag.

### Release-truth checks

`pnpm run docs:check` treats the latest available stable tag as the release frontier. A dated
Keep-a-Changelog heading at or beyond that frontier must have its matching tag; a package version
behind the frontier fails, while a newer development version requires an `[Unreleased]` section;
when post-release commits exist, that section must contain meaningful history. README badges may use an explicit `Next`/`unreleased` development label,
but a released-version badge must resolve to an existing tag. Historical headings below the
frontier remain valid when old tags are no longer present.

The gate intentionally skips version-based assertions when no tags are available, because a
tagless or shallow checkout cannot establish a release frontier. CI uses `fetch-tags: true` so the
authoritative quality job does not silently lose this evidence. Release tags must be created only
after the release-truth PR is merged and the exact target SHA has passed the release prerequisites.

---

## CSP gates — which layer catches which failure class

**Post-mortem (2026-07-29):** `script-src` shipped without `'wasm-unsafe-eval'` for two months
(2026-05-27 → 2026-07-29, `faad8f0`), blocking `WebAssembly.instantiate` in every deployed
Chromium browser — the entire advertised local-inference stack (WebLLM, ONNX Runtime Web,
Transformers.js, DuckDB-WASM, Whisper-STT, Kokoro-TTS) never functioned in production. **A green
CI run never once caught it.** The reason is a gate-design gap, not a gate that was skipped or
disabled: the only CSP test that existed (Layer A below) checks a different property than the one
that broke. See [ADR-0013](adr/0013-csp-wasm-and-blob-frames.md) for the full incident record.

**Layer A alone was never sufficient, and never will be**, for anything shaped like this defect —
that's the standing lesson, not a one-time fix:

| Layer               | Where                                                            | Checks                                                                                                                                                                                                                                                                  | What it CANNOT catch                                                                                                    |
| ------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **A — Consistency** | `tests/unit/csp.test.ts`, `tests/unit/deploymentHeaders.test.ts` | Cross-surface consistency — the 5 CSP surfaces agree with each other (identical strings / no header looser than the meta tag)                                                                                                                                           | Whether the _agreed-upon_ policy is itself correct — 5 identically-broken CSPs pass Layer A with a clean bill of health |
| **B — Correctness** | `tests/unit/cspCorrectness.test.ts`                              | Specific directives contain the tokens a shipped feature actually needs (`'wasm-unsafe-eval'`, `frame-src blob:`, …), forbidden tokens are absent (`'unsafe-eval'`, `'unsafe-inline'` in `script-src`), and every inline `<script>` without a `src` has a matching hash | Whether the browser _actually enforces_ the policy the way the static text implies — no real browser is involved        |
| **C — Runtime**     | `scripts/smoke-prod-build.mjs` (`build` job, every PR)           | Real headless-Chromium load of the production `dist/`: `securitypolicyviolation` DOM events, console block/refusal messages, a live `WebAssembly.instantiate` probe                                                                                                     | Tauri's WebView-specific CSP enforcement — Playwright drives Chromium, not the Tauri WebView (see Tauri gap below)      |

A commit shaped like `faad8f0` today — `script-src 'self'` plus an unhashed inline `<script>`,
while the app ships WASM-based features — now fails at **all three** independently: Layer B flags
the missing `'wasm-unsafe-eval'` and the unhashed inline script; Layer C's WASM probe reports
`BLOCKED` and its violation listeners report the inline-script refusal. Losing any one layer would
still leave two others standing — that's the point of stacking these, not relying on one.

**Tauri CSP gap (accepted, documented, not a Layer-C blind spot in practice):** Tauri's
`src-tauri/tauri.conf.json` CSP has Layer A and Layer B coverage (both test files assert the
Tauri surface too), but no Layer-C _runtime_ probe — Playwright drives real Chromium via
`vite preview`, not the Tauri WebView, so a Tauri-specific enforcement quirk (a different Chromium
build embedded in the OS WebView, or a platform-specific CSP parsing difference) would only be
caught by Layer B's static assertions, not an actual WebView load. Building a full Tauri WebView
headless-runtime harness was judged disproportionate to the risk for this sprint — the Tauri CSP is
the strictest of the 5 surfaces (no `https:` blanket, explicit `connect-src` allowlist), so a
missed enforcement quirk there is more likely to be _overly strict_ (breaking a real feature, which
manual/E2E Tauri testing would surface) than _under-enforcing_ (a security gap). Revisit if a
Tauri-specific CSP bug ever ships past Layer A/B undetected.

---

## Non-blocking gates — exit criteria (F-13)

A non-blocking gate without a stated exit criterion is permanent, silent debt — it looks like
progress-in-motion but nothing ever forces a revisit. Every `continue-on-error: true` / `|| true`
in `ci.yml` is listed here with why it isn't blocking today and what has to be true before it is:

| Gate                                                                                                                                                                                                                                                                                                                                                                            | Why not blocking today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Exit criterion                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Storybook `test-storybook` (`storybook` job, `continue-on-error: true`)                                                                                                                                                                                                                                                                                                         | Fixed 2026-07-29 (F-12): the invocation was calling flags this test-runner version doesn't support (`--max-workers`/`--retries`/`--screenshot-on-failure`), so it failed on argument parsing before running a single story, on every prior run. This is the first run where it will actually execute real stories/a11y checks — no track record exists yet. Moved from `\|\| true` to job-level `continue-on-error: true` the same day (CodeRabbit-caught): `\|\| true` swallowed the exit code so the step showed green even while genuinely failing — the exact mechanism that let the F-12 bug go unnoticed. | Re-evaluate after **~10 real (non-argument-error) runs on `main`**; drop `continue-on-error` and make blocking if none fail on a genuine story/a11y assertion.                                                                                                                                               |
| `e2e-deep` (feature-flag matrix job, `continue-on-error: true`)                                                                                                                                                                                                                                                                                                                 | Deliberately informational by design — parametrizes across the full `testConfigurations` flag matrix (`tests/e2e/config/test-matrix.ts`) specifically to surface flag-interaction regressions that the required `e2e` gate's default-flag-state run cannot see; failures here are diagnostic signal, not necessarily a merge-blocking defect in the default configuration.                                                                                                                                                                                                                                      | Promote a **specific flag combination** to blocking (add it to the required `e2e` spec instead) once it has been stable for **3 consecutive weeks of `main` runs** — do not flip the entire matrix job blocking at once, since that reintroduces the flakiness-cascade risk `e2e-deep` was created to avoid. |
| Lighthouse **Desktop** step (`browser-quality` job, `continue-on-error: true`) — note: accessibility (`minScore: 0.95`) and CLS (`≤ 0.1`) are still evaluated as **error**-level LHCI assertions and can fail the step itself, but `continue-on-error` swallows that failure at job/merge level along with the broader desktop performance/SEO scores — none of it blocks today | Desktop performance baselines haven't been formally re-verified as stable since the last CI-runner change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Re-run `pnpm exec lhci autorun --config=.lighthouserc.desktop.cjs` locally or via `storybook-debug.yml`-style manual dispatch across **5 consecutive `main` runs**; if performance/SEO scores stay within the existing `warn` thresholds each time, remove `continue-on-error` for the step.                 |
| Coverage ratchet (`scripts/check-coverage-ratchet.mjs`, `continue-on-error: true`)                                                                                                                                                                                                                                                                                              | **Deliberately, permanently advisory** — by design (see `vitest.config.ts`'s ratchet-history comment), it exists to _suggest_ the next threshold bump, not to gate a merge on hitting one.                                                                                                                                                                                                                                                                                                                                                                                                                      | None — this is the one gate above intentionally without an exit criterion; its purpose is met by staying advisory. Reviewed here for completeness so it isn't mistaken for forgotten debt.                                                                                                                   |

---

## Mutation testing status

Stryker was removed from the `quality` job on **2026-06-02** — it ran as a flaky, non-gating check
that added noise to every PR without blocking anything (see the `QNBS-v3` comment above the `build`
job in [`ci.yml`](../.github/workflows/ci.yml)). It now runs **only** via manual trigger:

```bash
gh workflow run mutation.yml
```

`mutation.yml` is `workflow_dispatch`-only — it never runs automatically on push or PR. This means
the mutation score is **not continuously tracked**; it is a point-in-time snapshot whenever someone
runs it manually. [`stryker.config.mjs`](../stryker.config.mjs) consumes the single authoritative
scope in [`stryker-scope.json`](../stryker-scope.json): 25 production targets across 8 modules.
Each module is marked Tier A (pure/domain/policy logic) or Tier B (bounded adapter/orchestration
logic), and the workflow accepts `all`, `tier-a`, or one module name for a bounded diagnostic run.

Incremental runs pass Stryker's supported `--incrementalFile` option and cache one file per module;
the cache is not inferred from an arbitrary environment variable. `force` removes the selected
module cache before running, so it is the explicit no-cache mode for release, security, and major
refactor audits. Reports are uploaded under unique `stryker-report-<module>` artifact directories;
the aggregate job derives metrics from real mutant statuses under `files`, keeps the summary visible
when a shard fails, and fails loudly on any missing, malformed, or incomplete expected report. The
summary keeps killed, survived, timeout, no-coverage, ignored, pending, and error counts visible
instead of treating timeout/no-coverage as equivalent evidence. `vitest.related: true` is enabled
so each mutant uses related tests instead of rerunning the full suite.

The current operational thresholds are `break: 75`, `high: 85`, and `low: 70`. They are preserved
until a trusted force run establishes measured module/global baselines; they must not be changed to
make a run green. The installed TypeScript checker is intentionally not used: Stryker's Vitest
runner and the repository's tsgo gate provide the supported compile/type signal, while enabling the
unused checker would add cost without an accepted compatibility baseline.

**Re-integration criterion:** bring it back into the `quality` job (or a separate required check)
once a manual run demonstrates the flakiness is resolved — concretely, three consecutive manual
`workflow_dispatch` runs on `main` completing without a spurious failure or timeout, at the current
25-target mutate scope. Until then, treat a manual run's score as informational only, not a gate.

---

## Supply-chain security

| Tool                                                          | Trigger                               | Output                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **gitleaks** (`gitleaks/gitleaks-action`)                     | Every CI run (security job)           | Fails on leaked secrets/tokens in source or git history                                                                                                                                                                                                                   |
| **SLSA build provenance** (`actions/attest-build-provenance`) | `main` push only (build job)          | `.intoto.jsonl` attestation attached to the run                                                                                                                                                                                                                           |
| **OpenSSF Scorecard** (`ossf/scorecard-action`)               | Weekly cron + `main` push             | SARIF → GitHub Code Scanning; separate `scorecard.yml` workflow                                                                                                                                                                                                           |
| **CodeQL** (`github/codeql-action`)                           | Every push/PR + weekly                | JS/TS SAST → GitHub Code Scanning; `codeql.yml` workflow                                                                                                                                                                                                                  |
| **SHA-pinned actions**                                        | Every job                             | All `uses:` references pinned to commit SHA (`# vN` comment) — immune to tag-mutable supply-chain attacks; Dependabot updates SHAs automatically                                                                                                                          |
| **Dependabot**                                                | Monthly; security updates immediately | Grouped minor/patch PRs for npm, Cargo (`src-tauri`, `crates`) and GitHub Actions SHA bumps; majors that are not ignored arrive separately, except the lockstep `react` and `github/codeql-action` groups, which cover all update types (see `docs/DEPENDABOT-TRIAGE.md`) |
| **`dependency-review-action`**                                | PRs only (security job)               | Blocks PRs that introduce new high/critical vulnerabilities                                                                                                                                                                                                               |
| **pnpm v11 build-script policy**                              | Dependency installation               | `pnpm-workspace.yaml` uses the sole supported, default-deny `allowBuilds` map; legacy build-script lists are intentionally absent                                                                                                                                         |
| **Branch protection**                                         | Always                                | `main` requires 1 approved review, required status checks including the `CI Success` aggregator, no force-push                                                                                                                                                            |

Only the two reviewed native packages marked `true` in `allowBuilds` (`@swc/core` and `esbuild`)
may run dependency lifecycle scripts. `@google/genai`, `core-js`, `onnxruntime-node`, `protobufjs`,
`sharp`, `simple-git-hooks`, `unrs-resolver`, and `workerd` are explicitly denied. Git-hook
installation is deliberately opt-in through `pnpm run hooks:install`; dependency installation no
longer runs a root `prepare` command. `pnpm-workspace.yaml` sets `verifyDepsBeforeRun: error`, so
`pnpm run`/`pnpm exec` aborts when dependencies are stale instead of implicitly running install.

---

## Permissions

- Global default: `contents: read`
- `security` job (PR dependency review): additional `pull-requests: read` so `dependency-review-action` can read changed manifests.
- `build` job (main, non-PR): `attestations: write` + `id-token: write` for SLSA provenance signing.
- `deploy` job: `pages: write`, `id-token: write` (OIDC for Pages)
- `pr-size` job: `pull-requests: write`, used only to create or edit its own size comment, found by
  its owned comment ID. Fork PRs get a read-only token, and a failed comment never fails the job.
  `scripts/workflow-policy-check.mjs` allows write scopes only for the jobs in its allowlist.

### Repository Actions settings (outside the workflow files)

These settings live in the repository's Actions configuration, not in the workflow files. They
were changed one at a time, and each change was qualified on its own (#1325):

| Setting                        | Value                                                                                                                                                                                            | Why                                                                                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions event policy `26474`   | `allow-pull-request-target-reviewer-governance-trust-only`: rule `restrict_action_events`, `allowed_events: ["pull_request_target"]`, only for `.github/workflows/reviewer-governance-trust.yml` | GitHub blocks `pull_request_target` in public repositories by default since 2026-12-02. The required Reviewer Governance Trust Boundary check needs it, and no other workflow may use it. |
| Default `GITHUB_TOKEN` scope   | `read` (was `write`)                                                                                                                                                                             | Every workflow declares its own top-level `permissions:` block (enforced by `workflow-policy-check.mjs`); the read-only default is the fail-safe for any future workflow without one.     |
| Actions may approve PR reviews | off (was on)                                                                                                                                                                                     | No workflow approves pull requests. An approval from `github-actions[bot]` must never count toward the required review.                                                                   |

To inspect them, use `gh api -H 'X-GitHub-Api-Version: 2026-03-10'
repos/qnbs/WorldScript-Studio/actions/policies/26474` (the list endpoint returns the policy with
`conditions: null`; read the single policy) and `gh api
repos/qnbs/WorldScript-Studio/actions/permissions/workflow`. To roll back, delete the policy with
the same header and `-X DELETE`, and restore the token settings with `gh api -X PUT
repos/qnbs/WorldScript-Studio/actions/permissions/workflow -f default_workflow_permissions=write
-F can_approve_pull_request_reviews=true`. Each of these is a repository-administration action that
needs the maintainer.

### Workflow event and script-expression checks

`scripts/workflow-event-policy.mjs` runs in the Workflow Policy Gate. It fails when:

- a workflow other than `reviewer-governance-trust.yml` declares `pull_request_target`;
- a `run:` script or `actions/github-script` code (the action reference and its `script` input in
  any letter case, as GitHub resolves them) expands a free-text value with `${{ }}`. Free text
  means a `workflow_dispatch` or `workflow_call` input of type `string` (or no type), a `choice`
  input with an option that is not a plain token (GitHub only checks that a value is one of the
  options), an undeclared or dynamically indexed input, the branch contexts `github.head_ref`,
  `github.ref`, `github.ref_name`, `github.base_ref` and `github.event.ref`, whole objects
  (`toJSON(inputs)`, `toJSON(github.event.pull_request)`), wildcards that reach the event
  (`github.*`, `github.event.*`), or any field of a payload an outside contributor fills that is not
  on an allow-list of numbers, ids, hashes, timestamps, booleans, enums and GitHub-restricted names
  such as `login` and `full_name`. Those payloads are `pull_request`, `issue`, `comment`, `review`,
  `review_comment`, `discussion`, `discussion_comment`, `head_commit`, `commits`, `pages`,
  `workflow_run`, `check_suite`, `check_run` and `pusher`. Titles, bodies, branch names, labels,
  descriptions and any field the list does not know fail closed.
- an expression cannot be read: a `${{` without a matching `}}`. A `}}` inside a quoted string does
  not end an expression.

Context names are matched case-insensitively, and literal indexes such as `github['head_ref']` are
read as the dot path they equal. In a `run:` script, pass a free-text value through `env:` and quote
the shell variable; in `actions/github-script`, which runs JavaScript rather than a shell, pass it
through `env:` and read it from `process.env`. `choice` inputs with plain-token options, `boolean`,
`number` and `environment` inputs are accepted because GitHub constrains their values. Step and job
outputs (`steps.*`, `needs.*`), `env` and `vars` are not inspected: a step that copies contributor
text into an output must be treated as free text wherever that output is used.

This is defense in depth. The trusted `scripts/workflow-policy-check.mjs` cannot be changed by a
pull request (see `docs/REVIEWER-GOVERNANCE.md`), so these checks live in their own script and
step. Like the reviewer configuration gate, the step runs the base branch's copy of the script
against the pull request's workspace (`WORKFLOW_EVENT_POLICY_ROOT`), so a pull request cannot
weaken the check that judges it; the pull request's own copy runs only while the base has none.
A pull request could still remove the step from `ci.yml`, because the immutable trusted checker
cannot require it. What blocks `pull_request_target` in every other workflow is GitHub's default
restriction for public repositories (enforced since 2026-12-02); event policy `26474` only exempts
`reviewer-governance-trust.yml` from it.

**Upload artifacts:** Coverage, Playwright, and Lighthouse reports use `if-no-files-found: warn`, so missing folders after aborts do not turn the workflow additionally red — logs of the failing steps remain the source of truth.

---

## Local checks (without Act)

On **low-resource** machines, stop at the **Quick** tier (see [Cloud CI-first vs local development](#cloud-ci-first-vs-local-development)): **`pnpm run ci:prepush`**, and optionally targeted **`pnpm exec vitest run <path>`**. Never run multiple heavyweight local processes concurrently. Treat **`CI=true pnpm run test:e2e`** (desktop + mobile projects in CI), **Lighthouse**, coverage, Storybook, and mutation testing as **CI-owned**.

```bash
node scripts/dependency-state.mjs reconcile
pnpm run deps:verify
pnpm run ci:prepush
pnpm exec vitest run <path>  # optional targeted smoke, no coverage
```

Playwright E2E, Lighthouse, Storybook, and full-suite coverage are intentionally omitted from
the local block above; GitHub Actions owns those heavy checks on this hardware.

### `ci:prepush` change-aware routing

`pnpm run ci:prepush` always resolves a change classification from the outgoing evidence first
(`scripts/ci-prepush-classifier.mjs`), then runs docs/release-truth, CSP, desktop-import boundary,
native-readiness, Tauri plugin version-parity, and dependency-state checks unconditionally on every invocation. It does **not**
run Biome lint — full-repository lint stays CI-owned (`quality` job); only staged files are linted
locally, by the separate pre-commit hook (`lint-staged`). Three check groups are conditional on the
change classification instead of always running:

- **Related unit tests** (`scripts/ci-prepush-related-tests.mjs`) — runs the unit test files that
  were changed plus every unit test that mentions a changed source, workflow, script or config file
  (a `git grep` on the path, the extension-less import path, and the basename for workflows and
  scripts, so a test that reads a workflow from disk is found too). This is an explicit file list,
  never a suite-wide run, and it mirrors the include list of `vitest.config.ts`. End-to-end specs
  are never selected locally. More than 8 matching files are reported as
  `DEFERRED_TO_REQUIRED_CI` with the count (run the ones you need with
  `pnpm exec vitest run <file>`); missing or ambiguous change evidence is reported as deferred as
  well, never skipped silently.

  Some changes select nothing by design, so run the tests that matter by hand. Root
  `package.json` and `tsconfig*.json` have no path-qualified search string and a bare name would
  match almost every test, so they select nothing. Files named `index`, `types`, `constants` or
  `utils` are searched only by their directory path, never by the bare name. JSON under
  `locales/`, `public/`, `community-templates/`, `docs/`, `reports/` and `tests/` is not searched.
  A deleted test file is not run.

  The run starts without any `GIT_*` variable, because the hooks hand them to their children and
  that breaks tests which run git in disposable repositories. The related-test run (8 minutes),
  the single-checker typecheck (10 minutes) and the whole pre-push gate (25 minutes) each have a
  finite bound. The 120 s default child bound used to SIGTERM the whole gate mid-step, which
  showed only as a bare `FAIL`; a failed step now prints its exit status, signal and whether it
  timed out or was interrupted.
- **TypeScript (single-checker)** — skipped, reporting `DEFERRED_TO_REQUIRED_CI`, when the
  classification is `DOCS_ONLY`, `WORKFLOW_ONLY`, `NON_CODE_ONLY`, `RUST_TAURI`, `TOOLING`, or
  non-TypeScript `TEST_ONLY`. Runs for every other classification, including `AMBIGUOUS`/`MIXED`.
- **i18n (key parity, bundle rebuild, translation quality), content-guard, workflow-policy, and the
  QNBS-v3 comment policy** — run only when the changed files match their own governed paths or
  implementation files (`scripts/ci-prepush-check-registry.mjs`), independent of the TypeScript
  decision above.

**Fail-closed by design:** whenever outgoing path evidence is incomplete — the manual committed
range can't be resolved, a Git diff command fails, or pre-push-hook evidence reports partial path
completeness (e.g. a tag-only push) — the gate does not defer anything; it falls back to running
every check, matching a `--full` invocation. Deferring a check locally never changes what required
GitHub CI validates: the complete lint, TypeScript, and i18n checks always run in CI regardless of
what the local gate ran or deferred, and CI remains the merge authority.

On standard hardware, or when debugging a build-affecting change, run the build-specific checks
separately; CI remains authoritative for the complete build and artifact checks:

```bash
pnpm run build
pnpm run bundle:budget
pnpm run analyze
```

### Local security/quality toolchain (risk-routed)

A small set of free/OSS scanners is admitted for optional local use (user-scoped installs, not a
repo dependency). None of them are mandatory pre-commit gates — the pre-commit hook stays cheap and
deterministic (signing doctor → dependency-state → **QNBS-v3 staged comment policy** →
`lint-staged`/Biome). Route by what actually changed instead of running everything on every edit:

| Changed paths                                     | Run                                                                                                                                                                                                       |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any non-trivial source                            | focused diff read, QNBS-v3 policy where applicable, Biome + focused test, CodeScene (`cs review`/`cs delta --staged`) where useful, `git diff --check`, `pnpm run pr:budget`, final `pnpm run ci:prepush` |
| Dependency manifests/lockfiles                    | `osv-scanner scan source --lockfile=<file>`                                                                                                                                                               |
| `src-tauri/**`, `crates/**` (Rust)                | `cargo-audit audit`, `cargo-deny check advisories`                                                                                                                                                        |
| `.github/workflows/**`, `.github/actions/**`      | `actionlint` + `zizmor` + `workflow-policy:check`                                                                                                                                                         |
| Security/auth/storage/network/provider boundaries | targeted `semgrep --config=...`; targeted local CodeQL CLI only for genuinely high-risk/high-value changes                                                                                                |
| Secret-sensitive changes                          | `gitleaks git --log-opts="-1"` (or `--staged`-scoped) before push; cloud Security Audit remains the independent authority                                                                                 |
| CSS/design tokens                                 | `pnpm run token:audit`                                                                                                                                                                                    |
| `api/**`, Vercel routing/config/functions         | Vercel CLI / preview diagnostics                                                                                                                                                                          |

CodeRabbit CLI and CodeAnt CLI remain deferred: both need an interactive third-party account login,
which is a maintainer action, not something this automation performs. Their absence does not block
routine work — the remote GitHub bots of the same name remain independent post-push evidence.
Cubic's paid CLI and expanding Sourcery are out of scope.

**Portability:** the repository-native checks above (QNBS-v3 policy, workflow-policy, i18n,
content-guard) are hard gates and ship with the repo. The external scanners in the table are
risk-routed agent/developer tooling with no reproducible pinned install mechanism yet — a
contributor without them locally is never blocked; cloud CI remains the independent, exhaustive
authority regardless of what ran locally.

**Known findings from initial admission (2026-09-15), classified but intentionally not remediated
in the toolchain-admission unit itself:**

- `zizmor` on `.github/workflows/**`: 111 findings (81 pre-suppressed by zizmor's own defaults; 1
  informational, 12 low, 0 medium, 17 high — mostly `self-repository` style suggestions for
  `./`-form local action references). Needs-bounded-follow-up; not release-relevant.
- `cargo-audit` / `cargo-deny` on `src-tauri/Cargo.lock`: 6 unmaintained transitive crates
  (`proc-macro-error`, `unic-char-property`, `unic-char-range`, `unic-common`, `unic-ucd-ident`,
  `unic-ucd-version`) plus 1 unsound advisory (`glib` `RUSTSEC-2024-0429`, already an accepted
  warning). Already-known/current-owner; `cargo-deny` has no `deny.toml` yet, so it defaults to a
  stricter unmaintained-as-error policy than `cargo-audit`'s accepted-warnings baseline — a future
  `deny.toml` should align the two rather than either tool being treated as newly authoritative.
  The `unic-*` crates have since left both Cargo lockfiles; their OSV waivers were retired on
  2026-11-11 (#1164). The Tauri 2.13 line (#573) moved `glib` to 0.22.11 and removed
  `proc-macro-error`; both OSV waivers were retired on 2026-12-08.
- `osv-scanner` on `pnpm-lock.yaml`: 1 known vulnerability, `adm-zip` `GHSA-vwc7-r8mq-g2x9` (Medium,
  no fixed version). False-positive-or-acceptable: matches the already-tracked, exhaustively
  investigated BLOCKED_UPSTREAM/MITIGATED disposition (issue #87); tool output corroborates the
  existing disposition, not a new finding.

### Node 24+ Compatibility Troubleshooting

**Problem:** Tests fail with `localStorage.clear is not a function` or similar Web Storage errors on Node 24+.

**Root Cause:** Node.js ab v24.0.0 stellt eine native (aber unvollständige) Web Storage API bereit. Diese überschreibt jsdoms korrekte Implementierung und führt zu fehlenden Methoden wie `.clear()`.

**Solution:** Die `tests/setup.ts` setzt `localStorage` und `sessionStorage` mit vollständigen Mocks. Zusätzlich wird in CI der Vitest-Befehl mit `--no-experimental-webstorage` ausgeführt, um die native Node-Implementierung vollständig zu deaktivieren.

**Local debugging:**

```bash
# Simuliere CI-Bedingungen exakt
NODE_OPTIONS="--no-experimental-webstorage" pnpm exec vitest run <path> --coverage

# Ohne Coverage für schnelles Feedback
pnpm exec vitest run <path>
```

**Coverage Ratchet Mechanism:**

Thresholds in `vitest.config.ts` sind ~1pt unter den CI-gemessenen Werten, um Node 22/24 Varianz zu absorbieren. Nach 3 grünen CI-Läufen auf beiden Node-Versionen kann der Threshold um 1pt erhöht werden (max 5pt pro Quartal).

---

## Local CI/CD on low-end hardware (act + Forgejo)

For **Ubuntu 20.04 / 2–4 GB RAM** laptops: run the **Quick tier** natively (no Docker) and use **[act](https://github.com/nektos/act)** + optional **Forgejo** as a GitHub backup — not a second pipeline language.

| Tier                          | Command                                                                                                | When                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| **Quick (daily)**             | `pnpm run ci:quick`; optional targeted `VITEST_PATH=tests/unit/example.test.ts pnpm run ci:quick:unit` | Every commit                       |
| **Full workflow (on-demand)** | `pnpm run ci:act`                                                                                      | Before release / weekly            |
| **Eco Git**                   | `infra/low-end-ci/scripts/ci-eco-start.sh`                                                             | Only when pushing to local Forgejo |

**Full setup:** [`infra/low-end-ci/INSTALL.md`](../infra/low-end-ci/INSTALL.md) · **Daily checklist:** [`infra/low-end-ci/DAILY-DRIVER.md`](../infra/low-end-ci/DAILY-DRIVER.md)

Baseline hardware eval: `infra/low-end-ci/eval-template.sh` → `~/worldscript-ci/eval-*.txt`

---

## Local simulation with Act (manual)

If you already installed act (see INSTALL.md), use **job ids from `ci.yml`**. Prefer the repo wrapper (sequential, one matrix axis):

```bash
pnpm run ci:act
# or:
./infra/low-end-ci/scripts/ci-act-sequential.sh pull_request
```

Manual slices:

```bash
act pull_request --sequential -j security -j quality --matrix node-version:22 -W .github/workflows/ci.yml
act pull_request -j build -W .github/workflows/ci.yml
```

Codecov (optional):

```bash
act pull_request -j quality -s CODECOV_TOKEN="$CODECOV_TOKEN" -W .github/workflows/ci.yml
```

**Limits on 2 GB RAM:** run Forgejo **stopped** during act; use **6 GB swap**; skip `deploy` / SLSA / `dependency-review` locally; E2E may need `--e2e-chromium-only` (see DAILY-DRIVER.md).

---

## E2E authoring (Playwright)

- Specs run **only** when `CI=true` (`pnpm run test:e2e`). CI installs **Chromium**; locally you may also run Firefox projects (`playwright.config.ts`).
- Shared utilities: **[`tests/e2e/helpers.ts`](../tests/e2e/helpers.ts)** — replace brittle `networkidle` waits with `waitForSpaReady()`, bootstrap projects via `ensureBlankProject()`, and prefer **sidebar-scoped** locators (`#sidebar`) so desktop navigation is unambiguous.
- **Accessibility:** **[`tests/e2e/a11y.spec.ts`](../tests/e2e/a11y.spec.ts)** runs **axe-core** (via `@axe-core/playwright`) on the welcome route and on **Settings → Accessibility** after `ensureBlankProject`; serious/critical violations must be zero (`color-contrast` rule disabled — track tokens separately).
- **Command palette:** **[`tests/e2e/commands.spec.ts`](../tests/e2e/commands.spec.ts)** — palette open/close (Ctrl+K / Escape), "dashboard" search, fuzzy "wrt" search, Enter-navigate. Depends on `ensureBlankProject()`.
- **Collaboration:** **[`tests/e2e/collaboration.spec.ts`](../tests/e2e/collaboration.spec.ts)** — security warning `[role="alert"]` visible before connection; uses `ensureBlankProject()`.
- The **Version Control** drawer uses a modal backdrop; close it (**Escape** when no nested modal is open) before clicking other chrome.
- Visual baselines live under `tests/e2e/*-snapshots/`; `snapshotPathTemplate` omits the OS segment so one PNG can serve Linux CI and Windows/macOS dev machines.

---

## Related files

| File                                        | Role                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                  | Pipeline definition                                                                                                                                 |
| `.github/ACTIONS-OPTIMIZATIONS.md`          | Historical runner optimization notes (see this file for **current** graph)                                                                          |
| `.github/workflows/tauri-build.yml`         | Optional desktop bundle builds + GitHub Release assets on `v*` tags                                                                                 |
| `.nvmrc`                                    | Node version for Actions and dev                                                                                                                    |
| `.lighthouserc.cjs`                         | Lighthouse assertions and collect URL                                                                                                               |
| `vitest.config.ts`                          | Coverage thresholds, reporters                                                                                                                      |
| `scripts/check-bundle-budget.mjs`           | Chunk size budget after `pnpm run build`                                                                                                            |
| `.github/renovate.json`                     | Renovate disabled (`enabled: false`); Dependabot is the only update bot, holds in `config/dependency-holds.json`                                    |
| `.github/actions/setup/action.yml`          | Composite action: Node + pnpm setup reused by all jobs                                                                                              |
| `.github/dependabot.yml`                    | Dependabot: npm, Cargo (`src-tauri`, `crates`) and GitHub Actions, monthly, grouped minor/patch per ecosystem                                       |
| `.github/workflows/scorecard.yml`           | OpenSSF Scorecard weekly run → Code Scanning SARIF                                                                                                  |
| `playwright.config.ts`                      | E2E projects (CI: Chromium desktop + Pixel 5; local: Chromium + Firefox, optional mobile via `RUN_MOBILE_E2E=1`), `snapshotPathTemplate`, reporters |
| `tests/e2e/helpers.ts`                      | SPA-ready waits (avoid `networkidle` with Vite/HMR), EN locale, blank project bootstrap, `#sidebar` scope                                           |
| `tests/e2e/a11y.spec.ts`                    | axe Playwright smoke (welcome + settings accessibility hub)                                                                                         |
| `tests/e2e/commands.spec.ts`                | Command palette: open/close, search, fuzzy match, Enter-navigate                                                                                    |
| `tests/e2e/collaboration.spec.ts`           | Collaboration panel security warning banner pre-connect                                                                                             |
| `services/commands/`                        | Command registry backing the palette (fuzzy search — regression-sensitive if E2E targets palette copy)                                              |
| `hooks/useGlobalKeyboardShortcuts.ts`       | Global shortcut listener — keep in sync with **Settings → Shortcuts** defaults                                                                      |
| `stryker.config.mjs` / `stryker-scope.json` | Curated 25-file mutation scope across 8 risk-tiered modules; current thresholds are `break: 75`, `high: 85`, `low: 70`                              |

---

## Commit messages

Conventional Commits are encouraged, for example: `feat:`, `fix:`, `docs:`, `ci:`, `test:`.
