# Architecture Research

**Domain:** GitLab Helper v1.5 — Renovate Rate Limiting & MR Monitoring integration
**Researched:** 2026-03-27
**Confidence:** HIGH (codebase directly inspected; GitLab API docs verified)

---

## Scope Note

This document covers v1.5 integration architecture only. The established foundations
(Fastify v5 plugin system, Drizzle ORM, SSE pipeline poller, Zustand stores, session auth,
Docker Compose) are not changing structurally. Only integration delta and new component design
are documented here.

---

## System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│  Browser (React 19 SPA)                                               │
│                                                                       │
│  ┌──────────────┐  ┌──────────────────────┐  ┌────────────────────┐  │
│  │ Dashboard    │  │ MR Monitoring Page   │  │ Admin Area         │  │
│  │ (existing)   │  │ (NEW)                │  │ (existing)         │  │
│  └──────┬───────┘  └───────────┬──────────┘  └─────────┬──────────┘  │
│         │                      │                        │            │
│  ┌──────┴──────────────────────┴────────────────────────┴──────────┐  │
│  │  Zustand Stores                                                  │  │
│  │  useMrMonitoringStore (NEW)    useInstanceHealthStore (existing) │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  AppLayout — nav bar gains "MR Status" link (MODIFIED)               │
└───────────────────────────────┬──────────────────────────────────────┘
                                │  fetch / polling
┌───────────────────────────────▼──────────────────────────────────────┐
│  Fastify v5 Backend                                                   │
│                                                                       │
│  /api/mr  (NEW Fastify plugin — requireAuth, non-admin)              │
│  ├── GET  /summary              aggregate counts across projects      │
│  ├── GET  /projects/:id/mrs     MR list + on-demand approval state   │
│  └── PUT  /dependency-dashboard edit Renovate issue description      │
│                                                                       │
│  /api/actions  (EXISTING — unchanged)                                │
│  └── POST /:id/trigger          used by Trigger Renovate button      │
│                                                                       │
│  /api/app-config  (EXISTING — extended to expose new config fields)  │
│                                                                       │
│  GitLabClient (EXISTING — add put() method only)                     │
└───────────────────────────────┬──────────────────────────────────────┘
                                │  PRIVATE-TOKEN header (server-side)
┌───────────────────────────────▼──────────────────────────────────────┐
│  GitLab REST API (self-managed instance)                              │
│  GET  /projects/:id/merge_requests?state=opened                      │
│  GET  /projects/:id/merge_requests/:iid/approvals                    │
│  GET  /projects/:id/issues?title=Dependency+Dashboard                │
│  PUT  /projects/:id/issues/:iid   { description: "..." }             │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Component Responsibilities

### New Components

| Component | Responsibility | New or Modified |
|-----------|---------------|-----------------|
| `GitLabClient.put()` | HTTP PUT to GitLab REST API — needed for issue description edit | NEW method on existing class |
| `MrService` | Fetch open MR lists per project; fetch approval state on demand; aggregate cross-project summary counts | NEW service class |
| `DependencyDashboardService` | Find Renovate issue by title; parse checkbox markdown; apply patch; PUT updated description | NEW service class |
| `/api/mr` Fastify plugin | Expose MR and Dependency Dashboard endpoints to frontend; enforce `requireAuth` | NEW plugin |
| `useMrMonitoringStore` | Poll MR summary on interval; manage per-project drill-down state; hold Dependency Dashboard state; module-level timer guard | NEW Zustand store |
| `MrMonitoringPage` | Top-level view: summary bar + project sections + Dependency Dashboard panel | NEW page |
| `MrSummaryBar` | Count chips: total open, Renovate MRs, standard MRs, rate-limited count | NEW component |
| `MrProjectSection` | Expandable per-project list with Renovate / standard MR split | NEW component |
| `MrCard` | Single MR row: title, author, draft badge, CI pipeline status, approval state, JIRA ticket links | NEW component |
| `DependencyDashboardPanel` | Render rate-limited / awaiting-schedule checkbox lists; submit checkbox patches via PUT | NEW component |

### Modified Components

