#!/usr/bin/env bash
# Evidence only (#1352), never merged: a project holding a nameless character and a blank-named world, edited in the
# packaged AppImage as a native Wayland client of headless sway. EXPECT=runaway is the positive control on a build
# that has the defect (memory reaches the 3 GiB cgroup limit or its neighbourhood). EXPECT=bounded must keep memory
# bounded, store the exact typed text, keep both unnamed entries and close cleanly.
# Usage: nameless.sh LABEL APPRUN REP. Exit 3 harness, 4 input, 5 text or entries, 6 memory expectation, 7 leftovers.
set -uo pipefail
LABEL="$1"; APP="$2"; REP="$3"; SCALE=1; MODE=1600x1000; HERE="$(cd "$(dirname "$0")" && pwd)"
EXPECT="${EXPECT:-bounded}"; MEMMAX=3G
N="$OUT/nameless-$LABEL-r$REP"
# shellcheck source=evidence/wayland/lib.sh
. "$HERE/lib.sh"
python3 -I "$HERE/fixture.py" 200 > "$N/fixture.txt" 2>> "$N/steps.txt" || fail "fixture generation"
check() { python3 -I "$HERE/check_text.py" "$N/profile" "$N/fixture.txt" "$1" >> "$N/steps.txt"; }

start_app L1
step L1-boot; sleep 40; endstep; shot l1-boot
step L1-new-project; vnc C 712 848 pause 3 C 760 816; sleep 8; endstep; shot l1-project
wl-copy --foreground < "$N/fixture.txt" 2>> "$N/steps.txt" &
WLCOPY=$!
sleep 1; kill -0 "$WLCOPY" 2>/dev/null || fail "wl-copy did not take the selection"
step L1-paste; vnc C 932 447 pause 2 C 800 450 pause 1 key ctrl-v; sleep 20; endstep; shot l1-pasted
stop_app L1
kill "$WLCOPY" 2>/dev/null
echo -n "after L1: " >> "$N/steps.txt"; check ''; L1=$?
[ "$L1" -eq 0 ] || fail "the chapter was not stored before seeding"
python3 -I "$HERE/seed_nameless.py" "$N/profile" >> "$N/steps.txt" || fail "seeding the unnamed entries"

start_app L2
step L2-boot; sleep 40; endstep; shot l2-boot
step L2-open; vnc C 263 285; sleep 30; endstep; shot l2-open
step L2-type; vnc C 900 600 pause 1 key ctrl-end pause 1 type Z; sleep 15; endstep; shot l2-typed
step L2-watch; sleep 60; endstep; shot l2-watch
# The kernel peak is gone once an OOM-killed scope disappears, so the 1-second samples back it up.
PEAK=$(( $(cat "$CG/memory.peak" 2>/dev/null || echo 0) / 1048576 ))
SAMPLED=$(awk '$2 ~ /^L2-/ && $3 > m { m = $3 } END { print m + 0 }' "$N/mem.tsv")
[ "$SAMPLED" -gt "$PEAK" ] && PEAK=$SAMPLED
OOM=$(awk '/^oom_kill /{print $2}' "$CG/memory.events" 2>/dev/null); OOM="${OOM:-0}"
echo "L2 peak_mb=$PEAK oom_kill=$OOM expect=$EXPECT label=$LABEL rep=$REP" >> "$N/steps.txt"

if [ "$EXPECT" = runaway ]; then
  "${SYSCTL[@]}" stop "$UNIT.scope" 2>/dev/null; wait "$SAMPLER" 2>/dev/null
  kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
  echo DONE >> "$N/steps.txt"
  if [ "$OOM" -ge 1 ] || [ "$PEAK" -ge 2500 ]; then exit 0; fi
  exit 6
fi
echo -n "before close L2: " >> "$N/steps.txt"; check Z || true
stop_app L2
echo -n "after L2: " >> "$N/steps.txt"; check Z; L2=$?
python3 -I "$HERE/seed_nameless.py" "$N/profile" --verify >> "$N/steps.txt"; KEPT=$?
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
echo DONE >> "$N/steps.txt"
if command grep -q "vncdo failed" "$N/steps.txt"; then exit 4; fi
if [ "$L2" -ne 0 ] || [ "$KEPT" -ne 0 ]; then exit 5; fi
if [ "$PEAK" -ge 1500 ] || [ "$OOM" -ge 1 ]; then exit 6; fi
if command grep -qE "procs_left_after_close=[1-9]" "$N/steps.txt"; then exit 7; fi
