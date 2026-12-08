#!/usr/bin/env bash
# Evidence only (#1323, #332), never merged: one run of the #1323 manuscript workflow as a native Wayland client of headless sway.
# sway runs with pixman and XWayland disabled; input comes from wayvnc's virtual pointer and keyboard, driven by vncdotool.
# Usage: scenario.sh LABEL APPRUN SCALE REP   (SCALE 1 | 2 | 1.5). Output: $OUT/run-LABEL-scale-SCALE-rREP.
set -uo pipefail
LABEL="$1"; APP="$2"; SCALE="$3"; REP="$4"; HERE="$(cd "$(dirname "$0")" && pwd)"
N="$OUT/run-$LABEL-scale-$SCALE-r$REP"
# Every scale keeps a 1600x1000 logical output, the layout the X11 probe's clicks were recorded on (1280x800 window at 160,100).
case "$SCALE" in 1) MODE=1600x1000;; 2) MODE=3200x2000;; 1.5) MODE=2400x1500;; *) echo "bad scale"; exit 2;; esac

# shellcheck source=evidence/wayland/lib.sh
. "$HERE/lib.sh"

# Phase A: first start, create a project, type the first character.
start_app A
step A1-boot; sleep 40; endstep; shot a1-boot
step A2-new-project; vnc C 712 848 pause 3 C 760 816; sleep 8; endstep; shot a2-project
step A3-type-settle; vnc C 932 447 pause 2 C 800 450 pause 1 type a; sleep 75; endstep; shot a3-typed
stop_app A
# Phase B: restart with a dark GTK theme, type, navigate fast, type again.
start_app B APPIMAGE_GTK_THEME=Adwaita:dark
step B1-boot; sleep 40; endstep; shot b1-boot
step B2-type; vnc C 263 285 pause 3 C 900 600 pause 1 key end type b; sleep 20; endstep; shot b2-typed
step B3-burst-nav; vnc C 263 285 pause 3 C 900 600 key end type " The quick brown fox."; sleep 4; shot b3-prenav
  vnc C 261 231 pause 4 C 263 285 pause 3 C 900 600 key end type " Again."; sleep 5; endstep; shot b3-burst
step B4-settle; sleep 60; endstep; shot b4-settled
stop_app B

P=$(find "$N/profile" -name project.json -path '*projects*' | head -1)
echo "chapter_text=$(python3 -I -c 'import sys,re; s=open(sys.argv[1]).read(); m=re.search(r"ab The quick brown fox\. Again\.|ab[^\"]{0,40}", s); print(repr(m.group(0)) if m else None)' "$P" 2>/dev/null)" >> "$N/steps.txt"
python3 -I -c 'import json,sys
t=json.load(open(sys.argv[1]))
def walk(n):
    if n.get("pid"): yield {k: n.get(k) for k in ("app_id","shell","rect","window_rect","geometry")}
    for c in n.get("nodes",[])+n.get("floating_nodes",[]): yield from walk(c)
print("windows=" + json.dumps(list(walk(t))))' "$N/tree-B.json" >> "$N/steps.txt"
awk '{ if ($3 > pk[$2]) pk[$2] = $3; last[$2] = $3 } END { for (s in pk) printf "%s peak_mb=%d last_mb=%d\n", s, pk[s], last[s] }' "$N/mem.tsv" | sort >> "$N/steps.txt"
thread_summary >> "$N/steps.txt"
echo "config label=$LABEL scale=$SCALE mode=$MODE rep=$REP" >> "$N/steps.txt"
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
echo DONE >> "$N/steps.txt"
# Green must mean the input really reached the app.
if command grep -q "vncdo failed" "$N/steps.txt"; then exit 4; fi
