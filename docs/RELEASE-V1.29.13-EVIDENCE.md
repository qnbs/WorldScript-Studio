# v1.29.13 release evidence

**Status: PREPARED pending.** The owner asked for this preparation on 2026-12-25 (#1520). The signed tag with
publication needs a separate approval.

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
- **System requirements:** no change expected; to be confirmed on the packages.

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

## Qualification plan

1. Fresh OSV run on the candidate commit.
2. Full packaging of all desktop formats from the candidate commit.
3. Upgrade the published 1.29.12 packages with the candidate packages and compare a real project before and after: deb,
   rpm, NSIS, MSI and dmg.
4. Update inside the app on the candidate commit: deb, AppImage and Windows, with two versions built from it and a key
   made for the test (workflow "Desktop update", #1546). The published 1.29.12 only accepts files signed with the real
   key from the published release, so its own update can be tried only after publication.
5. Web: update a real 1.29.12 installation with stored text and expect the same text.

## State ladder

| State       | Required evidence                                                                                | Status  |
| ----------- | ------------------------------------------------------------------------------------------------ | ------- |
| `PREPARED`  | Signed version PR merged; version metadata synchronized                                          | pending |
| `CANDIDATE` | Exact main SHA after green CI/CD, CodeQL and build check, with production and retention verified | pending |
| `QUALIFIED` | The plan above                                                                                   | pending |
| `TAGGED`    | Signed annotated `v1.29.13` tag on the qualified SHA                                             | pending |
| `PUBLISHED` | Tauri, Docker and CI/CD tag workflows succeed                                                    | pending |
| `VERIFIED`  | Assets, checksums, updater signatures, macOS architectures, container image, published upgrade   | pending |
