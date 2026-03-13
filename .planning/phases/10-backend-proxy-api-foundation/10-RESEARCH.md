# Phase 10: Backend Proxy & API Foundation - Research

**Researched:** 2026-03-13
**Domain:** Fastify backend extension — GraphQL proxy, SSE streaming, concurrency control
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**GraphQL error handling**
- Structured error response: parse GitLab's 200-OK body, extract errors, return as `{ success: false, errors: [...] }` with appropriate HTTP status (422 for validation, 502 for upstream)
- Success responses return `{ success: true, data: { ... } }`
- Purpose-built routes (not a generic GraphQL proxy): backend owns all GraphQL queries, frontend never sees GraphQL
- `intToGid()` helper throws on invalid input (not a positive integer) — fail fast at the boundary
- Extend existing `GitLabClient` class with a `graphql<T>()` method — single client does REST + GraphQL

**Route & service organization**
- Single monitoring plugin: `admin/monitoring.ts` with all endpoints (~6-8 routes)
- Separate service classes for business logic: `StorageScanner`, `SidekiqMonitor`, `CleanupExecutor` in `backend/src/services/`
- Route file stays thin: validate → call service → respond
- Services instantiated in `buildServer()` (server.ts) and passed through plugin opts — consistent with existing gitLabClient/sessionStore wiring
- Lifecycle cleanup via Fastify `onClose` hook
- Routes nested under `/api/admin/monitoring/*` — inherits `requireAdmin` from admin plugin

**Cleanup SSE event contract**
- Typed named events: `batch:progress`, `batch:error`, `rate:limited`, `cleanup:complete`, `cleanup:aborted`
- Each event has a typed JSON payload with relevant fields (batch counters, processed/confirmed/skipped/errored, elapsed time, estimated remaining)
- Dedicated SSE endpoint: `GET /api/admin/monitoring/cleanup/stream` — separate from existing pipeline SSE
- Auto-close after final event: server sends `cleanup:complete` or `cleanup:aborted`, then closes stream (`raw.end()`)
- Multiple admin viewers supported: CleanupExecutor broadcasts to all connected SSE clients

**Concurrency & restart resilience**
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

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| API-01 | Backend proxies all GitLab API calls (REST for statistics/Sidekiq, GraphQL for artifacts/deletion) through the existing admin token — no GitLab credentials exposed to frontend | GitLabClient extension; monitoring plugin under requireAdmin; route structure documented below |
| API-02 | Backend provides GraphQL proxy endpoint for artifact listing and bulk deletion mutations with proper error handling (GraphQL 200-OK error model) | `graphql<T>()` method pattern; 200-OK error parsing; `intToGid()` helper; mutation/query strings documented below |
| API-03 | Only one cleanup operation can be active at a time; concurrent cleanup attempts are blocked | `activeCleanup` in-memory flag; 409 response shape documented below |
| API-04 | Cleanup execution progress streams to frontend via SSE (reusing existing SSE infrastructure), while Sidekiq and storage metrics use frontend polling | SSE hijack pattern; named event contract; CleanupExecutor broadcaster documented below |
</phase_requirements>

---

## Summary

Phase 10 is a pure backend extension that creates the proxy layer for all GitLab API calls needed by the v1.4 monitoring and cleanup features. No new dependencies are required — everything builds on existing Fastify, TypeScript, and the established GitLabClient/SSE patterns already present in the codebase.

The work splits cleanly into four concerns: (1) extending `GitLabClient` with a `graphql<T>()` method that correctly handles GitLab's 200-OK error model, (2) adding a monitoring plugin under `/api/admin/monitoring/*` that proxies REST endpoints for Sidekiq and storage stats, (3) implementing `CleanupExecutor` with the typed SSE broadcast contract, and (4) an `intToGid()` helper that converts integer artifact IDs to the `gid://gitlab/Ci::JobArtifact/<n>` format required by the `bulkDestroyJobArtifacts` GraphQL mutation.

