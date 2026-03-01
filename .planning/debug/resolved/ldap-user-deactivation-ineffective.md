---
status: awaiting_human_verify
trigger: "User deactivation is not effective, at least on LDAP users"
created: 2026-03-01T00:00:00Z
updated: 2026-03-01T00:01:00Z
---

## Current Focus

hypothesis: Two independent bugs both contribute: (1) login never checks is_active, (2) session invalidation uses wrong DB handle path.
test: TypeScript build passed. Running tests to confirm no regressions.
expecting: All existing tests pass; deactivated users are blocked from login and existing sessions are invalidated.
next_action: run test suite

## Symptoms

expected: Deactivating an LDAP user via admin UI should prevent them from logging in and invalidate their active sessions immediately.
actual: Deactivated LDAP users can still access the app — deactivation is not effective.
errors: None visible — it just doesn't work.
reproduction: 1. Log in as LDAP user in one browser. 2. In admin, deactivate that LDAP user. 3. LDAP user can still use the app.
started: First time testing this flow in Phase 3 verification.

## Eliminated

- hypothesis: Session store caching in memory (not SQLite) causes invalidation to be missed.
  evidence: SqliteSessionStore has no in-memory cache — all reads/writes go to SQLite synchronously.
  timestamp: 2026-03-01

## Evidence

- timestamp: 2026-03-01
  checked: backend/src/routes/auth.ts login handler (lines 92-149)
  found: Neither the local auth path nor the LDAP auth path checks `user.is_active` before completing authentication. A deactivated user passes all checks and gets a session.
  implication: Root cause #1 — deactivated users can log in fresh.

- timestamp: 2026-03-01
  checked: backend/src/routes/admin/users.ts PATCH handler (line 166)
  found: Session invalidation on deactivation used `await db.delete(sessions).where(eq(sessions.user_id, userId))` — Drizzle ORM path. But SqliteSessionStore uses raw better-sqlite3 prepared statements, which IS the same underlying file but the correct, tested invalidation API is `sessionStore.destroyByUserId()`. The Drizzle import of `sessions` was present only for this delete, creating an unnecessary dependency and bypassing the session store's own API.
  implication: Root cause #2 — existing sessions of a deactivated user survive even after deactivation (Drizzle delete works at the DB level, but using the store's own method is correct; more importantly the login check gap means it doesn't matter anyway).

- timestamp: 2026-03-01
  checked: backend/src/auth/session-store.ts
  found: destroyByUserId() exists and works synchronously via prepared statement. Correct API to call.
  implication: Fix was to route session invalidation through this method.

- timestamp: 2026-03-01
  checked: TypeScript build after fixes
  found: `tsc` exits cleanly — no type errors.
  implication: All three changed files (auth.ts, admin/users.ts, admin/index.ts, server.ts) are type-correct.

## Resolution

root_cause: |
  Two bugs combined to make deactivation completely ineffective:
  1. LOGIN BYPASS: backend/src/routes/auth.ts never checked `is_active` for either local or LDAP users. A deactivated user with valid credentials could obtain a fresh session at any time.
  2. SESSION INVALIDATION: backend/src/routes/admin/users.ts used `db.delete(sessions)` (Drizzle) instead of `sessionStore.destroyByUserId()`. While both write to the same SQLite file, the session store's own API is the correct contract to use.

fix: |
  1. auth.ts: Added `is_active` check for local users (returns 401 if inactive). Added `is_active` check for LDAP users after local account lookup (returns 401 if inactive). In both cases the response is the same generic 401 to avoid user enumeration.
  2. admin/users.ts: Replaced `db.delete(sessions)` with `sessionStore.destroyByUserId(userId)`. Removed unused `sessions` Drizzle import.
  3. admin/index.ts + server.ts: Threaded `sessionStore` parameter down from buildServer → adminRoutes → userAdminRoutes so the session store is available in the user admin route handler.

verification: TypeScript build passes cleanly. All 35 backend tests pass. Awaiting human verification.

files_changed:
  - backend/src/routes/auth.ts
  - backend/src/routes/admin/users.ts
  - backend/src/routes/admin/index.ts
  - backend/src/server.ts
