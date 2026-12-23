---

name: verify
description: Verify a WorldScript Studio change by using the app in a real browser, in German and English, light and dark, on phone and desktop, with a clean console. Use before calling a user-visible change done, and when asked to verify or try out a change. Runs in GitHub Actions, not on the low-memory development machine. Not for docs, CI or type-only changes.
license: MIT
---

# Verify a change in the browser

Passing unit tests do not show that a writer can use the change. Walk the flow and look at it.

## 1. Write the walk

Copy `tests/e2e/verify/main-views.spec.ts` to `tests/e2e/verify/change.spec.ts` and replace its steps with the flow the change touches, including the failure the change is about.

- `walk.t('some.key')` gives the visible text in the language of the run. Never hard-code English labels.
- `walk.open(page, 'sidebar.manuscript')` navigates on phone and desktop.
- `walk.look(page, '2-name')` takes a screenshot and checks language, theme and sideways overflow.
- Any console error or uncaught error fails the run. Fix its cause. Only an error the flow provokes on purpose may be named with `walk.expectError(/…/)`. One browser remark about the CSP meta tag is already excluded in `verify.ts`; it is not an app error.

## 2. Run it on GitHub

Commit the walk on a branch `verify/<topic>` that starts at the change's head, and push that branch. Do not push it to the pull request.

`.github/workflows/verify.yml` runs all walks in eight presentations. Do not start the app, Playwright or a build locally: the development machine has too little memory.

## 3. Look at the pictures

Download the `verify-report` artifact (`gh run download <run> -n verify-report`) and open the screenshots under `test-results/verify/`, one folder per presentation. Look at all eight. Check for:

- cut-off or overlapping text, mostly German on the phone
- unreadable contrast in dark mode, untranslated text
- messages that cover the text or name a step the screen does not offer
- the state the user should see, and what they can do next

A green run without looked-at pictures is not a verification.

## 4. Report

In the pull request: the flow in one sentence, the run link, what you saw, and what this does not cover (Firefox, Safari, the desktop app, real devices). Before the change, the same walk should fail; link that run for a bug fix.

If the flow should stay protected, move it into `tests/e2e/` as a regular test. Then delete the `verify/` branch.