The codebase already contains all the infrastructure needed: the `reply.hijack()` SSE pattern, the `SseClient` interface, eviction logic, heartbeat timers, plugin registration with opts, and the `requireAdmin` middleware applied at plugin level. Phase 10 assembles these pieces into monitoring-specific endpoints without introducing new patterns.

**Primary recommendation:** Extend `GitLabClient` with `graphql<T>()` first (foundation for everything else), then implement the monitoring plugin routes that call the three service classes, then wire up SSE for `CleanupExecutor`. Keep the `intToGid()` helper in a dedicated `backend/src/gitlab/gid.ts` utility file with its own unit tests as the only new test file this phase needs.

---

## Standard Stack

### Core (already installed — no new deps needed)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| fastify | ^5.7.4 | HTTP server, plugin system | Existing framework — no change |
| TypeScript | ^5.9.3 | Type safety | Existing — plugin generics already in use |
| vitest | ^3.2.4 | Unit testing | Existing test framework for `intToGid()` unit tests |

### GitLab API Surface Used by This Phase

| Endpoint | Method | Auth Required | Purpose |
|----------|--------|--------------|---------|
| `/api/v4/sidekiq/compound_metrics` | GET | Admin token | Sidekiq health (busy, concurrency, backlog, latency all in one call) |
| `/api/v4/projects?statistics=true&per_page=100` | GET | Admin token | Paginated project storage stats for storage scan |
| `/api/v4/projects/:id?statistics=true` | GET | Admin token | Per-project storage stats (job_artifacts_size, repository_size, etc.) |
| `/api/v4/application/statistics` | GET | Admin token | Instance-level aggregate storage statistics |
| `/api/graphql` | POST | Admin token (PRIVATE-TOKEN header) | GraphQL for artifact listing and bulk deletion |

**Installation:** No new packages required.

---

## Architecture Patterns

### Recommended New File Structure

```
backend/src/
├── gitlab/
│   ├── client.ts               # EXTEND: add graphql<T>() method
│   └── gid.ts                  # NEW: intToGid() helper + unit tests collocated
├── services/
│   ├── pipeline-poller.ts      # EXISTING (no change)
│   ├── storage-scanner.ts      # NEW: StorageScanner class
│   ├── sidekiq-monitor.ts      # NEW: SidekiqMonitor class
│   └── cleanup-executor.ts     # NEW: CleanupExecutor class with SSE broadcaster
├── routes/
│   └── admin/
│       ├── index.ts            # MODIFY: register monitoring plugin
│       └── monitoring.ts       # NEW: ~6-8 thin route handlers
└── server.ts                   # MODIFY: instantiate 3 new services, pass to plugin
```

### Pattern 1: GraphQL Method on GitLabClient

**What:** Add `graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T>` that POSTs to `/api/graphql`, verifies HTTP 200, then inspects the response body for the `errors` array.

**When to use:** Any time the monitoring routes need GraphQL (artifact listing, bulk delete mutation).

**The 200-OK error model:** GitLab always returns HTTP 200 for GraphQL requests. Errors appear in `response.errors[]` alongside (possibly partial) `response.data`. The method must check both layers.

```typescript
// Source: GitLab GraphQL API docs + confirmed by codebase pattern review
async graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const url = `${this.baseUrl}/api/graphql`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'PRIVATE-TOKEN': this.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new GitLabApiError(response.status, text);
  }

  const json = await response.json() as { data?: T; errors?: Array<{ message: string }> };

  // GitLab 200-OK error model: errors present even with HTTP 200
  if (json.errors && json.errors.length > 0) {
    // Surface as GitLabApiError so callers get consistent error handling
    throw new GitLabGraphQLError(json.errors);
  }

  if (json.data === undefined) {
    throw new GitLabApiError(502, 'GraphQL response missing data field');
  }

  return json.data;
}
```

A companion error class is needed:

