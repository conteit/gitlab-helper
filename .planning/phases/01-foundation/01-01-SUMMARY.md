---
phase: 01-foundation
plan: "01"
subsystem: infra
tags: [fastify, sqlite, drizzle-orm, better-sqlite3, typescript, docker, zod, js-yaml, pino]

# Dependency graph
requires: []
provides:
  - "Fastify v5 server factory (buildServer) with Pino logger and log redaction"
  - "SQLite database singleton with WAL mode, foreign keys, and busy_timeout pragmas"
  - "Drizzle ORM schema: users, audit_log, actions, user_action_permissions"
  - "SQL migration runner with tracking table and append-only trigger verification"
  - "Append-only audit_log enforced via BEFORE UPDATE/DELETE SQLite triggers"
  - "Config loader: config.yaml parsed and validated with Zod at startup"
  - "GitLab token loader: reads from /run/secrets/gitlab_token (Docker secret path)"
  - "GET /api/health endpoint returning {status:ok, timestamp}"
  - "Multi-stage backend Dockerfile (node:22-alpine, non-root user)"
affects:
  - 01-02
  - 01-03
  - 02-auth
  - 03-actions
  - 04-frontend

# Tech tracking
tech-stack:
  added:
    - "fastify ^5.7.4"
    - "better-sqlite3 ^12.6.2"
    - "drizzle-orm ^0.45.1"
    - "js-yaml ^4.1.1"
    - "pino ^10.3.1"
    - "zod ^4.3.6"
    - "typescript ^5.9.3"
    - "tsx ^4.21.0"
    - "drizzle-kit ^0.31.9"
  patterns:
    - "buildServer() factory pattern — async factory instead of module-level singleton for testability"
    - "WAL mode pragmas set immediately after Database() instantiation before any queries"
    - "Append-only audit_log enforced at DB level via triggers, not application code"
    - "Docker Compose file-based secrets — token read from /run/secrets/gitlab_token"
    - "Migration tracking table (_migrations) with skip-already-applied logic"
    - "Log redaction via Fastify/Pino redact option — secrets never appear in logs"

key-files:
  created:
    - "backend/src/server.ts"
    - "backend/src/index.ts"
    - "backend/src/db/index.ts"
    - "backend/src/db/schema.ts"
    - "backend/src/db/migrate.ts"
    - "backend/src/db/migrations/0001_initial_schema.sql"
    - "backend/src/db/migrations/0002_audit_triggers.sql"
    - "backend/src/config/index.ts"
    - "backend/src/config/schema.ts"
    - "backend/src/routes/health.ts"
    - "backend/Dockerfile"
    - "backend/.dockerignore"
    - "backend/tsconfig.json"
    - "backend/drizzle.config.ts"
    - "config.yaml.example"
    - ".env.example"
    - "secrets/.gitkeep"
  modified:
    - "backend/package.json"
    - ".gitignore"

key-decisions:
  - "Use Fastify v5 + Pino logger with redact option for built-in secret protection"
  - "better-sqlite3 synchronous API chosen over async alternatives for simplicity"
  - "SQLite triggers for append-only audit_log — schema-level enforcement beats application code"
  - "Manual migration runner (not drizzle-kit migrate) to support custom trigger DDL"
  - "Config loading fails fast in production but warns in dev for fast iteration"
  - "GitLab token read from Docker secret file, never set as environment variable"

patterns-established:
  - "Fastify plugin registration pattern for routes (healthRoutes)"
  - "Database module exports both sqlite (raw) and db (drizzle) for flexibility"
  - "Migration files named with zero-padded prefix for lexicographic sort ordering"

requirements-completed:
  - INFR-01
  - INFR-02

# Metrics
duration: 6min
completed: 2026-03-01
---

# Phase 01 Plan 01: Backend Infrastructure and Docker Summary

**Fastify v5 backend with SQLite WAL mode, Drizzle ORM schema, append-only audit log triggers, Zod-validated config.yaml loading, Docker-secret GitLab token injection, and health check endpoint in a multi-stage Alpine Dockerfile**

## Performance

- **Duration:** 6 min
- **Started:** 2026-03-01T09:15:40Z
- **Completed:** 2026-03-01T09:21:54Z
- **Tasks:** 2
- **Files modified:** 18

## Accomplishments
- Fastify v5 server factory with Pino logger and redact config for secrets — token can never appear in logs
- SQLite database with WAL mode, foreign_keys=ON, busy_timeout=5000 all set before first query
- Drizzle ORM schema: users, audit_log, actions, user_action_permissions tables with proper FK constraints
- Append-only audit_log enforced via BEFORE UPDATE/DELETE SQLite triggers — RAISE(ABORT) rejects mutations
- Config loader reads config.yaml, validates with Zod schema, fails fast in production
- GitLab token loaded from /run/secrets/gitlab_token (Docker Compose file-based secrets pattern)
- Multi-stage Dockerfile: build stage compiles TypeScript, runtime stage runs as non-root `app` user

