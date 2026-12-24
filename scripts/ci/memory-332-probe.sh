#!/usr/bin/env bash
# Evidence only: memory and CPU of the packaged desktop app for ten minutes after the demo project was opened.
set -u
mkdir -p probe
openbox & sleep 2
APP=$(dpkg -L "$(dpkg-deb -f pkg/*.deb Package)" | grep -m1 '^/usr/bin/.')
"$APP" > probe/app.log 2>&1 & PID=$!
shot() { import -window root "probe/$1.png"; }
sleep 30; shot 1-started
xdotool mousemove 340 705 click 1; sleep 30; shot 2-project
WIN=$(xdotool search --onlyvisible --name 'WorldScript Studio' | head -1)
[ "$PLACE" = background ] && xdotool windowminimize "$WIN"
echo "seconds,web_mb,app_mb,web_cpu_s,web_threads,web_pid" > probe/memory.csv
START=$SECONDS
while [ $((SECONDS - START)) -le 600 ]; do
  WEB=$(pgrep -f WebKitWebProcess | head -1)
  mb() { awk '/^VmRSS/{r=$2}/^VmSwap/{s=$2}END{printf "%d",(r+s)/1024}' "/proc/$1/status" 2>/dev/null; }
  echo "$((SECONDS - START)),$(mb "$WEB"),$(mb $PID),$(awk '{print ($14+$15)/100}' "/proc/$WEB/stat" 2>/dev/null),$(ls "/proc/$WEB/task" 2>/dev/null | wc -l),$WEB" >> probe/memory.csv
  sleep 10
done
[ "$PLACE" = background ] && { shot 3-minimized; xdotool windowactivate "$WIN"; sleep 5; }
shot 4-end; awk 'NR==1||NR%6==2' probe/memory.csv
kill $PID; exit 0
