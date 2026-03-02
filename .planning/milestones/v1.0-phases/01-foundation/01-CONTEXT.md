# Phase 1: Foundation - Context

**Gathered:** 2026-03-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Production-ready application infrastructure: Docker Compose deployment, SQLite database with WAL mode, secret management, and logging. No feature code — this phase delivers the skeleton that all subsequent phases build on.

Requirements covered: INFR-01, INFR-02.

</domain>

<decisions>
## Implementation Decisions

### Tech stack
- **Backend:** Node.js with TypeScript (Claude picks framework — Express, Fastify, or similar)
- **Frontend:** React + Vite with TypeScript
- **Styling:** shadcn/ui component library + Tailwind CSS
- **Language:** TypeScript across the full stack
- **Package manager:** npm

### Configuration model
- **GitLab API token:** Provided via environment variable (`.env` file). Must never appear in HTTP responses, logs, or compose YAML
- **App configuration:** Hybrid model — bootstrap config (admin user, LDAP settings) in a YAML config file; action definitions and runtime config managed via admin UI (stored in database, built in Phase 3)
- **Config file format:** YAML (`config.yaml`), mounted into container as a Docker volume (not baked into image)
- **Config example:** Ship a `config.yaml.example` for users to copy and customize

### Project structure
- **Layout:** `backend/` + `frontend/` top-level directories, each with own `package.json`, `tsconfig.json`, and `Dockerfile`
- **Frontend serving:** Claude's discretion (nginx container vs backend serves static files)
- **Shared types:** Claude's discretion (shared/ directory vs independent type definitions)

### Claude's Discretion
- Backend framework choice (Express, Fastify, Hono, etc.)
- Frontend serving strategy (nginx container or backend serves build output)
- Whether to use a shared types package between backend and frontend
- ORM / database library choice for SQLite
- Testing framework selection
- Logging library and format
- Database schema design (tables, columns, constraints for audit log append-only enforcement)

</decisions>

<specifics>
## Specific Ideas

- Previously had a Node.js + vanilla HTML setup (backend/server.js, frontend/public/). Starting fresh with modern stack
- Docker stacks deployment target — should work well with `docker compose up`
- config.yaml should feel familiar to self-hosted app users (like Gitea or similar tools)

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- None — greenfield project. All previous code files deleted

### Established Patterns
- None yet — Phase 1 establishes the patterns all subsequent phases follow

### Integration Points
- Docker Compose orchestrates all containers
- config.yaml.example provides the configuration template
- SQLite database file persisted via Docker volume
- Backend API will be consumed by React frontend

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-foundation*
*Context gathered: 2026-03-01*
