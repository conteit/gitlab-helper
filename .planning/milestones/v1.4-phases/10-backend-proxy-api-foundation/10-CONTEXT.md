# Phase 10: Backend Proxy & API Foundation - Context

**Gathered:** 2026-03-13
**Status:** Ready for planning

<domain>
## Phase Boundary

All GitLab monitoring API calls (REST for statistics/Sidekiq, GraphQL for artifacts/deletion) are proxied securely through the Fastify backend with admin auth enforcement. The GraphQL client handles GitLab's 200-OK error model correctly. SSE and concurrency contracts for cleanup execution are in place. No frontend UI in this phase — backend contracts only.

</domain>

<decisions>
## Implementation Decisions

### GraphQL error handling
- Structured error response: parse GitLab's 200-OK body, extract errors, return as `{ success: false, errors: [...] }` with appropriate HTTP status (422 for validation, 502 for upstream)
- Success responses return `{ success: true, data: { ... } }`
- Purpose-built routes (not a generic GraphQL proxy): backend owns all GraphQL queries, frontend never sees GraphQL
- `intToGid()` helper throws on invalid input (not a positive integer) — fail fast at the boundary
- Extend existing `GitLabClient` class with a `graphql<T>()` method — single client does REST + GraphQL

### Route & service organization
- Single monitoring plugin: `admin/monitoring.ts` with all endpoints (~6-8 routes)
- Separate service classes for business logic: `StorageScanner`, `SidekiqMonitor`, `CleanupExecutor` in `backend/src/services/`
- Route file stays thin: validate → call service → respond
- Services instantiated in `buildServer()` (server.ts) and passed through plugin opts — consistent with existing gitLabClient/sessionStore wiring
- Lifecycle cleanup via Fastify `onClose` hook
- Routes nested under `/api/admin/monitoring/*` — inherits `requireAdmin` from admin plugin

### Cleanup SSE event contract
- Typed named events: `batch:progress`, `batch:error`, `rate:limited`, `cleanup:complete`, `cleanup:aborted`
- Each event has a typed JSON payload with relevant fields (batch counters, processed/confirmed/skipped/errored, elapsed time, estimated remaining)
- Dedicated SSE endpoint: `GET /api/admin/monitoring/cleanup/stream` — separate from existing pipeline SSE
- Auto-close after final event: server sends `cleanup:complete` or `cleanup:aborted`, then closes stream (`raw.end()`)
- Multiple admin viewers supported: CleanupExecutor broadcasts to all connected SSE clients

### Concurrency & restart resilience
- In-memory flag in CleanupExecutor: `activeCleanup` object with projectId, projectName, startedBy, startedAt
- Returns 409 with full context (project, who started, when, elapsed time) if a cleanup is already running
- Server restart mid-cleanup: silent reset — SSE streams close, frontend detects via EventSource error, shows "cleanup interrupted" message, user re-scans and retries
- No persistence of cleanup state to disk or DB — already-deleted artifacts are gone from GitLab, user sees reduced list on retry
- Any admin can abort a running cleanup (not restricted to initiator) — all admins equally trusted

### Claude's Discretion
- Exact GraphQL query strings and variable shapes
- Batch size and inter-batch delay configuration
- Rate limiting backoff algorithm details
- Heartbeat interval for cleanup SSE
- Error message wording

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `GitLabClient` (backend/src/gitlab/client.ts): REST client with get/post methods, PRIVATE-TOKEN auth — extend with graphql() method
- `GitLabApiError` (backend/src/gitlab/client.ts): Error class for non-2xx responses — reuse for GraphQL upstream errors
- SSE infrastructure (backend/src/routes/actions.ts): `reply.hijack()` pattern with heartbeat, dead client detection, per-user connection registry — template for cleanup SSE
- `SseClient` interface (backend/src/services/pipeline-poller.ts): send/evict/isAdmin pattern — adapt for cleanup broadcasting
- `requireAdmin` middleware (backend/src/middleware/require-admin.ts): checks session.is_admin — already applied at admin plugin level

### Established Patterns
- Plugin registration with options: `fastify.register(routes, { prefix, service1, service2 })` in server.ts
- Admin routes grouped under `/api/admin` with plugin-level requireAdmin hook
- GitLab proxy error handling: catch GitLabApiError → status(err.status), fallback → 502 "Failed to reach GitLab"
- Type-safe route definitions with Fastify generics: `fastify.get<{ Params: {...} }>(...)`
- Lifecycle hooks: `onReady` for background service start, `onClose` for cleanup
- Resource metrics logging every 5 min (pipeline-poller.ts) — extend for monitoring services

### Integration Points
- `server.ts buildServer()`: instantiate monitoring services, register monitoring route plugin, add onClose hooks
- `admin/index.ts`: register monitoring plugin with `/monitoring` prefix (inherits requireAdmin)
- `GitLabClient` class: add graphql() method
- Health endpoint (backend/src/routes/health.ts): could expose cleanup status in detailed health check

</code_context>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 10-backend-proxy-api-foundation*
*Context gathered: 2026-03-13*
