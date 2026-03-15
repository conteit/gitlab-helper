---
phase: quick-3
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - scripts/update.sh
  - scripts/build-release.sh
autonomous: true
must_haves:
  truths:
    - "User can check for newer image versions from the deployment directory"
    - "User can update to a newer version with a single command"
    - "User can rollback to the previous version if the update causes issues"
    - "The update script is automatically included in the dist zip"
  artifacts:
    - path: "scripts/update.sh"
      provides: "Version check, update, and rollback script"
    - path: "scripts/build-release.sh"
      provides: "Includes update.sh in dist zip"
  key_links:
    - from: "scripts/update.sh"
      to: ".env"
      via: "reads TAG and REGISTRY, writes TAG updates"
      pattern: "TAG="
    - from: "scripts/build-release.sh"
      to: "scripts/update.sh"
      via: "copies update.sh into staging archive"
      pattern: "update\\.sh"
---

<objective>
Create an update.sh script that checks for newer Docker image versions in the registry,
performs updates with automatic rollback tracking, and include it in the dist zip.

Purpose: Operators deploying via the dist zip currently must manually edit .env TAG and
restart. This script automates version checking, updating, and rollback.

Output: scripts/update.sh (the template script embedded in build-release.sh) and updated
build-release.sh that copies it into the archive.
</objective>

<execution_context>
@/Users/conteit/.claude/get-shit-done/workflows/execute-plan.md
@/Users/conteit/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@scripts/build-release.sh
@scripts/build.sh
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create update.sh script with check, update, and rollback commands</name>
  <files>scripts/update.sh</files>
  <action>
Create scripts/update.sh as a standalone shell script (will be copied into the dist zip).
The script operates from the deployment directory (same dir as docker-compose.yml, .env, deploy.sh).

Commands:
- `./update.sh check` — Check if newer images exist in the registry
- `./update.sh update [TAG]` — Update to a specific tag (or latest if omitted)
- `./update.sh rollback` — Rollback to the previous version
- `./update.sh history` — Show version history

Implementation details:

**Registry detection:**
- Extract the registry prefix from docker-compose.yml by grepping the image line
  (e.g., `grep 'image:' docker-compose.yml | head -1 | sed ...` to get the registry/repo prefix).
  The compose file bakes in the full registry path like `registry.example.com/myorg/gitlab-helper-backend:${TAG}`.
- Store extracted registry+repo in a variable (e.g., BACKEND_IMAGE, FRONTEND_IMAGE).

**Version check (`check`):**
- Use `docker manifest inspect` to test if a remote tag exists (works with most registries).
- Show current TAG from .env and indicate if both backend and frontend images exist for that tag.
- Since there is no standardized "list all tags" API across all registries, the check command
  should verify the CURRENT tag is still available and inform the user. For "latest available"
  detection, accept an explicit tag argument on `update`.
- Print current running version and image digests if containers are running.

**Update (`update [TAG]`):**
- Read current TAG from .env.
- If no TAG argument provided, print usage hint that a target tag is required
  (we cannot reliably enumerate registry tags across all registry types).
- Validate the target tag exists for BOTH backend and frontend images using `docker manifest inspect`.
- Save current state to .version-history (append-only file):
  format: `TIMESTAMP FROM_TAG TO_TAG` (one line per update).
- Also write .previous-version with just the previous TAG (for quick rollback).
- Update TAG in .env using sed.
- Run `./deploy.sh down && ./deploy.sh up` to apply.
- Print summary: previous version, new version, rollback command.

**Rollback (`rollback`):**
- Read .previous-version file. Error if it does not exist (no prior update).
- Validate the previous tag images still exist in registry.
- Perform same update flow but targeting the previous version.
- Update .previous-version to point to what we just rolled back FROM (so you can
  rollback a rollback).

**History (`history`):**
- Print .version-history file contents in a formatted table.
- If file does not exist, print "No update history found."

**Script conventions (match deploy.sh style):**
- `#!/usr/bin/env bash` + `set -euo pipefail`
- Auto-detect Docker version (same COMPOSE_CMD / COMPOSE_FILE logic as deploy.sh)
- Clear error messages with usage hints
- No external dependencies beyond docker CLI

**Files created/used at runtime (in deployment dir):**
- `.version-history` — append-only log of all updates
- `.previous-version` — single-line file with the last TAG before most recent update
- Both should be added to the generated .gitignore or README notes.
  </action>
  <verify>
    <automated>bash -n scripts/update.sh && echo "Syntax OK"</automated>
  </verify>
  <done>
scripts/update.sh exists, passes bash syntax check, supports check/update/rollback/history
commands, tracks version history in .version-history and .previous-version files.
  </done>
</task>

<task type="auto">
  <name>Task 2: Include update.sh in the dist zip via build-release.sh</name>
  <files>scripts/build-release.sh</files>
  <action>
In scripts/build-release.sh, add a new section (after the deploy.sh generation block, ~line 343)
that copies update.sh into the staging archive directory:

```bash
# ---------------------------------------------------------------------------
# 10d. Copy update.sh
# ---------------------------------------------------------------------------
cp "${PROJECT_ROOT}/scripts/update.sh" "${ARCHIVE_DIR}/update.sh"
chmod +x "${ARCHIVE_DIR}/update.sh"
echo "update.sh: copied"
```

Also update the README.md heredoc (section 12, the "Upgrading" section around line 647-652)
to document update.sh usage. Replace the current manual upgrade instructions with:

```
## Upgrading

Check your current version and update:

\`\`\`bash
./update.sh check              # Show current version and verify images
./update.sh update v1.5.0      # Update to a specific version
./update.sh rollback           # Rollback to previous version if needed
./update.sh history            # View update history
\`\`\`

For manual upgrades: update \`TAG\` in \`.env\`, then \`./deploy.sh down && ./deploy.sh up\`.

The SQLite database in \`sqlite_data\` volume persists across upgrades.
```

Finally, update the "Next steps" echo block at the end of build-release.sh to mention
update.sh is included in the archive.
  </action>
  <verify>
    <automated>grep -q "update.sh" scripts/build-release.sh && echo "update.sh referenced in build-release.sh"</automated>
  </verify>
  <done>
build-release.sh copies update.sh into the dist archive, the generated README documents
update.sh usage in the Upgrading section, and the final summary mentions update.sh.
  </done>
</task>

</tasks>

<verification>
- `bash -n scripts/update.sh` passes (valid shell syntax)
- `grep -c "update.sh" scripts/build-release.sh` returns at least 2 (copy + README reference)
- scripts/update.sh supports all four subcommands: check, update, rollback, history
- .version-history and .previous-version are documented in the script
</verification>

<success_criteria>
- update.sh script created with check, update, rollback, and history commands
- update.sh uses docker manifest inspect to validate tags before updating
- update.sh tracks previous version for rollback capability
- build-release.sh includes update.sh in the dist zip
- Generated README.md documents update.sh usage
</success_criteria>

<output>
After completion, create `.planning/quick/3-add-version-check-and-update-script-to-d/3-SUMMARY.md`
</output>
