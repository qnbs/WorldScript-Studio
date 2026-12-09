# v1.29.9 release evidence

**Status: VERIFIED (2026-12-09).** Signed annotated tag `v1.29.9` (tag object `f19ac7a4`) on
`80f81900ec1b91fc742da7ec1ed0b5980a3390d7`, published 2026-12-09 01:27 UTC. The owner authorized preparing and
publishing v1.29.9 on 2026-12-08 once the bounded scope was complete and every applicable release gate passed. The
detailed gate records are on #1356.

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

| State       | Evidence                                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `PREPARED`  | Version-preparation PR #1357 merged as `ec3a95b7`                                                                                   |
| `CANDIDATE` | `80f81900`: CI/CD 48188133319, CodeQL 48188133194, build check 48188133218, Pages and Vercel serving 1.29.9, retention dry run      |
| `QUALIFIED` | OSV 48188209364, gate proofs 48188216272 and 48188275521, packaging 48188199826, packaged scenarios and upgrade checks below        |
| `TAGGED`    | Signed annotated tag on the qualified SHA                                                                                           |
| `PUBLISHED` | CI/CD 48199238676, Docker 48199238544 and Tauri 48199238546 succeeded on the first attempt                                          |
| `VERIFIED`  | 25 assets, updater manifest and signatures, macOS architectures, GHCR image, upgrade from the published 1.29.8 packages (see below) |

The first candidate, `ec3a95b7`, was withdrawn before tagging: its Intel macOS build leg hit the 45-minute job limit
with no job log. #1358 raised the limit for that leg only; the successful tag-run leg took 37 minutes.

## Packaged-application evidence

- **Unnamed character and world** (AppImage, Wayland compositor, two runs, 48193945605): the published 1.29.8 reached
  2,621 and 2,747 MB and had to be killed; 1.29.9 opened the same profile below 800 MB, stored the typed text and kept
  both entries.
- **100,000-word chapter** (two runs, 48193945719): 1.29.8 stored the pasted text after 320 s and lost a character
  typed after reopening in one run; 1.29.9 stored it after 10 s and kept that character in both runs. Peak memory while pasting was higher in
  1.29.9 (1,282 to 1,530 MB against 1,114 to 1,284 MB).
- **Upgrade from the published 1.29.8 packages** (48194492082 with candidate packages, 48207574173 with published
  ones): DEB, RPM, NSIS, MSI and both macOS architectures. The MSI path checks identity and a data marker without
  launching the app. Data is what a first start creates plus marker files, not a user-authored project.

## Published artifacts

- **Release:** 25 assets, each SHA-256 equal to its API digest. `latest.json` names 1.29.9 with seven platform
  entries; the seven minisign signatures verify against the shipped key and are bound to 1.29.9.
- **macOS updater payloads:** `com.worldscript.studio` 1.29.9, thin arm64 and thin x86_64.
- **GHCR:** `1.29.9`, `1.29` and `latest` are
  `sha256:a0ab2e644b9501375d487d161e52d71df03e1c5eb39dfce5b7bf02e8961610b6`; the container smoke test passed against
  it (48205684528). `1.29.8` is unchanged.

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
