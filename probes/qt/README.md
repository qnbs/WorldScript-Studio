# Qt probe

**Throwaway code.** It answers one question for the maintainer: is a move of the desktop app to Qt still worth it?
It is not a product, is not packaged with the app and is built only in CI
([`qt-probe.yml`](../../.github/workflows/qt-probe.yml)). Rules:
[ADR-0022](../../docs/adr/0022-qt-pre-g2-qualification-harness.md) and
[the early gates](../../docs/native/QT-EARLY-KILLER-GATES.md). Order of work: #1520, point A.

Step 1 of 3: a window opens, asks the Rust core in `crates/worldscript-project` to read a project file, shows the answer
and closes cleanly.

- `core/`: the one call into the Rust core, as a C function that writes into memory owned by the caller.
- `main.cpp`, `Main.qml`: the window. No project rules live here.
- `check.sh`: opens and closes the window through the window manager three times, and once with a damaged file.

Step 2 of 3: a real text field with a chapter of 15,000 words, on Linux, Windows and macOS.

- `editor/main.cpp`, `editor/Editor.qml`: the field types into itself at the start, in the middle and at the end, waits
  for the finished picture after every key, composes umlauts as an input method does, and compares the text afterwards.
- `editor/measure.py`: starts it three times and prints one table into the run summary.

Not covered: a real keyboard and input method (the keys are created inside the program), a graphics card on Linux, and
screen readers.

The bridge is provisional; gate G2 decides about the final one. Delete this folder when the maintainer has decided.
