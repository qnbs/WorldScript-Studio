#!/usr/bin/env bash
# Installs Playwright browsers and their system libraries on a GitHub-hosted Ubuntu runner.
# On 2026-12-16 packages.microsoft.com answered 403 to one runner (CI/CD run 49861811976 on main). `playwright install
# --with-deps` runs its own `apt-get update`, which fails on any unreachable source, so a source these jobs never install
# from failed the job while two other jobs with the same command passed.
# This job's ephemeral runner first sets aside the image's packages.microsoft.com apt sources (the browser libraries all
# come from Ubuntu; apt reads only *.list and *.sources files), then retries the install with a growing pause, for
# transient Ubuntu mirror or browser CDN errors. apt still verifies every index; no signature or transport setting changes.
# Usage: bash scripts/ci/playwright-install.sh <browser>...
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: playwright-install.sh <browser>..." >&2
  exit 2
fi

APT_ETC="${APT_INSTALL_ETC:-/etc/apt}"
ATTEMPTS=3
PAUSE_SECONDS=20

for file in "$APT_ETC"/sources.list.d/*.list "$APT_ETC"/sources.list.d/*.sources; do
  if [ -f "$file" ] && grep -q 'packages\.microsoft\.com' "$file"; then
    echo "Setting aside $file for this job: Playwright installs only Ubuntu packages"
    sudo mv "$file" "$file.disabled"
  fi
done

for attempt in $(seq 1 "$ATTEMPTS"); do
  if pnpm exec playwright install --with-deps "$@"; then
    exit 0
  fi
  if [ "$attempt" -lt "$ATTEMPTS" ]; then
    pause=$((attempt * PAUSE_SECONDS))
    echo "::warning::Playwright install attempt $attempt of $ATTEMPTS failed; retrying in ${pause}s"
    sleep "$pause"
  fi
done
echo "::error::Playwright install failed after $ATTEMPTS attempts"
exit 1
