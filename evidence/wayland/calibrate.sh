#!/usr/bin/env bash
# Evidence only (#332), never merged: calibration helper. Starts the app on a fresh profile under the same headless sway
# session as scenario.sh, then clicks each recorded logical point from $CLICKS ("x,y[:wait]" separated by spaces) and saves a
# screenshot after every click. It proves nothing about the app; it finds coordinates for scenario scripts.
# Usage: calibrate.sh LABEL APPRUN. Output: $OUT/calibrate-LABEL.
set -uo pipefail
LABEL="$1"; APP="$2"; SCALE=1; MODE=1600x1000; REP=1; HERE="$(cd "$(dirname "$0")" && pwd)"
N="$OUT/calibrate-$LABEL"
# NEST=kwin runs the app inside upstream KWin 6 nested in sway (kwin-lib.sh); otherwise directly on sway.
if [ "${NEST:-}" = kwin ]; then
  # shellcheck source=evidence/wayland/kwin-lib.sh
  . "$HERE/kwin-lib.sh"
else
  # shellcheck source=evidence/wayland/lib.sh
  . "$HERE/lib.sh"
fi
start_app C
step C0-boot; sleep 40; endstep; shot c00-boot
i=0
for c in ${CLICKS:?}; do
  i=$((i + 1)); xy="${c%%:*}"; wait_s=4; [ "$c" != "$xy" ] && wait_s="${c##*:}"
  step "C$i-click-$xy"; vnc C "${xy%%,*}" "${xy##*,}"; sleep "$wait_s"; endstep; shot "$(printf 'c%02d-%s' "$i" "${xy/,/x}")"
done
stop_app C
if [ "${NEST:-}" = kwin ]; then kwin_js final-list 'workspace.windowList().forEach(function (w) { print("WSW " + w.resourceClass); });'; kwin_stop; fi
kill "$VNCD" "$SWAY" 2>/dev/null; wait "$VNCD" "$SWAY" 2>/dev/null
echo DONE >> "$N/steps.txt"
if command grep -q "vncdo failed" "$N/steps.txt"; then exit 4; fi
