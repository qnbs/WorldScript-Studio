# v1.29.10 release evidence

**Status: in preparation.** `PREPARED` is reached only when the version-preparation PR is merged and the
resulting-main gates pass; its merge commit is the release candidate. Gate results for that exact SHA are collected on
#1444 and written into this record by the post-release truth PR, because any later change to this file would change the
candidate. Nothing is tagged or published. The owner authorized one ordinary, fully qualified interim release on
2026-12-16 (#1444); that authorization keeps every release safeguard in force and does not cover v1.30 or R-15.

## Why 1.29.10

- **Semantic search model without silent downloads (#1402):** the model no longer downloads by itself on the first
  manuscript edit (#1430). Settings → Local AI downloads it only on request, with size, source, progress and cancel
  (#1431, #1432).
- **AI context retrieval (#1350):** chunks follow paragraphs and fit the model's 512-character window, and retrieval
  keeps working without the model. The acceptance blockers on ordering, fallback and the analytics opt-out were fixed
  before merge (#1443).
- **Vietnamese Beta (#1370):** selectable as a Beta language, machine-translated and corrected by hand, with no
  native-speaker review yet (#1385, #1388, #1389, #1390).
- **Touch and accessibility (#1393, #1397):** shared dropdowns, the language picker and the OpenRouter model picker
  on phones, and command palette fixes confirmed on an Android PWA (#1395, #1398, #1424, #1425, #1436).
- **Security:** transitive `semver` 6.3.2 and 7.8.6 (GHSA-rfgr-cjwv-66j6, #1404).

## Versioning

The 1.29 line is the project's maintenance train; 1.30 is reserved for the R-15 storage-authority change. This release
is a 1.29 patch by that practice, not because it is fixes-only: it adds user-visible functionality (Vietnamese Beta, the
model download card, PWA install metadata). Compatibility is unchanged:

- **Project data:** no storage format change and no migration of authoritative data. The AI context index is derived
  from the manuscript; it keeps its record shape and uses the new chunks from its next rebuild.
- **Dependencies:** `pnpm-lock.yaml` changes only the transitive `semver` copies (#1404). `src-tauri/Cargo.lock`
  changes only the synchronized version of the app's own `worldscript-studio` entry (1.29.9 to 1.29.10); no dependency
  entry changes in it or in `crates/Cargo.lock`. No Rust source or `Dockerfile` change since 1.29.9.
- **System requirements:** unchanged; confirmed against the packaged artifacts during qualification.

## Scope

- **Web app, installed PWA and container:** the changes above, rebuilt from the candidate commit.
- **Desktop:** the same web bundle; the release matrix keeps every format of 1.29.9 (AppImage, deb, rpm, MSI, NSIS,
  macOS arm64 and Intel DMG and updater archives). Packaging is qualified against the current workflow matrix, not
  this list.
- **Known limits, stated in the release notes:** the AI context index holds at most 2,000 chunks and fills in
  manuscript order, so later sections of a very long manuscript can lie outside the AI context; the manuscript itself is
  stored in full (#1445). The search panel still ranks by keywords (#1433). Vietnamese has no native-speaker review and
  no grammar checking.
- **Not included (documented deferrals):** epic-scale indexing and storage (#1445), remaining large-manuscript costs
  (#1348), an arm64 container image (#1355), OS code signing (#574) and DuckDB requalification (#716). The #1387
  evaluation pilot is not part of this release.

## State ladder

| State       | Required evidence                                                                                               | Status  |
| ----------- | --------------------------------------------------------------------------------------------------------------- | ------- |
| `PREPARED`  | Signed version-preparation PR merged; version metadata synchronized; resulting-main gates complete              | pending |
| `CANDIDATE` | Exact protected main SHA frozen after push CI/CD, CodeQL, Pages, Production, build check and retention          | pending |
| `QUALIFIED` | Container precheck, fresh exact-candidate OSV, 4-leg packaging, arch checks, release rehearsal, upgrade checks  | pending |
| `TAGGED`    | Signed annotated `v1.29.10` tag verified against the qualified SHA                                              | pending |
| `PUBLISHED` | All three tag workflows succeed: Tauri (desktop assets), Docker (GHCR image) and tag CI/CD                      | pending |
| `VERIFIED`  | Release inventory, `latest.json` and signatures, checksums, both macOS architectures, GHCR image serves the app | pending |
