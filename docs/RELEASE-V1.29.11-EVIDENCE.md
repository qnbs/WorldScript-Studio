# v1.29.11 release evidence

**Status: VERIFIED (scope below), published 2026-12-22.** [v1.29.11](https://github.com/qnbs/WorldScript-Studio/releases/tag/v1.29.11)
is the signed tag on `c672745f5a3296284115c2335e0dcad50b734da4`. The owner approved each step separately in #1472:
version and candidate (GO 1), packaging and qualification (GO 2), tag and publication (GO 3).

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
- **System requirements:** unchanged. Every tested package installs, and all except the MSI, which was only installed, were also started.

## Scope

- **Web app, installed PWA, container and desktop:** the changes above, built from the candidate commit. The desktop
  formats stay AppImage, deb, rpm, MSI, NSIS and macOS arm64 and Intel.
- **Not active:** the DuckDB changes (#1450, #1465), because this version runs without DuckDB (#716).
- **Not included:** visual-regression limits (#1416), desktop layout of the AI Writing Studio (#1459), epic-scale
  manuscripts (#1445, #1348), an arm64 container (#1355) and OS code signing (#574).

## Known limits

- The new translations have no native-speaker review. The interface changes were not checked with a real phone or
  screen reader.
- **Old text in the database file:** the first start cleans every entry the app recognizes; an entry in an unrecognized
  format keeps its content. The old bytes of cleaned entries can stay in the SQLite file until the browser engine takes over its write-ahead log. In the test they were gone after the next start.
- **Withdrawn consent** for browser speech recognition is covered by unit tests only. No tested package could run that
  engine.
- **macOS dictation** in the manuscript does nothing, because the package lacks the usage descriptions (#1475). 1.29.10
  lacks them too.
- **Linux offline dictation** needs GStreamer plugins that not every system has, and otherwise stops without a message
  (#1474).
- The failed-task log test and the walk through the app were done on the .deb only.

## State ladder

| State       | Evidence                                                                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PREPARED`  | #1473 merged as `c672745f`, the release candidate                                                                                                         |
| `CANDIDATE` | `c672745f`: CI/CD 51025391554, CodeQL 51025391667, build check 51025391741, retention receipt in #627                                                     |
| `QUALIFIED` | OSV 51031867470, gate proofs 51031932045 and 51031939370, packaging 51031858081, rehearsal 51038167429, upgrades 51038549066 and the packaged tests below |
| `TAGGED`    | Signed annotated tag on the qualified SHA, signature confirmed by GitHub; exact-ref OSV audit inside the tag workflow                                     |
| `PUBLISHED` | CI/CD 51068622977, Docker 51068623192 and Tauri 51068622906 succeeded on the first attempt                                                                |
| `VERIFIED`  | 25 files, updater manifest and signatures, macOS architectures, GHCR image, upgrade from the published 1.29.10 packages                                   |

## Packaged-application evidence

- **Failed-task log** (51040568790, .deb): the published 1.29.10 stored one typed sentence by itself, because rebuilding
  the search index without the optional model fails and keeps its text. After the first start of 1.29.11 the entry still
  exists without task content or result, and the manuscript still contains the sentence. Same result with background
  tasks on and off.
- **Microphone after voice is turned off**, with a synthetic microphone. On Linux the audio server confirmed the state
  from outside the app; on Windows it is the state of the app's own audio tracks.

  | Action                                  | 1.29.10                                             | 1.29.11                          |
  | --------------------------------------- | --------------------------------------------------- | -------------------------------- |
  | Linux, during dictation (51034575965)   | open for the 25 s measured                          | closed after 29 ms               |
  | Linux, while listening                  | closed after 6.8 s, by its time limit (51033701209) | closed after 10 ms (51034575965) |
  | Windows, during dictation (51067517450) | open for the 25 s measured                          | closed after 1.6 s               |
  | Windows, while listening (51067517450)  | not measured                                        | closed after 13 ms               |

- **Walk through the app** (51040568790, .deb): 16 views, an edit saved, command palette, provider settings, restart
  with all text, no analytics switch offered.
- **macOS** (51067381705, arm64, through the accessibility API): the app starts, loads the demo project and opens the
  manuscript; dictation does not start, see the limits.
- **Release rehearsal** (51038167429): the collection step and the asset guard accept the candidate bundles and refuse a
  wrong version, a missing or extra installer, a missing SBOM and a partial signature set.

## Published artifacts

- **Release** (51075955965): 25 files, each SHA-256 equal to its API digest. `latest.json` names 1.29.11 with seven
  platforms; the seven signatures verify against the key in the app, and a tampered file is refused.
- **macOS updater payloads:** `com.worldscript.studio` 1.29.11, arm64 and x86_64.
- **GHCR:** `1.29.11`, `1.29` and `latest` are
  `sha256:7d786c1797009df80bb959b7ca4b9a896edc297fe5db6336708fe5a78f1bfd25`; the container smoke test passed against it
  (51075955738). `1.29.10` is unchanged.
- **Upgrade from the published 1.29.10 packages** (51075955815): DEB, RPM, NSIS, MSI and both macOS architectures. The
  MSI path checks identity and a data marker without launching the app. The only new database is the failed-task log,
  which 1.29.11 opens on every start to clean it.
