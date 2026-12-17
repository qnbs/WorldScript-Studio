# Global AI Copilot (v2)

Flag: `enableGlobalCopilot`. Redux slice: `features/copilot/copilotSlice.ts` (ephemeral, NOT persisted, NOT undo-wrapped). Hook: `hooks/useGlobalCopilot.ts`. Mount: `App.tsx` (lazy, `ErrorBoundary` + `Suspense`).

**Services (`services/copilot/`):**

- `copilotContextService.ts` — pure system-prompt builder from current view + project metadata
- `insightGenerator.ts` — debounced heuristic analysis; result LRU-cached per section
- `heuristicEngine.ts` — 8 built-in manuscript rules (tension-drop, underdeveloped-character, open-loop, slow-pacing, high-repetition, plot-hole, missing-world-context, overlength-scene); zero network calls
- `actionApplier.ts` — pure `applyTextEdit(sectionContent, original, proposed)`: applies one replacement through ProForge's offset-safe `applyReviewEditsToSection` and returns the new content with applied/skipped counts; an empty `original` replaces the whole section. The caller (`hooks/useGlobalCopilot.ts`) applies a code block only when the section is empty or the block is at least 70 % of its length, then dispatches `updateManuscriptSection`, so redux-undo can reverse it

**UI (`components/copilot/`):** `CopilotPanel` (dialog/sidebar toggle, persisted to `localStorage`), `CopilotMessageList` (DOMPurify + micro-markdown renderer — no new runtime dep), `InlineAnnotationLayer` (badge inside `ManuscriptEditor`), `CopilotComposer`. ProForge: each `ReviewItemCard` has an ✦ Ask Copilot chip (pre-fills composer with review-item context).

Docs: `docs/COPILOT.md` (feature guide), `docs/HEURISTIC-RULES.md` (8 rules catalogue).
