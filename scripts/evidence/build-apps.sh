#!/usr/bin/env bash
# Builds one program per line of scripts/evidence/apps.txt: <name> <git ref>. Only the interface differs, so the Rust part is compiled once.
set -euo pipefail
ext=""; [ "${RUNNER_OS:-}" = Windows ] && ext=.exe
mkdir -p apps
tr -d '\r' < scripts/evidence/apps.txt > apps/list.txt
start=$(git rev-parse HEAD)
while read -r name ref; do
  # The interface comes from the ref; workflow and measuring scripts stay.
  git checkout -q "$ref" -- app components hooks services features contexts packages locales public index.css index.tsx App.tsx types.ts vite.config.ts
  build="pnpm run build"; [ -n "${READABLE:-}" ] && build="pnpm run build --minify false"
  pnpm exec tauri build --no-bundle --config "{\"build\":{\"beforeBuildCommand\":\"$build\"},\"bundle\":{\"createUpdaterArtifacts\":false}}" < /dev/null
  mkdir -p "apps/$name"
  cp "$(find target src-tauri/target -maxdepth 2 -path "*release/worldscript-studio$ext" 2>/dev/null | head -1)" "apps/$name/worldscript-studio$ext"
done < apps/list.txt
git checkout -q "$start" -- .
ls -la apps/*
