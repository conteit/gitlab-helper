---
phase: quick-3
plan: "01"
subsystem: scripts/deployment
tags: [deployment, update, versioning, docker, dist]
dependency_graph:
  requires: []
  provides: [update-script, dist-update-script]
  affects: [dist-zip, build-release]
tech_stack:
  added: []
  patterns: [bash-heredoc, docker-manifest-inspect, sed-env-update, append-only-log]
key_files:
  created:
    - scripts/update.sh
  modified:
    - scripts/build-release.sh
decisions:
  - "Use docker manifest inspect for tag validation — works across all registry types without a tags-list API"
  - "Require explicit TAG argument on update command — cannot reliably enumerate all registry tags across providers"
  - "Track .previous-version as a single-line file and .version-history as append-only log — simple, portable, no external dependencies"
  - "Rollback of rollback supported by swapping .previous-version to the tag being rolled back from"
metrics:
  duration: "~5 minutes"
  completed_date: "2026-03-15"
  tasks_completed: 2
  files_created: 1
  files_modified: 1
---

# Quick Task 3: Add version-check and update script to dist zip — Summary

**One-liner:** Bash update.sh with check/update/rollback/history using `docker manifest inspect` for cross-registry tag validation, bundled into the release dist zip.

## What Was Built

### scripts/update.sh

A standalone shell script placed in the deployment directory alongside `docker-compose.yml`, `.env`, and `deploy.sh`. Supports four subcommands:

- **check** — Reads `TAG` from `.env`, extracts image prefixes from `docker-compose.yml` by parsing the `image:` line for backend/frontend services, validates both images exist via `docker manifest inspect`, and optionally shows running container digests.
- **update `<TAG>`** — Validates target images, writes `TIMESTAMP FROM TO` to `.version-history` (append-only), writes previous tag to `.previous-version`, updates `TAG=` in `.env` via `sed`, then calls `./deploy.sh down && ./deploy.sh up`.
- **rollback** — Reads `.previous-version`, validates previous images exist, performs the same update flow targeting the previous tag, and swaps `.previous-version` to the tag being rolled back from (enables chained rollbacks).
- **history** — Prints `.version-history` as a formatted table; gracefully handles no-history case.

Script conventions match `deploy.sh`: `#!/usr/bin/env bash`, `set -euo pipefail`, auto-detects Docker version to choose compose command (`docker compose` vs `docker-compose`) and compose file (`docker-compose.yml` vs `docker-compose.legacy.yml`). No external dependencies beyond the Docker CLI.

### scripts/build-release.sh changes

- Added **section 10d** after the `deploy.sh` generation block: copies `scripts/update.sh` into the staging archive and sets executable bit.
- Updated the **generated README.md Upgrading section** (inside the heredoc) to show `update.sh` usage examples, replacing the previous two-step manual instructions.
- Added an **"Included in archive"** note to the final Next steps echo block so operators are reminded of update.sh.

## Verification

| Check | Result |
|-------|--------|
| `bash -n scripts/update.sh` | PASS |
| `grep -c "update.sh" scripts/build-release.sh` returns >= 2 | PASS (9 references) |
| All four subcommands present (check/update/rollback/history) | PASS |
| `.version-history` and `.previous-version` tracked | PASS |

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

- [x] `scripts/update.sh` exists and is executable
- [x] `scripts/build-release.sh` references update.sh (section 10d + README + Next steps)
- [x] Commits 511c7d3 and 38dd523 exist

## Self-Check: PASSED
