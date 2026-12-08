# Dependabot Triage Strategy

How WorldScript Studio reviews and merges Dependabot PRs. Written 2026-08-20 after a real incident
(below) showed that patch-level auto-merge isn't safe when a single upstream release spans multiple
independently-versioned references in this repo. Every Dependabot PR now gets manual review before
merging — there is no auto-merge path anymore.

---

## The incident that shaped this policy

On 2026-08-20, `github/codeql-action` released v4.37.7. Dependabot opened **four separate PRs**
(#410, #413, #416, #418), one per `uses:` subpath this repo references
(`init`, `autobuild`, `analyze`, `upload-sarif`) — each is a distinct dependency from Dependabot's
point of view, even though they all live in one upstream repo and must be version-locked together.

The previously-existing `dependabot-automerge.yml` workflow auto-merged all four independently the
moment each one's own CI went green, because each is a textbook semver-patch bump. Merging **any
one** of them alone breaks CI: `github/codeql-action/analyze` hard-fails with `Loaded a
configuration file for version X, but running version Y` if its pinned version differs from
`init`'s — confirmed on PR #410's own CI run before it was caught.

**Fix applied:**

1. All four PRs closed; the four references bumped together in one manual commit.
2. `.github/dependabot.yml`'s `github-actions` entry now has a `codeql-action` group
   (`github/codeql-action*`) so a future `codeql-action` release opens **one** PR touching all
   matching `uses:` lines, not one per subpath.
3. `dependabot-automerge.yml` removed outright — see [Why no auto-merge](#why-no-auto-merge-anymore).

This is the general failure mode to watch for: **any action, npm package, or Cargo crate that this
repo references via more than one distinct `uses:`/import path from the same upstream repo** is a
grouping candidate, not just codeql-action. Re-run the audit in
[Detecting future grouping candidates](#detecting-future-grouping-candidates) whenever a new
workflow or dependency is added.

---

## Ecosystem inventory

| Ecosystem      | `directory`  | Groups configured                                                                                                                                                                                                                                      | Notes                                                                                                                                                                                                                                                                                                                         |
| -------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm            | `/`          | `react` (react/react-dom/@types; all update types, lockstep), `dev-tooling` (vitest/playwright/storybook/`@biomejs/*`/stryker; minor/patch), `npm-minor-patch` (every other package; minor/patch; excludes `vite`, `@huggingface/transformers`, `zod`) | Root workspace; `open-pull-requests-limit: 10`                                                                                                                                                                                                                                                                                |
| cargo          | `/src-tauri` | `tauri-deps` (tauri*/wry/tao; minor/patch), `cargo-minor-patch` (everything else; minor/patch)                                                                                                                                                         | Tauri desktop backend, Rust floor 1.94; `open-pull-requests-limit: 5`                                                                                                                                                                                                                                                         |
| cargo          | `/crates`    | `core-minor-patch` (minor/patch)                                                                                                                                                                                                                       | Rust Core workspace, floor 1.77.2; minor/major of the documented MSRV pins ignored (see "Grouped monthly version updates"); `open-pull-requests-limit: 5`                                                                                                                                                                     |
| github-actions | `/`          | `codeql-action` (`github/codeql-action*`; all update types, subpaths move together), `actions-minor-patch` (everything else; minor/patch)                                                                                                              | See incident above                                                                                                                                                                                                                                                                                                            |
| docker         | `/`          | none                                                                                                                                                                                                                                                   | Root `Dockerfile` base images (#1313). NGINX minor and major updates are ignored, so only patch releases on the stable branch are proposed; `scripts/smoke-container.mjs` enforces the per-branch security floor. Node builder majors are ignored and move with the Node runtime policy (#569); `open-pull-requests-limit: 3` |

All five entries run **monthly** and share `cooldown: default-days: 7` (matches `.npmrc`'s
`minimum-release-age=10080` for npm; applied uniformly to cargo/github-actions/docker too so a freshly-cut
release doesn't land in a PR before it's had a week to get pulled if broken).

---

## Why no auto-merge anymore

`dependabot-automerge.yml` (added 2026-07-28, removed 2026-08-20) auto-merged
`version-update:semver-patch` PRs once CI was green, to stop PRs stacking up during commit gaps. The
codeql-action incident showed the semver-patch signal alone isn't sufficient: a patch bump can still
be part of a larger multi-reference change that only makes sense atomically. Since there's no cheap
way to detect "this dependency has sibling references that must move with it" other than the
grouping config itself (which only covers what's already been identified), the safer default is
manual review for everything, with the grouping config as the primary defense against the specific
failure mode above.

If PR backlog becomes a problem again, prefer widening the `groups:` blocks (cheap, targeted) over
reinstating blanket auto-merge.

### Grouped monthly version updates (2026-10-20)

The October 2026 cohort showed the cost of one PR per package: every merge to `main` runs the full
successor, CI, resulting-main and retention procedure. Dependabot also rebased every open bot PR after
each merge. About a third of the PRs could never merge because they needed a newer Rust. So:

- **Monthly** version updates for every ecosystem. Security updates are not scheduled and still open
  immediately; `cooldown` applies to version updates only.
- **Groups (minor + patch):** npm `npm-minor-patch` (all packages not already in `react` or
  `dev-tooling`), Cargo `cargo-minor-patch` (`src-tauri`, next to `tauri-deps`) and
  `core-minor-patch` (`crates`), Actions `actions-minor-patch` (next to `codeql-action`), and
  `tauri-deps` restricted to minor/patch. Majors that are not ignored arrive as separate PRs for the full manual review
  above, except in the two lockstep groups: `react` and `codeql-action` deliberately include every
  update type, because their members must move together even across a major. `vite`,
  `@huggingface/transformers` and `zod` are excluded from the npm group because the
  special-attention table requires their own checks.
- **Core MSRV ignores (minor/major only):** `argon2`, `base64ct`, `getrandom`, `sha2`, `zeroize`,
  `zeroize_derive`, `keyring`, `dbus-secret-service`, `security-framework` and `windows-sys` in
  `/crates`, the documented pins in `crates/worldscript-secure-storage/Cargo.toml`. Only minor and
  major version updates are ignored, so patches inside a held line still arrive. GitHub documents
  `update-types` as a version-update control and does not say that an `ignore` rule with it
  suppresses security updates, so do not rely on it either way. A fix that exists only in a newer
  line still shows as a Dependabot alert and fails the required OSV gate. Remove an entry when its
  floor is raised.
- `src-tauri` has no MSRV ignores: its floor is Rust 1.94 (#572), raised with the Tauri 2.13 line
  because its plugins declare it. A later Tauri minor that needs a newer compiler fails the MSRV
  job and moves the floor in its own PR, npm and Cargo together.

A grouped PR is integrated like any other update, through a signed successor (see "Merge
discipline"). When one member of a group fails, pin that package back on the successor branch and
record the hold in `AUDIT.md`, rather than dropping the whole group.

---

## Triage matrix — what's required before merging

| Semver level | npm                                                                                                                       | cargo                           | github-actions                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Patch**    | CI green is sufficient                                                                                                    | CI green is sufficient          | CI green **and** confirm no sibling `uses:` path for the same repo was left behind (see incident) |
| **Minor**    | CI green **and** a changelog skim for breaking changes despite semver (JS ecosystem doesn't always honor semver strictly) | CI green **and** changelog skim | CI green **and** changelog skim; same sibling-reference check as patch                            |
| **Major**    | Full manual review — changelog, migration guide, likely held for a dedicated PR with its own test plan                    | Same                            | Same                                                                                              |

"CI green" always means the **full** suite for that PR (Quality Gate ×2, Build, E2E, E2E Deep
Coverage, Storybook, Lighthouse where applicable) — not just the required-check subset. See
[`PR-CI-MERGE-WORKFLOW.md`](PR-CI-MERGE-WORKFLOW.md) for the general "wait for advisory jobs too"
rule; it applies to dependency PRs exactly as it does to feature PRs.

**docker (`Dockerfile` base images):** a patch or digest update needs CI green including the
container build check, whose smoke test runs the image (NGINX security floor, `nginx -t`, health
check, SPA routing, headers, caching, gzip). The `FROM` tag, its digest and the
`RUN test "$(nginx -v 2>&1)" = …` version must move together; the pin test fails otherwise. A move to
the next stable NGINX branch (the next even minor) is a manual PR, because Dependabot ignores NGINX
minors so that it never proposes mainline: confirm on nginx.org that the branch is stable, check its
advisories, and add the branch to `NGINX_FLOORS` in `scripts/smoke-container.mjs`. A Node builder
minor or patch follows the npm row; Node majors move with the Node runtime policy (#569). These
`ignore` rules shape routine version updates only. Check the target tag of every docker PR,
including a security update, which can cross a minor or major boundary: an NGINX target must be a
stable (even minor) release with its branch in `NGINX_FLOORS`, and a Node major waits for the
runtime policy.

## OSV ignore-expiry review

The 2026-08-20 consolidation review found 19 entries in `src-tauri/osv-scanner.toml`, all
currently sharing the `2026-11-30T00:00:00Z` review deadline. **2026-09-08 update: two more npm
entries were added under the same deadline** — a second, distinct `extract-zip` 2.0.1 advisory
(`GHSA-7pqw-9j4j-h8q3`, not an alias of the original) and `adm-zip` 0.6.0
(`GHSA-vwc7-r8mq-g2x9`) — bringing the total to **21**. This is a synchronized review cliff, not
evidence that the risks were extended or resolved; **`src-tauri/osv-scanner.toml` is the dynamic
source of truth for the exact count and entries** — treat this list as a cluster summary, not a
substitute for reading the file. The entries remain grouped by their real reason: legacy GTK3/WebKit
bindings, build-time `proc-macro-error`/`paste`, archived Unicode data crates, both `extract-zip`
advisories, and `adm-zip`.

No ignore deadline was extended in this pass. `extract-zip` remains a transitive dependency of
`@lhci/cli`'s own Puppeteer stack (`lighthouse` -> `puppeteer-core` -> `@puppeteer/browsers` ->
`extract-zip`, verified via `pnpm audit` — not this repo's separate Playwright devDependency)
with no patched release and no production-runtime footprint; it must still be
rechecked before expiry and removed as soon as an upstream fix or dependency-path change makes that
possible. Review each cluster against current upstream status before changing any deadline.

**2026-09-10 update: both `extract-zip` ignores retired.** A `pnpm-workspace.yaml`
`overrides.lighthouse: "13.4.1"` entry (exact-pinned, not a `>=` floor — `@lhci/cli@0.15.1` is
untested against later Lighthouse majors) forces `@lhci/cli`'s Lighthouse/Puppeteer chain onto a
version whose `@puppeteer/browsers` dependency replaced `extract-zip` with `modern-tar` —
eliminating the package from the resolved graph entirely (`pnpm why extract-zip` now returns
nothing). `GHSA-jmr9-qjv8-65gv` and `GHSA-7pqw-9j4j-h8q3` are removed from
`src-tauri/osv-scanner.toml`; the cluster total drops from 21 to 19. See AUDIT.md's 2026-09-10
entry for the full verification trail.

**2026-09-10 update: `adm-zip` (`GHSA-vwc7-r8mq-g2x9`) investigated exhaustively, remains
accepted risk — BLOCKED UPSTREAM / CURRENTLY MITIGATED, not retired.** No patched `adm-zip`
release exists (GitHub's advisory API: `first_patched_version: null`); the `>=0.6.0` override is a
floor permitting any future release from 0.6.0 upward, currently resolving to 0.6.0 only because
that is still the newest published version. No upgrade path removes it either:
`@huggingface/transformers@4.2.0` (latest stable) hard-pins `onnxruntime-node` as an exact,
mandatory dependency, and `onnxruntime-node@1.29.0` (latest stable) still depends on
`adm-zip@^0.6.0`. The SOLE mitigation for the actual vulnerable operation — `adm-zip` runs inside
`onnxruntime-node`'s postinstall script, during `pnpm install`'s lifecycle-script phase, before any
bundler is involved — remains `allowBuilds: onnxruntime-node=false`, which denies that script
outright. Separately (not as a second install-time control for the same risk, but as independent
evidence about a different question): the shipped app's own JS code never imports the
`onnxruntime-node` module either, since `vite.config.ts`'s `resolve.alias` hardcodes
`@huggingface/transformers` to `dist/transformers.web.js` for every bundler/browser consumer (the
PWA build and the Tauri WebView frontend alike), bypassing the package's own `exports` map
entirely; that file has zero real reference to `onnxruntime-node`, reinforced by this repo's own
test suite explicitly mocking that exact web-build path. See `src-tauri/osv-scanner.toml`'s
expanded comment for the full evidence trail.

**2026-09-19 follow-up:** `adm-zip@0.6.1` became available after the investigation above. PR #778
raises the transitive override to `>=0.6.1`, removing `adm-zip@0.6.0` and covering the three
relevant advisories: `GHSA-xcpc-8h2w-3j85` (fixed in 0.6.0), `GHSA-7q85-xj36-vmfc` (first
patched in 0.6.1), and `GHSA-vwc7-r8mq-g2x9` (its GitHub API vulnerable range ends at 0.6.0,
although `first_patched_version` remains unset). The latter's ignore was retired only after
`pnpm audit --json` was clean and the direct 0.6.1 tarball showed the extraction guard; it is
not treated as API metadata claiming a patched release. `allowBuilds: onnxruntime-node=false`
remains retained defense-in-depth. npm registry metadata
dates 0.6.1 to 2026-09-11 (over seven days before this 2026-09-19 review); the published
0.6.1 tarball adds `assertPathSafe`/`lstat` checks at extraction write paths to reject pre-existing
symlink components.

## Special-attention dependencies

These need more than a changelog skim because of documented quirks elsewhere in this repo:

| Dependency                                                                                           | Why it needs extra care                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite`                                                                                               | Production build uses **rolldown**, not esbuild/rollup; verify the current `vite.config.ts` and `package.json` `sideEffects` contract. Rolldown ignores `rollupOptions.treeshake` and ties tree-shaking to `package.json "sideEffects"` — a Vite bump that changes how a dependency's `sideEffects` field is honored can produce a blank-screen prod build that CI's `vite dev`-based E2E suite won't catch. Run `pnpm run build && pnpm run smoke:prod` after any Vite bump, not just CI green.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `zod`                                                                                                | Has a repo-local patch (`patches/zod@4.4.3.patch`, forces `"sideEffects": true`) applied via `pnpm patch`. A version bump may need the patch re-applied/re-verified against the new version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `react` / `react-dom`                                                                                | Already grouped — must stay in lockstep, split bumps cause version-mismatch errors at test time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `tauri-plugin-*` (Cargo) and `@tauri-apps/plugin-*` (npm)                                            | **Not coupled — investigated and reverted (2026-09-10), not a documentation gap.** GitHub supports multi-ecosystem groups, but under the currently documented Dependabot configuration constraints there is no safely verified way to selectively route only these Tauri plugin dependencies into a multi-ecosystem group while simultaneously preserving the existing broad npm `/` and Cargo `/src-tauri` update coverage without overlapping update entries. A first implementation added `patterns: ['tauri-plugin-*']`/`patterns: ['@tauri-apps/plugin-*']` plus `multi-ecosystem-group: tauri-plugins` directly onto the existing broad cargo and npm update entries; this passed schema validation but was caught by review (Cubic) as very likely disabling Dependabot for every _other_ dependency in those two entries (React, dev-tooling, `tauri`/`wry`/`tao`, and all other root npm/Cargo packages) — GitHub's multi-ecosystem tutorial's "Use `[\"*\"]` to include all dependencies" note strongly implies the top-level `patterns` key restricts an entry's _entire_ scope, not just multi-ecosystem-group membership, and the standalone `patterns` key isn't even documented on GitHub's main `dependabot.yml` configuration-options reference page (only the multi-ecosystem tutorial page), suggesting genuinely new, not-yet-fully-reconciled behavior. A safer "separate dedicated entry per directory" architecture was also considered, but GitHub's own docs state plainly that two `updates:` entries for the same ecosystem+directory are not permitted, with no confirmed exception for multi-ecosystem-group participants. Neither variant could be verified safe without live-testing against a real Dependabot-enabled repository, which isn't observable synchronously from this tooling — schema validity alone is not proof of runtime scanning behavior. Given the severe, silent blast radius of guessing wrong, the coupling was reverted entirely rather than shipped unverified. **This does not weaken the actual safety net**, which was never contingent on Dependabot config: `pnpm run tauri-plugins:check` (`scripts/check-tauri-plugin-versions.mjs`) runs unconditionally in `ci.yml`'s `quality` job on every PR — including a Cargo-only or npm-only Dependabot PR — and fails closed on any mismatch; `tauri-build.yml` additionally runs the same check as a cheap `parity-preflight` job before its ~45min cross-platform bundle matrix. If a one-sided Dependabot update fails this check, the fix must land **on the branch that carries the update**, which is the signed successor branch (see "Merge discipline"); a separate companion PR cannot make that PR's own CI pass, since each PR's CI only sees its own branch. Never dismiss or loosen the check itself. Revisit multi-ecosystem coupling only with hands-on verification against a real Dependabot-enabled sandbox repository. |
| `github/codeql-action*`                                                                              | Already grouped — see incident above.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@biomejs/biome`                                                                                     | Check the installed package version against `biome.json`'s `$schema` URL after every bump; the schema URL is versioned independently from the npm dependency declaration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Any WASM/WebGPU-adjacent package (`@huggingface/transformers`, `@mlc-ai/web-llm`, `onnxruntime-web`) | These ship in `vendor-*` SW-excluded chunks (`vite.config.ts` `globIgnores`) — verify a version bump didn't change the package's exported chunk structure in a way that breaks the manual-chunk mapping.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Merge discipline — one at a time, sequenced

Per standing policy for this session: **do not stack merges**. Each Dependabot update is integrated
through a **signed successor PR** cut from current `main`. The successor cherry-picks the bot commit
and adds its own CHANGELOG entry ("PR #N; Dependabot source PR #M"), because the required CHANGELOG
guard needs the merging PR's own number and bot-authored PRs get no substantive bot review. Every
fix, CI run, review and the merge happen on the successor; the source PR is closed once the
successor is merged and its resulting `main` is green. For each update, in order:

1. Confirm the successor PR's own CI is fully green (see triage matrix above for what "ready" means at
   that semver level).
2. Merge it (protected squash).
3. Wait for the resulting **push-triggered** CI run on `main` (not just the PR's own run — a squash
   merge produces a new commit SHA that reruns the full pipeline) to reach **CI green as defined
   above** — the full suite, not just the required `ci-success` aggregate, which explicitly
   excludes Storybook and deep-E2E and absorbs a `continue-on-error` desktop Lighthouse failure
   without failing (see `docs/CI.md`). A red advisory job is a stop condition here too, the same
   as a red required job.
4. Only then move to the next PR.

This is slower than merging a batch back-to-back, but avoids diagnosing a `main` failure against a
pile of unrelated changes, and avoids the specific "PR A's CI was green against a `main` that PR B's
merge just changed underneath it" class of race.

**A red post-merge `main` is a hard stop, even when the failure looks unrelated to the
dependency just merged** (confirmed 2026-09-02: a cargo patch merge landed on a `main` whose
Security Audit was already failing on a separately-tracked, in-flight npm vulnerability fix —
correctly recognizing the failure as pre-existing and unrelated is not the same as permission to
merge the next Dependabot PR anyway). Classify the root cause, restore a genuinely green `main`
(or wait for the PR already fixing it to land **and its own push-triggered `main` CI run to reach
CI green as defined above, the full suite, not just `ci-success`** — merging the fix is not the
same as confirming it worked), and only then
continue the dependency train.

## Detecting future grouping candidates

Run this whenever a new workflow file is added, or periodically as a health check — it surfaces any
action referenced via more than one subpath of the same repo (the exact shape of the codeql-action
incident):

```bash
grep -rhoE "uses: [a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+(/[a-zA-Z0-9._/-]+)?@[a-f0-9]+" \
  .github/workflows/*.yml \
  | sed 's/uses: //' \
  | sed -E 's#(/[^/]+)$##' \
  | sort | uniq -c | sort -rn
```

A count > 1 for the same `org/repo` line is not automatically a problem (e.g. `Swatinem/rust-cache`
is used twice across `src-tauri` and `crates` jobs, each independently pinned — that's fine, they
don't need to match each other's version). It only matters when the multiple `uses:` lines are
**subpaths of the same action that must agree on version at runtime**, as codeql-action's
`init`/`analyze` do. Judgment call per hit, not a mechanical rule.

## Escalation

If a Dependabot PR's CI fails for a reason unrelated to the bump itself (flaky test, infra), retry
via re-running the failed job before assuming the dependency is at fault. If it's a genuine break
caused by the new version, do not force-merge — either pin to the last-known-good version explicitly
(`pnpm.overrides` / `[patch]` per ecosystem, documented in `AUDIT.md`) or leave the PR open with a
comment explaining the blocker until upstream fixes it.
