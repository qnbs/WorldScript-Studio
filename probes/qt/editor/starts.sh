#!/usr/bin/env bash
# The packed folder opens its window. usage: starts.sh <program>
set -euo pipefail
"$1" & probe=$!
timeout 20 xdotool search --sync --onlyvisible --name 'Qt editor probe'
kill "$probe"
