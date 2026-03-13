---
phase: 10-backend-proxy-api-foundation
plan: 01
subsystem: api
tags: [gitlab, graphql, gid, typescript, vitest, tdd]

# Dependency graph
requires: []
provides:
  - GitLabGraphQLError class exported from backend/src/gitlab/client.ts
  - graphql<T>() method on GitLabClient for POST requests to /api/graphql
  - intToGid() helper returning gid://gitlab/Ci::JobArtifact/N format
  - projectIntToGid() helper returning gid://gitlab/Project/N format
affects: [10-02, 10-03, phase-13, phase-14]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "TDD with Vitest: write failing tests first, then implement, then verify all pass"
    - "GitLab GraphQL 200-OK error model: errors array in response body, not HTTP status"
    - "GID validation: Number.isInteger(id) && id > 0 guard for positive integer enforcement"
    - "fetch mock pattern: vi.stubGlobal('fetch', vi.fn()) for unit testing HTTP methods"

key-files:
  created:
    - backend/src/gitlab/gid.ts
    - backend/src/gitlab/gid.test.ts
    - backend/src/gitlab/client.test.ts
  modified:
    - backend/src/gitlab/client.ts

key-decisions:
  - "graphql() POSTs to /api/graphql not /api/v4/graphql — GitLab's GraphQL endpoint is at the API root"
  - "GitLabGraphQLError stores original errors array for programmatic access by callers"
  - "Missing data field on 200 response throws GitLabApiError(502) to signal unexpected response shape"

patterns-established:
  - "GID helpers: validate with Number.isInteger(id) && id > 0, throw RangeError with descriptive message"
  - "GraphQL errors: check json.errors?.length > 0 before checking json.data presence"

requirements-completed: [API-02]

# Metrics
duration: 2min
completed: 2026-03-13
---

# Phase 10 Plan 01: GitLab GraphQL Client Foundation Summary

**GraphQL support added to GitLabClient via graphql<T>() method and GitLabGraphQLError class, plus intToGid/projectIntToGid GID conversion helpers — all built with TDD, 18 new tests all green**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-13T20:11:54Z
- **Completed:** 2026-03-13T20:13:39Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- GID conversion helpers (intToGid, projectIntToGid) with strict positive-integer validation and RangeError on invalid input
- GitLabGraphQLError class that captures the errors array and joins messages for human-readable output
- graphql<T>() method on GitLabClient handling GitLab's 200-OK error model, missing data field edge case, and non-200 HTTP errors
- 18 new tests (9 per file) plus 62 pre-existing tests all pass (80 total)

## Task Commits

Each task was committed atomically:

1. **Task 1 RED: GID helper failing tests** - `ac2482b` (test)
2. **Task 1 GREEN: intToGid and projectIntToGid implementation** - `294319f` (feat)
3. **Task 2 RED: graphql() and GitLabGraphQLError failing tests** - `b0c0056` (test)
4. **Task 2 GREEN: graphql() method and GitLabGraphQLError class** - `fc74891` (feat)

_Note: TDD tasks have multiple commits (test RED → feat GREEN)_

## Files Created/Modified

- `backend/src/gitlab/gid.ts` - intToGid and projectIntToGid helpers with positive-integer validation
- `backend/src/gitlab/gid.test.ts` - 9 tests covering valid inputs, boundary values (1), and all RangeError cases
- `backend/src/gitlab/client.ts` - Extended with GitLabGraphQLError class and graphql<T>() method
- `backend/src/gitlab/client.test.ts` - 9 tests covering POST headers, data return, GraphQL errors, HTTP errors, missing data field

## Decisions Made

- graphql() POSTs to `${this.baseUrl}/api/graphql` directly (not `/api/v4/graphql`) — GitLab's GraphQL endpoint lives at the API root, not under the v4 REST prefix
- GitLabGraphQLError stores the full `errors` array as a public readonly property so callers can inspect individual error objects
- When the response is HTTP 200 but lacks a `data` field (and has no `errors`), throw `GitLabApiError(502)` to signal an unexpected response shape

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- graphql<T>() is ready for use in artifact listing queries (phase 10-02, 10-03)
- intToGid() provides the Ci::JobArtifact GID format needed for bulk deletion mutations (phases 13-14)
- projectIntToGid() provides the Project GID format needed for project-scoped queries
- All downstream phases can import from `./gitlab/client.js` and `./gitlab/gid.js`

---
*Phase: 10-backend-proxy-api-foundation*
*Completed: 2026-03-13*