| Component | Change |
|-----------|--------|
| `AppLayout.tsx` | Add "MR Status" nav link — rendered conditionally when `mr_monitoring_enabled` is true from `/api/app-config` |
| `App.tsx` | Register `/mr-status` route inside the `PrivateRoute` / `AppLayout` children |
| `config/schema.ts` | Add `mr_monitoring` object (`enabled`, `project_ids`) and optional `jira_base_url` fields |
| `server.ts` | Instantiate `MrService` and `DependencyDashboardService`; register `/api/mr` plugin |
| `/api/app-config` inline route | Extend response to include `mr_monitoring_enabled` and `jira_base_url` |

---

## Recommended Project Structure (additions only)

```
backend/src/
├── gitlab/
│   └── client.ts                    # ADD put() method — 20 lines
├── services/
│   ├── mr-service.ts                # NEW — MR list fetch + approval aggregation
│   └── dependency-dashboard.ts      # NEW — Renovate issue find + checkbox patch
└── routes/
    └── mr.ts                        # NEW — /api/mr Fastify plugin

frontend/src/
├── stores/
│   └── useMrMonitoringStore.ts      # NEW — MR polling store with timer guard
├── pages/
│   └── MrMonitoringPage.tsx         # NEW — top-level page component
└── components/
    └── mr-monitoring/               # NEW — feature component folder
        ├── MrSummaryBar.tsx
        ├── MrProjectSection.tsx
        ├── MrCard.tsx
        └── DependencyDashboardPanel.tsx
```

### Structure Rationale

- **`mr-monitoring/` component folder:** Mirrors the existing `artifact-explorer/`, `cleanup/`, `health-bar/`, `monitoring/` folders — one folder per feature area.
- **`mr.ts` as a single route file:** All MR routes are simple proxy handlers (~150 lines total). No need for a sub-folder until it grows.
- **No new backend services folder:** `MrService` and `DependencyDashboardService` sit alongside the existing `StorageScanner`, `SidekiqMonitor` etc. — consistent placement.

---

## Architectural Patterns

### Pattern 1: Non-Admin Fastify Plugin (requireAuth)

The MR monitoring view is accessible to non-admin users (configurable). The existing precedent is `monitoringSummaryRoutes` — registered at `/api/monitoring` with `requireAuth` (not `requireAdmin`), conditionally enabled based on service availability.

The new `/api/mr` plugin follows this exact pattern:

```typescript
// backend/src/routes/mr.ts
export async function mrRoutes(
  fastify: FastifyInstance,
  opts: { mrService: MrService; dependencyDashboardService: DependencyDashboardService }
): Promise<void> {
  fastify.addHook('preHandler', requireAuth);

  fastify.get('/summary', async (_req, reply) => { /* aggregate counts */ });
  fastify.get<{ Params: { id: string } }>('/projects/:id/mrs', async (req, reply) => { /* per-project list */ });
  fastify.put('/dependency-dashboard', async (req, reply) => { /* issue edit */ });
}
```

Registration in `server.ts` mirrors `monitoringSummaryRoutes`:

```typescript
// In buildServer(), alongside the existing monitoringSummaryRoutes block:
if (gitLabClient && config?.mr_monitoring?.enabled) {
  const mrService = new MrService(gitLabClient, config.mr_monitoring.project_ids);
  const ddService = new DependencyDashboardService(gitLabClient);
  await fastify.register(mrRoutes, {
    prefix: '/api/mr',
    mrService,
    dependencyDashboardService: ddService,
  });
}
```

**Trade-off:** The plugin could also be always-registered and respond 404 when disabled, but conditional registration is cleaner and consistent with existing patterns (`monitoringRoutes` only registers when all three services are present).

---

### Pattern 2: GitLabClient.put() — Minimal Extension

`GitLabClient` currently has `get()`, `post()`, `delete()`, and `graphql()`. Updating a GitLab issue description requires `PUT /projects/:id/issues/:iid`. The method follows the exact same shape as `post<T>()`:

```typescript
async put<T>(path: string, body?: unknown): Promise<T> {
  const url = `${this.baseUrl}/api/v4${path}`;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      'PRIVATE-TOKEN': this.token,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new GitLabApiError(response.status, text);
  }
  return response.json() as Promise<T>;
}
```

