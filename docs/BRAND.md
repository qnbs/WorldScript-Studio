# WorldScript Studio — Brand Guide (Cosmic Indigo)

**Effective:** 2027-01-02 (maintainer decision on [#1039](https://github.com/qnbs/WorldScript-Studio/issues/1039)).

**Scope boundary:** Cosmic Indigo governs WorldScript Studio's brand mark, app icons (Web, PWA, Tauri desktop), social previews, documentation headers, and release graphics. The application workspace continues to use the **Atlas** design system ([`docs/DESIGN.md`](DESIGN.md)): the manuscript view, semantic theme tokens, character colors, contrast modes, and user themes remain untouched. Do not recolor the application UI with the brand palette.

---

## Core Mark

A vertical golden fountain pen nib centered on deep indigo, pointing upward with a clearly cut slit and circular breather hole, finished with a narrow gold collar and a deep violet-indigo stem.

- **Standard / large mark (`> 32 px` target in Slice B/C):** Nib with two tilted orbital rings, concentric guides, and subtle star points.
- **Small / optical mark (`<= 32 px` target in Slice B/C; legacy W generator currently uses `<= 24 px` until Slice B lands):** Simplified single bold orbit, stronger stroke weights, and enlarged nib slit/hole for legibility in browser tabs, taskbars, and native file lists.
- **Monochrome mark:** Alpha-channel silhouette (transparent background, slit, and breather hole) so launchers and operating systems can tint the icon cleanly without collapsing into a solid tile.
- **Maskable / full-bleed mark:** Square opaque background with no baked-in rounded corners; all essential geometry stays inside the centered W3C safe circle (radius `<= 40%` of edge length, i.e. `<= 204.8 px` on a `512 px` canvas) so circular, squircle, and rounded-square OS masks never clip the mark.

## Brand Palette (Graphics Only)

| Role                                 | Hex values                        | Notes                                                                  |
| ------------------------------------ | --------------------------------- | ---------------------------------------------------------------------- |
| Indigo field (center → edge)         | `#323284` · `#171B42` · `#0E1128` | Radial gradient defined in SVG source                                  |
| Golden nib (highlight / mid / shade) | `#FFF3CD` · `#F6D79A` · `#C39353` | Linear gradient on the nib                                             |
| Gold accent                          | `#EDCE90`                         | Orbits, hairline divider, decorative accents only on light backgrounds |
| Violet-indigo stem                   | `#292269` · `#594EE7` · `#2A267B` | Linear gradient on the pen body                                        |
| Light canvas & primary ink           | `#F8F7FC` · `#141532`             | Use `#141532` for text on light surfaces; never use gold for body copy |
| Secondary text (dark / light)        | `#D0D5F6` · `#474D67`             | Verify WCAG AA contrast against the rendered background                |

## Repository Paths & Rollout Status (#1039)

Cosmic Indigo is rolled out across sequential PR slices so each change stays independently verifiable:

- **Checked in now (Slice A — PR #1638):**
  - `docs/BRAND.md` (this style reference)
  - Raw source artwork under `docs/assets/brand/raw/` (build/design inputs only, never shipped in app bundles):
    - `docs/assets/brand/raw/brand-lockup-dark.png` (`1536 × 864`) — canonical dark wordmark lockup for social previews
    - `docs/assets/brand/raw/hero-dark.png` (`1536 × 864`) — dark editorial hero illustration source
    - `docs/assets/brand/raw/hero-light.png` (`1536 × 864`) — light editorial hero illustration source
    - `docs/assets/brand/raw/poster-overview.png` (`1152 × 1536`) — 3:4 overview poster template source
  - Until Slice B lands, `scripts/pwa-assets/logo.mjs` and `scripts/pwa-assets/render-icons.mjs` still contain the previous W-monogram generator (with its `<= 24 px` optical cutoff and SVG-only `linkPreview`) and do not yet read `docs/assets/brand/raw/brand-lockup-dark.png` or emit `public/brand/*.svg` / `docs/assets/brand/github-social-preview.png`.
- **Planned in Slice B (Generator, Web, PWA & Social):**
  - Update `scripts/pwa-assets/logo.mjs` (Cosmic Indigo vector geometry, `<= 32 px` optical cutoff, `brand-lockup-dark.png` social cards) and `scripts/pwa-assets/render-icons.mjs` (`node scripts/pwa-assets/render-icons.mjs [path-to-chromium]`).
  - Generate `public/brand/logo-mark.svg` (full-bleed vector master), `public/brand/icon-monochrome.svg` (monochrome vector master), `public/favicon.svg` (adaptive vector switching at `<= 32 px`), `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png` (opaque RGB), `public/icon-monochrome-512.png` (RGBA alpha mask), `public/apple-touch-icon.png` (`180 × 180` opaque RGB), `public/og-image.png` (`1200 × 630`), and `docs/assets/brand/github-social-preview.png` (`1280 × 640`, `< 1 MB`, uploaded manually under _Settings → General → Social preview_).
- **Planned in Slice C (Tauri Desktop):**
  - Regenerate `src-tauri/icons/*.png` (15 PNG sizes including Windows Square tiles & StoreLogo), `src-tauri/icons/icon.ico` (16, 24, 32, 48, 64, 256 px PNG entries), and `src-tauri/icons/icon.icns` (12 blocks including 8 embedded PNG sizes and legacy 16/32-px masks) from the same updated generator.

## Format & Usage Rules

- **App icons:** Preserve exact proportions, no text inside the icon, opaque square background for maskable/Apple targets, and verify `<= 32 px` legibility separately.
- **Wordmark:** Always expose `WorldScript Studio` as accessible text alongside visual headers. Motto: _Own your story · Write without limits_.
- **README & documentation headers:** Crop only the left illustration half of `hero-dark.png` / `hero-light.png` and typeset timeless wordmark copy on the right (pairing light/dark variants via `<picture>` and `prefers-color-scheme`). Never ship baked-in pills containing mutable license, locale-count, or roadmap claims.
- **Social previews:** Maintain GitHub (`1280 × 640`) and Open Graph (`1200 × 630`) separately from `brand-lockup-dark.png` with the full wordmark and motto intact. Do not add third-party platform logos.
- **Release banners (`16:9`):** Place the nib-and-orbit mark on the left and the title, actual released version, and one verified user-facing highlight on the right. Any UI screenshot must come from that exact version using synthetic demo data.
- **Feature cards (`1:1` or `4:5`):** Lead with real application UI, place a small wordmark outside the UI chrome, highlight one verified capability per card, and provide descriptive alt text.
- **Overview poster (`3:4`):** `poster-overview.png` is an unmodified raw reference template. Before publishing any derivative, re-typeset and fact-check every tile against the current shipped product (license status per `#1597`, screenplay scope per `#1446`, locale count, offline/AI boundaries, and available desktop builds).

## Provenance & Packaging Boundaries

- The four PNG files under `docs/assets/brand/raw/` are maintainer-supplied brand source artworks stored losslessly for deterministic local and CI asset generation.
- Raw artwork under `docs/assets/brand/raw/` stays strictly outside `public/`, Vite production bundles (`dist/`), Service Worker precache (`vite.config.ts`), and PWA install screenshots (`public/screenshots/`).
- Because `hero-dark.png`, `hero-light.png`, and `poster-overview.png` contain rasterized placeholder pills (and `hero-dark.png` includes a small GitHub mark in the lower-right corner), public-facing derivatives must crop to the clean left illustration or re-typeset verified, timeless copy rather than publishing the raw plates verbatim.
