#!/usr/bin/env bash
set -euo pipefail

# build-release.sh — Full release pipeline: Docker image build/tag/push + deployment ZIP generation.
# Usage: scripts/build-release.sh [--registry REGISTRY] [--tag TAG] [--platform PLATFORM]
# Produces: dist/gitlab-helper-<version>.zip
# Note: host port is a deployment-time concern; set PORT=<n> when running docker compose.

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# ---------------------------------------------------------------------------
# 1. CLI flag parsing
# ---------------------------------------------------------------------------
REGISTRY=""
TAG=""
PLATFORM=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --registry)  REGISTRY="$2";  shift 2 ;;
    --tag)       TAG="$2";       shift 2 ;;
    --platform)  PLATFORM="$2";  shift 2 ;;
    --help|-h)
      echo "Usage: $(basename "$0") [--registry REGISTRY] [--tag TAG] [--platform PLATFORM]"
      echo ""
      echo "  --registry  Docker registry (e.g. registry.example.com/myorg)  [required]"
      echo "  --tag       Docker image tag (default: computed from git describe)"
      echo "  --platform  Target platform (e.g. linux/amd64, linux/arm64)"
      exit 0
      ;;
    *) echo "ERROR: Unknown flag: $1" >&2; exit 1 ;;
  esac
done

# Interactive fallback only when running in a terminal
if [[ -z "$REGISTRY" ]]; then
  if [[ -t 0 ]]; then
    read -r -p "Docker registry (e.g. registry.example.com/myorg): " REGISTRY
  else
    echo "ERROR: --registry is required in non-interactive mode" >&2
    exit 1
  fi
fi

# ---------------------------------------------------------------------------
# 2. Clean working tree guard (after flag parsing so --help works dirty)
# ---------------------------------------------------------------------------
cd "$PROJECT_ROOT"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "ERROR: Working tree has uncommitted changes. Commit or stash before releasing." >&2
  git status --short >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# 3. Version computation (reused from scripts/build.sh)
# ---------------------------------------------------------------------------
if APP_VERSION=$(git describe --tags --exact-match 2>/dev/null); then
  : # exact tag — use as-is (e.g. v1.1.0)
elif APP_VERSION=$(git describe --tags --abbrev=7 2>/dev/null | sed 's/-[0-9]*-g/-/'); then
  : # partial tag — stripped to vX.Y.Z-SHA (e.g. v1.0-b60bcf2)
else
  APP_VERSION="dev"
fi

# TAG defaults to the computed version; --tag overrides for custom tagging scenarios
TAG="${TAG:-${APP_VERSION}}"

ARCHIVE_NAME="gitlab-helper-${APP_VERSION}"
ZIP_PATH="${PROJECT_ROOT}/dist/${ARCHIVE_NAME}.zip"

if [[ -n "$PLATFORM" ]]; then
  export DOCKER_DEFAULT_PLATFORM="${PLATFORM}"
fi

echo ""
echo "=== GitLab Helper Release Pipeline ==="
echo "  Version : ${APP_VERSION}"
echo "  Registry: ${REGISTRY}"
echo "  Tag     : ${TAG}"
[[ -n "$PLATFORM" ]] && echo "  Platform: ${PLATFORM}"
echo "  Archive : ${ZIP_PATH}"
echo ""

# ---------------------------------------------------------------------------
# 4. Docker build, tag, push
# ---------------------------------------------------------------------------
IMAGE_BACKEND="${REGISTRY}/gitlab-helper-backend:${TAG}"
IMAGE_FRONTEND="${REGISTRY}/gitlab-helper-frontend:${TAG}"

echo "--- Building Docker images ---"
IMAGE_BACKEND="${IMAGE_BACKEND}" IMAGE_FRONTEND="${IMAGE_FRONTEND}" APP_VERSION="${TAG}" docker compose build
echo "Built: ${IMAGE_BACKEND}"
echo "Built: ${IMAGE_FRONTEND}"

echo ""
echo "--- Pushing images ---"
docker push "${IMAGE_BACKEND}"
docker push "${IMAGE_FRONTEND}"
echo "Push complete"

# ---------------------------------------------------------------------------
# 5. Staging directory setup
# ---------------------------------------------------------------------------
STAGING_DIR=$(mktemp -d)
trap 'rm -rf "$STAGING_DIR"' EXIT

ARCHIVE_DIR="${STAGING_DIR}/${ARCHIVE_NAME}"
mkdir -p "${ARCHIVE_DIR}/secrets"

echo ""
echo "--- Generating deployment archive ---"

