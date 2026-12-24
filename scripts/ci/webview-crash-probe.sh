#!/usr/bin/env bash
# Evidence only: ends the real web process of the desktop app twice and records what the window shows.
set -u
mkdir -p probe
export LANG=de_DE.UTF-8 WEBKIT_DISABLE_COMPOSITING_MODE=1
openbox & sleep 2
APP=src-tauri/target/debug/worldscript-studio; [ -x "$APP" ] || APP=$(find src-tauri/target target -maxdepth 2 -type f -perm -u+x -name 'worldscript*' | head -1)
"$APP" > probe/app.log 2>&1 & PID=$!
web() { pgrep -f WebKitWebProcess | sort | tr '\n' ' '; }
shot() { import -window root "probe/$1.png"; echo "$1 web=$(web) app=$(kill -0 $PID && echo alive) windows=$(xdotool search --onlyvisible --name '.' getwindowname %@ 2>/dev/null | sort -u | tr '\n' '|')" | tee -a probe/steps.txt; }
sleep 40; shot 1-started
LOCKS="$HOME/.local/share/com.worldscript.studio/project-locks"; mkdir -p "$LOCKS"; : > "$LOCKS/interrupted-save.lock"
locks() { echo "locks: $(ls "$LOCKS" | tr '\n' ' ')" | tee -a probe/steps.txt; }
locks; pkill -KILL -f WebKitWebProcess; sleep 30; shot 2-after-first-end; locks
pkill -KILL -f WebKitWebProcess; sleep 15; shot 3-after-second-end
sleep 10; shot 4-later; grep -a '\[webview\]' probe/app.log | tee -a probe/steps.txt
kill $PID; exit 0
