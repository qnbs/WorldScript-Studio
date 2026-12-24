# v1.29.12 release evidence

**Status: PREPARED pending.** The owner asked for this preparation on 2026-12-24 (#1520). Packaging and qualification,
and the signed tag with publication, each need a separate approval.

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
- **System requirements:** no change expected; to be confirmed on the packages.

## Scope

- **Web app, installed PWA, container and desktop:** the changes above, built from the candidate commit. The desktop
  formats stay AppImage, deb, rpm, MSI, NSIS and macOS arm64 and Intel.
- **Not included:** encryption of stored projects, desktop layout of the AI Writing Studio (#1459), very large
  manuscripts (#1445), an arm64 container (#1355) and OS code signing (#574).

## Known limits

- **First update to this version:** a tab that still runs 1.29.11 follows the old rules until it is reloaded.
- **Two tabs:** a tab shows changes from another tab only after its own save or a reload. If both change the same group
  of settings, the later save wins. Browsers without Web Locks show no note about a second tab.
- **Text in an open dialog** that has not reached the project yet is not part of the protection before an update.
- **Not checked by hand:** Safari, Firefox and real phones for the new notices and the logo; native speakers for the
  new texts. #332 stays open until its reporter confirms.
- **First visit:** the web app works offline only after it has stored about 2,500 files (68 MB).

## Qualification plan (needs approval)

1. Fresh OSV run and the full packaging of all desktop formats from the candidate commit.
2. Upgrade from the published 1.29.11 packages with a real project; the text, settings and pictures must be unchanged.
3. Linux package: end the web process by hand and expect the last saved text; the new icon in menu and task bar.
4. macOS package: the microphone question appears.
5. Web: update a real 1.29.11 installation with two open tabs, once with unstored text.

## State ladder

| State       | Required evidence                                                                                | Status  |
| ----------- | ------------------------------------------------------------------------------------------------ | ------- |
| `PREPARED`  | Signed version PR merged; version metadata synchronized                                          | pending |
| `CANDIDATE` | Exact main SHA after green CI/CD, CodeQL and build check, with production and retention verified | pending |
| `QUALIFIED` | The plan above                                                                                   | pending |
| `TAGGED`    | Signed annotated `v1.29.12` tag on the qualified SHA                                             | pending |
| `PUBLISHED` | Tauri, Docker and CI/CD tag workflows succeed                                                    | pending |
| `VERIFIED`  | Assets, checksums, updater signatures, macOS architectures, container image, published upgrade   | pending |