```typescript
// backend/src/gitlab/client.ts — add alongside GitLabApiError
export class GitLabGraphQLError extends Error {
  constructor(public readonly errors: Array<{ message: string }>) {
    super(errors.map((e) => e.message).join('; '));
    this.name = 'GitLabGraphQLError';
  }
}
```

### Pattern 2: intToGid() Helper

**What:** Converts integer artifact ID to GitLab Global ID format. `bulkDestroyJobArtifacts` requires IDs in `gid://gitlab/Ci::JobArtifact/<n>` format.

**Note on model name:** The spec doc confirms the model name is `Ci::JobArtifact` (with double colon, Rails namespace separator). This becomes `Ci::JobArtifact` in the GID. The `ProjectID` type for project GIDs uses `gid://gitlab/Project/<n>`.

```typescript
// Source: gitlab-monitoring-spec.md section 3.3, confirmed by onmyway133 blog example
// File: backend/src/gitlab/gid.ts

/** Convert integer artifact ID to GitLab Global ID format.
 * Throws on invalid input — fail fast at the API boundary.
 */
export function intToGid(id: number): string {
  if (!Number.isInteger(id) || id <= 0) {
    throw new RangeError(`intToGid: expected positive integer, got ${id}`);
  }
  return `gid://gitlab/Ci::JobArtifact/${id}`;
}

/** Convert integer project ID to GitLab Project Global ID format. */
export function projectIntToGid(id: number): string {
  if (!Number.isInteger(id) || id <= 0) {
    throw new RangeError(`projectIntToGid: expected positive integer, got ${id}`);
  }
  return `gid://gitlab/Project/${id}`;
}
```

### Pattern 3: Monitoring Plugin Registration

**What:** A Fastify plugin registered in `admin/index.ts` under `/monitoring` prefix. It receives service instances via opts (same pattern as `gitlabProxyRoutes`).

```typescript
// backend/src/routes/admin/index.ts — MODIFY
import { monitoringRoutes } from './monitoring.js';

// Inside adminRoutes():
await fastify.register(monitoringRoutes, {
  prefix: '/monitoring',
  gitLabClient: opts.gitLabClient,
  storageScanner: opts.storageScanner,   // new
  sidekiqMonitor: opts.sidekiqMonitor,   // new
  cleanupExecutor: opts.cleanupExecutor, // new
});
```

**The `adminRoutes` opts type** must be extended to accept the three new services (or undefined when gitLabClient is not configured).

### Pattern 4: SSE Cleanup Stream

**What:** `GET /api/admin/monitoring/cleanup/stream` uses identical `reply.hijack()` approach as the existing pipeline SSE. Differences: (a) named events with `event:` prefix line, (b) auto-close on terminal events, (c) broadcaster lives inside `CleanupExecutor`.

```typescript
// Named SSE event format (server-sent events spec)
// Source: existing actions.ts SSE pattern + SSE spec
function writeNamedEvent(raw: ServerResponse, eventName: string, data: unknown): void {
  const json = JSON.stringify(data);
  raw.write(`event: ${eventName}\ndata: ${json}\n\n`);
}

// Terminal event — close stream after sending
function writeTerminalEvent(raw: ServerResponse, eventName: string, data: unknown): void {
  writeNamedEvent(raw, eventName, data);
  raw.end();
}
```

**EventSource client consumption** (for the planner's awareness — frontend uses):
```javascript
const es = new EventSource('/api/admin/monitoring/cleanup/stream');
es.addEventListener('batch:progress', (e) => { /* parse e.data */ });
es.addEventListener('cleanup:complete', (e) => { es.close(); });
```

### Pattern 5: CleanupExecutor Concurrency Guard

**What:** In-memory `activeCleanup` object; 409 response with structured context when a second cleanup is attempted.

```typescript
// backend/src/services/cleanup-executor.ts
interface ActiveCleanup {
  projectId: string;
  projectName: string;
  startedBy: number;   // user_id
  startedAt: Date;
}

