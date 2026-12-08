# v1.29.9 release evidence

**Status: in preparation (version-preparation PR open).** `PREPARED` is reached only when that PR is merged and the
resulting-main gates pass; its merge commit is the release candidate. Gate results for that exact SHA are collected on
#1356 and written into this record by the post-release truth PR, because any later change to this
file would change the candidate. Nothing is tagged or published. The owner authorized preparing and publishing v1.29.9
on 2026-12-08 once the bounded scope is complete and every applicable release gate passes.

## Why 1.29.9

- **Unnamed character or world (#1352, #1351):** an empty name made Story Codex extraction loop forever on the next
  manuscript edit, with unbounded memory growth. Present in 1.29.7 and 1.29.8. Reproduced on the published 1.29.8
  AppImage, 2 of 2 runs (run 48160400495).
- **Damaged binder hierarchy (#1354):** a parent cycle in imported or damaged data hung binder rendering.
- **Large chapters (#1348, #1351):** one DOM node per word made inserting a large chapter quadratic.
- **Autosave (#1349, #1353):** continuous editing could postpone saving indefinitely, and "saved" could be shown for a
  save that newer edits had overtaken.
- **CI only (#1346):** secret scanning detects the stateless GitHub App token format.

## Versioning

A patch release: no storage format change, no migration, and no change to `pnpm-lock.yaml`, either `Cargo.lock`
dependency set or the Rust source since 1.29.8. System requirements are unchanged.

## Scope

- **Web app, installed PWA and container:** the changes above, rebuilt from the same commit.
- **Desktop:** the same web bundle; the release matrix keeps every format of 1.29.8 (AppImage, deb, rpm, MSI, NSIS,
  macOS arm64 and Intel DMG and updater archives).
- **Not included (documented deferrals):** remaining large-manuscript costs (#1348), retrieval quality (#1350), the PWA
  listing gaps (#481, #486), an arm64 container image (#1355), Node 26 (#569), the Vite/Rolldown configuration work
  (#1331), OS code signing (#574) and DuckDB (#716).

## State ladder

| State       | Required evidence                                                                                                                                                  | Status  |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| `PREPARED`  | Signed version-preparation PR merged; version metadata synchronized; resulting-main gates complete                                                                 | pending |
| `CANDIDATE` | Exact protected main SHA frozen after push CI/CD, CodeQL, Pages, Production, build check and retention                                                             | pending |
| `QUALIFIED` | Container precheck, fresh exact-candidate OSV, 4-leg packaging, arch checks, release rehearsal, upgrade checks, packaged unnamed-entry and large-chapter scenarios | pending |
| `TAGGED`    | Signed annotated `v1.29.9` tag verified against the qualified SHA                                                                                                  | pending |
| `PUBLISHED` | All three tag workflows succeed: Tauri (desktop assets), Docker (GHCR image) and tag CI/CD                                                                         | pending |
| `VERIFIED`  | Release inventory, `latest.json` and signatures, checksums, both macOS architectures, GHCR image serves the app, upgrade from the published 1.29.8 packages        | pending |

## Known limitations

- **Very large chapters** still stall: in a Chromium measurement, pasting 100,000 words blocks the main thread for
  about 6 s and one keystroke for about 0.3 s (#1348). These are browser-engine measurements, not packaged-app ones.
- **#1323 (memory growth after typing):** closed by its reporter after 1.29.8. The cause was never established. #1352
  produces the same symptom, but nothing shows the reporter's project held an unnamed entry.
- **OS code signing:** Apple Developer ID, notarization and Windows Authenticode remain deferred by maintainer decision
  (#574).
- **Container image:** `linux/amd64` only (#1355).
- **DuckDB analytics (#716):** still unavailable.
- **Accepted risks:** the remaining time-bounded OSV waivers expire on 2027-01-31; requalification is due by 2027-01-15.
