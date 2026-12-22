# v1.29.11 release evidence

**Status: PREPARED pending.** The owner approved this version preparation and the candidate on 2026-12-22 (#1472,
GO 1). Packaging and qualification runs (GO 2) and the signed tag with publication (GO 3) each need a separate approval.

## Why 1.29.11

- **Failed-task log (#1464, part of #721):** 1.29.10 stores the input and result of a finally failed background task
  unencrypted on the device. They can contain manuscript text or prompts. The log now keeps technical details only, and
  the first start removes the content of older entries. Records in a format the app does not recognize stay unchanged.
- **Microphone (#1463, part of #1262):** withdrawing consent for browser speech recognition, or turning voice off, now
  ends a running session at once.
- **AI Writing Studio on phones (#1460, #1461), menus and dialogs (#1456, #1467), header and symbols (#1469, #1470),
  AI provider settings (#1453, #1466), theme colors (#1457, #1458) and "Story Overview" (#1468).**

## Versioning

1.29 is the maintenance line; 1.30 stays reserved for the R-15 storage-authority change. Compared with `v1.29.10`:

- **Project data:** no storage format change and no migration of authoritative data.
- **Failed-task log:** same database, version and record layout. The first start removes the stored content of every
  entry it recognizes, which is intended and cannot be undone. Records in an unrecognized format stay unchanged and only
  raise a log warning, so the upgrade test has to use real 1.29.10 entries.
- **Dependencies:** `pnpm-lock.yaml` changes only the test-only `parse5` and its `entities` (#1462).
  `src-tauri/Cargo.lock` changes only the version of the app's own entry.
- **Desktop shell:** no Rust source change. The Tauri configuration changes only its version.
- **System requirements:** no change expected; to be confirmed on the packages.

## Scope

- **Web app, installed PWA, container and desktop:** the changes above, built from the candidate commit. The desktop
  formats stay AppImage, deb, rpm, MSI, NSIS and macOS arm64 and Intel.
- **Not active:** the DuckDB changes (#1450, #1465), because this version runs without DuckDB (#716).
- **Not included:** visual-regression limits (#1416), desktop layout of the AI Writing Studio (#1459), epic-scale
  manuscripts (#1445, #1348), an arm64 container (#1355) and OS code signing (#574).

## Known limits

- The new translations have no native-speaker review. The interface changes were not checked with a real phone or
  screen reader.
- Removing old log entries overwrites them in the database. Whether the browser engine keeps old bytes in its files
  until it compacts them is part of the upgrade test.
- **macOS microphone, unverified:** the repository has the audio entitlement but no `NSMicrophoneUsageDescription`.
  This is older than 1.29.10.

## State ladder

| State       | Required evidence                                                                                                     | Status  |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ------- |
| `PREPARED`  | Signed version PR merged; version metadata synchronized                                                               | pending |
| `CANDIDATE` | Exact main SHA after green CI/CD, CodeQL and build check, with production and retention verified                      | pending |
| `QUALIFIED` | GO 2: fresh OSV, packaging, rehearsal, upgrade from 1.29.10 including the failed-task log, microphone in packaged app | pending |
| `TAGGED`    | GO 3: signed annotated `v1.29.11` tag on the qualified SHA                                                            | pending |
| `PUBLISHED` | Tauri, Docker and CI/CD tag workflows succeed                                                                         | pending |
| `VERIFIED`  | Assets, checksums, updater signatures, macOS architectures, container image, upgrade with the published packages      | pending |

The test plan is in #1472.
