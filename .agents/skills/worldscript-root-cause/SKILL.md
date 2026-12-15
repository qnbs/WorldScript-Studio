---

name: worldscript-root-cause
description: Diagnose a WorldScript Studio defect, failing test, CI failure or surprising tool result down to a proven cause, then pin it with a regression test that fails without the fix. Use for bug reports, red CI, flaky or environment-dependent tests, behaviour that differs between local, hosted, PWA or Tauri, and before claiming a fix or a false positive. Not for feature design or pure refactors.
license: MIT
---

# Root cause, then regression proof

A fix is only done when a test fails without it and passes with it, on the exact code path that ships.

## 1. Pin the symptom

- Quote the failing assertion, log line or device report verbatim. Record the commit, the environment (local, hosted CI job, Vercel, installed PWA, Tauri) and the inputs.
- Re-read live state before reasoning about it: the PR head SHA, the check conclusion, `git ls-remote`. Stale evidence has caused wrong merges and wrong "already fixed" replies.
- For reviewer or bot findings, re-anchor them on the current code first. Line anchors drift between pushes.

## 2. Rule out the instrument before the code

These have produced false conclusions in this repository:

| Symptom                                                | Real cause                                                                | Check                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| grep or read shows code that "should" be there         | The Bash tool's working directory drifted to another checkout or worktree | `pwd`, or prefix the command with `cd /abs/path &&`  |
| A search pattern behaves unlike CI                     | The harness `grep` is ripgrep, not GNU grep                               | Use `command grep`, or run the real CI step          |
| A chain reported success but the step failed           | Piping into `tail` or `head` masks the exit status                        | `set -o pipefail`, or no pipe on gate steps          |
| A component test always takes the desktop branch       | `tests/setup.ts` mocks `matchMedia` with `matches: false`                 | Mock the hook (`useMediaQuery`) explicitly           |
| Headless scroll gesture does nothing                   | `Input.synthesizeScrollGesture` does not scroll in headless Chromium      | Use CDP `Input.dispatchTouchEvent`                   |
| A stored project looks corrupt or unreadable           | `project.json` of 10,240 characters or more is LZ-compressed              | Decode before diffing                                |
| A nested `claude` command is "not on for this account" | An inherited `ANTHROPIC_API_KEY` overrides the subscription login         | `env -u ANTHROPIC_API_KEY claude auth status --text` |
| A Windows or macOS behaviour is guessed                | Local Linux cannot show it                                                | After one wrong guess, push a hosted probe test      |

## 3. Reproduce smallest-first

1. A unit test against the exact exported function or component the app uses. Not a proxy copy.
2. A local Playwright probe script for browser-only behaviour, run once and kept out of the repo. Import `@playwright/test` by absolute path from the scratchpad.
3. A hosted CI probe when the platform is the variable.

Keep local runs to the affected files. Coverage, the full E2E suite and mutation testing run in hosted CI.

## 4. Prove the cause

- State the cause as a falsifiable sentence, then make the observation that would refute it.
- For a "universal" claim ("every path does X"), enumerate the return sites or callers in a table. Do not sample.
- Separate the evidence states: `SOURCE_CONFIRMED`, `REPRODUCED_DEFECT`, `FIXTURE_VERIFIED`, `HOSTED_RUNTIME_VERIFIED`, `REAL_DEVICE_VERIFIED` or `REAL_DEVICE_PENDING`. Never report a higher state than the evidence reached.

## 5. Fix the cause, pin it, check the blast radius

- Fix the root cause in the shared code path, not at the call site that happened to surface it.
- Regression test: run it against the unfixed code and confirm it fails, then confirm it passes with the fix. For a guard, mutate the guard and watch the test fail.
- Search siblings for the same defect class: other call sites, other locales, other platforms. Fix them in the same change when they share the cause. Otherwise open one tracked issue.
- Where the defect class can recur, add a deterministic check, script or lint rule in preference to prose.

## Stop and escalate

- The fix needs a weakened test, a suppression, a skipped gate, or a changed CI threshold.
- The evidence points at data loss or a security boundary: stop the merge path and report first.
