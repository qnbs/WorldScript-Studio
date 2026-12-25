#!/usr/bin/env bash
set -euo pipefail
ext=""; [ "${RUNNER_OS:-}" = Windows ] && ext=.exe
here=$(pwd); [ -n "$ext" ] && here=$(pwd -W | tr / '\\')
wipe() { rm -rf ~/.local/share/com.worldscript.studio ~/.config/com.worldscript.studio ~/.cache/com.worldscript.studio ~/.local/share/worldscript-studio ~/.cache/worldscript-studio; [ -n "$ext" ] && rm -rf "$APPDATA/com.worldscript.studio" "$LOCALAPPDATA/com.worldscript.studio"; true; }
for words in "$WORDS"; do
  while read -r name ref; do
    wipe
    if [ -n "$ext" ]; then exe="$here\\apps\\$name\\worldscript-studio.exe"; else exe="$here/apps/$name/worldscript-studio"; fi
    node scripts/evidence/tauri-typing.mjs "$exe" "out/$name-$words" "$1, $name ($ref)" "$words" "${MODE:-}" < /dev/null | tee -a out/summary.md
  done < apps/list.txt
done
cat out/summary.md >> "$GITHUB_STEP_SUMMARY"
