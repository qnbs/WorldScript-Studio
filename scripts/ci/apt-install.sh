#!/usr/bin/env bash
# Installs apt packages on a GitHub-hosted Ubuntu runner without waiting out the job timeout on an
# unreachable mirror. On 2026-11-11 the runners could not resolve azure.archive.ubuntu.com,
# archive.ubuntu.com or security.ubuntu.com (actions/runner-images#15296), and `apt-get install`
# retried them until the 45-minute job timeout (tauri-build.yml dispatch 43037609935).
# The helper probes each candidate mirror's InRelease first, points this job's apt mirror list at one that
# answers, and moves on to the next one when the index or the packages do not arrive in time. Only this job's ephemeral runner changes. apt still verifies every index
# against the Ubuntu archive keyring; no signature or transport setting is touched.
# Usage: bash scripts/ci/apt-install.sh <package>...
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: apt-install.sh <package>..." >&2
  exit 2
fi

APT_ETC="${APT_INSTALL_ETC:-/etc/apt}"
# The image default, Canonical's primary archive, then an official Ubuntu mirror outside ubuntu.com over HTTPS.
CANDIDATES=(http://azure.archive.ubuntu.com/ubuntu https://archive.ubuntu.com/ubuntu https://mirrors.edge.kernel.org/ubuntu)
# Worst case 3 x (20 s probe + 60 s update + 120 s download + 2 x 10 s kill grace) + 180 s install + 10 s kill grace = 850 s, inside the 15-minute step cap.
PROBE_SECONDS=20
UPDATE_SECONDS=60
DOWNLOAD_SECONDS=120
INSTALL_SECONDS=180
KILL_SECONDS=10
APT_OPTIONS=(-o Acquire::Retries=3 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30)
CODENAME="$(sed -n 's/^VERSION_CODENAME=//p' /etc/os-release)"
if [ -z "$CODENAME" ]; then
  echo "::error::cannot read VERSION_CODENAME from /etc/os-release"
  exit 1
fi

CURRENT="${CANDIDATES[0]}"
UPDATE_LOG="$(mktemp)"
trap 'rm -f "$UPDATE_LOG"' EXIT

use_mirror() {
  local mirror="$1" file
  [ "$mirror" = "$CURRENT" ] && return 0
  # Current images read their Ubuntu sources through mirror+file:/etc/apt/apt-mirrors.txt; older ones name the azure mirror directly.
  if [ -f "$APT_ETC/apt-mirrors.txt" ]; then
    printf '%s/\n' "$mirror" | sudo tee "$APT_ETC/apt-mirrors.txt" > /dev/null
  fi
  for file in "$APT_ETC/sources.list" "$APT_ETC"/sources.list.d/*.list "$APT_ETC"/sources.list.d/*.sources; do
    if [ -f "$file" ]; then
      sudo sed -i "s|$CURRENT|$mirror|g" "$file"
    fi
  done
  CURRENT="$mirror"
}

# Runs apt-get within a time limit, names a failure at the given level and returns its status.
bounded_apt() {
  local level="$1" seconds="$2" status=0
  shift 2
  sudo timeout --kill-after="$KILL_SECONDS" "$seconds" apt-get "${APT_OPTIONS[@]}" "$@" || status=$?
  if [ "$status" -eq 124 ] || [ "$status" -eq 137 ]; then
    echo "::$level::apt-get $1 did not finish within ${seconds}s (mirror $CURRENT)"
  elif [ "$status" -ne 0 ]; then
    echo "::$level::apt-get $1 failed with exit code $status (mirror $CURRENT)"
  fi
  return "$status"
}

# apt-get update exits 0 after a failed index fetch. A failed Ubuntu index rejects the mirror instead of installing from stale lists;
# a failed third-party list the image ships (packages.microsoft.com, for example) only warns, because the packages come from Ubuntu.
UBUNTU_INDEX='mirror\+file:|ubuntu\.com/ubuntu|mirrors\.edge\.kernel\.org/ubuntu'
fresh_index() {
  local failed_fetches
  bounded_apt warning "$UPDATE_SECONDS" update 2>&1 | tee "$UPDATE_LOG" || return 1
  failed_fetches="$(grep -E '^[WE]: Failed to fetch ' "$UPDATE_LOG" || true)"
  if grep -qE "$UBUNTU_INDEX" <<< "$failed_fetches"; then
    echo "::warning::apt-get update could not fetch an Ubuntu index (mirror $CURRENT)"
    return 1
  fi
  if [ -n "$failed_fetches" ]; then
    echo "::warning::apt-get update could not fetch a non-Ubuntu source; continuing on the current Ubuntu indexes: $(head -n 1 <<< "$failed_fetches")"
  fi
}

# A mirror can answer the probe and still stall in the middle of a download (2026-12-23, ci.yml run 51444197424, attempt 4).
# Only downloads are repeated on the next mirror: they change nothing on the system, and finished packages stay in apt's cache.
READY=false
for candidate in "${CANDIDATES[@]}"; do
  status=0
  curl --silent --show-error --fail --max-time "$PROBE_SECONDS" --output /dev/null "$candidate/dists/$CODENAME/InRelease" || status=$?
  if [ "$status" -ne 0 ]; then
    echo "::warning::apt mirror $candidate did not answer (curl exit $status)"
    continue
  fi
  use_mirror "$candidate"
  echo "apt mirror for this job: $candidate"
  if fresh_index && bounded_apt warning "$DOWNLOAD_SECONDS" install -y --download-only "$@"; then
    READY=true
    break
  fi
done
if [ "$READY" != true ]; then
  echo "::error::no apt mirror delivered the packages (${CANDIDATES[*]}); stopping instead of waiting for the job timeout"
  exit 1
fi
bounded_apt error "$INSTALL_SECONDS" install -y "$@"
