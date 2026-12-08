# v1.29.8 release evidence

**Status: in preparation (version-preparation PR #1343 open).** `PREPARED` is reached only when #1343 is merged and the
resulting-main gates pass; its merge commit is the release candidate. Gate results for that exact SHA are collected on
#1345 and written into this record by the post-release truth PR, as for v1.29.7, because any later change to this file
would change the candidate. Nothing is tagged or published. The owner authorized one interim stable maintenance release
on 2026-12-08 (#1345); that authorization keeps every release safeguard in force.

## Why 1.29.8

- **Container image (#1313, #1336):** the published 1.29.7 image built the web bundle for the GitHub
  Pages path `/WorldScript-Studio/` while NGINX served it at `/`, so the page stayed blank. The image
  now builds for `/`, runs the stable NGINX 1.30.8 on Alpine 3.24.4 instead of NGINX 1.27.5 on Alpine
  3.21.3, and CI starts the image and checks that it serves the app (#1334).
- **Desktop app on the Tauri 2.13 line (#573, #1340):** Tauri, its plugins and the Linux GTK/WebKit
  bindings move together (gtk-rs 0.18 → 0.19, `webkit2gtk` 2 → 3). That removes `glib` 0.18.5
  (`RUSTSEC-2024-0429`) and `proc-macro-error` (`RUSTSEC-2024-0370`) from the desktop app.
- **Security advisories (#1163, #1324):** `cross-spawn`, `ws` and DOMPurify updates close the
  advisories the restored OSV gate reported.
- **Background workers (#1292):** stopping the worker bus during its start now cancels that start.
- **Dependencies:** the npm minor/patch group with the AI SDK (#1332), Vite 8.4 with Rolldown 1.3.4
  (#1330), dev tooling (#1329), CodeQL action (#1328), `@types/react` (#1316).
- **CI and governance:** the Workflow Policy Gate checks workflow events and script expressions
  (#1335); Codecov bundle uploads authenticate with GitHub OIDC (#1342, #607).

## Versioning

A patch release: no storage format change, no migration, and the published installers keep their
system requirements. Their highest glibc symbol is still 2.34 with the same shared libraries and
package dependencies, macOS stays at 11.0 on both architectures, and Windows keeps PE OS version 6.0
(#1340 qualification record). **Building from source** now needs Rust 1.94 or newer (was 1.90);
the release notes say so. The release toolchain itself is unchanged in kind (stable Rust).

## Scope

- **Web app and container:** the changes above; the container image is rebuilt from the same commit.
- **Desktop:** the same web bundle plus the Tauri 2.13 line. The release matrix keeps every format
  of 1.29.7 (AppImage, deb, rpm, MSI, NSIS, macOS arm64 and Intel DMG and updater archives);
  `bundle.targets` is now explicit so Tauri 2.13's new pacman target is not built, and the release
  collector takes installers only from directly inside `bundle/<kind>/` (#1340).
- **Storage:** no format change and no migration.
- **Not included (documented deferrals):** the memory growth in #1323 is not confirmed fixed (not
  reproduced on X11 or on software-rendered native Wayland; KDE Plasma with a GPU is untested), and
  #332 stays open; Node 26 (#569);
  the Vite/Rolldown configuration work (#1331); OS code signing (#574); DuckDB (#716).

## State ladder

| State       | Required evidence                                                                                               | Status  |
| ----------- | --------------------------------------------------------------------------------------------------------------- | ------- |
| `PREPARED`  | Signed version-preparation PR merged; version metadata synchronized; resulting-main gates complete              | pending |
| `CANDIDATE` | Exact protected main SHA frozen after push CI/CD, CodeQL, Pages, Production, build check and retention          | pending |
| `QUALIFIED` | Container precheck, fresh exact-candidate OSV, 4-leg packaging, arch checks, release rehearsal, upgrade checks  | pending |
| `TAGGED`    | Signed annotated `v1.29.8` tag verified against the qualified SHA                                               | pending |
| `PUBLISHED` | All three tag workflows succeed: Tauri (desktop assets), Docker (GHCR image) and tag CI/CD                      | pending |
| `VERIFIED`  | Release inventory, `latest.json` and signatures, checksums, both macOS architectures, GHCR image serves the app | pending |

## Known limitations

- **#1323 (memory growth after typing, CachyOS):** not reproduced in a bounded comparison of
  v1.29.7, the pre-upgrade build and the Tauri 2.13 candidate on X11 (default, HiDPI and software
  GL). On GitHub-hosted runners both AppImages also ran as native Wayland clients (headless sway with
  XWayland disabled, scales 1, 2 and 1.5, two runs each; Weston as a second compositor): every run
  kept all typed text, peaks matched within run-to-run noise and memory settled. That is software
  rendering only; the reporter's KDE Plasma with a GPU was not covered, the issue stays open and a
  retest with 1.29.8 is requested there.
- **OS code signing:** Apple Developer ID, notarization and Windows Authenticode remain deferred by
  maintainer decision (#574).
- **DuckDB analytics (#716):** still unavailable.
- **Accepted risks:** the remaining time-bounded OSV waivers expire on 2027-01-31; requalification is
  due by 2027-01-15.
