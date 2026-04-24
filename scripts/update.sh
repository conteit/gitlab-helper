#!/usr/bin/env bash
set -euo pipefail

# update.sh — Check for newer Docker image versions, update, and rollback.
# Usage: ./update.sh <check|update [TAG]|rollback|history>
#
# Runtime files (created in the deployment directory):
#   .version-history  — Append-only log of all updates (TIMESTAMP FROM_TAG TO_TAG)
#   .previous-version — Single-line file with the TAG before the most recent update
#
# Prerequisites: docker CLI, docker-compose.yml in the current directory, .env with TAG=

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# ---------------------------------------------------------------------------
# Detect Docker version and choose compose command / file
# ---------------------------------------------------------------------------
DOCKER_VERSION=$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo "0.0.0")
DOCKER_MAJOR=$(echo "$DOCKER_VERSION" | cut -d. -f1)

if [[ "$DOCKER_MAJOR" -le 18 ]]; then
  COMPOSE_CMD="docker-compose"
  COMPOSE_FILE="docker-compose.legacy.yml"
else
  COMPOSE_CMD="docker compose"
  COMPOSE_FILE="docker-compose.yml"
fi

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
usage() {
  cat >&2 << 'USAGEEOF'
Usage: ./update.sh <command> [args]

Commands:
  check              Show current version and verify images exist in registry
  update <TAG>       Update to a specific image tag
  rollback           Rollback to the previous version
  history            Show version update history

Examples:
  ./update.sh check
  ./update.sh update v1.5.0
  ./update.sh rollback
  ./update.sh history
USAGEEOF
  exit 1
}

# Read the TAG value from .env
read_current_tag() {
  if [[ ! -f .env ]]; then
    echo "ERROR: .env file not found in the current directory." >&2
    exit 1
  fi
  local tag
  tag=$(grep '^TAG=' .env | head -1 | cut -d= -f2-)
  if [[ -z "$tag" ]]; then
    echo "ERROR: TAG is not set in .env." >&2
    exit 1
  fi
  echo "$tag"
}

# Extract the registry+repo prefix for a given service from docker-compose.yml
# Returns the full image name without the tag suffix (everything before the colon).
read_image_prefix() {
  local service="$1"
  local image_line
  image_line=$(grep -A 20 "^  ${service}:" "${COMPOSE_FILE}" | grep 'image:' | head -1 || true)
  if [[ -z "$image_line" ]]; then
    echo "ERROR: Could not find image for service '${service}' in ${COMPOSE_FILE}." >&2
    exit 1
  fi
  # Strip leading whitespace, 'image:', and the tag (everything from the last colon onward)
  echo "$image_line" | sed 's/.*image:[[:space:]]*//' | sed 's/:[^:]*$//'
}

# Test whether a specific image:tag exists in the registry using docker manifest inspect.
image_exists() {
  local ref="$1"
  docker manifest inspect "${ref}" > /dev/null 2>&1
}

