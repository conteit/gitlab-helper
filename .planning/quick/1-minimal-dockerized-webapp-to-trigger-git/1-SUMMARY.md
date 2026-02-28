---
phase: quick-1
plan: "01"
subsystem: full-stack
tags: [docker, express, nginx, pwa, gitlab-api, jwt, sqlite, bcrypt]
dependency_graph:
  requires: []
  provides: [dockerized-webapp, backend-api, frontend-pwa]
  affects: []
tech_stack:
  added:
    - express 4.x (Node.js HTTP server)
    - better-sqlite3 (synchronous SQLite for audit logging)
    - bcrypt (password hashing)
    - jsonwebtoken (JWT session tokens)
    - js-yaml (config.yaml parsing)
    - axios (GitLab API client)
    - helmet + cors + cookie-parser (Express security middleware)
    - nginx:alpine (static file serving + API proxy)
  patterns:
    - httpOnly cookie JWT auth (no localStorage token exposure)
    - Config-driven action definitions in YAML
    - Wildcard ("*") permission for admin users
    - Docker-internal backend (not exposed to host)
    - Network-first SW for API, cache-first for static assets
key_files:
  created:
    - docker-compose.yml
    - backend/server.js
    - backend/auth.js
    - backend/audit.js
    - backend/config.yaml
    - backend/package.json
    - backend/Dockerfile
    - frontend/public/index.html
    - frontend/public/app.js
    - frontend/public/style.css
    - frontend/public/manifest.json
    - frontend/public/sw.js
    - frontend/nginx.conf
    - frontend/Dockerfile
    - .env.example
  modified:
    - .gitignore
decisions:
  - "JWT stored in httpOnly cookies to prevent XSS token theft"
  - "SQLite chosen for audit log — minimal ops overhead, no separate DB service"
  - "Backend not exposed externally — only reachable via nginx proxy on docker network"
  - "config.yaml tracked in git — contains bcrypt hashes (not plaintext), safe to commit"
  - "Wildcard '*' allowed_actions pattern enables simple admin designation"
metrics:
  duration_seconds: 308
  tasks_completed: 3
  files_created: 15
  files_modified: 1
  completed_date: "2026-02-28"
---

# Quick Task 1: Minimal Dockerized Webapp to Trigger GitLab Pipelines

**One-liner:** Express.js backend with JWT httpOnly cookie auth, config.yaml RBAC, and GitLab pipeline proxy; served by nginx frontend PWA with sqlite audit log, containerized via docker-compose with backend isolated to internal network.

## What Was Built

A fully working docker-compose stack that allows team members to trigger specific GitLab pipelines without direct GitLab access or knowledge of the super user token.

### Architecture

```
Browser (http://localhost:8080)
  -> nginx (frontend container, port 80)
      -> static: serve /usr/share/nginx/html
      -> /api/*: proxy -> backend:3000 (internal docker network)
          -> Express API (backend container)
              -> config.yaml (bind-mounted, read-only)
              -> /data/audit.db (named Docker volume)
              -> GitLab API (via GITLAB_TOKEN env var, never exposed to client)
```

### Backend API Endpoints

| Endpoint | Auth | Description |
|---|---|---|
| `POST /api/auth/login` | None | Validates credentials against config.yaml bcrypt hashes, sets JWT httpOnly cookie |
| `POST /api/auth/logout` | None | Clears JWT cookie |
| `GET /api/auth/me` | JWT cookie | Returns current user info |
| `GET /api/actions` | JWT cookie | Returns allowed actions with `is_running` status from GitLab API |
| `POST /api/actions/:id/trigger` | JWT cookie | Triggers pipeline via GitLab API, logs to audit DB |
| `GET /api/audit` | JWT + admin | Returns recent audit log entries (admin only) |
| `GET /health` | None | Health check |

### Security Properties

- GitLab super user token exists only in backend environment variable
- JWT stored in httpOnly, sameSite=strict cookie (XSS-proof)
- Backend container has no published ports — only accessible through nginx proxy
- Passwords stored as bcrypt hashes in config.yaml
- Helmet middleware adds security headers
- Input validated before forwarding to GitLab API

### Frontend PWA

- Vanilla JS, no framework dependencies
- Auto-detects session on load via `/api/auth/me`
- Action cards show live pipeline running status with animated pulse indicator
- Auto-refreshes every 15 seconds
- Trigger buttons disabled while pipeline is running
- Admin users see audit log table
- Toast notifications for trigger success/error
- Service worker caches app shell for offline shell display

## Task Execution

### Task 1: Backend API
- Created `backend/server.js`, `backend/auth.js`, `backend/audit.js`, `backend/config.yaml`, `backend/package.json`, `backend/Dockerfile`, `.env.example`
- Commit: `b3c804a`

### Task 2: Frontend PWA
- Created all frontend files: `index.html`, `app.js`, `style.css`, `manifest.json`, `sw.js`, `nginx.conf`, `frontend/Dockerfile`
- Commit: `da19817`

### Task 3: Docker Compose
- Created `docker-compose.yml` with internal backend, named audit volume, config.yaml bind-mount
- Updated `.gitignore` with `*.db`, `audit-data/`, `backend/node_modules/`
- Commit: `c4ef59b`

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing] .gitignore blocked .env.example**
- **Found during:** Task 1 commit
- **Issue:** Existing `.gitignore` had `.env.*` pattern which matched `.env.example`, preventing the template file from being tracked
- **Fix:** Added `!.env.example` negation rule to `.gitignore` so the template is tracked while actual `.env` files remain ignored
- **Files modified:** `.gitignore`
- **Commit:** `b3c804a`

## Getting Started

```bash
# 1. Copy and configure environment
cp .env.example .env
# Edit .env with your GITLAB_TOKEN and a random JWT_SECRET

# 2. Generate password hashes for config.yaml
cd backend && npm install && node server.js --hash-password yourpassword

# 3. Update backend/config.yaml with your bcrypt hashes and GitLab project IDs

# 4. Start the stack
docker compose up --build

# 5. Open http://localhost:8080
```

## Self-Check: PASSED

All expected files confirmed present on disk. All task commits verified in git log:
- `b3c804a` - Task 1 backend API
- `da19817` - Task 2 frontend PWA
- `c4ef59b` - Task 3 docker-compose