**Confidence:** HIGH — same pattern proven by the existing `post()` method.

---

### Pattern 3: Zustand Store with Module-Level Timer Guards

`useInstanceHealthStore` demonstrates the canonical v1.4 polling store pattern:
- Module-level `let _timer: ReturnType<typeof setInterval> | null = null` lives outside Zustand state to prevent re-renders when set/cleared.
- `startPolling()` / `stopPolling()` lifecycle with idempotency guard (`if (_timer !== null) return`).
- The page component's `useEffect` calls `startPolling` on mount and `stopPolling` on unmount.

`useMrMonitoringStore` follows this pattern exactly. MR state changes on minutes-to-hours timescales, not seconds — a 2-minute polling interval is appropriate.

```typescript
// frontend/src/stores/useMrMonitoringStore.ts
let _pollTimer: ReturnType<typeof setInterval> | null = null;
const MR_POLL_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

interface MrMonitoringState {
  summary: MrSummary | null;
  projectMrs: Map<number, MrDetail[]>;         // keyed by project_id — populated on drill-down
  dependencyDashboard: DashboardState | null;  // null until loaded
  isLoading: boolean;
  error: string | null;
}
```

**Why not AppLayout-level:** Unlike `useInstanceHealthStore` (always-visible HealthBar), MR monitoring is only needed when the user visits the `/mr-status` page. Start polling in `MrMonitoringPage`'s `useEffect`, not in `AppLayout`.

---

### Pattern 4: Dependency Dashboard Checkbox Patching

The Renovate Dependency Dashboard is a GitLab issue. Real instances show sections like "Awaiting Schedule" and "Rate-Limited" with GFM task-list checkboxes:

```
## Rate-Limited
- [ ] <!-- unlock-all-rate-limited-prs -->🔐 **Create all rate-limited MRs at once**
- [ ] <!-- rebase-branch=renovate/somelib-1.x -->update dependency somelib

## Awaiting Schedule
- [ ] chore(deps): update ghcr.io/containerbase/node docker digests
```

The patch workflow in `DependencyDashboardService`:

1. `GET /projects/:id/issues?title=Dependency+Dashboard&per_page=1` — find issue IID
2. Read `description` from the response
3. Locate target line by HTML comment marker (e.g. `<!-- unlock-all-rate-limited-prs -->`) or by line index sent from the frontend
4. Toggle `[ ]` → `[x]` (or back): `description.replace(targetLine, patchedLine)`
5. `PUT /projects/:id/issues/:iid` with `{ description: patched }`

The frontend sends the full original line text as the patch target to avoid fragile index-based addressing. The backend does a string replacement — no markdown parser needed.

**Confidence:** MEDIUM — checkbox format observed in production GitLab instances. Section heading names vary between Renovate versions and configuration (some repos show "Rate-Limited", others "Pending Approval"). The parser must be resilient to unknown sections. Only parse what is needed: find lines matching `- [ ]` or `- [x]` patterns within the issue body.

