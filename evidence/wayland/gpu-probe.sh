#!/usr/bin/env bash
# Evidence only (#1323), never merged: which graphics path does the app's web process really use?
# Starts headless sway (RENDERER pixman or gles2), runs the app for 45 s and records, for the compositor and for every
# app process, the DRM device descriptors with their fdinfo and the GL/EGL/GBM/Mesa libraries mapped into memory.
# Positive control: with RENDERER=gles2 sway itself must hold the render node, or the probe proves nothing.
# Usage: gpu-probe.sh LABEL APPRUN. Output: $OUT/gpu-LABEL. APP_ENV adds app environment (e.g. WEBKIT_DISABLE_DMABUF_RENDERER=1).
set -uo pipefail
LABEL="$1"; APP="$2"; REP=1; SCALE=1; MODE=1600x1000; HERE="$(cd "$(dirname "$0")" && pwd)"
N="$OUT/gpu-$LABEL"
# shellcheck source=evidence/wayland/lib.sh
. "$HERE/lib.sh"
gpu_of() { # $1 pid: DRM descriptors (with fdinfo client id and render time) and mapped graphics libraries
  local p="$1" fd t info libs
  for fd in /proc/"$p"/fd/*; do
    t=$(readlink "$fd" 2>/dev/null) || continue
    case "$t" in /dev/dri/*)
      info=$(command grep -E '^drm-(driver|client-id|engine-render):' "/proc/$p/fdinfo/${fd##*/}" 2>/dev/null | tr -s ' \t' ' ' | tr '\n' ' ')
      echo "  fd ${fd##*/} -> $t ${info:-no-drm-fdinfo}";;
    esac
  done
  libs=$(command grep -oE '[^/ ]*(libgallium|crocus|iris|i965|_dri\.so|libEGL_mesa|libgbm|libvulkan_[a-z]+|swrast|libGLESv2|libEGL\.so)[^ ]*' "/proc/$p/maps" 2>/dev/null | sort -u | tr '\n' ' ')
  echo "  libs: ${libs:-none}"
}
{
  echo "renderer=$RENDERER app_env=${APP_ENV:-none}"
  echo "sway pid $SWAY:"; gpu_of "$SWAY"
} >> "$N/gpu.txt"
start_app P
step P-boot; sleep 45; endstep; shot p-boot
for p in $(cat "$CG/cgroup.procs" 2>/dev/null); do echo "$(cat "/proc/$p/comm" 2>/dev/null) pid $p:"; gpu_of "$p"; done >> "$N/gpu.txt"
stop_app P
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
sway_dri=$(awk '/^sway pid/{s=1; next} /^[^ ]/{s=0} s && /-> \/dev\/dri/' "$N/gpu.txt" | wc -l)
web=$(awk '/^WebKitWebProces pid/{s=1; next} /^[^ ]/{s=0} s' "$N/gpu.txt")
web_dri=$(grep -c -- '-> /dev/dri' <<< "$web"); web_drv=$(grep -cE 'libgallium|crocus|iris|i965|_dri\.so' <<< "$web")
echo "verdict sway_dri_fds=$sway_dri webkit_dri_fds=$web_dri webkit_driver_libs=$web_drv webkit_gpu=$([ "$web_dri" -gt 0 ] && [ "$web_drv" -gt 0 ] && echo yes || echo no)" >> "$N/gpu.txt"
cat "$N/gpu.txt"
[ "$RENDERER" = gles2 ] && [ "$sway_dri" -eq 0 ] && { echo "HARNESS FAILURE: positive control failed, sway holds no DRM device"; exit 3; }
exit 0
