#!/usr/bin/env python3
"""Runs the editor probe three times and writes one table. usage: measure.py <binary> <output folder> [<words>]"""
import json
import os
import pathlib
import platform
import statistics
import subprocess
import sys
import threading
import time

WORDS = int(sys.argv[3]) if len(sys.argv) > 3 else 15_000
SENTENCE = (
    "Um drei Uhr hätte das Watt wieder unter Wasser stehen müssen, doch der Schlick lag grau und glänzend da, "
    "und kein einziger Priel füllte sich."
).split()


def chapter() -> str:
    words = [SENTENCE[i % len(SENTENCE)] for i in range(WORDS)]
    # A paragraph of 60 words, as in a novel. The blank before each line break keeps the word count simple.
    return " \n\n".join(" ".join(words[i : i + 60]) for i in range(0, WORDS, 60))


def run(binary: str, text: pathlib.Path, picture: pathlib.Path) -> dict:
    started = time.monotonic()
    process = subprocess.Popen([binary, str(text), str(picture)], stdout=subprocess.PIPE, text=True, encoding="utf-8")
    # Ends a probe that hangs, also one that never shows its first picture.
    deadline = threading.Timer(180, process.kill)
    deadline.start()
    first = process.stdout.readline().strip()
    start_ms = (time.monotonic() - started) * 1000
    output, _ = process.communicate()
    deadline.cancel()
    if first != "first-frame" or process.returncode != 0:
        sys.exit(f"The probe ended with code {process.returncode}: {first} {output}")
    return {**json.loads(output.strip().splitlines()[-1]), "startMs": start_ms}


def middle(runs: list[dict], *path: str) -> float:
    values = []
    for value in runs:
        for key in path:
            value = value[key]
        values.append(value)
    return statistics.median(values)


def table(runs: list[dict], is_exact: bool) -> str:
    first = runs[0]
    lines = [
        f"### Qt text field with {first['words']:,} words: {platform.system()} {platform.machine()}, Qt {first['qt']}",
        "",
        "| Measured (middle of three runs) | Result |",
        "| --- | --- |",
        f"| Start until the chapter is visible | {middle(runs, 'startMs'):.0f} ms |",
    ]
    for place in ("start", "middle", "end"):
        median, p95, worst = (middle(runs, "typingMs", place, key) for key in ("median", "p95", "max"))
        lines.append(
            f"| Key to finished picture, {place} of the chapter | {median:.1f} ms, 95 of 100 under {p95:.1f} ms, worst {worst:.1f} ms |"
        )
    empty, loaded, typed = (middle(runs, "memoryMb", key) for key in ("empty", "loaded", "typed"))
    lines += [
        f"| Memory: empty, with the chapter, after typing | {empty:.0f}, {loaded:.0f}, {typed:.0f} MB |",
        f"| Text exact, with umlauts typed and composed | {'yes' if is_exact else 'NO'} |",
        f"| Drawing | {first['platform']}, graphics interface {first['graphics']} (1 is software) |",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    binary, folder = sys.argv[1], pathlib.Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    text = folder / "chapter.txt"
    text.write_text(chapter(), encoding="utf-8", newline="\n")
    runs = [run(binary, text, folder / f"editor-{i + 1}.png") for i in range(3)]
    (folder / "result.json").write_text(json.dumps(runs, indent=2), encoding="utf-8")

    is_exact = all(r["textIsExact"] for r in runs)
    result = table(runs, is_exact)
    print(result)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as target:
            target.write(result)
    if not is_exact:
        sys.exit("The text in the field is not what was typed.")


main()
