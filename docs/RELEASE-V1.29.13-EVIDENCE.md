# v1.29.13 release evidence

**Status: VERIFIED.** The published downloads, container and upgrade paths passed the checks below.

## Why 1.29.13

- **Manuscript view (part of #1434; #1530, #1533, #1534, #1537, #1539, #1542, #1547, #1548, #1550, #1551, #1553):** the
  approved design is complete, on the desktop, on tablets and on phones.
- **Typing in long chapters (#1540, #1543; part of #1348):** at 100,000 words the time from key to picture falls from
  141 to 41 ms on Linux and is 26 ms on Windows. The goal was under 50 ms.
- **Updating the desktop app (#1545, #1546, #1549; part of #1217):** the app was not allowed to restart itself. It is
  now, and it stores everything before it installs and before it restarts.
- **Repairs:** Word import (#1544), research files and factory reset on the desktop (#1545), restoring an encrypted
  library backup (#1528), and suggestions for typos (#1554; part of #1491).

## Versioning

1.29 is the maintenance line; 1.30 stays reserved for the R-15 storage-authority change. Compared with `v1.29.12`:

- **Project data:** no storage format change, no migration and the same database version. Going back to 1.29.12 is
  possible.
- **New in the storage of the browser or the web view:** the last writing place of up to 50 projects, on this device
  only. It is not part of an export.
- **Shipped dependencies:** `@xmldom/xmldom` goes from 0.9.12 to 0.8.15, because `mammoth` cannot read Word files with
  0.9 (#1544).
- **Desktop permissions:** added are the restart after an update, and reading and writing files in the research folder of
  a project. A test compares every plugin call of the app with these permissions (#1545).
- **System requirements:** the desktop bundle configuration changed only in version. Minimum OS versions were not tested.

## Scope

- **Web app, installed PWA, container and desktop:** the changes above, built from the candidate commit. The desktop
  formats stay AppImage, deb, rpm, MSI, NSIS and macOS arm64 and Intel.
- **Not included:** encryption of stored projects (R-15 stays a trial with test data, after this version), very large
  manuscripts (#1445), an arm64 container (#1355) and OS code signing (#574).

## Known limits

- **First update to this version on Linux:** 1.29.12 and older cannot restart themselves and show a technical message.
  The new version is installed all the same; the writer opens the app once. The release text says so at the top.
- **macOS:** the update inside the app was not tested. The release text says what to do if the app does not come back.
- **Texts:** native speakers have not checked the new texts.
- **Not checked by hand:** Safari, Firefox and real phones. The phone layout was checked in Chromium at phone size.

## State ladder

| State       | Evidence                                                                                                                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PREPARED`  | Signed head `a62f2091` of #1555 merged as `fd306d9eb8fb709f992e432e658336c6277b886b`.                                                                                                                                                              |
| `CANDIDATE` | CI/CD 51862515087, CodeQL 51862515070 and Docker build 51862515127 passed on that main commit. Production and retention were confirmed after publication in [#627](https://github.com/qnbs/WorldScript-Studio/issues/627#issuecomment-8080548836). |
| `QUALIFIED` | OSV 51862574737, packaging 51862578363, in-app test 51862581702, project 51867023164, packages 51867023152 and web 51868195585 passed.                                                                                                             |
| `TAGGED`    | Annotated tag `v1.29.13` (object `90bc1e12b7c5aa9ffb6530c4c41f366d63984a22`) targets the exact candidate. Git and GitHub verified the signature.                                                                                                   |
| `PUBLISHED` | [Release](https://github.com/qnbs/WorldScript-Studio/releases/tag/v1.29.13) published 2026-12-26 00:32:59 UTC. Desktop 51868661628, Docker 51868661500 and CI/CD 51868661535 succeeded on attempt 1.                                               |
| `VERIFIED`  | Files 51874751830, image 51874751827, packages 51874751820, in-app updates 51874751858 and project checks 51874751810 passed.                                                                                                                      |

## Candidate tests

- The project and package workflows on `98a56697af33ee153dda303c9c923ba692ce4814` used the published
  1.29.12 installers and the candidate bundles from run 51862578363, which did not publish them.
  Run 51862581702 used two builds of the candidate and a temporary updater key.
- The web test on `0b78ebd94472a39aea7219d17d5a358c575effd0` built the 1.29.12 tag and the exact
  candidate separately. Three Chromium tests passed with two tabs. The earlier run 51867023096 stopped
  before the browser tests at a check for a literal `const APP_VERSION` in the built service workers.
  The successful workflow reports both versions and checks versioned cache names including the build hash.

## Published files and container

The following release checks ran on `e62f4d47ecc0d9610a7c62b7fad9158a74f8874f`.
The evidence branch adds tests and a changelog note to the candidate. It does not ship.

- [Published files](https://github.com/qnbs/WorldScript-Studio/actions/runs/51874751830).
  All 25 downloads matched GitHub's SHA-256 digests. The seven platform entries in `latest.json`
  matched the release inventory, version, URLs and signatures. The app's updater key verified all
  seven payloads and rejected all seven altered copies. These checks do not certify OS code signing.
  Both macOS updater bundles identified themselves as `com.worldscript.studio` 1.29.13, arm64 and x86_64.
- [Container](https://github.com/qnbs/WorldScript-Studio/actions/runs/51874751827).
  GHCR tags `1.29.13`, `1.29` and `latest` matched the manifest published by Docker job 160360492650,
  `sha256:6f2d75d40fd8d4f45335cc94d01dceff53279a06d75fe3bff57ae5ca38628e56`.
  The linux/amd64 image pulled by digest passed the runtime smoke test with NGINX 1.30.8.

## Upgrading from published 1.29.12 to published 1.29.13

- [Package replacement](https://github.com/qnbs/WorldScript-Studio/actions/runs/51874751820).
  DEB and both macOS disk images retained the metadata of four IndexedDB databases.
  RPM retained 16 files, with both builds running after 40 seconds. NSIS retained a persistent file
  and a single installation. MSI replaced the product code and preserved a marker without launching the app.
- [In-app update](https://github.com/qnbs/WorldScript-Studio/actions/runs/51874751858).
  The installed 1.29.12 contacted its built-in update endpoint. DEB and AppImage both installed the
  update and reported `Command plugin:process|restart not allowed by ACL`. The test closed and reopened
  each app. Windows NSIS restarted automatically. In all three cases the app reported 1.29.13, the editor
  displayed the typed text and the stored project, settings and pictures were unchanged.
  No in-app test ran on macOS, MSI or RPM.
- [Project comparison](https://github.com/qnbs/WorldScript-Studio/actions/runs/51874751810).
  Linux DEB and Windows NSIS used a synthetic project created in the installed 1.29.12. macOS arm64
  opened a copy from Linux in 1.29.12. On all three platforms, after installing 1.29.13
  and again after the first start, the project file was byte-identical, all 40 chapters and four images
  matched and no settings changed. On Linux the web process also came back after forced termination,
  and the editor still showed the saved text after restart. This does not test power loss.
  The 40-chapter comparison did not run on Intel macOS, MSI, RPM or AppImage.