# ---------------------------------------------------------------------------
# 6. Generate production docker-compose.yml via heredoc
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/docker-compose.yml" << EOF
services:
  frontend:
    image: ${REGISTRY}/gitlab-helper-frontend:\${TAG}
    restart: unless-stopped
    ports:
      - "\${PORT:-80}:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      # - ./tls:/etc/nginx/ssl/:ro
    depends_on:
      - backend
    deploy:
      restart_policy:
        condition: on-failure

  backend:
    image: ${REGISTRY}/gitlab-helper-backend:\${TAG}
    restart: unless-stopped
    secrets:
      - gitlab_token
    volumes:
      - ./config.yaml:/app/config.yaml:ro
      - sqlite_data:/app/data
    environment:
      - SQLITE_PATH=/app/data/app.db
      - SESSION_SECRET=\${SESSION_SECRET}
      - LDAP_BIND_DN=\${LDAP_BIND_DN}
      - LDAP_BIND_PASSWORD=\${LDAP_BIND_PASSWORD}
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s
    deploy:
      restart_policy:
        condition: on-failure

secrets:
  gitlab_token:
    file: ./secrets/gitlab_token

volumes:
  sqlite_data:
EOF

# ---------------------------------------------------------------------------
# 6b. Generate legacy docker-compose for Docker Compose v1 (format 3.2)
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/docker-compose.legacy.yml" << EOF
version: "3.2"

services:
  frontend:
    image: ${REGISTRY}/gitlab-helper-frontend:\${TAG}
    restart: unless-stopped
    ports:
      - "\${PORT:-80}:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      # - ./tls:/etc/nginx/ssl/:ro
    depends_on:
      - backend

  backend:
    image: ${REGISTRY}/gitlab-helper-backend:\${TAG}
    restart: unless-stopped
    secrets:
      - gitlab_token
    volumes:
      - ./config.yaml:/app/config.yaml:ro
      - sqlite_data:/app/data
    environment:
      - SQLITE_PATH=/app/data/app.db
      - SESSION_SECRET=\${SESSION_SECRET}
      - LDAP_BIND_DN=\${LDAP_BIND_DN}
      - LDAP_BIND_PASSWORD=\${LDAP_BIND_PASSWORD}
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://127.0.0.1:3000/api/health"]
      interval: 30s
      timeout: 5s
      retries: 3

secrets:
  gitlab_token:
    file: ./secrets/gitlab_token

volumes:
  sqlite_data:
EOF

# ---------------------------------------------------------------------------
# 7. Validate generated compose (create stub .env first, remove after)
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/.env" << STUBEOF
TAG=placeholder
SESSION_SECRET=placeholder_for_validation_only
LDAP_BIND_DN=
LDAP_BIND_PASSWORD=
STUBEOF

echo "Validating generated docker-compose.yml..."
if ! docker compose -f "${ARCHIVE_DIR}/docker-compose.yml" config --quiet 2>&1; then
  echo "ERROR: Generated docker-compose.yml is invalid" >&2
  exit 1
fi
echo "Compose validation (modern): OK"

if command -v docker-compose &>/dev/null; then
  echo "Validating generated docker-compose.legacy.yml..."
  if ! docker-compose -f "${ARCHIVE_DIR}/docker-compose.legacy.yml" config --quiet 2>&1; then
    echo "ERROR: Generated docker-compose.legacy.yml is invalid" >&2
    exit 1
  fi
  echo "Compose validation (legacy): OK"
else
  echo "Skipping legacy compose validation (docker-compose v1 not found)"
fi

rm -f "${ARCHIVE_DIR}/.env"

# ---------------------------------------------------------------------------
# 8. Generate config.example.yaml
# ---------------------------------------------------------------------------
cp "${PROJECT_ROOT}/config.yaml.example" "${ARCHIVE_DIR}/config.example.yaml"
echo "config.example.yaml: copied"

# ---------------------------------------------------------------------------
# 9. Generate secrets skeleton
# ---------------------------------------------------------------------------
printf 'REPLACE_WITH_YOUR_GITLAB_TOKEN\n' > "${ARCHIVE_DIR}/secrets/gitlab_token"
echo "secrets/gitlab_token: skeleton created"

# ---------------------------------------------------------------------------
# 10. Copy nginx.conf
# ---------------------------------------------------------------------------
cp "${PROJECT_ROOT}/frontend/nginx.conf" "${ARCHIVE_DIR}/nginx.conf"
echo "nginx.conf: copied"

# ---------------------------------------------------------------------------
# 10b. Generate tls/ directory with README
# ---------------------------------------------------------------------------
mkdir -p "${ARCHIVE_DIR}/tls"

