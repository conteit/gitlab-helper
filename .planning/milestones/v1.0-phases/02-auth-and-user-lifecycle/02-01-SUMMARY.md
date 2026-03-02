---
phase: 02-auth-and-user-lifecycle
plan: "01"
subsystem: backend-auth
tags: [auth, session, argon2, sqlite, middleware, tdd]
dependency_graph:
  requires:
    - 01-foundation (SQLite DB, Drizzle schema, migration runner, Fastify server)
  provides:
    - SqliteSessionStore with user_id-based bulk invalidation
    - AuthService with argon2id hashing and configurable password policy
    - requireAuth preHandler for session enforcement and must_change_password gating
    - 0003_auth_phase.sql migration for sessions table and display_name column
  affects:
    - backend/src/config/schema.ts (extended with session, password_policy, ldap.username_attribute)
    - backend/src/db/schema.ts (sessions table added, display_name added to users)
tech_stack:
  added:
    - argon2@0.44.0 (argon2id password hashing)
    - vitest@3.2.4 (test framework — first test suite in the project)
  patterns:
    - TDD with vitest — RED commit then GREEN implementation commit per task
    - Custom EventEmitter-based SQLite session store (better-sqlite3 sync API)
    - Zod schema extension with .default() for backward-compatible config fields
key_files:
  created:
    - backend/src/auth/session-store.ts
    - backend/src/auth/service.ts
    - backend/src/middleware/require-auth.ts
    - backend/src/types/fastify-session.d.ts
    - backend/src/db/migrations/0003_auth_phase.sql
    - backend/src/config/schema.test.ts
    - backend/src/auth/service.test.ts
    - backend/src/auth/session-store.test.ts
    - backend/src/middleware/require-auth.test.ts
    - backend/vitest.config.ts
  modified:
    - backend/src/config/schema.ts (added session, password_policy, ldap.username_attribute)
    - backend/src/db/schema.ts (added display_name to users, added sessions table)
    - backend/package.json (added argon2, vitest, test scripts)
decisions:
  - "Use Zod v4 .default() with fully-specified default objects, not empty {} — Zod v4 does not apply field-level defaults when the outer object default is provided as {}"
  - "SqliteSessionStore extends EventEmitter (required by @fastify/session store interface)"
  - "Expired session cleanup runs on SqliteSessionStore constructor — good hygiene, no cron job needed at 15-50 user scale"
  - "MUST_CHANGE_PASSWORD_EXEMPT_URLS uses Set for O(1) lookup — exempt: change-password, logout, me"
  - "Fastify Session type extension in src/types/fastify-session.d.ts — active once @fastify/session registered in Plan 02-02"
metrics:
  duration: "10 min"
  completed_date: "2026-03-01"
  tasks_completed: 2
  files_created: 10
  files_modified: 3
  tests_added: 32
---

# Phase 02 Plan 01: Auth Infrastructure — Config, Migration, Session Store, Auth Service, Middleware

**One-liner:** SQLite session store with user_id bulk invalidation, argon2id auth service, and requireAuth preHandler — the auth primitives every subsequent phase depends on.

## What Was Built

This plan establishes the five core auth infrastructure files needed by every downstream auth plan:

1. **`backend/src/config/schema.ts`** — Extended with `session.duration_minutes` (default 120, min 5), `password_policy` (min_length, require_uppercase, require_digit, require_special with sensible defaults), and `ldap.username_attribute` (default 'sAMAccountName'). Fully backward-compatible — existing configs parse with defaults applied.

2. **`backend/src/db/migrations/0003_auth_phase.sql`** — Creates the `sessions` table (sid TEXT PK, user_id INTEGER FK, expires TEXT, data TEXT) with indexes on user_id and expires. Adds `display_name TEXT` column to `users` for LDAP display names. Adds `users_username_lower_idx` for case-insensitive username uniqueness.

3. **`backend/src/auth/session-store.ts`** — Custom `SqliteSessionStore` extending EventEmitter (required by `@fastify/session` store interface). Uses better-sqlite3 prepared statements for set/get/destroy/destroyByUserId. Runs expired session cleanup on construction. The custom `destroyByUserId(userId)` method enables bulk invalidation on password reset — the key reason this is custom instead of using `fastify-session-better-sqlite3-store`.

4. **`backend/src/auth/service.ts`** — `AuthService` providing `hashPassword`/`verifyPassword` (argon2id), `validatePasswordPolicy` (configurable complexity rules returning first failure reason), and `escapeLdapFilter` (RFC 4515 escape for injection prevention).

5. **`backend/src/middleware/require-auth.ts`** — `requireAuth` preHandler enforcing 401 for unauthenticated sessions, 403 with `must_change_password` error for flagged sessions (exempting change-password, logout, me endpoints).

## Tests Written

32 tests across 4 test files — first test suite in the project, establishing vitest as the test framework:
- `schema.test.ts` — 9 tests for config schema defaults, custom values, and validation
- `service.test.ts` — 12 tests for argon2 hash/verify, password policy, and LDAP escaping
- `session-store.test.ts` — 5 tests for set/get/destroy/destroyByUserId with in-memory SQLite
- `require-auth.test.ts` — 6 tests for 401, 403, and exempt URL pass-through

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Zod v4 `.default({})` does not apply field-level defaults**
- **Found during:** Task 1 GREEN phase (2 tests failed after implementation)
- **Issue:** Zod v4 changed behavior: when `.default({})` is used on an object schema, the outer default value `{}` is returned as-is without applying the per-field `.default()` values. This affects `password_policy` and `ldap` (which defaults to `{ enabled: false }` missing `username_attribute`).
- **Fix:** Changed `.default({})` to `.default({ min_length: 12, require_uppercase: false, require_digit: false, require_special: false })` for `password_policy`, and added `username_attribute: 'sAMAccountName'` to the `ldap` outer default.
- **Files modified:** `backend/src/config/schema.ts`
- **Commit:** 9a83f5b

**2. [Rule 2 - Missing critical functionality] Added Fastify Session type declaration**
- **Found during:** Task 2 implementation
- **Issue:** `requireAuth` middleware accesses `request.session.user_id` and `request.session.must_change_password` which need type declarations in the Fastify `Session` interface before `@fastify/session` is registered (in Plan 02-02).
- **Fix:** Created `backend/src/types/fastify-session.d.ts` with the Session interface extension.
- **Files modified:** `backend/src/types/fastify-session.d.ts` (new file)
- **Commit:** 9250c4e

## Self-Check: PASSED