export class CleanupExecutor {
  private activeCleanup: ActiveCleanup | null = null;

  isActive(): boolean {
    return this.activeCleanup !== null;
  }

  getActiveCleanupContext(): ActiveCleanup | null {
    return this.activeCleanup;
  }
  // ...
}
```

Route handler returns 409:
```typescript
if (cleanupExecutor.isActive()) {
  const ctx = cleanupExecutor.getActiveCleanupContext()!;
  const elapsedSeconds = Math.floor((Date.now() - ctx.startedAt.getTime()) / 1000);
  return reply.status(409).send({
    error: 'A cleanup operation is already running',
    activeCleanup: {
      projectId: ctx.projectId,
      projectName: ctx.projectName,
      startedBy: ctx.startedBy,
      startedAt: ctx.startedAt.toISOString(),
      elapsedSeconds,
    },
  });
}
```

### Pattern 6: Service Wiring in buildServer()

Following the exact existing pattern (pipeline poller), services are created in `buildServer()` and stopped in `onClose`:

```typescript
// backend/src/server.ts — MODIFY buildServer()
import { StorageScanner } from './services/storage-scanner.js';
import { SidekiqMonitor } from './services/sidekiq-monitor.js';
import { CleanupExecutor } from './services/cleanup-executor.js';

// Inside buildServer(), alongside gitLabClient:
let storageScanner: StorageScanner | undefined;
let sidekiqMonitor: SidekiqMonitor | undefined;
let cleanupExecutor: CleanupExecutor | undefined;

if (gitLabClient) {
  storageScanner = new StorageScanner(gitLabClient);
  sidekiqMonitor = new SidekiqMonitor(gitLabClient);
  cleanupExecutor = new CleanupExecutor(gitLabClient);
}

// Pass to adminRoutes (modify opts type):
await fastify.register(adminRoutes, {
  prefix: '/api/admin',
  gitLabClient,
  protectedAdminUsername: config?.admin.username,
  sessionStore,
  storageScanner,
  sidekiqMonitor,
  cleanupExecutor,
});

// onClose: stop any active cleanup SSE gracefully
fastify.addHook('onClose', async () => {
  cleanupExecutor?.abort();
  stopPoller?.();
  sessionStore.stop();
});
```

### Anti-Patterns to Avoid

- **Generic GraphQL pass-through:** Never expose a raw `/api/graphql` proxy that accepts arbitrary queries from the browser. Backend owns all GraphQL query strings.
- **Storing cleanup state in SQLite:** No persistence of the `activeCleanup` flag — it is intentionally ephemeral. Server restart = silent reset.
- **Treating GraphQL HTTP 200 as success:** Must always inspect `response.errors[]`. A batch containing one invalid artifact ID will return HTTP 200 with errors but no confirmation for that artifact.
- **Sharing SSE client registry with pipeline poller:** Cleanup SSE clients are separate from `sseClients` in pipeline-poller.ts. CleanupExecutor maintains its own `Set<CleanupSseClient>` to avoid conflating two unrelated broadcast streams.
- **Missing `raw.end()` on terminal events:** The cleanup SSE stream MUST be closed by the server after `cleanup:complete` or `cleanup:aborted`. EventSource will reconnect otherwise.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SSE keep-alive | Custom timer re-implementation | Copy heartbeat pattern from `actions.ts` | Dead client detection already solved |
| Admin auth guard | Per-route session checks | Plugin-level `requireAdmin` hook already applied at `/api/admin` | Duplicate auth check is noise |
| GraphQL HTTP client | Third-party `graphql-request` | Extend existing `GitLabClient` with `graphql<T>()` | Single dependency, consistent error handling |
| Rate limit detection | Parse response body | Check `response.status === 429` from `GitLabApiError` (already thrown by `get()`/`post()`) | Consistent with pipeline-poller.ts pattern |
| GID format detection | Regex parsing of incoming IDs | `intToGid()` + `projectIntToGid()` — always produce server-side | Frontend never sends GIDs; backend converts |

**Key insight:** The codebase already contains every SSE primitive needed. This phase is composition, not invention.

---

## Common Pitfalls

### Pitfall 1: GraphQL 200-OK Silent Failure

**What goes wrong:** `bulkDestroyJobArtifacts` returns HTTP 200 with `"destroyedCount": 0` and `"errors": ["Artifact not found"]` for invalid IDs. If the handler only checks HTTP status, it reports success.

**Why it happens:** GraphQL spec says errors go in the body, not the status code. GitLab follows this strictly.

**How to avoid:** Always check `json.errors` after confirming HTTP 200. The `graphql<T>()` method must throw `GitLabGraphQLError` when `errors.length > 0`.

**Warning signs:** Tests pass but `destroyedCount` is always 0. Add a unit test that asserts `GitLabGraphQLError` is thrown when the response body contains a non-empty `errors` array.

### Pitfall 2: GID Model Name Casing

**What goes wrong:** Using `gid://gitlab/CiJobArtifact/123` (no double colon) instead of `gid://gitlab/Ci::JobArtifact/123`. GitLab returns "Variable $ids of type [CiJobArtifactID!]! was provided invalid value."