cat > "${ARCHIVE_DIR}/tls/README.txt" << 'TLSEOF'
TLS Certificate Directory
=========================

Place your TLS certificate and key files in this directory:

  tls/cert.pem     — Full certificate chain (PEM format)
  tls/key.pem      — Private key (PEM format)

To enable TLS, uncomment the TLS volume in docker-compose.yml (or
docker-compose.legacy.yml):

  volumes:
    - ./tls:/etc/nginx/ssl/:ro

Then update nginx.conf to listen on 443 with ssl and reference:

  ssl_certificate     /etc/nginx/ssl/cert.pem;
  ssl_certificate_key /etc/nginx/ssl/key.pem;

Make sure to also update app.base_url in config.yaml to your HTTPS URL.
TLSEOF

echo "tls/README.txt: generated"

# ---------------------------------------------------------------------------
# 10c. Generate deploy.sh
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/deploy.sh" << 'DEPLOYEOF'
#!/usr/bin/env bash
set -euo pipefail

# deploy.sh — Start or stop GitLab Helper with automatic Docker version detection.
# Usage: ./deploy.sh up | down

ACTION="${1:-}"
if [[ "$ACTION" != "up" && "$ACTION" != "down" ]]; then
  echo "Usage: ./deploy.sh up | down" >&2
  exit 1
fi

# --- Detect Docker version and choose compose command / file ---
DOCKER_VERSION=$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo "0.0.0")
DOCKER_MAJOR=$(echo "$DOCKER_VERSION" | cut -d. -f1)

if [[ "$DOCKER_MAJOR" -le 18 ]]; then
  COMPOSE_CMD="docker-compose"
  COMPOSE_FILE="docker-compose.legacy.yml"
  echo "Detected Docker $DOCKER_VERSION — using legacy docker-compose with $COMPOSE_FILE"
else
  COMPOSE_CMD="docker compose"
  COMPOSE_FILE="docker-compose.yml"
  echo "Detected Docker $DOCKER_VERSION — using Docker Compose v2 with $COMPOSE_FILE"
fi

# --- First-run: generate SESSION_SECRET if missing ---
if [[ ! -f .env ]] || ! grep -q '^SESSION_SECRET=.\+' .env; then
  echo "Generating SESSION_SECRET..."
  SESSION_SECRET=$(openssl rand -hex 32)
  if [[ -f .env ]]; then
    # Remove empty SESSION_SECRET line if present, then append
    sed -i.bak '/^SESSION_SECRET=/d' .env && rm -f .env.bak
  fi
  echo "SESSION_SECRET=${SESSION_SECRET}" >> .env
  echo "SESSION_SECRET written to .env"
fi

# --- Run compose ---
if [[ "$ACTION" == "up" ]]; then
  $COMPOSE_CMD -f "$COMPOSE_FILE" up -d
elif [[ "$ACTION" == "down" ]]; then
  $COMPOSE_CMD -f "$COMPOSE_FILE" down
fi
DEPLOYEOF

chmod +x "${ARCHIVE_DIR}/deploy.sh"
echo "deploy.sh: generated"

# ---------------------------------------------------------------------------
# 10d. Copy update.sh
# ---------------------------------------------------------------------------
cp "${PROJECT_ROOT}/scripts/update.sh" "${ARCHIVE_DIR}/update.sh"
chmod +x "${ARCHIVE_DIR}/update.sh"
echo "update.sh: copied"

# ---------------------------------------------------------------------------
# 11. Generate .env
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/.env" << ENVEOF
# Auto-generated by build-release.sh — customize as needed
# NEVER commit this file to version control
TAG=${TAG}
SQLITE_PATH=/app/data/app.db
LDAP_BIND_DN=
LDAP_BIND_PASSWORD=
ENVEOF

echo ".env: generated (SESSION_SECRET will be auto-created by deploy.sh on first run)"

# ---------------------------------------------------------------------------
# 12. Generate README.md
# ---------------------------------------------------------------------------
cat > "${ARCHIVE_DIR}/README.md" << 'READMEEOF'
# GitLab Helper — Deployment Guide

GitLab Helper enables developers to safely trigger specific GitLab pipeline actions
without needing elevated GitLab permissions, with full audit trail and access control.

## Prerequisites

- Docker Engine 17.12+ (legacy) or 20.10+ (recommended)
- A GitLab Personal Access Token with `api` scope

## Quick Start

**Step 1: Configure the application**

```bash
cp config.example.yaml config.yaml
```

Edit `config.yaml` and set at minimum:

