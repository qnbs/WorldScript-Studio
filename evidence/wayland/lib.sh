# Evidence only (#1323, #332), never merged: shared session helpers for the native Wayland harness.
# Source after setting N (run directory), APP (AppRun path), LABEL, SCALE, MODE and REP; the caller owns the scenario steps.
# Every function fails closed through fail(): wrong output mode or scale, a silent wayvnc or a missing native window end the run.
# shellcheck shell=bash
# RUNTIME_DIR overrides the socket directory: sway refuses socket paths longer than sun_path (108 bytes).
RT="${RUNTIME_DIR:-$N/runtime}"; mkdir -p "$RT" "$N/profile"; chmod 700 "$RT"
export XDG_RUNTIME_DIR="$RT"; unset DISPLAY WAYLAND_DISPLAY SWAYSOCK
HERE="${HERE:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
# Defaults are the CI runner's. LOCAL=1 runs everything as the current user (user systemd scope, no sudo) for a
# workstation; RENDERER=gles2 renders on the GPU's render node (sway then also offers DMA-BUF to clients).
LOCAL="${LOCAL:-0}"; RENDERER="${RENDERER:-pixman}"; VNCPORT="${VNCPORT:-5900}"
MEMMAX="${MEMMAX:-6G}"; CPUQUOTA="${CPUQUOTA:-400%}"; DRMDEV="${DRMDEV:-/dev/dri/renderD128}"
if [ "$LOCAL" = 1 ]; then SCOPE=(systemd-run --user --scope -q); SYSCTL=(systemctl --user); SHOWCTL=(systemctl --user); RUNAS=()
else SCOPE=(sudo systemd-run --scope -q); SYSCTL=(sudo systemctl); SHOWCTL=(systemctl); RUNAS=(runuser -u "$(id -un)" --); fi
RENDER_ENV=(WLR_RENDERER="$RENDERER"); [ "$RENDERER" = gles2 ] && RENDER_ENV+=(WLR_RENDER_DRM_DEVICE="$DRMDEV")

# The output mode and scale go into the config so they apply when HEADLESS-1 is created; they are verified below.
{ cat "$HERE/sway.conf"; echo "output HEADLESS-1 mode --custom $MODE scale $SCALE"; } > "$N/sway.conf"
env WLR_BACKENDS=headless "${RENDER_ENV[@]}" WLR_HEADLESS_OUTPUTS=1 WLR_LIBINPUT_NO_DEVICES=1 \
  sway -c "$N/sway.conf" > "$N/sway.log" 2>&1 &
SWAY=$!
for _ in $(seq 100); do ls "$XDG_RUNTIME_DIR"/sway-ipc.*.sock >/dev/null 2>&1 && ls "$XDG_RUNTIME_DIR"/wayland-[0-9] >/dev/null 2>&1 && break; sleep 0.1; done
SWAYSOCK="$(find "$XDG_RUNTIME_DIR" -maxdepth 1 -name 'sway-ipc.*.sock' | head -1)"; export SWAYSOCK
WAYLAND_DISPLAY="$(find "$XDG_RUNTIME_DIR" -maxdepth 1 -name 'wayland-[0-9]' -printf '%f\n' | head -1)"; export WAYLAND_DISPLAY
fail() {
  echo "HARNESS FAILURE: $1" >> "$N/steps.txt"
  [ -n "${UNIT:-}" ] && "${SYSCTL[@]}" stop "$UNIT.scope" 2>/dev/null
  kill "${VNCD:-}" "$SWAY" 2>/dev/null; exit 3
}
for _ in $(seq 50); do swaymsg -t get_outputs > "$N/outputs.json" 2>/dev/null && command grep -q HEADLESS-1 "$N/outputs.json" && break; sleep 0.1; done
python3 -I -c 'import json,sys
o = [x for x in json.load(open(sys.argv[1])) if x["name"] == "HEADLESS-1"][0]
m = o["current_mode"]; w, h = map(int, sys.argv[2].split("x"))
print("output %dx%d scale %s" % (m["width"], m["height"], o["scale"]))
sys.exit(0 if (m["width"], m["height"]) == (w, h) and abs(o["scale"] - float(sys.argv[3])) < 1e-6 else 1)' "$N/outputs.json" "$MODE" "$SCALE" >> "$N/steps.txt" \
  || fail "output mode/scale not applied (wanted $MODE scale $SCALE)"
wayvnc --output=HEADLESS-1 127.0.0.1 "$VNCPORT" > "$N/wayvnc.log" 2>&1 &
VNCD=$!
for _ in $(seq 100); do (exec 3<>"/dev/tcp/127.0.0.1/$VNCPORT") 2>/dev/null && break; sleep 0.1; done
(exec 3<>"/dev/tcp/127.0.0.1/$VNCPORT") 2>/dev/null || fail "wayvnc is not listening"