**Known race condition:** If Renovate runs while the user is editing, Renovate may reset checkboxes before the PUT completes. This is inherent to the Renovate workflow (documented in Renovate's own issue tracker). Mitigation: backend does read-modify-write in a single round-trip; UI warns that changes take effect on the next Renovate run.

---

### Pattern 5: JIRA Reference Parsing (Frontend Only — Pure Function)

JIRA ticket IDs follow `[A-Z]{2,10}-\d{1,7}`. Parsing belongs on the frontend when rendering `MrCard` — no backend involvement, no API call:

```typescript
// Pure utility — no side effects
export function extractJiraRefs(text: string): string[] {
  const pattern = /\b([A-Z]{2,10}-\d{1,7})\b/g;
  return [...new Set(text.match(pattern) ?? [])];
}
```

`MrCard` renders each ref as an `<a href="${jiraBaseUrl}/browse/${ref}" target="_blank">` link. The `jira_base_url` is exposed via `/api/app-config`. If absent, JIRA links are not rendered — no error state needed.

---

### Pattern 6: Approval State Fetched On-Demand, Not in Summary

GitLab approval state requires one extra request per MR (`GET /projects/:id/merge_requests/:iid/approvals`). With 5 projects × 20 open MRs = 100 requests per poll cycle if fetched eagerly — this would rapidly consume the shared 2000 req/10 min API budget.

**Correct approach:** The summary endpoint returns only MR list data (fast, one request per project). Approval state is fetched lazily when the user expands a project section, with a maximum of 5 concurrent approval requests (cap parallel calls). Cache the approval results in the store for the session, invalidated after 5 minutes.

---

## Data Flow

### MR Summary Load (Background Poll)

```
MrMonitoringPage mounts → useMrMonitoringStore.startPolling()
    ↓
GET /api/mr/summary   (every 2 minutes)
    ↓ (backend: MrService.getSummary)
    → for each project_id in config:
        GET /projects/:id/merge_requests?state=opened&per_page=1
        read X-Total response header for count
        if X-Total absent: fetch full list and count
    → classify MRs as Renovate (author username contains "renovate") vs standard
    → return: { byProject: [{ id, name, total, renovate, standard, draft }], rateLimitedCount }
    ↓
MrSummaryBar renders count chips
```

### Per-Project MR Drill-Down (On User Action)

```
User expands a project section in MrMonitoringPage
    ↓
GET /api/mr/projects/:id/mrs
    ↓ (backend: MrService.getProjectMrs)
    → GET /projects/:id/merge_requests?state=opened&per_page=100
    → for each MR (≤5 concurrent):
        GET /projects/:id/merge_requests/:iid/approvals
    → attach: { approvals_required, approvals_left, approved_by }
    → attach: JIRA refs parsed server-side from title + description (regex)
    ↓
store.projectMrs.set(projectId, mrs)
    ↓
MrProjectSection renders MrCard items with CI status, draft badge, approval badges, JIRA chips
```

**Note on JIRA parsing location:** Parsing on the backend avoids sending full MR description text to the frontend. The backend returns only extracted JIRA ticket IDs (string array), keeping the MR payload lean.

### Dependency Dashboard Checkbox Edit

```
User checks a checkbox in DependencyDashboardPanel
    ↓
PUT /api/mr/dependency-dashboard
    { project_id: 123, line_text: "- [ ] <!-- unlock-all-rate-limited-prs -->...", checked: true }
    ↓ (backend: DependencyDashboardService.patchCheckbox)
    → GET /projects/123/issues?title=Dependency+Dashboard&per_page=1
    → find line matching line_text in description
    → replace "[ ]" with "[x]" on that line
    → PUT /projects/123/issues/:iid  { description: patched }
    ↓
200 OK → store marks checkbox as checked optimistically
    ↓
Panel shows tooltip: "Change takes effect on next Renovate run"
```

### Trigger Renovate (from MR View)

```
User clicks "Trigger Renovate" button on MrMonitoringPage
    ↓
POST /api/actions/:renovate_action_id/trigger   (EXISTING route — zero changes)
    ↓
Audit log + SSE broadcast to all connected clients
    ↓
Button shows "triggered" via existing useActionStream SSE update
```

The Renovate trigger reuses the existing action trigger flow entirely. No new backend code. The admin configures a Renovate action in the Admin area; the MR view references that action's ID from configuration or from the actions list.

---

## Configuration Schema Changes

Two additions to `config.yaml` and `config/schema.ts`:

```yaml
# config.yaml — new optional section
mr_monitoring:
  enabled: true                    # Enables MR Status nav link for all authenticated users
  project_ids: [123, 456, 789]     # GitLab numeric project IDs to monitor

jira_base_url: "https://jira.example.com"   # Optional — enables JIRA ticket deep links
```

```typescript
// config/schema.ts — additive fields, both backward-compatible
mr_monitoring: z.object({
  enabled: z.boolean().default(false),
  project_ids: z.array(z.number().int().positive()).default([]),
}).default({ enabled: false, project_ids: [] }),

jira_base_url: z.string().url().optional(),
```

The `/api/app-config` response is extended:

```typescript
// Before: { gitlab_url: string | null }
// After:  { gitlab_url, mr_monitoring_enabled: boolean, jira_base_url: string | null }
```

`mr_monitoring.enabled: false` is the default — opt-in. The nav link only appears when enabled. Existing deployments with no `mr_monitoring` section in `config.yaml` see no change.

---

## Integration Points

### New vs Existing: Explicit Boundary

| Integration Point | Action | Notes |
|-------------------|--------|-------|
| `GitLabClient` | ADD `put()` method | No changes to existing methods; additive |
| `server.ts` | ADD `MrService` + `DependencyDashboardService` instantiation; conditionally register `/api/mr` plugin | Mirrors the existing `monitoringSummaryRoutes` conditional block |
| `config/schema.ts` | ADD `mr_monitoring` and `jira_base_url` fields | Backward-compatible — both default to disabled/null |
| `/api/app-config` inline route | ADD `mr_monitoring_enabled` and `jira_base_url` to JSON response | Additive — no breaking change for existing frontend code |
| `AppLayout.tsx` | ADD "MR Status" `<Link>` in nav — conditionally rendered when `mr_monitoring_enabled` is true | One element added to the existing nav flex row |
| `App.tsx` | ADD `/mr-status` route inside `PrivateRoute` / `AppLayout` children | One route object added |
| `useInstanceHealthStore` | NO CHANGE | MR polling is fully separate |
| `actions.ts` trigger route | NO CHANGE | MR view calls existing `POST /api/actions/:id/trigger` |
| Admin routes | NO CHANGE | MR monitoring is non-admin |
| SSE / pipeline-poller | NO CHANGE | No new SSE channels needed |
| SQLite schema | NO CHANGE | No new tables — MR data is not persisted |

### External Service API Boundaries

| GitLab Endpoint | Trigger | Rate Limit Impact |
|-----------------|---------|-------------------|
| `GET /projects/:id/merge_requests` | Background poll every 2 min | 1 req/project/cycle. At 10 projects: 10 req per 2 min — negligible vs 2000 req/10 min budget |
| `GET /projects/:id/merge_requests/:iid/approvals` | User drill-down, ≤5 concurrent | 1 req/MR on demand; not polled. Cache result 5 min |
| `GET /projects/:id/issues` | User opens Dependency Dashboard panel | 1 req per open, on demand only |
| `PUT /projects/:id/issues/:iid` | User checks a checkbox | 1 req per checkbox edit, on demand only |

---

## Anti-Patterns

### Anti-Pattern 1: Polling MR Approvals on Every Background Cycle

**What people do:** Fetch approval state for every open MR on every 2-minute poll.

**Why it's wrong:** With 5 projects × 20 open MRs = 100 approval requests per cycle. Combined with storage scanner and Sidekiq monitor calls, this exhausts the shared 2000 req/10 min GitLab API rate-limit budget.

**Do this instead:** Fetch approval state lazily, only when the user expands a project section. Cache results in the store for 5 minutes. The summary endpoint uses only `X-Total` header data — one request per project.

---

### Anti-Pattern 2: Storing Dependency Dashboard Issue ID in SQLite

**What people do:** Cache the Renovate issue IID in the database to avoid a lookup on each edit.

**Why it's wrong:** The issue IID changes if the issue is deleted and recreated (Renovate recreates it on the next run). SQLite storage adds a schema migration for a single integer value. The lookup (`GET /issues?title=...`) is fast and happens only on user-initiated actions, not on every poll cycle.

**Do this instead:** Look up the issue by title on every `PUT /dependency-dashboard` call. No SQLite involvement for Dependency Dashboard operations.

---

### Anti-Pattern 3: New SSE Channel for MR Status Updates

**What people do:** Add a new SSE stream at `/api/mr/stream` to push real-time MR state changes.

**Why it's wrong:** MR status changes on minutes-to-hours timescales. SSE complexity (connection management, heartbeats, per-user client eviction) is justified only for the sub-minute pipeline status use case. For MR monitoring, a 2-minute polling interval is indistinguishable from real-time from the user's perspective.

**Do this instead:** Use the established Zustand polling store pattern. No new SSE infrastructure needed.

---

### Anti-Pattern 4: Sending Full MR Description to the Frontend

**What people do:** Return complete MR objects including `description` field to the frontend, then parse JIRA refs client-side.

**Why it's wrong:** MR descriptions can be large (thousands of characters). Multiplied by 20+ MRs per project, this is significant payload. The description is not displayed in the MR card — only the extracted JIRA ticket IDs are.

**Do this instead:** Parse JIRA refs on the backend in `MrService` using the regex `\b([A-Z]{2,10}-\d{1,7})\b`. Return `jira_refs: string[]` in each MR object. Frontend never sees the raw description.

---

### Anti-Pattern 5: Inline GitLab API Calls in Route Handlers

**What people do:** Put `gitLabClient.get(...)` calls directly in route handler functions rather than in service classes.

**Why it's wrong:** The existing `monitoringRoutes` code does use inline client calls, but `MrService` and `DependencyDashboardService` warrant service classes because they involve multi-step logic (find issue → read → patch → write) that benefits from encapsulation and unit testability.

**Do this instead:** Route handlers call service methods. Service classes own the multi-step GitLab interaction logic. Route handlers handle request validation, error mapping to HTTP status codes, and response shaping only.

---

## Build Order (Phase Dependencies)

Features have a clear dependency chain that should guide implementation order:

1. **`config/schema.ts` + `/api/app-config` extension** — enables all conditional logic downstream; no dependencies; do first
2. **`GitLabClient.put()` + `MrService` + `DependencyDashboardService` + `/api/mr` plugin** — backend foundation; all other features depend on being able to fetch MR data and edit issues
3. **`useMrMonitoringStore` + `MrMonitoringPage` + `MrSummaryBar` + basic `MrCard`** — unblocks visual work; renders MR list without approvals or JIRA links; do early to surface layout feedback
4. **Approval state in `MrService` + `MrCard` approval badges** — enriches MrCard; isolated backend addition; can be built after step 3
5. **JIRA ref extraction in `MrService` + JIRA chips in `MrCard`** — pure backend regex; no new dependencies; can proceed in parallel with step 4
6. **`DependencyDashboardService` backend + `DependencyDashboardPanel` component** — independent of MR list; can be built after step 2
7. **Nav link in `AppLayout` + `/mr-status` route in `App.tsx`** — trivial wiring; last step, after the page is built

Steps 4 and 5 can proceed in parallel. Steps 4/5 and step 6 can proceed in parallel.

---

## Sources

- `backend/src/server.ts` — plugin registration pattern; `monitoringSummaryRoutes` conditional block (HIGH confidence)
- `backend/src/routes/admin/index.ts` — sub-plugin pattern with `requireAdmin` hook (HIGH confidence)
- `backend/src/gitlab/client.ts` — existing `get()` / `post()` methods; `put()` follows same shape (HIGH confidence)
- `backend/src/routes/monitoring-summary.ts` — non-admin `requireAuth` plugin pattern (HIGH confidence)
- `frontend/src/stores/useInstanceHealthStore.ts` — module-level timer guard pattern; `startPolling`/`stopPolling` lifecycle (HIGH confidence)
- `frontend/src/App.tsx` — router structure; `PrivateRoute` / `AppLayout` nesting for new `/mr-status` route (HIGH confidence)
- `frontend/src/components/layout/AppLayout.tsx` — nav bar structure for "MR Status" link placement (HIGH confidence)
- GitLab Issues API: https://docs.gitlab.com/api/issues/ — `GET /projects/:id/issues`, `PUT /projects/:id/issues/:iid` with `description` param (HIGH confidence, verified 2026-03-27)
- GitLab MR API: https://docs.gitlab.com/api/merge_requests/ — `draft`, `head_pipeline.status`, `web_url`, `state=opened` filter (HIGH confidence, verified 2026-03-27)
- GitLab MR Approvals API: https://docs.gitlab.com/api/merge_request_approvals/ — `approvals_required`, `approvals_left`, `approved_by` (HIGH confidence, verified 2026-03-27)
- Renovate Dependency Dashboard real-world format: https://gitlab.com/renovate-bot/renovate-runner/-/issues/2 — `- [ ]` checkbox format with section headings confirmed in production (MEDIUM confidence — format varies by Renovate version)

---
*Architecture research for: GitLab Helper v1.5 Renovate Rate Limiting & MR Monitoring*
*Researched: 2026-03-27*
