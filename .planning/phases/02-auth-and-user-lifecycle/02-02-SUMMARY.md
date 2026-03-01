---
phase: 02-auth-and-user-lifecycle
plan: "02"
subsystem: backend-auth
tags: [auth, session, ldap, fastify, routes, admin-bootstrap]
dependency_graph:
  requires:
    - 02-01 (AuthService, SqliteSessionStore, requireAuth, config schema)
    - 01-foundation (Fastify server, SQLite DB, Drizzle schema, migrations)
  provides:
    - POST /api/auth/login (local + LDAP fallback, auto-create LDAP accounts)
    - POST /api/auth/logout (session destroy)
    - POST /api/auth/register (self-registration with configurable toggle)
    - POST /api/auth/change-password (local users only, LDAP blocked with 403)
    - POST /api/auth/reset-password/:id (admin, invalidates all user sessions)
    - GET /api/auth/me (current user info or 401)
    - POST /api/auth/config (public: self_registration_enabled, ldap_enabled)
    - Admin bootstrap on first startup (random password, must_change_password=1)
    - Fastify server with @fastify/cookie and @fastify/session wired with custom SQLite store
  affects:
    - backend/src/server.ts (new signature, session plugins, auth routes registered)
    - backend/src/index.ts (admin bootstrap in startup sequence, services instantiated)
tech_stack:
  added:
    - "@fastify/session@11.x (session middleware for Fastify)"
    - "@fastify/cookie@11.x (cookie parsing, required by @fastify/session)"
    - "ldapts@8.x (LDAP/AD authentication client, bind-then-search pattern)"
  patterns:
    - Fastify plugin pattern for authRoutes — receives deps (config, authService, ldapService, sessionStore) via options
    - LDAP bind-then-search with escapeLdapFilter for injection prevention
    - Admin bootstrap runs after migrations, before server start
    - Session type extension declared in server.ts (extends fastify.Session interface)
    - SESSION_SECRET from env var; temp secret generated with warning if missing
key_files:
  created:
    - backend/src/auth/ldap.ts
    - backend/src/routes/auth.ts
    - backend/.env.example
  modified:
    - backend/src/server.ts (session plugins, auth routes, new buildServer signature)
    - backend/src/index.ts (admin bootstrap, service instantiation, buildServer call updated)
    - config.yaml.example (session, password_policy, ldap.username_attribute added)
    - backend/package.json (added @fastify/session, @fastify/cookie, ldapts)
decisions:
  - "authRoutes receives services via Fastify plugin options (closure injection) — no global state or Fastify decorations needed for services at this scale"
  - "buildServer() signature updated to (config, authService, ldapService, sessionStore) — all dependencies explicit, no module-level singletons"
  - "Session type declaration moved to server.ts (from the fastify-session.d.ts stub created in 02-01) — co-located with @fastify/session registration"
  - "authRoutes only registered when config is available — graceful dev mode without config.yaml"
metrics:
  duration: "5 min"
  completed_date: "2026-03-01"
  tasks_completed: 2
  files_created: 3
  files_modified: 4
  tests_added: 0
---

# Phase 02 Plan 02: Auth Routes, LDAP Service, Session Wiring, Admin Bootstrap

**One-liner:** Full auth API (login/logout/register/change-password/reset-password/me) with LDAP fallback, SQLite session store wired into Fastify, and admin bootstrap on first startup.

## What Was Built

This plan delivers the complete backend auth API, building on the infrastructure from Plan 01.

### 1. `backend/src/auth/ldap.ts` — LdapService

`LdapService` implements the bind-then-search LDAP authentication pattern using `ldapts` v8:
- **Constructor** accepts `AppConfig['ldap']` and `AuthService` (for `escapeLdapFilter`)
- **`authenticate(username, password)`** — if `ldap.enabled` is false, immediately returns `null`; otherwise: binds as service account, searches for user with configurable `search_filter` (escaping the username per RFC 4515), then binds as the found user DN to validate the password
- All errors return `null` — no account enumeration possible
- Always unbinds in `finally` block even if errors occur

### 2. `backend/src/routes/auth.ts` — authRoutes Fastify Plugin

Registers all auth endpoints as a Fastify plugin with injected dependencies:

| Endpoint | Auth | Description |
|----------|------|-------------|
| `GET /api/auth/me` | none | Returns session user or 401 |
| `POST /api/auth/login` | none | Local first, LDAP fallback; LDAP auto-creates account |
| `POST /api/auth/logout` | requireAuth | Destroys session |
| `POST /api/auth/register` | none | Self-registration (when enabled); auto-login |
| `POST /api/auth/change-password` | requireAuth | Local users only; 403 for LDAP |
| `POST /api/auth/reset-password/:id` | requireAuth + admin | Two modes: random/manual; invalidates all user sessions |
| `POST /api/auth/config` | none | Public: self_registration_enabled, ldap_enabled |

Key behaviors:
- Generic error message "Invalid username or password" — no account enumeration
- LDAP first login auto-creates local account with `auth_source='ldap'`, `password_hash='LDAP_NO_PASSWORD'`
- Password reset calls `sessionStore.destroyByUserId(targetId)` — bulk invalidation
- Random password reset returns `temporary_password` in response (shown once)
- All events logged to `audit_log` table

### 3. `backend/src/server.ts` — Session Middleware + Auth Routes Wired

Updated `buildServer()` to accept `(config, authService, ldapService, sessionStore)`:
- Registers `@fastify/cookie` then `@fastify/session` (order required)
- Session secret from `SESSION_SECRET` env var; temp secret + warning if missing
- `rolling: true` (sliding expiry), `cookieName: 'sid'`, `secure: false` (HTTP nginx)
- Session type declaration `declare module 'fastify' { interface Session ... }` — same fields as the stub in `fastify-session.d.ts`
- `authRoutes` registered when config is available; health routes always registered

### 4. `backend/src/index.ts` — Startup Sequence with Admin Bootstrap

Updated startup to:
1. Load config
2. Load GitLab token
3. Run migrations
4. Instantiate `AuthService`, `LdapService`, `SqliteSessionStore`
5. **`bootstrapAdmin(config, authService)`** — if `config.admin.username` not in DB, creates with argon2id-hashed random password, `must_change_password=1`, prints to stdout once
6. Start server via `buildServer(config, authService, ldapService, sessionStore)`

### 5. Supporting Files

- **`backend/.env.example`** — Documents `SESSION_SECRET` with generation instructions
- **`config.yaml.example`** — Added `session.duration_minutes`, `password_policy`, `ldap.username_attribute`

## Tests Written

None added in this plan — all auth endpoints will be exercised via integration tests in a later plan. The existing 32 tests from Plan 01 continue to pass.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Pre-existing TypeScript errors with Fastify named type imports**
- **Found during:** Task 1 verification (tsc --noEmit)
- **Issue:** Fastify uses `export =` (CJS namespace pattern). With `moduleResolution: "NodeNext"`, named type imports like `import type { FastifyInstance } from 'fastify'` produce TypeScript errors (`Module '"fastify"' has no exported member 'FastifyInstance'`). These errors were pre-existing in `server.ts`, `health.ts`, and `require-auth.ts` from Plan 01.
- **Investigation:** Ran `git stash` to confirm errors existed in committed code. The project uses vitest (not `tsc --noEmit`) for validation — tsx and vitest both handle this correctly at runtime.
- **Decision:** Kept the existing import style (`import type { FastifyInstance } from 'fastify'`) consistent with the rest of the codebase. Pre-existing tsc errors are out of scope for this plan per scope boundary rules.

## Self-Check: PASSED
