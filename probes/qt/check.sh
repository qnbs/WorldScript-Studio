#!/usr/bin/env bash
# Opens the probe and closes it through the window manager, as a person would. Needs Xvfb, openbox, wmctrl and ImageMagick.
# usage: check.sh <binary> <folder for pictures and logs>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="$1"
OUT="$2"
TITLE='WorldScript Qt probe'
mkdir -p "$OUT"
openbox > /dev/null 2>&1 &
sleep 2

fail() { echo "::error::$1"; exit 1; }

cycle() { # name, file, expected first line
  local name="$1" file="$2" expected="$3" log="$OUT/$1.log" started pid code=0
  started="$(date +%s%N)"
  "$BIN" "$file" > "$log" 2>&1 &
  pid=$!
  for _ in $(seq 1 100); do wmctrl -l | grep -qF "$TITLE" && break; sleep 0.1; done
  wmctrl -l | grep -qF "$TITLE" || { cat "$log"; kill -KILL "$pid" 2> /dev/null || true; fail "$name: no window within 10 seconds"; }
  echo "$name: window after $((($(date +%s%N) - started) / 1000000)) ms"
  sleep 2
  import -window root "$OUT/$name.png"
  echo "$name: memory $(awk '/^VmRSS/ { print $2 " " $3 }' "/proc/$pid/status")"
  wmctrl -c "$TITLE"
  for _ in $(seq 1 100); do kill -0 "$pid" 2> /dev/null || break; sleep 0.1; done
  if kill -0 "$pid" 2> /dev/null; then kill -KILL "$pid"; fail "$name: still running 10 seconds after the window was closed"; fi
  wait "$pid" || code=$?
  cat "$log"
  [ "$code" = 0 ] || fail "$name: exit code $code"
  # Exactly these two lines: any warning from Qt, QML or the core fails the check.
  # shellcheck disable=SC2053 # the expected line may end in a wildcard
  [[ "$(cat "$log")" == $expected$'\nclosed: 0' ]] || fail "$name: unexpected output"
  ! pgrep -x qt-probe > /dev/null || fail "$name: a process was left behind"
}

for run in 1 2 3; do cycle "open-close-$run" "$HERE/fixtures/novel.json" 'core: ok=1 text=Das Haus am Siel – Größe & Straße'; done
cycle damaged-file "$HERE/fixtures/damaged.txt" "core: ok=0 text=invalid project file*"
echo 'The window opened and closed cleanly four times.'
