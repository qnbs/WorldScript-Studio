---

name: worldscript-accessible-ui
description: Build or review WorldScript Studio UI for phone, tablet, desktop, PWA and Tauri against WCAG 2.2 AA and the WAI-ARIA Authoring Practices, including dropdowns, comboboxes, the language selector, model, provider and voice pickers, sheets, dialogs and popovers. Use when changing components/ui, settings surfaces, focus or keyboard behaviour, touch ergonomics, placement or overlay layering, or when qualifying such a change. Not for backend, persistence or copy-only edits.
license: MIT
---

# Accessible, responsive WorldScript UI

The baseline is `docs/ACCESSIBILITY.md` and `components/CLAUDE.md`. The app-wide selection contract and its slices are tracked in GH #1397. This skill adds the interaction rules and the qualification recipe that keep regressing.

## Interaction rules

**Focus**

- A touch or pen open must never move focus into a text field: the phone keyboard covers the list (#1393).
- Decide on the click: `event.detail === 0` means keyboard; `pointerType` comes from `onPointerDown`. `shouldFocusSearchOnOpen` in `components/ui/Select.tsx` is the reference.
- Focus returns to the trigger on select, Escape and backdrop close. Before an element unmounts, move focus out of it.

**Presentation**

- Use the layout width, never the user agent, `pointer: coarse` alone or platform sniffing.
- `SHEET_MEDIA_QUERY` (`max-width: 767px`) switches long or searchable lists to `components/ui/BottomSheet.tsx`, portalled to `<body>`.
- On wider screens, a popover measures its room with `computePopoverPlacement` (`components/ui/selectPlacement.ts`). It counts the visual viewport and elements marked `data-viewport-obstruction="bottom"`, such as the mobile tab bar.

**Layering:** only the `--sc-z-*` tokens. Never a literal `z-[10000]`.

**Semantics (APG)**

- The listbox holds only options and groups. The search input and the status line sit outside it, and the input has an `aria-label`.
- Group headings are `role="presentation"`, and options reference them with `aria-describedby`.
- Biome's a11y rules reject `<ul role="listbox">` and `role="group"` on a `div`. Restructure the markup; never suppress the rule.

**Targets and text**

- Rows are at least 44 px in sheets (`min-h-11`) and never under 24 px.
- Inputs in a sheet use 16 px text, or iOS zooms the page.

**RTL and motion:** use logical properties. Motion respects `prefers-reduced-motion`.

**Large lists:** virtualize with `@tanstack/react-virtual`, following NavigatorPanel. Measure before adding it.

## Qualification recipe

Automated accessibility checks are necessary but not sufficient.

1. **Unit tests** (jsdom):
   - `tests/setup.ts` mocks `matchMedia` with `matches: false`, so tests default to the desktop branch. Mock `useMediaQuery` to reach the phone branch.
   - Layout comes from a mocked `getBoundingClientRect`.
   - Run a mutation check on the key guard: revert it and watch a test fail.
2. **Storybook:** add a story per state. Set the phone viewport per story with `globals: { viewport: { value: 'mobile2', isRotated: false } }`. The a11y addon must stay clean.
3. **Hosted Playwright:**
   - Mobile Chrome and chromium projects. Run `axe` through `@axe-core/playwright` on the open surface: no serious or critical findings.
   - Scope locators to the component. Settings has its own search box.
   - Touch scrolling in headless Chromium: `Input.synthesizeScrollGesture` does not scroll. Use CDP `Input.dispatchTouchEvent` (touchStart, about 10 touchMove, touchEnd).
   - Check the `e2e-junit-1` and `e2e-junit-2` artifacts to confirm which tests ran and which were skipped.
4. **Manual checks:** one keyboard-only pass on desktop, and a TalkBack or NVDA spot check when roles or names change.
5. **Real device:** maintainer check in the installed PWA. Report it as `REAL_DEVICE_PENDING` until done; never imply it.

## Stop and escalate

- A design-token or brand change (GH #1039 owns brand identity).
- Any change that disables input modes, toggles `readonly`, blurs on scroll, or calls `preventDefault` on touch to dodge the keyboard. These are forbidden workarounds.