**Why it happens:** Rails uses `Ci::JobArtifact` as the model class name with a module separator. The GID encoding uses the Ruby class name verbatim.

**How to avoid:** `intToGid()` encodes it as `gid://gitlab/Ci::JobArtifact/${id}`. Unit test verifies the exact string. Do not abbreviate.

**Warning signs:** Mutation returns 200 with errors about invalid IDs even for valid artifact IDs obtained from a prior list query.

### Pitfall 3: SSE Stream Not Closed After Terminal Event

**What goes wrong:** Server sends `cleanup:complete` but does not call `raw.end()`. Browser's `EventSource` reconnects automatically within seconds, triggering a new SSE handler invocation. This creates an orphaned connection consuming a heartbeat timer slot.

**Why it happens:** `EventSource` reconnects on stream close. It must be the server that closes the stream for terminal events; the client cannot know the operation is done unless the stream ends.

**How to avoid:** After writing `cleanup:complete` or `cleanup:aborted`, always call `raw.end()`. The route handler's `raw.on('close', doEvict)` will clean up the client registration automatically.

**Warning signs:** SSE client registry grows unboundedly during test runs. Check `countSseClients()` equivalent for the cleanup SSE set after a completed cleanup.

### Pitfall 4: CleanupExecutor activeCleanup Not Cleared on Abort

**What goes wrong:** `abort()` is called but `activeCleanup` is not set back to `null`. All subsequent POST requests to start a cleanup return 409 indefinitely.

**Why it happens:** Cleanup can end in three ways: normal completion, explicit abort, and SSE client disconnect. All three must clear the flag.

**How to avoid:** Use a `finally` block in the main execution loop:
```typescript
async execute(/* ... */): Promise<void> {
  this.activeCleanup = { /* ... */ };
  try {
    // batch loop here
  } finally {
    this.activeCleanup = null;
    this.abortRequested = false;
  }
}
```

**Warning signs:** Cannot start a second cleanup after the first completes, even after server restart.

### Pitfall 5: Sidekiq Endpoint Requires Admin Token

**What goes wrong:** `/api/v4/sidekiq/compound_metrics` returns 403 when called with a non-admin token. The existing GitLabClient uses whatever token was configured at startup.

**Why it happens:** GitLab's Sidekiq metrics API requires an admin-level token (not just `api` scope — the token owner must be an admin).

**How to avoid:** This is already handled: the configured GitLab token is the admin token used throughout the existing system. Document this requirement in the `SidekiqMonitor` class JSDoc so future operators know the token must have admin privileges.

**Warning signs:** `SidekiqMonitor.getCompoundMetrics()` throws `GitLabApiError` with status 403 in non-admin GitLab environments.

