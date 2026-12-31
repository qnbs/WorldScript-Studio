# Vendor Forks — Maintenance Log

This document tracks all vendored / forked dependencies that require manual
upstream monitoring and patch porting.

## License evidence

A copy of foreign code stays third-party, also when it lives in this repository (#1597):

- Rust copies live in `src-tauri/vendor/<name>`, own crates in `crates/` or `src-tauri`. The notices generator stops at a local crate in any other place.
- A copied npm package names its original in the `upstream` field of its `package.json`, together with its `license`.
- Every copy keeps the unmodified license files of its original beside the code and has an entry in this file. `tests/unit/tooling/thirdPartyInventory.test.ts` checks the entry and compares each license file with its SHA-256 from the original.

## `packages/collab-transport` (y-webrtc fork)

| Attribute               | Value                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Upstream**            | `y-webrtc@10.3.0`                                                                                                                                                                                                                                                                                                                        |
| **Fork version**        | `10.3.0-sc2`                                                                                                                                                                                                                                                                                                                             |
| **Reason for fork**     | E2E encryption (AES-256-GCM via Web Crypto) is not available upstream. The fork adds PBKDF2 key derivation, non-extractable CryptoKeys, and encrypted WebRTC DataChannels compatible with the y-webrtc signalling protocol.                                                                                                              |
| **Critical invariants** | 1. PBKDF2 iterations must remain **600,000** (OWASP 2024 SHA-256 minimum).<br>2. All derived `CryptoKey` instances must have `extractable: false`.<br>3. `promise.reject()` in `decrypt()` must be prefixed with `return`.                                                                                                               |
| **Update protocol**     | 1. Watch upstream releases via GitHub API or Renovate (excluded in config).<br>2. On new upstream release, create a diff branch `vendor/y-webrtc-<version>`.<br>3. Port the three encryption patches manually; run `packages/collab-transport` test suite.<br>4. Update `packages/collab-transport/AUDIT.md` and bump the `-scN` suffix. |
| **Owner**               | qnbs                                                                                                                                                                                                                                                                                                                                     |
| **Issue tracker**       | #60                                                                                                                                                                                                                                                                                                                                      |

## Audit log

| Date       | Auditor                               | Result                                                                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-07-25 | Kimi Code                             | Full-file diff vs upstream `10.3.0`: no deviations beyond the three SC patches. Deprecated `patches/y-webrtc@10.3.0.patch` + dead root dependency removed; `verify-vendor-fork.mjs` created and wired into CI (`verify:vendor`); fork bumped to `10.3.0-sc2`. Details: `packages/collab-transport/AUDIT.md`. |
| 2026-12-27 | Maintainer-approved #1571 remediation | Added temporary scoped vendor patches `src-tauri/vendor/tauri-plugin-single-instance` (`2.5.5`) and `src-tauri/vendor/tauri-plugin-notification` (`2.8.1`) moving Linux D-Bus transport onto `zbus >= 6.9.0` (`RUSTSEC-2026-0724`) and retiring `RUSTSEC-2026-0370/-0371/-0372`.                             |

## `src-tauri/vendor/tauri-plugin-single-instance` & `src-tauri/vendor/tauri-plugin-notification`

| Attribute                     | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Upstream**                  | `tauri-apps/plugins-workspace` (`tauri-plugin-single-instance@2.5.5`, `tauri-plugin-notification@2.8.1`, Apache-2.0 OR MIT)                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Reason for temporary fork** | `RUSTSEC-2026-0724` (CVSS 5.5 Local DoS in `zbus < 6.9.0`). Upstream PRs `#3759` (`single-instance`) and `#3792` (`notification`) remained open on `2026-12-27` with no crates.io release. Moving both Linux D-Bus edges onto `zbus >= 6.9.0` (and `notify-rust 4.19`) eliminates `RUSTSEC-2026-0724` and retires `RUSTSEC-2026-0370/-0371/-0372` without adding an OSV waiver.                                                                                                                                                          |
| **Critical invariants**       | 1. Both crates enforce `zbus = ">=6.9.0, <7"` on Linux (`osvNpmDependencyFloors.test.ts` guards both lockfiles).<br>2. `tauri-plugin-notification` retains version `2.8.1` to preserve `check-tauri-plugin-versions.mjs` major.minor parity with `@tauri-apps/plugin-notification` and exposes only the least-privilege desktop notification commands (`notify`, `request_permission`, `is_permission_granted`).<br>3. `tauri-plugin-single-instance` preserves `deep-link` forwarding and Windows/macOS/Linux lock cleanup (`destroy`). |
| **Removal trigger**           | Drop both `src-tauri/vendor/*` directories and switch `src-tauri/Cargo.toml` back to crates.io releases as soon as upstream `tauri-plugin-single-instance` and `tauri-plugin-notification` publish versions resolving `zbus >= 6.9.0` within `src-tauri`'s Rust MSRV.                                                                                                                                                                                                                                                                    |
| **CVE coverage note**         | Transitive crates (`zbus`, `notify-rust`, `tauri`, etc.) remain scanned in `src-tauri/Cargo.lock` by OSV; monitor `tauri-apps/plugins-workspace` advisories manually until removal.                                                                                                                                                                                                                                                                                                                                                      |
| **Owner**                     | qnbs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Issue tracker**             | #1571                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## `patches/y-webrtc@10.3.0.patch`

| Attribute  | Value                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------- |
| **Status** | **REMOVED** (2026-07-25, #60 audit) — the vendor fork above superseded this patch in v1.19.0. |

## Audit automation

`scripts/verify-vendor-fork.mjs` performs a static invariant guard:

- Asserts PBKDF2 iterations == 600k
- Asserts `extractable: false`
- Asserts `return promise.reject(...)`
- Asserts DataChannel encrypt/decrypt wiring, `-scN` version suffix, and no dangling upstream dep/patch

Wired into the CI security job as `verify:vendor` (created 2026-07-25 during the #60 audit).
The per-release diff record lives in `packages/collab-transport/AUDIT.md` (replaces the formerly
planned `VENDOR-DIFF.md`).

## CVE / advisory monitoring (audit finding F-7)

**Coverage boundary — read this before assuming OSV protects the fork.** The CI security job
(`.github/workflows/ci.yml` → _OSV vulnerability scan_) runs
`google/osv-scanner-action` against `--lockfile=pnpm-lock.yaml` and `--lockfile=src-tauri/Cargo.lock`
(`src-tauri/osv-scanner.toml` is only the Rust _ignore_ list, not a scan-path config).

| Surface                                                                  | Scanned by OSV? | How                                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fork's transitive npm deps (`lib0`, `simple-peer`, `y-protocols`, `yjs`) | ✅ Yes          | They resolve into the root `pnpm-lock.yaml`, which OSV scans.                                                                                                                                            |
| Vendored **y-webrtc source** (`packages/collab-transport/src/*.js`)      | ❌ **No**       | The fork removed `y-webrtc` from the dependency graph, so OSV has no package@version to match advisories against. A CVE filed against upstream `y-webrtc@10.3.0` would **not** be flagged automatically. |

**Manual process (the gap above):** because the upstream code is now first-party source, OSV cannot
see advisories against it. Therefore, on every fork-maintenance review (and at minimum quarterly):

1. Check the upstream advisory feeds directly — npm `npm audit`/advisories for `y-webrtc`, the
   [GitHub Security Advisories for `yjs/y-webrtc`](https://github.com/yjs/y-webrtc/security/advisories),
   and the project's release notes — for anything at or below our base `10.3.0`.
2. If a relevant advisory exists, port the upstream fix into the vendored `src/` alongside the three
   encryption patches, run the `packages/collab-transport` test suite + `pnpm run verify:vendor`,
   bump the `-scN` suffix, and record it in `packages/collab-transport/AUDIT.md`.
3. The fork's npm dependencies need no manual step — rely on the OSV `pnpm-lock.yaml` scan + Dependabot.

> Coverage policy for unit tests lives in [`docs/COVERAGE-POLICY.md`](docs/COVERAGE-POLICY.md).
