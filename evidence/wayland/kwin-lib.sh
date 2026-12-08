# Evidence only (#1323, #332), never merged: the lib.sh session with upstream KWin 6 nested in it (native packages
# of the runner, e.g. Ubuntu 26.04). sway stays the headless host (wayvnc input, grim capture); KWin runs fullscreen
# inside it with its own session bus, and the app connects to KWin's socket instead of sway's.
# Fails closed unless the app is connected to KWin's socket, has no connection to sway's, and is not a sway window.
# OFFX/OFFY shift every recorded click to the app window's position inside KWin.
# shellcheck shell=bash
# shellcheck source=evidence/wayland/lib.sh
. "$HERE/lib.sh"
OFFX="${OFFX:-0}"; OFFY="${OFFY:-0}"
PRIV=(sudo); [ "$LOCAL" = 1 ] && PRIV=()  # ss sees only the own processes without root; locally that is all of them
KBUS="unix:path=$XDG_RUNTIME_DIR/kwin-bus"; KBUSD=""; KWINP=""
eval "orig_$(declare -f fail)"
fail() { kill "$KWINP" "$KBUSD" 2>/dev/null; orig_fail "$@"; }
kwin_stop() { kill "$KWINP" 2>/dev/null; wait "$KWINP" 2>/dev/null; kill "$KBUSD" 2>/dev/null; wait "$KBUSD" 2>/dev/null; }

# Nested KWin 6.6 shows up in sway without an app_id; its title ("KDE Wayland Compositor WL-0 …") identifies it.
swaymsg 'for_window [title="^KDE Wayland Compositor"] floating disable, fullscreen enable' > /dev/null || fail "sway rule for KWin"
mkdir -p "$N/kwin-home/.config"
dbus-daemon --session --address="$KBUS" --nofork --nopidfile > "$N/kwin-bus.log" 2>&1 &
KBUSD=$!
for _ in $(seq 50); do [ -S "$XDG_RUNTIME_DIR/kwin-bus" ] && break; sleep 0.1; done
HOME="$N/kwin-home" XDG_CONFIG_HOME="$N/kwin-home/.config" DBUS_SESSION_BUS_ADDRESS="$KBUS" KWIN_COMPOSE=Q \
  QT_LOGGING_RULES='js.debug=true;kwin_scripting.debug=true' \
  kwin_wayland --wayland-display "$WAYLAND_DISPLAY" --socket wayland-kwin --width "${MODE%x*}" --height "${MODE#*x}" --no-lockscreen \
  > "$N/kwin.log" 2>&1 &
KWINP=$!
for _ in $(seq 300); do [ -S "$XDG_RUNTIME_DIR/wayland-kwin" ] && break; sleep 0.1; done
[ -S "$XDG_RUNTIME_DIR/wayland-kwin" ] || fail "KWin socket missing"
for _ in $(seq 100); do dbus-send --bus="$KBUS" --dest=org.freedesktop.DBus --print-reply / org.freedesktop.DBus.NameHasOwner string:org.kde.KWin 2>/dev/null | command grep -q "boolean true" && break; sleep 0.1; done
echo "nested $(kwin_wayland --version 2>&1 | tail -1)" >> "$N/steps.txt"

# Run a KWin script; its print() lines land in kwin.log with the given tag.
kwin_js() { # $1 tag, $2 script body
  local f="$XDG_RUNTIME_DIR/$1.js" id
  printf '%s\n' "$2" > "$f"
  id=$(dbus-send --bus="$KBUS" --dest=org.kde.KWin --print-reply /Scripting org.kde.kwin.Scripting.loadScript string:"$f" string:"$1" | awk '/int32/{print $2}')
  [ -n "$id" ] || { echo "kwin script $1 did not load" >> "$N/steps.txt"; return 1; }
  dbus-send --bus="$KBUS" --dest=org.kde.KWin --print-reply "/Scripting/Script$id" org.kde.kwin.Script.run > /dev/null
  sleep 1
  dbus-send --bus="$KBUS" --dest=org.kde.KWin --print-reply /Scripting org.kde.kwin.Scripting.unloadScript string:"$1" > /dev/null
}