### Pitfall 6: Storage Scan Over-fetches Projects

**What goes wrong:** `GET /api/v4/projects?statistics=true&per_page=100` iterates all pages. On a large instance (1000+ projects), this makes 10+ sequential API calls, can take 10-30 seconds, and consumes significant rate-limit budget from the 2000 req/10 min quota.

**Why it happens:** The storage scan is inherently expensive (GitLab has no aggregate statistics endpoint for all projects simultaneously; `/api/v4/application/statistics` gives totals but not per-project breakdown).

**How to avoid:** `StorageScanner` should be request-initiated (not a background poll), return results as a stream or in batches, and be suspended when a cleanup is active (per STATE.md decision). Expose a dedicated `/api/admin/monitoring/storage/scan` endpoint rather than a background poller. Phase 10 only needs to establish the route and service skeleton — actual scan behavior will be exercised in Phase 12.

---

## GitLab API Reference — Verified Shapes

### Sidekiq Compound Metrics Response

**Endpoint:** `GET /api/v4/sidekiq/compound_metrics`
**Source:** GitLab Sidekiq Metrics API docs (HIGH confidence — official docs)

```typescript
interface SidekiqCompoundMetrics {
  queues: {
    [queueName: string]: {
      backlog: number;
      latency: number;
    };
  };
  processes: {
    process: {
      pid: number;
      tag: string;
      started_at: string;
      queues: string[];
      labels: string[];
      concurrency: number;
      busy: number;
    };
    [key: string]: unknown;
  }[];
  jobs: {
    processed: number;
    failed: number;
    enqueued: number;
    dead: number;
  };
}
```

### Project Statistics Response

**Endpoint:** `GET /api/v4/projects/:id?statistics=true`
**Source:** GitLab Projects API docs (HIGH confidence — multiple verified sources)

```typescript
interface ProjectStatistics {
  commit_count: number;
  storage_size: number;
  repository_size: number;
  wiki_size: number;
  lfs_objects_size: number;
  job_artifacts_size: number;
  pipeline_artifacts_size: number;
  packages_size: number;
  snippets_size: number;
  uploads_size: number;
  container_registry_size: number;
}
// Embedded in project response as { statistics: ProjectStatistics }
```

### GraphQL Endpoint

**URL:** `<baseUrl>/api/graphql`
**Method:** POST
**Headers:** `PRIVATE-TOKEN: <token>`, `Content-Type: application/json`
**Body:** `{ "query": "...", "variables": { ... } }`

### GraphQL Artifact Listing Query

**Source:** gitlab-monitoring-spec.md section 3.3 (project-authored, HIGH confidence within this codebase)

```graphql
query ProjectJobArtifacts($fullPath: ID!, $after: String) {
  project(fullPath: $fullPath) {
    jobs(after: $after, first: 100) {
      nodes {
        id
        name
        createdAt
        finishedAt
        status
        pipeline {
          id
          ref
          status
        }
        artifacts {
          nodes {
            id
            name
            fileType
            size
            expireAt
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
}
```

### GraphQL Bulk Delete Mutation

**Source:** gitlab-monitoring-spec.md + onmyway133 blog example (MEDIUM confidence — not yet validated against a real self-managed instance, per STATE.md blocker note)

```graphql
mutation BulkDestroyArtifacts($projectId: ProjectID!, $ids: [CiJobArtifactID!]!) {
  bulkDestroyJobArtifacts(input: {
    projectId: $projectId,
    ids: $ids
  }) {
    destroyedCount
    destroyedIds
    errors
  }
}
```

**Variables:**
- `projectId`: `gid://gitlab/Project/<n>` format
- `ids`: array of `gid://gitlab/Ci::JobArtifact/<n>` format (max 20 per call)

**Response on partial failure (200 OK):**
```json
{
  "data": {
    "bulkDestroyJobArtifacts": {
      "destroyedCount": 18,
      "destroyedIds": ["gid://gitlab/Ci::JobArtifact/101", "..."],
      "errors": ["Artifact gid://gitlab/Ci::JobArtifact/999 not found"]
    }
  }
}
```

