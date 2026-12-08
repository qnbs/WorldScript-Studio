#!/usr/bin/env bash
# Evidence only (#1323, #332), never merged: one run of the #1323 manuscript workflow as a native Wayland client of headless sway.
# sway runs with pixman and XWayland disabled; input comes from wayvnc's virtual pointer and keyboard, driven by vncdotool.
# Usage: scenario.sh LABEL APPRUN SCALE REP   (SCALE 1 | 2 | 1.5). Output: $OUT/run-LABEL-scale-SCALE-rREP.
set -uo pipefail
LABEL="$1"; APP="$2"; SCALE="$3"; REP="$4"; HERE="$(cd "$(dirname "$0")" && pwd)"
N="$OUT/run-$LABEL-scale-$SCALE-r$REP"; mkdir -p "$N/runtime" "$N/profile"; chmod 700 "$N/runtime"
export XDG_RUNTIME_DIR="$N/runtime"; unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
# Every scale keeps a 1600x1000 logical output, the layout the X11 probe's clicks were recorded on (1280x800 window at 160,100).
case "$SCALE" in 1) MODE=1600x1000;; 2) MODE=3200x2000;; 1.5) MODE=2400x1500;; *) echo "bad scale"; exit 2;; esac

# The output mode and scale go into the config so they apply when HEADLESS-1 is created; they are verified below.
{ cat "$HERE/sway.conf"; echo "output HEADLESS-1 mode --custom $MODE scale $SCALE"; } > "$N/sway.conf"
WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_HEADLESS_OUTPUTS=1 WLR_LIBINPUT_NO_DEVICES=1 \
  sway -c "$N/sway.conf" > "$N/sway.log" 2>&1 &
SWAY=$!
for _ in $(seq 100); do ls "$XDG_RUNTIME_DIR"/sway-ipc.*.sock >/dev/null 2>&1 && ls "$XDG_RUNTIME_DIR"/wayland-[0-9] >/dev/null 2>&1 && break; sleep 0.1; done
SWAYSOCK="$(find "$XDG_RUNTIME_DIR" -maxdepth 1 -name 'sway-ipc.*.sock' | head -1)"; export SWAYSOCK
WAYLAND_DISPLAY="$(find "$XDG_RUNTIME_DIR" -maxdepth 1 -name 'wayland-[0-9]' -printf '%f\n' | head -1)"; export WAYLAND_DISPLAY
fail() {
  echo "HARNESS FAILURE: $1" >> "$N/steps.txt"
  [ -n "${UNIT:-}" ] && sudo systemctl stop "$UNIT.scope" 2>/dev/null
  kill "${VNCD:-}" "$SWAY" 2>/dev/null; exit 3
}
for _ in $(seq 50); do swaymsg -t get_outputs > "$N/outputs.json" 2>/dev/null && command grep -q HEADLESS-1 "$N/outputs.json" && break; sleep 0.1; done
python3 -I -c 'import json,sys
o = [x for x in json.load(open(sys.argv[1])) if x["name"] == "HEADLESS-1"][0]
m = o["current_mode"]; w, h = map(int, sys.argv[2].split("x"))
print("output %dx%d scale %s" % (m["width"], m["height"], o["scale"]))
sys.exit(0 if (m["width"], m["height"]) == (w, h) and abs(o["scale"] - float(sys.argv[3])) < 1e-6 else 1)' "$N/outputs.json" "$MODE" "$SCALE" >> "$N/steps.txt" \
  || fail "output mode/scale not applied (wanted $MODE scale $SCALE)"
wayvnc --output=HEADLESS-1 127.0.0.1 5900 > "$N/wayvnc.log" 2>&1 &
VNCD=$!
for _ in $(seq 100); do (exec 3<>/dev/tcp/127.0.0.1/5900) 2>/dev/null && break; sleep 0.1; done
(exec 3<>/dev/tcp/127.0.0.1/5900) 2>/dev/null || fail "wayvnc is not listening"

