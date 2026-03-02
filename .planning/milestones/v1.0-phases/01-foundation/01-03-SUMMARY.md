---
phase: 01-foundation
plan: "03"
subsystem: infra
tags: [docker, docker-compose, nginx, sqlite, secrets, gitignore]

# Dependency graph
requires:
  - phase: 01-01
    provides: "Fastify backend with Dockerfile and /api/health endpoint"
  - phase: 01-02
    provides: "React frontend with nginx Dockerfile and /api/ proxy config"
provides:
  - "docker-compose.yml orchestrating backend + frontend with healthcheck dependency"
  - "Docker file-based secret for GitLab token mounted at /run/secrets/gitlab_token"
  - "Named volume sqlite_data for SQLite persistence across restarts"
  - "config.yaml bind-mounted read-only into backend container"
  - ".env.example template (SQLITE_PATH, LOG_LEVEL, PORT)"
  - "config.yaml.example template (app, admin, ldap, self_registration)"
  - "Comprehensive .gitignore (secrets, data, env, build output, OS, IDE, logs)"
affects:
  - 02-auth
  - 03-actions
  - 04-frontend

# Tech tracking
tech-stack:
  added:
    - "docker compose v2 (services, secrets, volumes)"
  patterns:
    - "Docker file-based secrets — token at ./secrets/gitlab_token mounted to /run/secrets/gitlab_token"
    - "Named volume for SQLite persistence (not bind mount — survives container recreation)"
    - "Frontend depends_on backend with service_healthy condition — no race conditions"
    - "Backend not exposed to host — only frontend port 80 published"
    - "Use 127.0.0.1 not localhost in Docker healthchecks — Alpine wget resolves localhost to ::1 first"

key-files:
  created:
    - "docker-compose.yml"
  modified:
    - ".gitignore"
    - ".env.example"
    - "config.yaml.example"

key-decisions:
  - "Use 127.0.0.1 in healthcheck URL — Alpine musl wget resolves 'localhost' to ::1 (IPv6) before IPv4, causing connection refused on IPv4-bound server"
  - "Backend exposed only via Docker internal network — frontend nginx proxies /api/ to backend:3000"
  - "SQLite in named volume not bind mount — named volumes survive container recreation and have better ownership semantics"

patterns-established:
  - "Docker healthcheck pattern: use explicit IP (127.0.0.1) not hostname (localhost) in Alpine containers"
  - "Secret pattern: file-based secrets at ./secrets/<name> in compose, never in env vars or YAML"

requirements-completed:
  - INFR-01
  - INFR-02

# Metrics
duration: 9min
completed: 2026-03-01
---

# Phase 01 Plan 03: Docker Compose Orchestration Summary

**Full-stack Docker Compose with file-based GitLab secret, named SQLite volume, nginx proxy, and healthcheck-gated service startup — `docker compose up` delivers working application at http://localhost**

## Performance

- **Duration:** 9 min
- **Started:** 2026-03-01T09:25:36Z
- **Completed:** 2026-03-01T09:34:30Z
- **Tasks:** 2 of 2 (Task 2 human-verify checkpoint approved)
- **Files modified:** 4

## Accomplishments
- docker-compose.yml wires backend + frontend with Docker file-based secrets for GitLab token
- Frontend depends_on backend with service_healthy condition — zero race conditions on startup
- SQLite persists in named volume across `docker compose down && up` cycles
- config.yaml mounted read-only into backend; token never in env vars or compose YAML
- All verifications passed: health at http://localhost/api/health returns 200, token at /run/secrets/gitlab_token, no token in logs

## Task Commits

Each task was committed atomically:

1. **Task 1: Create Docker Compose, config templates, and .gitignore** - `18bf866` (feat)
2. **Task 2: Verify full-stack Docker Compose deployment** - human-verify checkpoint approved by user

## Files Created/Modified
- `docker-compose.yml` - Full orchestration: backend, frontend, secrets, sqlite_data volume
- `.gitignore` - Comprehensive: node_modules/, build output, data/, secrets/, .env, config.yaml, OS, IDE, logs
- `.env.example` - Template: SQLITE_PATH, LOG_LEVEL, PORT
- `config.yaml.example` - Template: app (base_url, log_level), admin, ldap, self_registration

## Decisions Made
- Used `127.0.0.1` instead of `localhost` in the healthcheck URL — discovered Alpine musl wget resolves `localhost` to `::1` (IPv6) before IPv4, causing wget to refuse the connection on the IPv4-bound Fastify server. Using explicit `127.0.0.1` bypasses the IPv6 resolution entirely.
- Backend not exposed to host (only `expose: "3000"` for Docker network) — nginx frontend is the only ingress point at port 80.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed healthcheck localhost IPv6 resolution failure**
- **Found during:** Task 1 (Docker Compose verification)
- **Issue:** `wget --spider http://localhost:3000/api/health` failed inside the Alpine container with "Connection refused" despite the server running. Alpine musl resolves `localhost` to `::1` (IPv6) first; the Fastify server only binds IPv4 (`0.0.0.0`).
- **Fix:** Changed healthcheck URL from `http://localhost:3000/api/health` to `http://127.0.0.1:3000/api/health` in docker-compose.yml
- **Files modified:** `docker-compose.yml`
- **Verification:** `docker compose up` starts both containers healthy; `curl http://localhost/api/health` returns `{"status":"ok",...}`
- **Committed in:** `18bf866` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 Rule 1 bug)
**Impact on plan:** Essential fix — without it the backend health check never passes and the frontend container never starts. No scope creep.

## Issues Encountered
- Alpine wget IPv6-first localhost resolution: `localhost` in Alpine containers resolves to `::1` before `127.0.0.1`, which breaks healthchecks when the server only listens on IPv4. Explicit `127.0.0.1` in the healthcheck URL is the correct fix.

## User Setup Required

**External service setup required.** Replace the placeholder token before production use:

```bash
# Create secrets directory and add real GitLab token
mkdir -p secrets
echo 'your-actual-gitlab-token' > secrets/gitlab_token
chmod 600 secrets/gitlab_token

# Copy config templates
cp config.yaml.example config.yaml
cp .env.example .env

# Start the stack
docker compose up --build
```

Source your GitLab token from: GitLab -> Settings -> Access Tokens -> Create with `api` scope.

## Next Phase Readiness
- Full-stack Docker Compose foundation complete: `docker compose up` delivers working app
- Backend health endpoint verified through nginx proxy at http://localhost/api/health
- Phase 2 (Auth) can build on the established user table, session infrastructure, and Docker Compose base
- config.yaml and .env templates ready for Phase 2 additions (session secret, etc.)

---
*Phase: 01-foundation*
*Completed: 2026-03-01*
