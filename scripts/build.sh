#!/usr/bin/env bash
set -euo pipefail

# Compute version from git tags.
# 1. Exact tag match (e.g. v1.2.3)
# 2. Describe with SHA suffix, stripping commit count (e.g. v1.2.3-g1a2b3c4)
# 3. Fall back to 'dev' if no tags exist
if APP_VERSION=$(git describe --tags --exact-match 2>/dev/null); then
  : # exact tag — use as-is
elif APP_VERSION=$(git describe --tags --abbrev=7 2>/dev/null | sed 's/-[0-9]*-g/-/'); then
  : # partial tag — stripped to vX.Y.Z-SHA
else
  APP_VERSION="dev"
fi

export APP_VERSION
echo "Building version: ${APP_VERSION}"

docker compose build "$@"
