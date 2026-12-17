# v1.29.10 release evidence

**Status: VERIFIED (2026-12-17).** Signed annotated tag `v1.29.10` (tag object `d5e8c701`) on
`026b742e6b901d8b4e66412344f4b58d2805069f`, published 2026-12-17 06:49 UTC. The owner authorized one ordinary, fully
qualified interim release on 2026-12-16 (#1444); that authorization kept every release safeguard in force and does not
cover v1.30 or R-15. The detailed gate records are on #1444.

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

| State       | Evidence                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `PREPARED`  | #1447 merged as `026b742e`, the release candidate                                                                               |
| `CANDIDATE` | `026b742e`: CI/CD 49984364537, CodeQL 49984364556, build check 49984364614, Pages and Vercel serving 1.29.10, retention dry run |
| `QUALIFIED` | OSV 49984500256, gate proofs 49984597653 and 49984620187, packaging 49984496028, rehearsal, packaged scenario and upgrade below |
| `TAGGED`    | Fresh OSV 49991398545 right before the tag; signed annotated tag on the qualified SHA                                           |
| `PUBLISHED` | CI/CD 49991824518, Docker 49991824435 and Tauri 49991824326 succeeded on the first attempt                                      |
| `VERIFIED`  | 25 assets, updater manifest and signatures, macOS architectures, GHCR image, upgrade from the published 1.29.9 packages         |

## Packaged-application evidence

- **AI context index and model consent** (installed candidate .deb driven through WebDriver, every DNS query captured,
  49990869676): with a fresh profile the model status reads "Not downloaded", rebuilding the index without the model
  indexes the demo chapter, and no model host is looked up and no model file is cached until the explicit download
  click. That click, the positive control, looks up `huggingface.co`, downloads the model and a rebuild with it
  succeeds. Linux only; retrieval ranking itself is covered by unit and integration tests, not by this run.
- **Release rehearsal** (49988726444): the release job's collection step and the asset guard accept the candidate
  bundles; a wrong version, a missing installer, an extra installer, a missing SBOM and a partial signature set are each
  refused. A dispatch build is unsigned by design, so signatures and `latest.json` are checked after publication below.
- **Upgrade from the published 1.29.9 packages** (49987841509 with candidate packages, 49997277043 with published
  ones): DEB, RPM, NSIS, MSI and both macOS architectures. The MSI path checks identity and a data marker without
  launching the app. Data is what a first start creates plus marker files, not a user-authored project.
- **Owner check:** the owner installed the published AppImage and .deb locally and clicked through the app without
  finding a problem. This is a manual spot check, not a test record.

## Published artifacts

- **Release:** 25 assets, each SHA-256 equal to its API digest; the asset guard passes on the downloaded files.
  `latest.json` names 1.29.10 with seven platform entries; the seven minisign signatures verify against the shipped key
  and are bound to 1.29.10.
- **macOS updater payloads:** `com.worldscript.studio` 1.29.10, thin arm64 and thin x86_64.
- **GHCR:** `1.29.10`, `1.29` and `latest` are
  `sha256:b02bbd3f2a679b65df63145e24d6df09f3ddb5b67e54ddbfbfc62bf995628a00`; the container smoke test passed against
  it (49997881778). `1.29.9` is unchanged.
- **Advisory finding, noticed after publication:** since the candidate run, the advisory `pnpm audit` step reports GHSA-mrhx-c7xc-m3w5 in zod 3, reached
  only through the build-time `@codecov/vite-plugin`; the app ships zod 4.6.7 and the enforced OSV gates passed. Tracked
  in #1448.
