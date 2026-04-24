# GitLab Helper

A self-hosted web dashboard that lets your team safely trigger GitLab pipeline actions — scheduled pipelines and manual jobs — without handing out elevated permissions. A single admin-managed token does the work; every action is logged.

Built as a real-world experiment in using [GSD (Get Shit Done)](https://github.com/anthropics/claude-code) to drive a full product from zero to production with Claude Code.

---

## Features

- **Pipeline triggers** — Run scheduled pipelines and play manual jobs across any number of GitLab projects
- **Real-time status** — Job-level pipeline status updates via Server-Sent Events (no polling)
- **Access control** — Per-action permission assignment with admin override
- **Audit log** — Immutable, cursor-paginated log of every action taken
- **User management** — Local accounts with optional LDAP/AD integration; self-registration with admin approval
- **Instance monitoring** — GitLab storage pressure, Sidekiq queue health, and bulk artifact cleanup (v1.4)
- **MR monitoring** — Merge request status tracking and Renovate bot rate-limit visibility (v1.5, in progress)
- **PWA** — Installable on desktop and mobile with offline fallback

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Zustand |
| Backend | Fastify v5, TypeScript, Drizzle ORM, Zod |
| Database | SQLite (WAL mode) |
| Auth | Session-based + optional LDAP/AD (ldapts), Argon2 password hashing |
| Real-time | Server-Sent Events |
| Container | Docker + Nginx reverse proxy |

---

## Local Development

### Prerequisites

- Node.js 20+
- Docker and Docker Compose

### Quick start with Docker Compose

```bash
# 1. Clone the repo
git clone https://github.com/conteit/gitlab-helper.git
cd gitlab-helper

# 2. Configure environment
cp .env.example .env
cp config.yaml.example config.yaml

# 3. Set a session secret in .env
echo "SESSION_SECRET=$(openssl rand -hex 32)" >> .env

# 4. Set your GitLab token
mkdir -p secrets
echo "glpat-your-token-here" > secrets/gitlab_token

# 5. Edit config.yaml — at minimum set your GitLab instance URL
#    gitlab:
#      base_url: "https://gitlab.example.com"

# 6. Start the stack (backend + frontend + test LDAP)
docker compose up --build
```

The app is available at `http://localhost`. On first start the admin password is printed once to the backend logs:

```bash
docker compose logs backend | grep "Admin password"
```

You are forced to change it on first login.

### Running services without Docker

```bash
# Backend (http://localhost:3000)
cd backend
npm ci
npm run dev

# Frontend (http://localhost:5173, proxies API to :3000)
cd frontend
npm ci
npm run dev
```

The Vite dev server proxies `/api` requests to the backend automatically.

---

## Configuration

### `config.yaml`

Copy `config.yaml.example` to `config.yaml` and adjust:

```yaml
app:
  base_url: "http://localhost"   # Public URL shown in links
  log_level: "info"              # trace | debug | info | warn | error

admin:
  username: "admin"              # Initial admin account username

session:
  duration_minutes: 120          # Sliding inactivity timeout

password_policy:
  min_length: 12

ldap:
  enabled: false
  url: "ldap://your-ldap-server:389"
  search_base: "dc=example,dc=com"
  search_filter: "(sAMAccountName={{username}})"
  username_attribute: "sAMAccountName"   # Use "uid" for OpenLDAP
  display_name_attribute: "cn"

self_registration:
  enabled: true    # Users can register; admin approves permissions

gitlab:
  base_url: "https://gitlab.example.com"
```

### `.env`

| Variable | Required | Description |
|---|---|---|
| `SESSION_SECRET` | Yes (prod) | Random hex string — `openssl rand -hex 32` |
| `SQLITE_PATH` | No | DB path inside container (default `/app/data/app.db`) |
| `LOG_LEVEL` | No | Overrides config.yaml log level |
| `PORT` | No | Backend port (default `3000`) |
| `LDAP_BIND_DN` | If LDAP enabled | Service account DN for LDAP bind |
| `LDAP_BIND_PASSWORD` | If LDAP enabled | Password for the LDAP bind account |
| `STORAGE_LIMIT_GB` | No | Storage budget shown in the health bar |

### GitLab token

The token is read from `./secrets/gitlab_token` (a plain text file, one line). It is never logged or exposed to the frontend. The token needs at minimum:

- `read_api` — to discover pipelines and jobs
- `api` — to trigger and play jobs

---

## Running Tests

```bash
# Backend unit tests
cd backend && npm test

# Watch mode during development
cd backend && npm run test:watch
```

Tests live alongside source files (`*.test.ts`). The backend uses [Vitest](https://vitest.dev/).

---

## Production Build

Use the release script to build Docker images and generate a deployment ZIP:

```bash
./scripts/build-release.sh --registry ghcr.io/your-org --tag v1.4.3
```

This will:
1. Verify a clean git working tree
2. Build and push multi-arch Docker images
3. Generate `dist/gitlab-helper-<version>.zip` containing:
   - `docker-compose.yml` (production, no test LDAP)
   - `config.yaml` template
   - `.env` template
   - `update.sh` for version management

### Deploying the ZIP

```bash
unzip gitlab-helper-v1.4.3.zip
cd gitlab-helper-v1.4.3

# Fill in .env and config.yaml, add secrets/gitlab_token
./deploy.sh up
```

### Version management in production

```bash
./update.sh check              # Show running version
./update.sh update v1.5.0     # Update to a specific tag
./update.sh rollback           # Revert to previous version
./update.sh history            # Show update history
```

---

## Project Structure

```
├── backend/
│   ├── src/
│   │   ├── routes/         # Fastify API plugins
│   │   ├── services/       # Business logic (pipeline poller, cleanup, MR monitoring)
│   │   ├── db/             # Drizzle schema and migration runner
│   │   ├── auth/           # Session store, LDAP, Argon2
│   │   └── gitlab/         # GitLab REST + GraphQL client
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/          # Route-level components
│   │   ├── components/     # Shared UI components
│   │   ├── stores/         # Zustand state (SSE stream, cleanup, health)
│   │   └── hooks/
│   ├── nginx.conf          # SPA routing + SSE passthrough
│   └── Dockerfile
├── scripts/
│   ├── build-release.sh    # Production image build + ZIP
│   ├── build.sh            # Local image build helper
│   └── update.sh           # In-place version update/rollback
├── .planning/              # GSD planning documents (phases, plans, summaries)
├── config.yaml.example
├── .env.example
└── docker-compose.yml
```

---

## GSD Experiment

This project was built entirely using [Claude Code](https://claude.ai/code) with the [GSD (Get Shit Done)](https://github.com/gsd-build/get-shit-done) workflow — a structured approach to AI-assisted software development. The `.planning/` directory contains the full planning trail: research, phase plans, execution summaries, and retrospectives across all milestones.

---

## License

Apache 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
