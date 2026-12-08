#!/usr/bin/env bash
# Evidence only (#1323), never merged: a second compositor. The app starts under headless Weston (pixman, no XWayland), idles 90 s,
# and its WAYLAND_DEBUG trace is reduced to the protocol requests that prove a native xdg_toplevel. No input is sent.
# Usage: weston-smoke.sh LABEL APPRUN. Output: $OUT/weston-LABEL.
set -uo pipefail
LABEL="$1"; APP="$2"; N="$OUT/weston-$LABEL"; mkdir -p "$N/runtime" "$N/profile"; chmod 700 "$N/runtime"
export XDG_RUNTIME_DIR="$N/runtime"; unset DISPLAY WAYLAND_DISPLAY
weston --backend=headless --renderer=pixman --width=1600 --height=1000 --socket=wayland-w --idle-time=0 > "$N/weston.log" 2>&1 &
W=$!
for _ in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wayland-w" ] && break; sleep 0.1; done
UNIT="wsw-weston-$LABEL"
sudo systemd-run --scope -q --unit="$UNIT" -p MemoryMax=6G -p MemorySwapMax=0 -- \
  runuser -u "$(id -un)" -- env -i HOME="$N/profile" PATH=/usr/bin:/bin LANG=C.UTF-8 WAYLAND_DEBUG=client \
    XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" WAYLAND_DISPLAY=wayland-w GDK_BACKEND=wayland \
    XDG_DATA_HOME="$N/profile/.local/share" XDG_CONFIG_HOME="$N/profile/.config" XDG_CACHE_HOME="$N/profile/.cache" \
    dbus-run-session -- "$APP" 2>&1 | command grep -aE "(xdg_wm_base|xdg_surface|xdg_toplevel|zwp_linux_dmabuf_v1|wl_shm)@[0-9]+\.(get_xdg_surface|get_toplevel|set_app_id|create_params|create_pool)\(" > "$N/wayland-requests.txt" &
for _ in $(seq 50); do CG=/sys/fs/cgroup$(systemctl show "$UNIT.scope" -p ControlGroup --value 2>/dev/null); [ -e "$CG/memory.current" ] && break; sleep 0.1; done
for t in $(seq 90); do echo "$t $(( $(cat "$CG/memory.current" 2>/dev/null || echo 0) / 1048576 ))" >> "$N/mem.tsv"; sleep 1; done
{ echo "procs:"; for p in $(cat "$CG/cgroup.procs" 2>/dev/null); do echo "  $p $(cat /proc/$p/comm 2>/dev/null)"; done
  echo "peak_mb=$(( $(cat "$CG/memory.peak" 2>/dev/null || echo 0) / 1048576 )) last_mb=$(tail -1 "$N/mem.tsv" | cut -d' ' -f2)"; } > "$N/summary.txt"
sudo systemctl stop "$UNIT.scope" 2>/dev/null; sleep 1; kill "$W" 2>/dev/null; wait "$W" 2>/dev/null
{ echo "wayland requests (count by interface.request):"
  sed -E 's/.*(xdg_wm_base|xdg_surface|xdg_toplevel|zwp_linux_dmabuf_v1|wl_shm)@[0-9]+\.([a-z_]+)\(.*/\1.\2/' "$N/wayland-requests.txt" | sort | uniq -c
  command grep -m3 -a "set_app_id" "$N/wayland-requests.txt" | sed -E 's/^\[[0-9. ]+\] *//'; } >> "$N/summary.txt"
rm -f "$N/wayland-requests.txt"
echo DONE >> "$N/summary.txt"