```yaml
app:
  base_url: "https://your-domain.example.com"   # Public URL users will access

gitlab:
  base_url: https://gitlab.example.com           # Your GitLab instance URL
```

**Step 2: Set your GitLab token**

```bash
echo "glpat-YOUR_TOKEN" > secrets/gitlab_token
chmod 600 secrets/gitlab_token
```

**Step 3: Start the application**

```bash
./deploy.sh up
```

The deploy script automatically detects your Docker version and uses the appropriate
compose file. On first run it generates a `SESSION_SECRET` in `.env`.

The application will be available at `http://your-server-ip` on port 80 (default).
To use a different host port, set `PORT` in `.env` before starting.

On first startup, an admin password is printed to the logs:

```bash
docker compose logs backend | grep "Admin password"
```

To stop the application:

```bash
./deploy.sh down
```

---

## Legacy Docker Support

If your Docker Engine version is 18.x or older, `deploy.sh` automatically uses
`docker-compose` (v1) with `docker-compose.legacy.yml`. This file uses Compose
format 3.2 and omits features unsupported by older Docker versions.

You can also invoke docker-compose directly:

```bash
docker-compose -f docker-compose.legacy.yml up -d
docker-compose -f docker-compose.legacy.yml down
```

---

## Configuration Reference

### config.yaml

| Field | Description | Default |
|-------|-------------|---------|
| `app.base_url` | Public URL (used for links) | `http://localhost` |
| `app.log_level` | Log level: `trace\|debug\|info\|warn\|error\|fatal` | `info` |
| `admin.username` | Admin account username | `admin` |
| `session.duration_minutes` | Session inactivity timeout | `120` |
| `password_policy.min_length` | Minimum password length | `12` |
| `self_registration.enabled` | Allow users to self-register | `true` |
| `gitlab.base_url` | GitLab instance URL | *(required)* |
| `ldap.enabled` | Enable LDAP authentication | `false` |

### .env Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `TAG` | Docker image tag (set at build time) | Yes |
| `SESSION_SECRET` | Cookie signing secret (auto-generated by `deploy.sh`) | Yes |
| `SQLITE_PATH` | SQLite database file path | Yes |
| `LDAP_BIND_DN` | LDAP bind distinguished name | No |
| `LDAP_BIND_PASSWORD` | LDAP bind password | No |

### secrets/gitlab_token

Plain text file containing your GitLab Personal Access Token. Required scopes: `api`.

Generate at: **GitLab → User Settings → Access Tokens**

---

## Nginx Customization

The `nginx.conf` file is mounted into the frontend container as a volume. You can
edit it directly to customize proxy settings, add headers, or change listen ports.
Changes take effect after restarting the frontend container:

```bash
./deploy.sh down && ./deploy.sh up
```

---

## LDAP Configuration

To enable LDAP authentication, set `ldap.enabled: true` in `config.yaml`:

```yaml
ldap:
  enabled: true
  url: "ldap://your-ldap-server:389"
  search_base: "dc=example,dc=com"
  search_filter: "(sAMAccountName={{username}})"
  username_attribute: "sAMAccountName"   # Use "uid" for OpenLDAP
  display_name_attribute: "cn"
```

LDAP bind credentials are provided via environment variables (add to `.env`):

```bash
LDAP_BIND_DN=cn=reader,dc=example,dc=com
LDAP_BIND_PASSWORD=your-bind-password
```

---

## TLS / HTTPS

### Option A: Built-in TLS (certificate in container)

1. Place your certificate and key in the `tls/` directory (see `tls/README.txt`):

   ```
   tls/cert.pem     — Full certificate chain
   tls/key.pem      — Private key
   ```

2. Uncomment the TLS volume in `docker-compose.yml` (or `docker-compose.legacy.yml`):

   ```yaml
   volumes:
     - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
     - ./tls:/etc/nginx/ssl/:ro    # <-- uncomment this line
   ```

3. Update `nginx.conf` to listen on 443 with SSL:

   ```nginx
   listen 443 ssl;
   ssl_certificate     /etc/nginx/ssl/cert.pem;
   ssl_certificate_key /etc/nginx/ssl/key.pem;
   ```

4. Update `app.base_url` in `config.yaml` to your HTTPS URL.

### Option B: External reverse proxy

Place a reverse proxy (nginx, Caddy, Traefik) in front of the container and forward
traffic to the published port.

**Example Caddy configuration:**

```
your-domain.example.com {
  reverse_proxy localhost:80
}
```

**Example nginx reverse proxy snippet:**