### Typed SSE Event Payloads

```typescript
// All events sent as: event: <name>\ndata: <json>\n\n

interface BatchProgressEvent {
  batchNumber: number;
  totalBatches: number;
  batchDestroyedCount: number;
  batchErrorCount: number;
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
}

interface BatchErrorEvent {
  batchNumber: number;
  errors: string[];
}

interface RateLimitedEvent {
  retryAfterMs: number;
  batchNumber: number;
}

interface CleanupCompleteEvent {
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
}

interface CleanupAbortedEvent {
  reason: 'user_abort' | 'fatal_error';
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
}
```

### Route Inventory (6 routes in monitoring.ts)

| Method | Path | Service Call | Response |
|--------|------|-------------|---------|
| GET | `/api/admin/monitoring/sidekiq` | `sidekiqMonitor.getCompoundMetrics()` | 200 metrics / 502 |
| GET | `/api/admin/monitoring/storage/projects` | `storageScanner.getAllProjects()` | 200 array / 502 |
| GET | `/api/admin/monitoring/storage/projects/:id` | `storageScanner.getProjectStats(id)` | 200 stats / 502 |
| POST | `/api/admin/monitoring/cleanup/start` | `cleanupExecutor.start(...)` | 202 / 409 / 400 |
| POST | `/api/admin/monitoring/cleanup/abort` | `cleanupExecutor.abort()` | 200 / 404 |
| GET | `/api/admin/monitoring/cleanup/stream` | SSE hijack → `cleanupExecutor.subscribe(client)` | SSE stream |

---

## State of the Art

| Old Approach | Current Approach | Impact |
|--------------|------------------|--------|
| Generic GraphQL pass-through proxy | Purpose-built routes per operation | Backend owns queries; no GraphQL exposure to frontend |
| REST bulk delete (`DELETE /api/v4/projects/:id/artifacts`) | `bulkDestroyJobArtifacts` GraphQL mutation | Only GraphQL provides `destroyedCount`/`destroyedIds` for progress tracking |
| Polling for cleanup status | SSE with named typed events | Real-time without polling overhead |

**Note:** GitLab's REST bulk artifact delete (`DELETE /projects/:id/artifacts`) deletes ALL artifacts for a project without selection — it cannot be used for selective cleanup. The GraphQL mutation is the only API that supports selective batch deletion.

---

## Open Questions

1. **`bulkDestroyJobArtifacts` error string for locked artifacts**
   - What we know: Mutation returns errors array with strings for each failed artifact. STATE.md notes: "Locked-artifact error string from GitLab GraphQL response needs validation against a real self-managed instance."
   - What's unclear: Exact wording of the error message (needed to distinguish "locked" from other errors in the batch error handler)
   - Recommendation: Phase 10 treats all mutation errors as skipped artifacts with the raw error string. Phase 14 (cleanup execution) can refine the locked-artifact detection once validated. For now, include the raw `errors[]` strings in `BatchErrorEvent`.

2. **`/api/v4/application/statistics` response shape**
   - What we know: Endpoint exists for admin-level aggregate stats; used in the spec for instance-level totals
   - What's unclear: Exact field names for storage breakdown (confirmed for project-level, not instance-level)
   - Recommendation: Implement `StorageScanner.getInstanceStats()` as a thin pass-through; discover actual fields at integration time. Phase 12 consumes this; Phase 10 only needs the service method skeleton.

3. **GraphQL cursor pagination upper limit**
   - What we know: GitLab GraphQL defaults to 100 per page, max 100
   - What's unclear: Whether `jobs(first: 100)` reliably returns 100 or if some types impose lower limits
   - Recommendation: Use `first: 100` with cursor pagination. Phase 13 (Artifact Explorer) validates this against real data; Phase 10 only needs the method signatures in `StorageScanner`.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest ^3.2.4 |