# Validate that both backend and frontend images exist for a given tag.
validate_tag_images() {
  local tag="$1"
  local backend_prefix frontend_prefix

  backend_prefix=$(read_image_prefix "backend")
  frontend_prefix=$(read_image_prefix "frontend")

  echo "Validating images for tag ${tag}..."

  local ok=true

  if image_exists "${backend_prefix}:${tag}"; then
    echo "  backend  ${backend_prefix}:${tag}  OK"
  else
    echo "  backend  ${backend_prefix}:${tag}  NOT FOUND" >&2
    ok=false
  fi

  if image_exists "${frontend_prefix}:${tag}"; then
    echo "  frontend ${frontend_prefix}:${tag}  OK"
  else
    echo "  frontend ${frontend_prefix}:${tag}  NOT FOUND" >&2
    ok=false
  fi

  if [[ "$ok" != "true" ]]; then
    echo "ERROR: One or more images not found for tag '${tag}'. Aborting." >&2
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# check command
# ---------------------------------------------------------------------------
cmd_check() {
  if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "ERROR: ${COMPOSE_FILE} not found. Run this script from the deployment directory." >&2
    exit 1
  fi

  local current_tag
  current_tag=$(read_current_tag)

  echo "=== GitLab Helper — Version Check ==="
  echo "  Current TAG : ${current_tag}"
  echo "  Compose file: ${COMPOSE_FILE}"
  echo ""

  validate_tag_images "${current_tag}"

  echo ""
  echo "Current images are available in the registry."

  # Show running container digests if containers are up
  local backend_id frontend_id
  backend_id=$(${COMPOSE_CMD} -f "${COMPOSE_FILE}" ps -q backend 2>/dev/null || true)
  frontend_id=$(${COMPOSE_CMD} -f "${COMPOSE_FILE}" ps -q frontend 2>/dev/null || true)

  if [[ -n "$backend_id" || -n "$frontend_id" ]]; then
    echo ""
    echo "Running container image digests:"
    [[ -n "$backend_id" ]]  && docker inspect --format '  backend:  {{index .RepoDigests 0}}' "$backend_id" 2>/dev/null || true
    [[ -n "$frontend_id" ]] && docker inspect --format '  frontend: {{index .RepoDigests 0}}' "$frontend_id" 2>/dev/null || true
  fi

  echo ""
  echo "To update to a specific version: ./update.sh update <TAG>"
}

# ---------------------------------------------------------------------------
# update command
# ---------------------------------------------------------------------------
cmd_update() {
  local target_tag="${1:-}"

  if [[ -z "$target_tag" ]]; then
    echo "ERROR: A target TAG is required." >&2
    echo ""
    echo "Usage: ./update.sh update <TAG>" >&2
    echo ""
    echo "Example: ./update.sh update v1.5.0" >&2
    echo ""
    echo "Tip: Use './update.sh check' to verify the current version." >&2
    exit 1
  fi

  if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "ERROR: ${COMPOSE_FILE} not found. Run this script from the deployment directory." >&2
    exit 1
  fi

  if [[ ! -f "./deploy.sh" ]]; then
    echo "ERROR: deploy.sh not found. Run this script from the deployment directory." >&2
    exit 1
  fi

  local current_tag
  current_tag=$(read_current_tag)

  if [[ "$current_tag" == "$target_tag" ]]; then
    echo "Already on version ${target_tag}. Nothing to do."
    exit 0
  fi

  echo "=== GitLab Helper — Update ==="
  echo "  Current version : ${current_tag}"
  echo "  Target version  : ${target_tag}"
  echo ""

  # Validate images exist before touching anything
  validate_tag_images "${target_tag}"

  echo ""
  echo "Images validated. Proceeding with update..."

  # Stop running containers first (before changing .env)
  echo ""
  echo "Stopping current services..."
  ./deploy.sh down

  # Record version history
  local timestamp
  timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  echo "${timestamp} ${current_tag} ${target_tag}" >> .version-history
  echo "${current_tag}" > .previous-version

  # Update TAG in .env
  sed -i.bak "s/^TAG=.*/TAG=${target_tag}/" .env && rm -f .env.bak
  echo "TAG updated in .env: ${current_tag} -> ${target_tag}"

  # Start services with new version
  echo ""
  echo "Starting services..."
  ./deploy.sh up

  echo ""
  echo "=== Update Complete ==="
  echo "  Previous version : ${current_tag}"
  echo "  Current version  : ${target_tag}"
  echo ""
  echo "To rollback: ./update.sh rollback"
}

# ---------------------------------------------------------------------------
# rollback command
# ---------------------------------------------------------------------------
cmd_rollback() {
  if [[ ! -f .previous-version ]]; then
    echo "ERROR: No previous version found. Run './update.sh history' to check update history." >&2
    exit 1
  fi

  local previous_tag
  previous_tag=$(cat .previous-version)

  if [[ -z "$previous_tag" ]]; then
    echo "ERROR: .previous-version file is empty." >&2
    exit 1
  fi

  local current_tag
  current_tag=$(read_current_tag)

  echo "=== GitLab Helper — Rollback ==="
  echo "  Current version  : ${current_tag}"
  echo "  Rollback target  : ${previous_tag}"
  echo ""

  # Validate images still exist
  validate_tag_images "${previous_tag}"

  echo ""
  echo "Images validated. Proceeding with rollback..."

  # Stop running containers first (before changing .env)
  echo ""
  echo "Stopping current services..."
  ./deploy.sh down

  # Record rollback in history
  local timestamp
  timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  echo "${timestamp} ${current_tag} ${previous_tag} (rollback)" >> .version-history

  # Update .previous-version to point to what we're rolling back FROM
  # (enables rollback of a rollback)
  echo "${current_tag}" > .previous-version

  # Update TAG in .env
  sed -i.bak "s/^TAG=.*/TAG=${previous_tag}/" .env && rm -f .env.bak
  echo "TAG updated in .env: ${current_tag} -> ${previous_tag}"

  # Start services with previous version
  echo ""
  echo "Starting services..."
  ./deploy.sh up

  echo ""
  echo "=== Rollback Complete ==="
  echo "  Rolled back from : ${current_tag}"
  echo "  Current version  : ${previous_tag}"
}

# ---------------------------------------------------------------------------
# history command
# ---------------------------------------------------------------------------
cmd_history() {
  if [[ ! -f .version-history ]]; then
    echo "No update history found."
    exit 0
  fi

  echo "=== GitLab Helper — Update History ==="
  echo ""
  printf "%-24s %-20s %-20s %s\n" "TIMESTAMP" "FROM" "TO" "NOTES"
  printf "%-24s %-20s %-20s %s\n" "------------------------" "--------------------" "--------------------" "-------"

  while IFS= read -r line; do
    local ts from_tag to_tag notes
    ts=$(echo "$line" | awk '{print $1}')
    from_tag=$(echo "$line" | awk '{print $2}')
    to_tag=$(echo "$line" | awk '{print $3}')
    notes=$(echo "$line" | awk '{$1=$2=$3=""; print $0}' | xargs)
    printf "%-24s %-20s %-20s %s\n" "$ts" "$from_tag" "$to_tag" "$notes"
  done < .version-history
}

# ---------------------------------------------------------------------------
# Main dispatch
# ---------------------------------------------------------------------------
COMMAND="${1:-}"

case "$COMMAND" in
  check)
    cmd_check
    ;;
  update)
    cmd_update "${2:-}"
    ;;
  rollback)
    cmd_rollback
    ;;
  history)
    cmd_history
    ;;
  ""|--help|-h)
    usage
    ;;
  *)
    echo "ERROR: Unknown command: ${COMMAND}" >&2
    echo ""
    usage
    ;;
esac
