#!/usr/bin/env bash
# Evidence only (#1323, #332), never merged: scenario.sh on a workstation, isolated from the running desktop.
# Headless sway with its own runtime directory, wayvnc on a loopback port and the app in a user systemd scope with
# memory and CPU limits; nothing is drawn on, or read from, the desktop session. RENDERER=gles2 renders on the GPU.
# Usage: local-run.sh APPIMAGE SHA256 RENDERER LABEL. Needs OUT and VNCDO. APP_ENV passes extra app environment.
set -uo pipefail
IMG="$1"; SHA="$2"; export RENDERER="$3"; LABEL="$4"; HERE="$(cd "$(dirname "$0")" && pwd)"
avail=$(awk '/^MemAvailable/{print int($2 / 1024)}' /proc/meminfo)
[ "$avail" -ge 1800 ] || { echo "only $avail MB available, need 1800"; exit 2; }
echo "$SHA  $IMG" | sha256sum -c - > /dev/null || { echo "AppImage digest mismatch"; exit 2; }
X="$OUT/app-${SHA:0:12}"
[ -x "$X/squashfs-root/AppRun" ] || { mkdir -p "$X" && (cd "$X" && "$IMG" --appimage-extract > /dev/null); } || exit 2
export LOCAL=1 VNCPORT="${VNCPORT:-5911}" MEMMAX="${MEMMAX:-1500M}" CPUQUOTA="${CPUQUOTA:-150%}" OUT VNCDO
R="$OUT/run-$LABEL-scale-1-r1"
# A short private socket directory under the session's own runtime directory, removed on exit.
RUNTIME_DIR="$(mktemp -d "${XDG_RUNTIME_DIR:?}/wsq.XXXXXX")" || exit 2; export RUNTIME_DIR
trap 'rm -rf "${RUNTIME_DIR:?}"' EXIT
# Record what the compositor offers clients (linux-dmabuf or not) once its socket exists.
( for _ in $(seq 300); do s=$(find "$RUNTIME_DIR" -maxdepth 1 -name 'wayland-[0-9]' 2>/dev/null | head -1); [ -n "$s" ] && break; sleep 0.2; done
  sleep 2; WAYLAND_DISPLAY="$s" XDG_RUNTIME_DIR="$RUNTIME_DIR" wayland-info > "$R/wayland-info.txt" 2>&1 ) &
nice -n 5 "$HERE/scenario.sh" "$LABEL" "$X/squashfs-root/AppRun" 1 1; rc=$?
wait
{
  echo "local renderer=$RENDERER app_env=${APP_ENV:-none} memmax=$MEMMAX cpuquota=$CPUQUOTA"
  echo "sway renderer: $(command grep -iE "renderer|EGL|GL_RENDERER|Using.*device" "$R/sway.log" | head -3 | tr '\n' ' ')"
  echo "linux-dmabuf offered: $(command grep -c 'zwp_linux_dmabuf_v1' "$R/wayland-info.txt")"
  awk '{ c = $4; for (i = 5; i <= NF; i++) { split($i, kv, "="); if (kv[1] == "drm_render_ns") { if (kv[2] == "na") na[c] = 1; else if (kv[2] + 0 > g[c]) g[c] = kv[2] + 0 } if (kv[1] == "drm_clients" && kv[2] + 0 > d[c]) d[c] = kv[2] + 0 } }
       END { for (c in d) printf "gpu %s max_drm_clients=%d render_ms=%s\n", c, d[c], (na[c] && !g[c]) ? "na(no per-engine stats)" : sprintf("%d", g[c] / 1e6) }' "$R/procs.tsv" | sort
} >> "$R/steps.txt"
cat "$R/steps.txt"
exit "$rc"