| Config file | `backend/vitest.config.ts` (exists — `include: ['src/**/*.test.ts']`) |
| Quick run command | `cd /Users/conteit/Code/gitlab-helper/backend && npm test 2>&1 \| tail -20` |
| Full suite command | `cd /Users/conteit/Code/gitlab-helper/backend && npm test 2>&1 \| tail -30` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| API-02 | `intToGid()` converts integer to `gid://gitlab/Ci::JobArtifact/<n>` | unit | `npm test -- --reporter=verbose 2>&1 \| grep intToGid` | ❌ Wave 0 |
| API-02 | `intToGid()` throws on non-positive-integer input | unit | same | ❌ Wave 0 |
| API-02 | `graphql<T>()` throws `GitLabGraphQLError` when `errors[]` present in 200 response | unit | `npm test -- --reporter=verbose 2>&1 \| grep graphql` | ❌ Wave 0 |
| API-03 | Second cleanup start returns 409 with `activeCleanup` context | unit | `npm test -- --reporter=verbose 2>&1 \| grep CleanupExecutor` | ❌ Wave 0 |
| API-01, API-04 | Route auth: non-admin session receives 403 on all `/api/admin/monitoring/*` | integration/manual | Manual: test with non-admin session cookie | N/A — covered by existing `requireAdmin` middleware tests |

### Sampling Rate
- **Per task commit:** `cd /Users/conteit/Code/gitlab-helper/backend && npm test 2>&1 | tail -20`
- **Per wave merge:** `cd /Users/conteit/Code/gitlab-helper/backend && npm test 2>&1 | tail -30`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `backend/src/gitlab/gid.test.ts` — covers `intToGid()` and `projectIntToGid()` (API-02 requirement for unit tests per success criterion 3)
- [ ] `backend/src/gitlab/client.test.ts` — covers `graphql<T>()` 200-OK error detection (API-02)
- [ ] `backend/src/services/cleanup-executor.test.ts` — covers 409 concurrency guard (API-03)

---

## Sources

### Primary (HIGH confidence)
- Existing codebase — `backend/src/gitlab/client.ts`, `backend/src/routes/actions.ts`, `backend/src/services/pipeline-poller.ts`, `backend/src/server.ts`, `backend/src/routes/admin/index.ts` — direct code review
- `gitlab-monitoring-spec.md` — project-authored spec with exact GraphQL queries and API table
- GitLab Sidekiq Metrics API docs — https://docs.gitlab.com/api/sidekiq_metrics/
- GitLab Projects API docs — storage fields confirmed via multiple sources including https://docs.gitlab.com/ee/user/storage_management_automation.html

### Secondary (MEDIUM confidence)
- GitLab GraphQL getting started — https://docs.gitlab.com/ee/api/graphql/getting_started.html — 200-OK error model, pagination
- `bulkDestroyJobArtifacts` mutation shape — confirmed via https://github.com/onmyway133/blog/issues/1005 (practical example) + GraphQL API reference search
- GID format `gid://gitlab/Ci::JobArtifact/<n>` — confirmed via spec + blog example (not directly tested against self-managed instance per STATE.md warning)

### Tertiary (LOW confidence)
- `GET /api/v4/application/statistics` response shape — not directly verified; needs integration-time validation
- Locked artifact error string wording — explicitly flagged as needing real-instance validation in STATE.md

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new deps; all patterns exist in codebase already
- Architecture: HIGH — direct code review of existing patterns; monitoring plugin mirrors gitlab-proxy.ts exactly
- GitLab API shapes: HIGH for REST; MEDIUM for GraphQL mutation (real-instance validation outstanding per STATE.md)
- GID format: MEDIUM — multiple sources agree but STATE.md flags it as needing live validation
- Pitfalls: HIGH — derived from direct code reading + GraphQL spec

**Research date:** 2026-03-13
**Valid until:** 2026-04-13 (stable GitLab API; 30-day window)