## Task Commits

Each task was committed atomically:

1. **Task 1: Initialize backend project with Fastify, SQLite, and config system** - `9f48d62` (feat)
2. **Task 2: Create backend Dockerfile with multi-stage build** - `7657d7f` (feat)

## Files Created/Modified
- `backend/src/server.ts` - Fastify server factory with Pino redact config
- `backend/src/index.ts` - Entry point: load config, load token, run migrations, start server
- `backend/src/db/index.ts` - Database singleton with WAL mode pragmas
- `backend/src/db/schema.ts` - Drizzle table definitions (users, audit_log, actions, permissions)
- `backend/src/db/migrate.ts` - Migration runner with tracking table and trigger verification
- `backend/src/db/migrations/0001_initial_schema.sql` - All tables with indexes
- `backend/src/db/migrations/0002_audit_triggers.sql` - Append-only triggers for audit_log
- `backend/src/config/index.ts` - loadConfig() and loadGitLabToken() functions
- `backend/src/config/schema.ts` - Zod schema for config.yaml validation
- `backend/src/routes/health.ts` - GET /api/health with DB connectivity check
- `backend/Dockerfile` - Multi-stage node:22-alpine build with non-root runtime user
- `backend/.dockerignore` - Excludes node_modules, dist, data, .git
- `backend/tsconfig.json` - NodeNext module resolution, ES2022 target, strict mode
- `backend/drizzle.config.ts` - Drizzle Kit configuration for SQLite
- `backend/package.json` - All scripts (dev, build, start, migrate)
- `config.yaml.example` - Template for user's bootstrap config
- `.env.example` - Documents SQLITE_PATH, LOG_LEVEL, PORT
- `.gitignore` - Added data/, secrets/, *.db-shm, *.db-wal patterns

## Decisions Made
- Used custom migration runner (not drizzle-kit migrate) because drizzle-kit cannot generate trigger DDL — custom SQL files with manually-added trigger statements must be supported
- Zod v4 `.default()` requires explicit default values matching the schema type, not empty `{}` — fixed during TypeScript compilation
- Export `sqlite` with explicit `DatabaseType` annotation to satisfy TypeScript's declaration generation
- `config.yaml` missing is a warning in dev (not a crash) so the server can start quickly without full bootstrap config
- GitLab token gracefully warned in dev, fatal in production — same pattern as config

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed Zod v4 schema default() type mismatch**
- **Found during:** Task 2 (TypeScript compilation for Dockerfile)
- **Issue:** `ldapSchema.default({})` and `self_registration.default({})` fail TypeScript type-check in Zod v4 — empty object `{}` is not assignable to the object type with required fields
- **Fix:** Changed to explicit default values: `ldapSchema.default({ enabled: false })` and `.default({ enabled: true })`
- **Files modified:** `backend/src/config/schema.ts`
- **Verification:** `tsc --noEmit` passes cleanly
- **Committed in:** `7657d7f` (Task 2 commit)

**2. [Rule 1 - Bug] Fixed exported sqlite variable missing type annotation**
- **Found during:** Task 2 (TypeScript compilation)
- **Issue:** `TS4023: Exported variable 'sqlite' has or is using name 'BetterSqlite3.Database' from external module but cannot be named` — TypeScript's `declaration: true` requires explicit type annotations on module exports
- **Fix:** Added explicit type import: `import Database, { type Database as DatabaseType }` and annotated export `const sqlite: DatabaseType`
- **Files modified:** `backend/src/db/index.ts`
- **Verification:** `tsc --noEmit` passes cleanly; `tsc` generates `.d.ts` files
- **Committed in:** `7657d7f` (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (2 Rule 1 bugs)
**Impact on plan:** Both auto-fixes were TypeScript type correctness issues discovered during compilation — necessary for the Dockerfile `npm run build` step to succeed. No scope creep.

## Issues Encountered
- Port 3000 already in use from a previous background server process during verification — server from first health check run was still active. All verifications passed by using the already-running server; the second start attempt failed gracefully with EADDRINUSE.

## User Setup Required
None — no external service configuration required for this plan. Users will need `config.yaml` (copy from `config.yaml.example`) and `secrets/gitlab_token` file for Phase 1 Docker Compose setup (covered in plan 01-03).

## Next Phase Readiness
- Backend foundation complete: server, database, config, and secret management ready
- All subsequent phases can import from `backend/src/db/index.ts` (db, sqlite) and `backend/src/config/index.ts`
- Phase 01-02 (Frontend setup) and 01-03 (Docker Compose) can proceed in parallel
- Phase 02 (Auth) can build on users table and session infrastructure

---
*Phase: 01-foundation*
*Completed: 2026-03-01*