# One VNC connection per call, so wayvnc's virtual pointer and keyboard stay attached for the whole sequence.
# "C x y" clicks a recorded logical point; the VNC framebuffer is the output in physical pixels, so it is scaled here.
px() { awk -v v="$1" -v s="$SCALE" 'BEGIN { printf "%d", v * s + 0.5 }'; }
vnc() {
  local args=()
  while [ $# -gt 0 ]; do
    if [ "$1" = C ]; then args+=(move "$(px "$2")" "$(px "$3")" click 1); shift 3; else args+=("$1"); shift; fi
  done
  "$VNCDO" -s "127.0.0.1::$VNCPORT" --delay 12 "${args[@]}" >> "$N/vncdo.log" 2>&1 || echo "vncdo failed: ${args[*]}" >> "$N/steps.txt"
}
shot() { grim -o HEADLESS-1 "$N/$1.png" 2>> "$N/grim.log"; }

UNIT=""; CG=""; SAMPLER=""
start_app() { # $1 = phase, then extra VAR=value pairs for the app's environment; APP_ENV adds more to every phase
  local phase="$1" extra; shift
  read -ra extra <<< "${APP_ENV:-}"
  UNIT="wsw-$LABEL-${SCALE/./_}-r$REP-$phase"
  "${SCOPE[@]}" --unit="$UNIT" -p MemoryMax="$MEMMAX" -p MemorySwapMax=0 -p CPUQuota="$CPUQUOTA" -- \
    "${RUNAS[@]}" env -i HOME="$N/profile" PATH=/usr/bin:/bin LANG=C.UTF-8 \
      XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" WAYLAND_DISPLAY="$WAYLAND_DISPLAY" GDK_BACKEND=wayland \
      XDG_DATA_HOME="$N/profile/.local/share" XDG_CONFIG_HOME="$N/profile/.config" XDG_CACHE_HOME="$N/profile/.cache" \
      "${extra[@]}" "$@" dbus-run-session -- "$APP" 2>&1 | tee "$N/app-$phase.log" > /dev/null &
  for _ in $(seq 50); do CG=/sys/fs/cgroup$("${SHOWCTL[@]}" show "$UNIT.scope" -p ControlGroup --value 2>/dev/null); [ -e "$CG/memory.current" ] && break; sleep 0.1; done
  ( while [ -e "$CG/memory.current" ]; do
      echo "$(date +%s) $(cat "$N/step" 2>/dev/null) $(( $(cat "$CG/memory.current" 2>/dev/null || echo 0) / 1048576 ))" >> "$N/mem.tsv"
      if [ $(( $(date +%s) % 10 )) = 0 ]; then
        ts=$(date +%s); st=$(cat "$N/step" 2>/dev/null); st="${st:--}"
        for p in $(cat "$CG/cgroup.procs" 2>/dev/null); do
          # Cumulative CPU ticks per thread (utime + stime): tells the page's main thread from workers and GC.
          for t in /proc/"$p"/task/*; do
            echo "$ts $st $p ${t##*/} $(tr ' ' _ < "$t/comm" 2>/dev/null) $(awk '{ sub(/.*\) /, ""); print $12 + $13 }' "$t/stat" 2>/dev/null)"
          done >> "$N/threads.tsv"
          echo "$ts $st $p $(cat "/proc/$p/comm" 2>/dev/null) $(awk '/^(Rss|Pss):/{printf "%s_kb=%s ", tolower($1), $2}' "/proc/$p/smaps_rollup" 2>/dev/null)$(cat "/proc/$p/fdinfo/"* 2>/dev/null | awk '/^drm-client-id:/{id=$2; c[id]=1} /^drm-engine-render:/{r[id]=$2; has=1} END{n=0; s=0; for (i in c) n++; for (i in r) s+=r[i]; printf "drm_clients=%d drm_render_ns=%s", n, (has ? s : "na")}')"
        done >> "$N/procs.tsv"
      fi
      sleep 1
    done ) &
  SAMPLER=$!
}
thread_summary() { # CPU seconds per step and thread name (top 4 per step), from the 10-second per-thread samples
  LC_ALL=C awk -v hz="$(getconf CLK_TCK)" 'NF == 6 { d = $6 - prev[$4]; prev[$4] = $6; if ($3 == $4) pname[$3] = $5
      key = $2 SUBSEP $3 SUBSEP $5; cpu[key] += d; tids[key SUBSEP $4] = 1 }
    END { for (t in tids) { split(t, a, SUBSEP); n[a[1] SUBSEP a[2] SUBSEP a[3]]++ }
          for (key in cpu) { split(key, a, SUBSEP); printf "%s %.1f %s/%s(x%d)\n", a[1], cpu[key] / hz, pname[a[2]], a[3], n[key] } }' \
    "$N/threads.tsv" 2>/dev/null | LC_ALL=C sort -k1,1 -k2,2nr |
    awk '{ if ($1 != s) { if (s != "") print line; s = $1; c = 0; line = "threads " $1 ":" } if (c++ < 4) line = line " " $3 "=" $2 "s" } END { if (s != "") print line }'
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
  "${SYSCTL[@]}" stop "$UNIT.scope" 2>/dev/null; wait "$SAMPLER" 2>/dev/null; sleep 1
}