```nginx
server {
    listen 443 ssl;
    server_name your-domain.example.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:80;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

Update `app.base_url` in `config.yaml` to your HTTPS URL after adding TLS.

---

## Docker Swarm Deployment

For Swarm mode, use `docker stack deploy` with externally-managed secrets.

**1. Create the Swarm secret:**

```bash
echo "glpat-YOUR_TOKEN" | docker secret create gitlab_token -
```

**2. Update `docker-compose.yml` to use external secrets:**

```yaml
secrets:
  gitlab_token:
    external: true
```

**3. Deploy the stack:**

```bash
docker stack deploy -c docker-compose.yml gitlab-helper
```

**Note:** Docker Stack ignores the `restart:` key and uses `deploy.restart_policy` instead.
Both are included in the compose file for compatibility.

---

## Troubleshooting

**Application won't start — missing config**

```bash
docker compose logs backend
```

Look for `config.yaml` parsing errors or missing required fields.

**"Unauthorized" on all API calls**

Verify `SESSION_SECRET` in `.env` is set and the application was restarted after any changes.

**GitLab API calls fail**

Check the GitLab token in `secrets/gitlab_token`:
- Token must have `api` scope
- Token must not be expired
- `gitlab.base_url` in config.yaml must match your GitLab instance URL

**Containers restart in a loop**

```bash
docker compose logs --tail=50 backend
```

Common causes: malformed `config.yaml`, missing `secrets/gitlab_token`, or database permission issues.

**Database permission error**

Ensure the `sqlite_data` volume is writable. If using a bind mount, set correct permissions:

```bash
mkdir -p data && chmod 755 data
```

**Frontend shows "502 Bad Gateway"**

The backend container may still be starting. Wait 10–15 seconds and retry. Check backend health:

```bash
docker compose ps
```

---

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

---

## Support

For issues, open a ticket in the GitLab Helper repository.
READMEEOF

echo "README.md: generated"

# ---------------------------------------------------------------------------
# 13. Create ZIP
# ---------------------------------------------------------------------------
mkdir -p "${PROJECT_ROOT}/dist"
cd "$STAGING_DIR"
zip -r "${ZIP_PATH}" "${ARCHIVE_NAME}/"

ZIP_SIZE=$(du -sh "${ZIP_PATH}" | cut -f1)
echo ""
echo "Archive created: ${ZIP_PATH} (${ZIP_SIZE})"

# ---------------------------------------------------------------------------
# 14. Two-layer secrets guard
# ---------------------------------------------------------------------------
echo ""
echo "--- Running security checks ---"

# Layer 1: path check — ensure no real config.yaml (not .example) slipped in
SUSPICIOUS_PATHS=$(zipinfo -1 "${ZIP_PATH}" | grep -vE '\.example\.' | grep -E 'config\.yaml$' || true)

# Layer 2: content check — ensure no real GitLab token in any file
SUSPICIOUS_CONTENT=$(unzip -p "${ZIP_PATH}" | grep -oE 'glpat-[A-Za-z0-9_-]{20,}' || true)

if [[ -n "$SUSPICIOUS_PATHS" ]] || [[ -n "$SUSPICIOUS_CONTENT" ]]; then
  echo "ERROR: Potential secrets detected in ${ZIP_PATH} — aborting" >&2
  [[ -n "$SUSPICIOUS_PATHS" ]] && echo "  Path anomalies (real config.yaml found): ${SUSPICIOUS_PATHS}" >&2
  [[ -n "$SUSPICIOUS_CONTENT" ]] && echo "  Real GitLab token pattern detected (glpat-*)" >&2
  rm -f "${ZIP_PATH}"
  exit 1
fi

echo "Security check passed — no secrets detected in archive"

# ---------------------------------------------------------------------------
# 15. Final summary
# ---------------------------------------------------------------------------
echo ""
echo "=== Release Complete ==="
echo "  Version : ${APP_VERSION}"
echo "  Registry: ${REGISTRY}"
echo "  Tag     : ${TAG}"
echo "  Archive : ${ZIP_PATH} (${ZIP_SIZE})"
echo ""
echo "Next steps:"
echo "  1. Copy ${ARCHIVE_NAME}.zip to your deployment server"
echo "  2. Extract: unzip ${ARCHIVE_NAME}.zip && cd ${ARCHIVE_NAME}"
echo "  3. Edit config.yaml (set base_url, gitlab.base_url)"
echo "  4. Set your GitLab token: echo 'glpat-...' > secrets/gitlab_token"
echo "  5. Start: ./deploy.sh up (auto-detects Docker version, generates SESSION_SECRET on first run)"
echo ""
echo "Included in archive:"
echo "  update.sh — check/update/rollback/history commands (./update.sh --help)"
