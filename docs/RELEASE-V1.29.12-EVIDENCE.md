# v1.29.12 release evidence

**Status: VERIFIED.** The owner approved the tag and the publication on 2026-12-24 (#1520).

## Why 1.29.12

- **Two open tabs (#1500, #1501, #1514, #1515, #1516, #1519, #1522; part of #480):** in 1.29.11 an older browser tab can
  overwrite newer text, settings and lists. It can now save neither an outdated project nor settings it did not change.
- **App updates (#1499, #1505, #1510, #1521; part of #485 and #518):** 1.29.11 reloads the page for an update even when
  saving failed. An update now waits for the user, and no tab reloads while an edit is not stored. An older version that
  meets a newer database no longer offers to delete everything.
- **Linux desktop (#1509, part of #332):** when WebKitGTK ends the web process, the app loads the last saved text again
  instead of showing a dead window.
- **Long chapters (#1490), backup reminder and storage protection (#1512), dictation (#1477, #1479), new logo (#1517,
  #1518), accessibility settings (#1493).**

## Versioning

1.29 is the maintenance line. Compared with `v1.29.11`:

- **Project data:** no storage format change, no migration and the same database version (8).
- **Settings, comments, goals, feature switches, LoRA adapters:** same records; only changed parts are written.
- **Shipped dependencies:** `fflate` 0.8.4 (#1478). The other lockfile changes belong to development tools.
- **Desktop shell:** new Rust module `webview_recovery.rs` and a direct, Linux-only dependency on `webkit2gtk`, in the
  version `wry` already uses. macOS packages declare why they need the microphone and speech recognition. New icons.
- **System requirements:** unchanged. The published deb packages of 1.29.11 and 1.29.12 name the same dependencies.

## Scope

- **Web app, installed PWA, container and desktop:** the changes above, built from the candidate commit. The desktop
  formats stay AppImage, deb, rpm, MSI, NSIS and macOS arm64 and Intel.
- **Not included:** encryption of stored projects, desktop layout of the AI Writing Studio (#1459), very large
  manuscripts (#1445), an arm64 container (#1355) and OS code signing (#574).

## Known limits

- **Encrypted library backup:** this version cannot open such a backup again, and the backup holds no pictures of
  characters and worlds (#1525). The project export under Data & Backups can be opened again; it holds no pictures either.
  Added to the release notes after publication.
- **First update to this version:** a tab that still runs 1.29.11 follows the old rules until it is reloaded.
- **Two tabs:** a tab shows changes from another tab only after its own save or a reload. If both change the same group
  of settings, the later save wins. Browsers without Web Locks show no note about a second tab.
- **Text in an open dialog** that has not reached the project yet is not part of the protection before an update.
- **Not checked by hand:** Safari, Firefox and real phones for the new notices and the logo; native speakers for the
  new texts. #332 stays open until its reporter confirms.
- **First visit:** the web app works offline only after it has stored about 2,500 files (68 MB).

## State ladder

| State       | Evidence                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `PREPARED`  | #1523 prepared the version; #1524 merged as `213f1771`, the release candidate                                                |
| `CANDIDATE` | `213f1771`: CI/CD 51612945595, CodeQL 51612945635, build check 51612945567; three superseded production deployments removed  |
| `QUALIFIED` | OSV 51613068119, packaging 51613061771, package upgrades 51618781609, project upgrade 51618781713 and web update 51622582961 |
| `TAGGED`    | Signed annotated tag on the qualified SHA; exact-ref OSV audit inside the tag workflow                                       |
| `PUBLISHED` | CI/CD 51634161766, Docker 51634161736 and Tauri 51634161768 succeeded                                                        |
| `VERIFIED`  | Published files 51639886411, container image 51639886428, upgrade from the published 1.29.11 packages 51639886368            |

## Packaged-application evidence

- **Upgrade with a project of 40 chapters** (51618781713; Linux deb, Windows NSIS, macOS arm64): the project file is
  byte-identical, no setting changed and all four pictures are unchanged, after installing and after the first start. On
  Linux and Windows the data was entered in the installed 1.29.11; on macOS it was copied from the Linux run.
- **Linux web process ended by hand** (same run): the app comes back, says so and shows the saved text.
- **macOS package:** the usage texts for microphone and speech recognition are present. The question itself was not seen,
  because the hosted Macs have no microphone.
- **Web update from 1.29.11 with two tabs** (51622582961, Chromium): stored text, text typed just before the update in the
  other tab, and text that could not be saved all survived.
- **New icon:** seen in the Linux title bar and the macOS dock, not in application menus or the Windows task bar.
- **Not started:** the AppImage. **Not run with the project:** macOS on Intel, rpm and MSI (package upgrade only).

## Published artifacts

- **Release** (51639886411): 25 files, each SHA-256 equal to its API digest. `latest.json` names
  1.29.12 with seven platforms; the seven signatures verify against the key in the app, and a tampered file is refused.
- **macOS updater payloads:** `com.worldscript.studio` 1.29.12, arm64 and x86_64.
- **GHCR** (51639886428): `1.29.12`, `1.29` and `latest` are
  `sha256:8585dd8a2dfe4e807228445dfed74e205e7f9f31e51c6906ba167f334f9d250e`; the container smoke test passed against it.
- **Upgrade from the published 1.29.11 packages** (51639886368): DEB, RPM, NSIS, MSI and both macOS architectures. The MSI path
  checks identity and a data marker without launching the app.
