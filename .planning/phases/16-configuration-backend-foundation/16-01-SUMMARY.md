---
phase: 16-configuration-backend-foundation
plan: "01"
subsystem: backend/db, backend/gitlab
tags: [database, migration, drizzle, gitlab-client, mr-monitoring]
dependency_graph:
  requires: []
  provides:
    - mr_monitoring_settings table (singleton, seeded)
    - mr_monitored_projects table (per-project overrides)
    - GitLabClient.put() method for PUT requests
  affects:
    - backend/src/db/schema.ts
    - backend/src/gitlab/client.ts
tech_stack:
  added: []
  patterns:
    - Singleton table pattern with CHECK (id = 1) constraint
    - INSERT OR IGNORE for singleton seeding at migration time
    - Drizzle ORM table definitions mirroring SQL migrations exactly
    - GitLabClient method pattern (mirrors post() shape for PUT)
key_files:
  created:
    - backend/src/db/migrations/0006_phase16_mr_monitoring.sql
    - (tests added to existing) backend/src/gitlab/client.test.ts
  modified:
    - backend/src/db/schema.ts
    - backend/src/gitlab/client.ts
decisions:
  - "Singleton row seeded at migration time via INSERT OR IGNORE to avoid runtime seeding complexity"
  - "GitLabClient.put() mirrors post() exactly except method: PUT — no new error handling pattern needed"
  - "Fixed test: removed duplicate put() call in error test that caused mock exhaustion"
metrics:
  duration_seconds: 89
  completed_date: "2026-03-27"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 2
requirements_satisfied: [CONF-01, CONF-02, CONF-03, CONF-04]
---

# Phase 16 Plan 01: SQL Migration, Drizzle Schema, and GitLabClient.put() Summary

**One-liner:** SQLite migration creates mr_monitoring_settings (singleton with seeded row) and mr_monitored_projects tables; Drizzle schema exports match exactly; GitLabClient gains put() method mirroring post() with PUT verb.

## What Was Built

### Task 1: SQL Migration and Drizzle Schema

Created `backend/src/db/migrations/0006_phase16_mr_monitoring.sql` with two tables:

- `mr_monitoring_settings`: Singleton table (CHECK id = 1) with fields for enabled, renovate_bot_usernames (JSON text), jira_base_url, default_trigger_action_id (FK to actions ON DELETE SET NULL), trigger_disabled, updated_at. Seeded at migration time with INSERT OR IGNORE.
- `mr_monitored_projects`: Per-project table with gitlab_project_id (UNIQUE), gitlab_project_name, dependency_dashboard_iid (nullable), trigger_action_id (FK to actions ON DELETE SET NULL), trigger_disabled, added_at.

Updated `backend/src/db/schema.ts` to export `mrMonitoringSettings` and `mrMonitoredProjects` Drizzle ORM table definitions matching SQL columns exactly, using the existing timestamp default pattern.

### Task 2: GitLabClient.put() with Unit Tests

Added `put<T>(path: string, body?: unknown): Promise<T>` to `GitLabClient` in `client.ts`, mirroring the existing `post()` method exactly with `method: 'PUT'`.

Added 4 unit tests to `client.test.ts`:
1. Sends PUT with correct URL, PRIVATE-TOKEN header, Content-Type, and serialized JSON body
2. Throws GitLabApiError on non-ok response with correct status code
3. Works with undefined body (body key omitted from fetch options)
4. Returns parsed JSON response on success

## Verification

- Full test suite: 112 tests across 13 files, all passing
- Migration file is lexicographically after 0005_phase4.sql
- Drizzle schema exports verified by TypeScript compilation (tsc implicit via vitest)
- GitLabClient.put() tests: 4/4 passing

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Removed duplicate put() call in error handling test**
- **Found during:** Task 2 GREEN phase
- **Issue:** Test for "throws GitLabApiError when response.ok is false" called `client.put()` twice but only one mock response was queued, causing the second call to throw a TypeError (undefined response) rather than a GitLabApiError
- **Fix:** Removed the redundant `await expect(...).rejects.toThrow(GitLabApiError)` assertion, kept only the catch-and-assert pattern which is more thorough (checks both instance type and status code)
- **Files modified:** backend/src/gitlab/client.test.ts
- **Commit:** f8056d5

## Commits

| Task | Commit | Message |
|------|--------|---------|
| 1 | bd281a0 | feat(16-01): add SQL migration and Drizzle schema for MR monitoring tables |
| 2 | f8056d5 | feat(16-01): add put() method to GitLabClient with unit tests |