# One VNC connection per call, so wayvnc's virtual pointer and keyboard stay attached for the whole sequence.
# "C x y" clicks a recorded logical point; the VNC framebuffer is the output in physical pixels, so it is scaled here.
px() { awk -v v="$1" -v s="$SCALE" 'BEGIN { printf "%d", v * s + 0.5 }'; }
vnc() {
  local args=()
  while [ $# -gt 0 ]; do
    if [ "$1" = C ]; then args+=(move "$(px "$2")" "$(px "$3")" click 1); shift 3; else args+=("$1"); shift; fi
  done
  "$VNCDO" -s 127.0.0.1::5900 --delay 12 "${args[@]}" >> "$N/vncdo.log" 2>&1 || echo "vncdo failed: ${args[*]}" >> "$N/steps.txt"
}
shot() { grim -o HEADLESS-1 "$N/$1.png" 2>> "$N/grim.log"; }

UNIT=""; CG=""; SAMPLER=""
start_app() { # $1 = phase, then extra VAR=value pairs for the app's environment
  local phase="$1"; shift
  UNIT="wsw-$LABEL-${SCALE/./_}-r$REP-$phase"
  sudo systemd-run --scope -q --unit="$UNIT" -p MemoryMax=6G -p MemorySwapMax=0 -- \
    runuser -u "$(id -un)" -- env -i HOME="$N/profile" PATH=/usr/bin:/bin LANG=C.UTF-8 \
      XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" WAYLAND_DISPLAY="$WAYLAND_DISPLAY" GDK_BACKEND=wayland \
      XDG_DATA_HOME="$N/profile/.local/share" XDG_CONFIG_HOME="$N/profile/.config" XDG_CACHE_HOME="$N/profile/.cache" \
      "$@" dbus-run-session -- "$APP" 2>&1 | tee "$N/app-$phase.log" > /dev/null &
  for _ in $(seq 50); do CG=/sys/fs/cgroup$(systemctl show "$UNIT.scope" -p ControlGroup --value 2>/dev/null); [ -e "$CG/memory.current" ] && break; sleep 0.1; done
  ( while [ -e "$CG/memory.current" ]; do
      echo "$(date +%s) $(cat "$N/step" 2>/dev/null) $(( $(cat "$CG/memory.current" 2>/dev/null || echo 0) / 1048576 ))" >> "$N/mem.tsv"
      if [ $(( $(date +%s) % 10 )) = 0 ]; then
        for p in $(cat "$CG/cgroup.procs" 2>/dev/null); do
          echo "$(date +%s) $(cat "$N/step" 2>/dev/null) $p $(cat "/proc/$p/comm" 2>/dev/null) $(awk '/^(Rss|Pss):/{printf "%s_kb=%s ", tolower($1), $2}' "/proc/$p/smaps_rollup" 2>/dev/null)"
        done >> "$N/procs.tsv"
      fi
      sleep 1
    done ) &
  SAMPLER=$!
}
cpu() { awk '/usage_usec/{print $2}' "$CG/cpu.stat" 2>/dev/null || echo 0; }
step() { echo "$1" > "$N/step"; STEP_CPU0=$(cpu); STEP_T0=$(date +%s); }
endstep() {
  echo "$(cat "$N/step") cpu_s=$(awk -v a="$STEP_CPU0" -v b="$(cpu)" 'BEGIN{printf "%.1f",(b-a)/1e6}') wall_s=$(( $(date +%s) - STEP_T0 ))" \
    "procs=$(wc -l < "$CG/cgroup.procs" 2>/dev/null) pressure_some_avg10=$(awk '/^some/{sub("avg10=","",$2); print $2}' "$CG/memory.pressure" 2>/dev/null)" \
    "oom_kill=$(awk '/^oom_kill /{print $2}' "$CG/memory.events" 2>/dev/null)" >> "$N/steps.txt"
}
stop_app() { # close through the compositor, as a user would; record whether every process exits on its own
  local phase="$1" peak t0 left
  peak=$(( $(cat "$CG/memory.peak" 2>/dev/null || echo 0) / 1048576 ))
  swaymsg -t get_tree > "$N/tree-$phase.json"
  # A phase only counts if the app really ran as a native Wayland (xdg_shell) window.
  python3 -I -c 'import json,sys
def walk(n):
    yield n
    for c in n.get("nodes", []) + n.get("floating_nodes", []): yield from walk(c)
sys.exit(0 if any(n.get("app_id") == "worldscript-studio" and n.get("shell") == "xdg_shell" for n in walk(json.load(open(sys.argv[1])))) else 1)' \
    "$N/tree-$phase.json" || fail "no native Wayland window of worldscript-studio in phase $phase"
  swaymsg '[app_id=".*"] kill' > /dev/null 2>&1; t0=$(date +%s)
  for _ in $(seq 200); do [ -z "$(cat "$CG/cgroup.procs" 2>/dev/null)" ] && break; sleep 0.1; done
  left=$(cat "$CG/cgroup.procs" 2>/dev/null | wc -l)
  echo "$phase unit_peak_mb=$peak close_to_exit_s=$(( $(date +%s) - t0 )) procs_left_after_close=$left $(tr '\n' ' ' < "$CG/memory.events" 2>/dev/null)" >> "$N/steps.txt"
  sudo systemctl stop "$UNIT.scope" 2>/dev/null; wait "$SAMPLER" 2>/dev/null; sleep 1
}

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
echo "config label=$LABEL scale=$SCALE mode=$MODE rep=$REP" >> "$N/steps.txt"
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
echo DONE >> "$N/steps.txt"
# Green must mean the input really reached the app.
if command grep -q "vncdo failed" "$N/steps.txt"; then exit 4; fi
