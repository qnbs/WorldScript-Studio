# ADR 0023: On-Demand WebGL2 Renderer for Scene Rehearsal

- **Status:** Accepted
- **Date:** 2026-12-29
- **Tracking:** GH #1561, GH #1559

## Context

Scene Rehearsal lets a novelist open an existing scene from Manuscript Chapter Details, arrange cast members and simple room obstacles (table, chair, door, pillar) on a 10 m × 8 m neutral stage with facing arrows and a 1 m grid, switch between an accessible 2D overhead plan and a 3D perspective view with camera presets and orbit, and return to the exact editor cursor and scroll position without modifying canonical project data.

The renderer must satisfy all of the following constraints:

1. **Zero writing-path cost:** 0 bytes transferred on initial app load or Manuscript editing, and excluded from `modulePreload` and the default PWA precache manifest (`vite.config.ts`).
2. **Strict CSP & offline parity:** No `unsafe-eval`, no CDN/external shader or runtime downloads, works in PWA, web, and Tauri webviews under the existing CSP (`docs/adr/0004-csp-connect-src-byok-tradeoff.md`).
3. **Deterministic lifecycle & bounded resources:** Single active WebGL2 context, bounded resolution (DPR ≤ 2, canvas ≤ 1280×720), bounded item count (≤ 24), render-on-demand only (no permanent `requestAnimationFrame` loop), paused when `document.hidden`, deterministic buffer/VAO/program disposal + `WEBGL_lose_context` on close or view switch.
4. **Full accessibility & non-WebGL fallback:** Every staging action and camera preset remains operable via DOM controls and the shared 2D overhead plan whenever WebGL2 is unavailable, the context is lost, or the optional 3D chunk cannot load offline.

## Empirical Comparison (Same Representative Scene)

Both candidates were bundled with Vite (`target: es2022`, `minify: esbuild`, ES module output) for the exact same representative scene: 10 m × 8 m floor, 1 m grid, 2 shaded cast actors with facing indicators, 1 shaded table prop, 4 camera presets, orbit, and deterministic disposal.

| Metric                       |                                              Three.js `0.188.0` WebGL2 |        Custom Zero-Dep WebGL2 (`features/sceneRehearsal/webgl2StageRenderer.ts`) | Delta                                |
| ---------------------------- | ---------------------------------------------------------------------: | -------------------------------------------------------------------------------: | ------------------------------------ |
| Minified raw size            |                                                 641,188 B (626.16 KiB) |                                                               8,592 B (8.39 KiB) | **74.6× smaller (−98.7%)**           |
| Gzip (level 9)               |                                                 142,369 B (139.03 KiB) |                                                               3,172 B (3.10 KiB) | **44.9× smaller (−97.8%)**           |
| Brotli                       |                                                 115,036 B (112.34 KiB) |                                                               2,773 B (2.71 KiB) | **41.5× smaller (−97.6%)**           |
| New npm dependencies         |                                             `three` (+ `@types/three`) |                                                                            **0** | No new dependency or license surface |
| CSP changes required         |                                                                   None |                                                                             None | Parity                               |
| Disposal & context lifecycle | Manual geometry/material + `renderer.dispose()` + `forceContextLoss()` | Direct `deleteBuffer`/`deleteVertexArray`/`deleteProgram` + `WEBGL_lose_context` | Direct auditability                  |
| Theme integration            |                                             Hex colors mapped manually |                          Live `getComputedStyle(canvas)` reading `--sc-*` tokens | Automatic light/dark theme parity    |

## Decision

Adopt the **custom zero-dependency WebGL2 renderer** (`features/sceneRehearsal/webgl2StageRenderer.ts`) isolated into the on-demand `scene-rehearsal-3d` Vite chunk and mounted through `components/manuscript/Stage3dViewport.tsx` only when a writer explicitly selects **3D view** inside Scene Rehearsal.

Renderer instances and WebGL handles stay strictly inside component refs and never enter domain state (`features/sceneRehearsal/stageModel.ts`), Redux, Yjs, IndexedDB, or `localStorage`.

## Rejected Alternatives

- **On-demand Three.js WebGL2 (`three@0.188.0`):** Even tree-shaken to minimal primitives (`WebGLRenderer`, `Scene`, `PerspectiveCamera`, `BoxGeometry`, `MeshLambertMaterial`, `GridHelper`, `DirectionalLight`, `AmbientLight`), it adds 626 KiB raw / 139 KiB gzip / 112 KiB brotli plus an ongoing upstream dependency for simple shaded room blocking. If future milestones (#1562–#1567) ever require glTF/GLB skeletal meshes, PBR materials, or complex lighting, this decision can be superseded by a new ADR without changing the `stageModel.ts` domain contract.
- **`<model-viewer>`:** Purpose-built for inspecting a single pre-baked GLB asset; unsuitable for an interactive multi-actor/multi-obstacle room blocking stage driven by live domain state.
- **Software/Canvas 2D fake-3D projection:** Avoids WebGL2 context loss, but loses hardware depth buffering for intersecting obstacles and still requires maintaining custom projection math; WebGL2 with automatic fallback to the accessible DOM 2D overhead plan gives true depth perspective where supported and complete feature parity everywhere else.

## Consequences

- **Positive:** Negligible transfer cost (~3.1 KiB gzip only when 3D view is clicked), zero bytes on the writing path and default PWA precache, zero added third-party packages or licenses, automatic `--sc-*` light/dark theme fidelity, and deterministic GPU cleanup.
- **Negative:** Shaded primitives are intentionally limited to neutral geometric boxes and grid lines; textured meshes or glTF asset loading are out of scope for this renderer and would require a future ADR.
- **Mitigation:** `Stage3dViewport.tsx` keeps the renderer behind a small `Webgl2StageRenderer` interface (`render`, `resize`, `dispose`) consuming pure `stageModel.ts` data, so the backend can be swapped cleanly if requirements outgrow neutral blocking geometry.
