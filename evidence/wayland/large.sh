#!/usr/bin/env bash
# Evidence only (#1323), never merged: the #1323 flow on a novel-sized manuscript, as a native Wayland client of headless sway.
# L1 creates a project and pastes a deterministic WORDS-word chapter (default 100k, about 400 RAG chunks) through the
# Wayland clipboard, then polls the stored project until the exact text is there (at least 150 s, at most SETTLE_MAX).
# L2 restarts with a cold embedding cache, types one character at the end and watches memory and CPU for three minutes.
# The stored chapter must equal the fixture exactly after each phase, and a negative control proves the check can fail.
# Usage: large.sh LABEL APPRUN REP. Output: $OUT/large-LABEL-rREP. Exit 3 harness, 4 input, 5 text, 6 control, 7 leftovers.
set -uo pipefail
LABEL="$1"; APP="$2"; REP="$3"; SCALE=1; MODE=1600x1000; HERE="$(cd "$(dirname "$0")" && pwd)"
WORDS="${WORDS:-100000}"; SETTLE_MAX="${SETTLE_MAX:-420}"
N="$OUT/large-$LABEL-${WORDS}w-r$REP"
# shellcheck source=evidence/wayland/lib.sh
. "$HERE/lib.sh"
python3 -I "$HERE/fixture.py" "$WORDS" > "$N/fixture.txt" 2>> "$N/steps.txt" || fail "fixture generation"
echo "fixture_sha256=$(sha256sum < "$N/fixture.txt" | cut -c1-64)" >> "$N/steps.txt"
check() { python3 -I "$HERE/check_text.py" "$N/profile" "$N/fixture.txt" "$1" >> "$N/steps.txt"; }

# Phase L1: first start, new project, paste the chapter, let autosave and the RAG re-embedding finish.
start_app L1
step L1-boot; sleep 40; endstep; shot l1-boot
step L1-new-project; vnc C 712 848 pause 3 C 760 816; sleep 8; endstep; shot l1-project
wl-copy --foreground < "$N/fixture.txt" 2>> "$N/steps.txt" &
WLCOPY=$!
sleep 1; kill -0 "$WLCOPY" 2>/dev/null || fail "wl-copy did not take the selection"
step L1-paste; vnc C 932 447 pause 2 C 800 450 pause 1 key ctrl-v; sleep 20; endstep; shot l1-pasted
step L1-settle; T0=$(date +%s); SAVED=-1
while :; do
  sleep 10; el=$(( $(date +%s) - T0 ))
  [ "$SAVED" -lt 0 ] && python3 -I "$HERE/check_text.py" "$N/profile" "$N/fixture.txt" '' > /dev/null && SAVED=$el
  { [ "$SAVED" -ge 0 ] && [ "$el" -ge 150 ]; } || [ "$el" -ge "$SETTLE_MAX" ] && break
done
endstep; shot l1-settled
echo "L1 stored_exact_after_s=$SAVED (polled every 10 s from the end of the paste step; -1 = not within ${SETTLE_MAX} s)" >> "$N/steps.txt"
stop_app L1
kill "$WLCOPY" 2>/dev/null
echo -n "after L1: " >> "$N/steps.txt"; check ''; L1=$?
# Negative control: the same stored data must fail against the text L2 is about to produce.
echo -n "control (L1 data vs L2 text, must FAIL): " >> "$N/steps.txt"; check Z; CONTROL=$?

# Phase L2: restart with a cold cache, open the manuscript, type one character at the very end, watch.
start_app L2
step L2-boot; sleep 40; endstep; shot l2-boot
# Run 48099803690 typed into a manuscript view that was still loading 6 s after the click (l2-open.png: spinner), so
# the keystroke never reached the editor. Wait until the app is idle: under 20 % of one core in two 5 s windows in a row.
wait_idle() { # $1 = max seconds; prints the seconds waited, -1 = not idle within $1
  local t0 prev now quiet=0 el
  t0=$(date +%s); prev=$(awk '/^usage_usec/{print $2}' "$CG/cpu.stat")
  while :; do
    sleep 5; now=$(awk '/^usage_usec/{print $2}' "$CG/cpu.stat"); el=$(( $(date +%s) - t0 ))
    if [ $(( now - prev )) -lt 1000000 ]; then quiet=$(( quiet + 1 )); else quiet=0; fi
    prev=$now
    if [ "$quiet" -ge 2 ]; then echo "$el"; return; fi
    if [ "$el" -ge "$1" ]; then echo -1; return; fi
  done
}
step L2-open; vnc C 263 285; IDLE=$(wait_idle 300); endstep; shot l2-open
echo "L2 open_idle_after_s=$IDLE (-1 = still busy after 300 s; the keystroke is then typed anyway)" >> "$N/steps.txt"
step L2-type; vnc C 900 600 pause 1 key ctrl-end pause 1 type Z; sleep 10; endstep; shot l2-typed
step L2-watch-60s; sleep 50; endstep; shot l2-60s
step L2-watch-180s; sleep 120; endstep; shot l2-180s
# Read the file while the app still runs: separates "not saved yet" from "lost when the window closed".
echo -n "before close L2: " >> "$N/steps.txt"; check Z || true
stop_app L2
echo -n "after L2: " >> "$N/steps.txt"; check Z; L2=$?

awk '{ if ($3 > pk[$2]) pk[$2] = $3; last[$2] = $3 } END { for (s in pk) printf "%s peak_mb=%d last_mb=%d\n", s, pk[s], last[s] }' "$N/mem.tsv" | sort >> "$N/steps.txt"
# Largest RSS and PSS per process name over each phase, from the 10-second samples.
awk '{ split($1, _); ph = substr($2, 1, 2); c = ph " " $4; for (i = 5; i <= NF; i++) { split($i, kv, "="); v = kv[2] / 1024; if (kv[1] == "rss_kb" && v > r[c]) r[c] = v; if (kv[1] == "pss_kb" && v > p[c]) p[c] = v } }
     END { for (c in r) printf "proc %s max_rss_mb=%d max_pss_mb=%d\n", c, r[c], p[c] }' "$N/procs.tsv" | sort >> "$N/steps.txt"
thread_summary >> "$N/steps.txt"
echo "config label=$LABEL words=$WORDS settle_max=$SETTLE_MAX scale=$SCALE mode=$MODE rep=$REP" >> "$N/steps.txt"
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
echo DONE >> "$N/steps.txt"
# Green must mean: input arrived, the exact text was stored twice, the check can fail, and nothing outlived a close.
if command grep -q "vncdo failed" "$N/steps.txt"; then exit 4; fi
if [ "$L1" -ne 0 ] || [ "$L2" -ne 0 ]; then exit 5; fi
if [ "$CONTROL" -ne 1 ]; then exit 6; fi
if command grep -qE "procs_left_after_close=[1-9]" "$N/steps.txt"; then exit 7; fi
