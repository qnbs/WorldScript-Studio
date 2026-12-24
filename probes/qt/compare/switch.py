#!/usr/bin/env python3
"""How long an app needs to show its picture again after another window covered it. Linux with X11.

usage: switch.py <part of the window title>   The app is running already. Prints the times in milliseconds as JSON.
The time is taken from outside, from the screen itself, so it means the same for every app.
"""
import json
import subprocess
import sys
import time

from Xlib import X, display

ROUNDS = 10
PATIENCE_S = 20
SIZE = 260


def find_window(title: str) -> str:
    found = subprocess.run(["xdotool", "search", "--onlyvisible", "--name", title], capture_output=True, text=True)
    ids = found.stdout.split()
    if not ids:
        sys.exit(f"no window named {title}")
    return ids[-1]


def middle_of(window: str) -> tuple[int, int]:
    lines = subprocess.check_output(["xdotool", "getwindowgeometry", "--shell", window], text=True).splitlines()
    box = dict(line.split("=") for line in lines)
    return int(box["X"]) + int(box["WIDTH"]) // 2 - SIZE // 2, int(box["Y"]) + int(box["HEIGHT"]) // 2 - SIZE // 2


def share_equal(a: bytes, b: bytes) -> float:
    # Every 16th byte is enough, and a blinking cursor must not count as a different picture.
    pairs = list(zip(a[::16], b[::16]))
    return sum(x == y for x, y in pairs) / len(pairs)


def wait_for(picture: bytes, look) -> float:
    started = time.monotonic()
    while share_equal(look(), picture) < 0.98:
        if time.monotonic() - started > PATIENCE_S:
            sys.exit("the app never came back")
    return (time.monotonic() - started) * 1000


def main() -> None:
    x, y = middle_of(find_window(sys.argv[1]))
    screen = display.Display()
    root = screen.screen().root
    look = lambda: root.get_image(x, y, SIZE, SIZE, X.ZPixmap, 0xFFFFFFFF).data
    shape = root.get_geometry()
    cover = root.create_window(0, 0, shape.width, shape.height, 0, X.CopyFromParent, background_pixel=0xFF00FF, override_redirect=True)
    before = look()
    if len(set(before)) < 8:
        sys.exit("the app shows an empty area")
    times = []
    for _ in range(ROUNDS):
        cover.map()
        screen.sync()
        time.sleep(1.5)
        if share_equal(look(), before) > 0.5:
            sys.exit("the app was not covered")
        cover.unmap()
        screen.sync()
        times.append(wait_for(before, look))
        time.sleep(0.5)
    print(json.dumps({"median": sorted(times)[ROUNDS // 2], "worst": max(times)}))


main()
