# Qt or Tauri: what the probe says

**For the maintainer's decision.** Point A of #1520. Measured on 2026-12-24, nothing is decided or built beyond the
[probe](../../probes/qt/README.md).

**Recommendation: stay with Tauri and make the editor itself faster.** Qt is clearly faster at typing and needs much less
memory. But the freeze that started the question came from our own code and is fixed, today's app keeps up with
fast typing in chapters of usual length, and a faster editor helps the web app too. A move to Qt would mean writing the whole interface a
second time and keeping both.

## Measured

One chapter, both programs one after the other on the same hosted machine
([run](https://github.com/qnbs/WorldScript-Studio/actions/runs/51675961731) for Linux,
[run](https://github.com/qnbs/WorldScript-Studio/actions/runs/51674199752) for Windows). Middle of three runs.

|                                              | Qt, Linux | Tauri, Linux |  Qt, Windows | Tauri, Windows |
| -------------------------------------------- | --------: | -----------: | -----------: | -------------: |
| Key to picture, 15,000 words                 |    6.5 ms |        73 ms |       5.4 ms |          21 ms |
| Key to picture, 100,000 words                |    6.8 ms |       119 ms |       5.9 ms |          68 ms |
| Slowest key, 100,000 words                   |      8 ms |       429 ms |        27 ms |         109 ms |
| Start, 15,000 words                          |     59 ms |       361 ms |       859 ms |       1,678 ms |
| Memory after typing, 15,000 words            |     44 MB |       657 MB |        54 MB |         296 MB |
| Memory after typing, 100,000 words           |     56 MB |       723 MB |        58 MB |         497 MB |
| Picture back after another window covered it |      3 ms |         5 ms | not measured |   not measured |

**The comparison favours Qt.** The Qt program is one text field. The Tauri app is version 1.29.12 with everything in it:
saving, spelling marks, word count, chapter list. A complete Qt app would be slower and larger than these numbers.

Not covered: a real keyboard and input method, a graphics card on Linux, Wayland, screen readers in Qt, and macOS for Tauri,
where the measuring tool does not work. Qt alone took 25 ms per key on macOS.

## What speaks for Qt

- Typing does not get slower with the length of the chapter.
- About a tenth of the memory, one process instead of three to seven.
- No dependence on the WebKit version that a Linux distribution ships.

## What speaks for Tauri

- **The cause of #332 is gone.** The memory leak behind "Killed" was a loop in our code, fixed since 1.29.7. Memory now stays
  at about 540 MB. Whether that was the only cause on the reporter's computer is still open.
- **One interface.** Web app, phone and desktop share it, with its 20 languages and accessibility checks.
- The time per key grows with the length of the chapter. Which part of it is our code and which part the web view was not
  measured. An editor that only holds the visible part of the chapter would avoid both (#1445).

## Rough effort for the move

The interface has about 39,000 lines in `components` and 10,000 in `hooks`. Written again line for line, that alone is about
as much new code as everything merged in the last 30 days (125 PRs, 53,000 added lines). On top come the parts of
`services` (50,000 lines) that the Rust core does not have yet, installers and updates for three systems, and accessibility.
The web app stays, so every later change to the interface has to be made twice.

## The three ways

1. **Stay with Tauri (recommended).** Delete the probe, keep this page. Next: make typing in long chapters independent of
   their length. Proposed limit: if 30 ms per key at
   100,000 words cannot be reached in the web view, the question comes back.
2. **Go on with Qt.** Next would be the gates in [QT-EARLY-KILLER-GATES](QT-EARLY-KILLER-GATES.md), first screen readers and
   input methods, because they can still rule Qt out.
3. **Try more first.** The Linux folder from the probe runs on your own computer; how to get it is in the
   [probe's README](../../probes/qt/README.md).