eval "orig_$(declare -f start_app)"
start_app() { local phase="$1"; shift; orig_start_app "$phase" WAYLAND_DISPLAY=wayland-kwin "$@"; }

vnc() {
  local args=()
  while [ $# -gt 0 ]; do
    if [ "$1" = C ]; then args+=(move "$(px $(( $2 + OFFX )))" "$(px $(( $3 + OFFY )))" click 1); shift 3; else args+=("$1"); shift; fi
  done
  "$VNCDO" -s 127.0.0.1::5900 --delay 12 "${args[@]}" >> "$N/vncdo.log" 2>&1 || echo "vncdo failed: ${args[*]}" >> "$N/steps.txt"
}

stop_app() { # close through KWin, as a user would; record whether every process exits on its own
  local phase="$1" peak t0 left peers
  peak=$(( $(cat "$CG/memory.peak" 2>/dev/null || echo 0) / 1048576 ))
  swaymsg -t get_tree > "$N/tree-$phase.json"
  python3 -I -c 'import json,sys
def walk(n):
    yield n
    for c in n.get("nodes", []) + n.get("floating_nodes", []): yield from walk(c)
wins = [n for n in walk(json.load(open(sys.argv[1]))) if n.get("shell")]
app = any(n.get("app_id") == "worldscript-studio" for n in wins)
kwin = [n for n in wins if (n.get("name") or "").startswith("KDE Wayland Compositor")]
sys.exit(0 if not app and kwin and kwin[0].get("fullscreen_mode") == 1 else 1)' "$N/tree-$phase.json" \
    || fail "phase $phase: the app is a sway window, or KWin's window is missing or not fullscreen"
  # ss needs root on CI to attribute every socket (PRIV); the result file stays the runner's.
  peers=$("${PRIV[@]}" python3 -I "$HERE/peers.py" "$CG/cgroup.procs" "$XDG_RUNTIME_DIR/wayland-kwin" "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY")
  printf '%s\n' "$peers" > "$N/peers-$phase.txt"
  sed "s|$XDG_RUNTIME_DIR/||; s|^|$phase |" "$N/peers-$phase.txt" >> "$N/steps.txt"
  command grep -q "^app_on $XDG_RUNTIME_DIR/wayland-kwin: [^-]" "$N/peers-$phase.txt" || fail "phase $phase: no app process is connected to KWin"
  command grep -q "^app_on $XDG_RUNTIME_DIR/$WAYLAND_DISPLAY: -$" "$N/peers-$phase.txt" || fail "phase $phase: an app process is connected to sway"
  kwin_js "list-$phase" 'workspace.windowList().forEach(function (w) { print("WSW " + w.resourceClass + " frame=" + JSON.stringify(w.frameGeometry) + " client=" + JSON.stringify(w.clientGeometry)); });'
  t0=$(date +%s)
  kwin_js "close-$phase" 'workspace.windowList().forEach(function (w) { if (w.resourceClass == "worldscript-studio") w.closeWindow(); });'
  for _ in $(seq 200); do [ -z "$(cat "$CG/cgroup.procs" 2>/dev/null)" ] && break; sleep 0.1; done
  left=$(cat "$CG/cgroup.procs" 2>/dev/null | wc -l)
  echo "$phase unit_peak_mb=$peak close_to_exit_s=$(( $(date +%s) - t0 )) procs_left_after_close=$left $(tr '\n' ' ' < "$CG/memory.events" 2>/dev/null)" >> "$N/steps.txt"
  "${SYSCTL[@]}" stop "$UNIT.scope" 2>/dev/null; wait "$SAMPLER" 2>/dev/null; sleep 1
}
