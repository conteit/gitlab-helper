---
status: resolved
trigger: "action-missing-gitlab-link"
created: 2026-03-02T00:00:00Z
updated: 2026-03-02T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED. The projectPathCache in actions.ts is only populated once at server start via backfillProjectNames(). Actions created after that first request never get their project_id added to the cache, so gitlab_project_path is always null for new actions, hiding the link icon.
test: N/A - root cause confirmed via code reading and tracing.
expecting: N/A
next_action: Awaiting human verification that the link icon now appears for "Fetch tl4-ui-ngx" after server restart or next dashboard refresh.

## Symptoms

expected: The "Fetch tl4-ui-ngx" action should show an "external icon" that is clickable and opens a new browser tab to the GitLab pipeline connected to that action — same behavior as "Check latest deps" action.
actual: No link/icon appears at all for the "Fetch tl4-ui-ngx" action.
errors: None reported
reproduction: Look at the "Fetch tl4-ui-ngx" action in the UI — compare it to "Check latest deps" which works correctly.
timeline: Only broken for this newest action. Older actions display GitLab links correctly.

## Eliminated

- hypothesis: "The new action has a different type or missing fields in the DB"
  evidence: The icon is gated on gitlab_project_path, not on action type or other DB fields. All actions have the required DB fields.
  timestamp: 2026-03-02T00:00:00Z

- hypothesis: "The GitLab API is returning a different response format for the new project"
  evidence: Not the root cause — the problem is that the API is never called for new project IDs after startup. The backfill is a one-shot run.
  timestamp: 2026-03-02T00:00:00Z

## Evidence

- timestamp: 2026-03-02T00:00:00Z
  checked: frontend/src/components/dashboard/ActionCard.tsx lines 64-68
  found: "const gitlabProjectUrl = gitlabBaseUrl && action.gitlab_project_path ? ..." — icon is only rendered when BOTH gitlabBaseUrl and action.gitlab_project_path are truthy
  implication: If gitlab_project_path is null, icon is hidden entirely — no error, just absent

- timestamp: 2026-03-02T00:00:00Z
  checked: backend/src/routes/actions.ts — projectPathCache population
  found: projectPathCache is an in-memory Map populated by backfillProjectNames() which runs exactly ONCE on first request (guarded by projectNameBackfillDone flag). It resolves project IDs present in the DB at that moment.
  implication: Any action created AFTER the server's first GET /api/actions request will have a project_id that is never added to projectPathCache, so gitlab_project_path is always null for that action.

- timestamp: 2026-03-02T00:00:00Z
  checked: GET /api/actions handler — enrichWithPath function
  found: "gitlab_project_path: projectPathCache.get(row.gitlab_project_id) ?? null" — returns null when project_id not in cache
  implication: New actions always get null for gitlab_project_path because their project_id was never resolved into the cache

## Resolution

root_cause: |
  backfillProjectNames() in backend/src/routes/actions.ts runs exactly once (on the first GET /api/actions request after server start), populating projectPathCache for all project IDs known at that moment.
  Actions created after this one-shot run — such as "Fetch tl4-ui-ngx" — have a gitlab_project_id that is never added to projectPathCache.
  The GET /api/actions handler enriches rows with: gitlab_project_path: projectPathCache.get(row.gitlab_project_id) ?? null
  Since the new action's project_id is not in the cache, it gets null, and ActionCard hides the link icon when gitlab_project_path is null.

fix: |
  Added ensureProjectPathsCached(projectIds) function that:
  1. Filters to only project IDs not yet in projectPathCache
  2. For each uncached ID, calls GitLab API to resolve path_with_namespace
  3. Populates projectPathCache with the result
  4. Also backfills gitlab_project_name in DB for any actions with null project_name

  Called ensureProjectPathsCached() in GET /api/actions handler (for both admin and non-admin paths)
  after fetching rows but before enriching with gitlab_project_path. This runs on every request
  but is a no-op when all project IDs are already cached (the common case after first resolution).

verification: |
  - TypeScript: backend compiles with zero errors (tsc --noEmit)
  - Backend test suite: 58/58 tests pass
  - Logic verified by code reading: ensureProjectPathsCached is a no-op for already-cached IDs
    (O(1) Map.has check), so no extra GitLab API calls for existing actions on repeated requests.
  - Human confirmed: "Fetch tl4-ui-ngx" now shows the GitLab link icon correctly.

files_changed:
  - backend/src/routes/actions.ts — added ensureProjectPathsCached(), called in GET /api/actions handler for both admin and non-admin paths
