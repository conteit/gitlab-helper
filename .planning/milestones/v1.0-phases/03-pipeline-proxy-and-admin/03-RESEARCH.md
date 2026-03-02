# Phase 3: Pipeline Proxy and Admin - Research

**Researched:** 2026-03-01
**Domain:** GitLab API proxy, CRUD admin UI, permission management, audit log
**Confidence:** HIGH

## Summary

Phase 3 delivers the core value of the application: a server-side proxy that lets authorized users trigger GitLab actions without direct GitLab access, backed by a full admin UI for action configuration, user permission management, and audit log visibility. All the schema is already in place (actions, user_action_permissions, audit_log tables). No new dependencies are required — native `fetch` (Node 23 has it stable), existing Drizzle ORM, Zod, Fastify plugin patterns, and the established React Router + Tailwind + Lucide stack are sufficient.

The implementation splits cleanly into three backend route files (actions CRUD, admin user/permission management, proxy trigger endpoint) and a new `/admin` route group on the frontend with a sidebar layout. The most critical correctness requirement is that authorization is checked server-side on every trigger — the session's `user_id` must be verified against `user_action_permissions` before calling any GitLab API endpoint. The GitLab API is accessed via the server-side token (already loaded by `loadGitLabToken()`); the base URL for GitLab must be added to `config.yaml`.

The only schema gap is that the `actions` table lacks a `is_active` column for soft-disable. The `users` table also lacks an `is_active` column for the soft-delete/deactivate requirement from CONTEXT.md. Both require a new SQL migration file.

**Primary recommendation:** Build in this order: (1) config schema extension for GitLab base URL, (2) migration for `is_active` columns, (3) GitLab API client module, (4) backend routes (admin CRUD, proxy), (5) `requireAdmin` middleware, (6) frontend admin layout + pages.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Action configuration form:**
- GitLab project selection via search/autocomplete — app fetches project list from GitLab API using the server-side token
- After selecting a project, auto-discover available pipeline schedules and manual jobs from GitLab API so admin picks from a list
- Manual entry fallback when GitLab API doesn't return what's needed
- Test-trigger button on the action form — fires the action against GitLab so admin can verify it works before making it available
- Action list shows usage stats: last triggered time, trigger count, and last status — helps admin spot unused or broken actions

**Permission management UX:**
- Both action-centric and user-centric permission views — admin can manage permissions from either the action page (toggle users) or the user page (toggle actions)
- Bulk controls: "Select all" / "Deselect all" buttons for quick operations (useful when onboarding a new user)
- Soft delete / deactivate for users — disable account but keep record, audit trail stays clean, user can be re-enabled

**Audit log presentation:**
- Infinite scroll pagination
- Filters: user, action type, and date range (per ADMN-05 requirement)
- Relative timestamps with absolute on hover (GitHub-style "5 min ago")

**Admin navigation and layout:**
- "Admin" link in the header, visible only to admin users — completely hidden from non-admins
- Admin area at /admin with left sidebar for sub-navigation: Actions, Users, Audit Log
- Subtle visual indicator (badge or accent) to signal admin area — not jarring

### Claude's Discretion
- Permission toggle save behavior (auto-save on toggle vs explicit save button)
- Audit log detail level inline (compact one-liner with expand vs full detail)
- Loading skeletons and error states for GitLab API calls
- Exact admin sidebar styling and visual accent treatment
- Form validation UX details

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PIPE-01 | User can trigger a pre-configured scheduled pipeline via server-side proxy | GitLab API: `POST /projects/:id/pipeline_schedules/:schedule_id/play` with PRIVATE-TOKEN header. Session user_id checked against user_action_permissions before calling. |
| PIPE-02 | User can play a pre-configured manual job via server-side proxy | GitLab API: `POST /projects/:id/jobs/:job_id/play` with PRIVATE-TOKEN header. job_id stored as part of action config. |
| PIPE-03 | Per-action permission check enforced server-side on every request | New `requireAdmin` middleware + inline permission query against user_action_permissions table before any GitLab call. |
| PIPE-04 | Trigger button disabled while action is in-flight (duplicate prevention) | Frontend loading state on button; backend can also use a simple in-memory lock per action_id (optional for v1). |
| PIPE-05 | Last triggered timestamp and triggered-by user shown on action card | Add `last_triggered_at`, `trigger_count`, `last_triggered_by`, `last_status` columns to actions table via migration, updated on each successful trigger. |
| ADMN-01 | Admin can create, edit, and delete action configurations | CRUD routes on `/api/admin/actions` — POST/GET/PATCH/:id/DELETE/:id — Zod validation, Drizzle ORM. |
| ADMN-02 | Admin can set custom display name and description for each action | Already in actions schema: `name` (display name) and `description` columns. No schema change needed. |
| ADMN-03 | Admin can list users and manage their accounts | GET `/api/admin/users`, PATCH `/api/admin/users/:id` (toggle is_active, promote/demote admin). Requires `is_active` migration. |
| ADMN-04 | Admin can assign and revoke per-action permissions for users | POST/DELETE `/api/admin/permissions` using user_action_permissions join table — already in schema. |
| ADMN-05 | Admin can view paginated audit log with filters (user, date, action) | GET `/api/admin/audit-log` with query params for user_id, action_type, date_from, date_to, cursor (for infinite scroll). Drizzle query with WHERE conditions. |
| ADMN-06 | Admin can grant or revoke admin role for any user | PATCH `/api/admin/users/:id` with `{ is_admin: true/false }` — same user management route. |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Fastify | ^5.7.4 (in use) | Backend HTTP server + plugin routing | Already in use; plugin pattern fits admin route files |
| Drizzle ORM | ^0.45.1 (in use) | SQLite query builder | Already in use; direct query builder, no abstraction overhead |
| Zod | ^4.3.6 (in use) | Request body validation | Already in use; validated in config schema and authRoutes |
| Native `fetch` | Node 23 built-in | GitLab API HTTP client | Node 18+ has stable built-in fetch; no dependency needed |
| React Router | ^7.13.1 (in use) | Frontend routing + nested layouts | Already in use; createBrowserRouter with Outlet |
| Tailwind CSS v4 | ^4.2.1 (in use) | Styling | CSS-first config already established |
| Lucide React | ^0.575.0 (in use) | Icons | Already used across app |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `better-sqlite3` | ^12.6.2 (in use) | SQLite direct access | Already in use for migrations; no change needed |
| shadcn/ui patterns | (manual, no package) | Component patterns | Established pattern from Phase 1; copy component pattern for new UI elements |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native fetch | `undici`, `node-fetch`, `axios` | Native fetch available in Node 18+; Node 23 is in use — no dependency needed |
| In-memory cursor pagination | `drizzle-orm` OFFSET pagination | Cursor (by `id`) is correct for infinite scroll with append-only audit log; OFFSET degrades on large tables |
| Inline admin check in routes | Fastify `preHandler` middleware | Middleware keeps route code clean and is the established pattern (see `requireAuth`) |

**Installation:**

```bash
# No new dependencies required for this phase
```

## Architecture Patterns

### Recommended Project Structure

```
backend/src/
├── routes/
│   ├── auth.ts              # Existing
│   ├── health.ts            # Existing
│   ├── admin/
│   │   ├── actions.ts       # ADMN-01, ADMN-02: Action CRUD
│   │   ├── users.ts         # ADMN-03, ADMN-06: User management
│   │   ├── permissions.ts   # ADMN-04: Permission assign/revoke
│   │   └── audit-log.ts     # ADMN-05: Audit log with filters
│   └── actions.ts           # PIPE-01, PIPE-02, PIPE-03: Trigger proxy
├── middleware/
│   ├── require-auth.ts      # Existing
│   └── require-admin.ts     # New: session.is_admin check → 403
├── gitlab/
│   └── client.ts            # New: GitLab API client module
└── db/
    └── migrations/
        └── 0004_phase3.sql  # New: is_active cols + usage stats cols

frontend/src/
├── pages/
│   ├── admin/
│   │   ├── AdminLayout.tsx     # Left sidebar layout, admin accent
│   │   ├── AdminActionsPage.tsx
│   │   ├── AdminActionFormPage.tsx
│   │   ├── AdminUsersPage.tsx
│   │   └── AdminAuditLogPage.tsx
│   ├── DashboardPage.tsx    # Existing (still placeholder this phase)
│   └── ...
├── components/
│   └── layout/
│       ├── AppLayout.tsx    # Update: add "Admin" link when is_admin
│       └── UserMenu.tsx     # Existing
└── App.tsx                  # Update: add /admin/* nested routes
```

### Pattern 1: requireAdmin Middleware

**What:** Fastify `preHandler` that checks `request.session.is_admin` — returns 403 if false.
**When to use:** Every admin-only route (`/api/admin/*`) and the test-trigger endpoint on action form.

```typescript
// backend/src/middleware/require-admin.ts
import type { FastifyRequest, FastifyReply } from 'fastify';
import { requireAuth } from './require-auth.js';

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  // requireAuth already handles 401 if no session
  await requireAuth(request, reply);
  if (reply.sent) return; // requireAuth already rejected

  if (!request.session.is_admin) {
    return reply.status(403).send({ error: 'Forbidden' });
  }
}
```

**Key insight:** Call `requireAuth` first — `requireAdmin` is an extension, not a replacement.

### Pattern 2: GitLab API Client Module

**What:** Thin wrapper around native `fetch` that injects `PRIVATE-TOKEN` header and uses `gitlab_base_url` from config.
**When to use:** All proxy calls (trigger, test-trigger) and admin discovery calls (list projects, list schedules, list jobs).

```typescript
// backend/src/gitlab/client.ts
export class GitLabClient {
  constructor(
    private readonly baseUrl: string,  // e.g. "https://gitlab.example.com"
    private readonly token: string
  ) {}

  async get<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}/api/v4${path}`, {
      headers: { 'PRIVATE-TOKEN': this.token },
    });
    if (!res.ok) {
      throw new GitLabApiError(res.status, await res.text());
    }
    return res.json() as Promise<T>;
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}/api/v4${path}`, {
      method: 'POST',
      headers: {
        'PRIVATE-TOKEN': this.token,
        'Content-Type': 'application/json',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      throw new GitLabApiError(res.status, await res.text());
    }
    return res.json() as Promise<T>;
  }
}

export class GitLabApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(`GitLab API error ${status}: ${message}`);
  }
}
```

**Key insight:** Token is only used inside this module — never passed to client or logged. Match existing `loadGitLabToken()` security contract.

### Pattern 3: Server-Side Permission Check Before Proxy

**What:** Every trigger route queries `user_action_permissions` before calling GitLab API.
**When to use:** `POST /api/actions/:id/trigger`

```typescript
// backend/src/routes/actions.ts
fastify.post(
  '/api/actions/:id/trigger',
  { preHandler: requireAuth },
  async (request, reply) => {
    const actionId = parseInt((request.params as { id: string }).id, 10);
    const userId = request.session.user_id;

    // Permission check — MUST be server-side (success criterion 3)
    const perm = db
      .select()
      .from(userActionPermissions)
      .where(
        and(
          eq(userActionPermissions.user_id, userId),
          eq(userActionPermissions.action_id, actionId)
        )
      )
      .get();

    if (!perm) {
      return reply.status(403).send({ error: 'Forbidden' });
    }

    const action = db.select().from(actions).where(eq(actions.id, actionId)).get();
    if (!action || !action.is_active) {
      return reply.status(404).send({ error: 'Action not found' });
    }

    // Call GitLab API via client — never exposed to frontend
    try {
      if (action.type === 'scheduled_pipeline') {
        await gitLabClient.post(
          `/projects/${action.gitlab_project_id}/pipeline_schedules/${action.pipeline_schedule_id}/play`
        );
      } else {
        // manual_job — find job_id by triggering pipeline and picking the manual job
        // See "Manual Job Trigger Complexity" pitfall below
      }
    } catch (err) {
      // Log failure to audit log, return 502
    }

    // Record in audit log
    db.insert(auditLog).values({
      user_id: userId,
      action: 'action.triggered',
      detail: JSON.stringify({ action_id: actionId, action_name: action.name, outcome: 'success' }),
    }).run();

    // Update usage stats
    db.update(actions).set({
      last_triggered_at: new Date().toISOString(),
      last_triggered_by: userId,
      trigger_count: sql`${actions.trigger_count} + 1`,
      last_status: 'triggered',
      updated_at: new Date().toISOString(),
    }).where(eq(actions.id, actionId)).run();

    return reply.send({ ok: true });
  }
);
```

### Pattern 4: Cursor-Based Audit Log Pagination

**What:** Infinite scroll using `id` as cursor. Client sends `?cursor=<last_id>&limit=50`.
**When to use:** `GET /api/admin/audit-log`

```typescript
// Cursor pagination with filters
const { cursor, limit = 50, user_id, action_type, date_from, date_to } = request.query;

const conditions = [];
if (cursor) conditions.push(lt(auditLog.id, parseInt(cursor)));
if (user_id) conditions.push(eq(auditLog.user_id, parseInt(user_id)));
if (action_type) conditions.push(like(auditLog.action, `${action_type}%`));
if (date_from) conditions.push(gte(auditLog.occurred_at, date_from));
if (date_to) conditions.push(lte(auditLog.occurred_at, date_to));

const rows = db
  .select({ ...auditLog, username: users.username })
  .from(auditLog)
  .leftJoin(users, eq(auditLog.user_id, users.id))
  .where(conditions.length ? and(...conditions) : undefined)
  .orderBy(desc(auditLog.id))
  .limit(limit + 1)  // Fetch one extra to detect hasMore
  .all();

const hasMore = rows.length > limit;
const items = hasMore ? rows.slice(0, limit) : rows;
const nextCursor = hasMore ? items[items.length - 1].id : null;
```

### Pattern 5: Admin Nested Route Layout (Frontend)

**What:** React Router nested route group under `/admin` with a dedicated sidebar layout.
**When to use:** All admin pages; sidebar shows Actions / Users / Audit Log links.

```typescript
// App.tsx addition — inside PrivateRoute children
{
  element: <AdminRoute />,  // checks user.is_admin, redirects to / if not
  children: [
    {
      element: <AdminLayout />,   // sidebar layout
      children: [
        { path: '/admin', element: <AdminActionsPage /> },
        { path: '/admin/actions/new', element: <AdminActionFormPage /> },
        { path: '/admin/actions/:id/edit', element: <AdminActionFormPage /> },
        { path: '/admin/users', element: <AdminUsersPage /> },
        { path: '/admin/audit-log', element: <AdminAuditLogPage /> },
      ],
    },
  ],
},
```

`AdminRoute` is analogous to `PrivateRoute` — reads `user.is_admin` from `useAuth()`.

### Pattern 6: GitLab Project/Schedule/Job Discovery

**What:** Admin action form calls backend endpoints that proxy GitLab API discovery. Client never calls GitLab directly.
**When to use:** Action create/edit form.

```
GET /api/admin/gitlab/projects?search=foo  →  GET /api/v4/projects?search=foo&per_page=20
GET /api/admin/gitlab/projects/:id/schedules  →  GET /api/v4/projects/:id/pipeline_schedules
GET /api/admin/gitlab/projects/:id/jobs?scope=manual  →  GET /api/v4/projects/:id/jobs?scope=manual
```

These are `requireAdmin`-only proxy endpoints — thin pass-through with server token injection.

### Anti-Patterns to Avoid

- **Exposing GitLab token to frontend:** The token must never appear in any API response or be forwarded to the browser. GitLab API calls are server-side only.
- **Skipping server-side permission check:** UI hiding the trigger button is not authorization. Every trigger must query `user_action_permissions` server-side before calling GitLab.
- **Using `is_admin` from client body:** Admin status must always be read from `request.session.is_admin`, not from request body or query params.
- **OFFSET pagination for audit log:** OFFSET scans the whole table before skipping. Use `WHERE id < cursor` for O(log n) pagination.
- **Putting GitLab base URL in code:** It must be in `config.yaml` under a new `gitlab.base_url` key, loaded via `appConfigSchema`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| HTTP client for GitLab API | Custom retry/timeout logic | Native `fetch` with try/catch | Node 23 built-in; add timeout via `AbortController` if needed |
| Request validation | Manual type checks | Zod `.parse()` / `.safeParse()` | Established in codebase; consistent error format |
| Admin auth check | Inline `if (!session.is_admin)` in every route | `requireAdmin` preHandler middleware | Established Fastify pattern (see `requireAuth`); testable in isolation |
| Audit log mutation protection | Application-level guards | Existing SQLite triggers (`audit_log_no_update`, `audit_log_no_delete`) | Already enforced at DB level from Phase 1 |
| Relative timestamp display | Custom date formatting | Inline calculation with `Intl.RelativeTimeFormat` | No library needed; ~10 lines of utility code |

**Key insight:** The project deliberately avoids heavy abstractions. Thin wrappers (GitLabClient class, requireAdmin middleware) are the right level of structure for this codebase's scale.

## Common Pitfalls

### Pitfall 1: Manual Job Trigger Complexity

**What goes wrong:** `POST /projects/:id/jobs/:job_id/play` requires a specific `job_id` integer, not a job name. Manual jobs only exist in a pipeline run with status `manual` — there is no "pending manual job" until a pipeline run creates one.

**Why it happens:** The GitLab data model for manual jobs is: a pipeline runs, creates jobs, some are `manual` (blocked waiting for human). The `job_id` is per-pipeline-run, not a stable config-time value.

**How to avoid:** For `manual_job` action type, the trigger flow is:
1. Create a new pipeline: `POST /api/v4/projects/:id/pipeline` with `ref`
2. Poll pipeline jobs: `GET /api/v4/projects/:id/pipelines/:pipeline_id/jobs?scope=manual`
3. Find the job with `name === action.gitlab_job_name`
4. Play it: `POST /api/v4/projects/:id/jobs/:job_id/play`

This is a multi-step server-side operation. The `gitlab_job_name` stored in the `actions` table is the job name (stable across runs), not a job ID.

**Warning signs:** If the action form stores a `job_id` integer instead of a `job_name` string, this is wrong.

### Pitfall 2: Config Schema Missing GitLab Base URL

**What goes wrong:** `loadGitLabToken()` provides the token but not the GitLab instance URL. GitLabClient needs both.

**Why it happens:** Phase 1 only configured the token (as a Docker secret). The `appConfigSchema` has no `gitlab` section.

**How to avoid:** Add to `config/schema.ts`:
```typescript
gitlab: z.object({
  base_url: z.string().url('gitlab.base_url must be a valid URL'),
}).optional(),
```
And to `config.yaml.example`:
```yaml
gitlab:
  base_url: https://gitlab.example.com
```
Then pass `config.gitlab.base_url` when constructing `GitLabClient` in `index.ts`.

**Warning signs:** If GitLabClient receives `undefined` for `baseUrl`, all requests silently go to `undefined/api/v4/...`.

### Pitfall 3: Schema Missing Columns for Usage Stats and Soft Delete

**What goes wrong:** `actions` table has no `last_triggered_at`, `trigger_count`, `last_triggered_by`, `last_status` columns. `users` table has no `is_active` column. These are required by CONTEXT.md decisions.

**Why it happens:** Schema was defined before these UX requirements were finalized in discussion.

**How to avoid:** Write `0004_phase3.sql` migration early (Wave 0 task) with:
```sql
ALTER TABLE actions ADD COLUMN last_triggered_at TEXT;
ALTER TABLE actions ADD COLUMN last_triggered_by INTEGER REFERENCES users(id);
ALTER TABLE actions ADD COLUMN trigger_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE actions ADD COLUMN last_status TEXT;
ALTER TABLE actions ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
```
Update `schema.ts` to match.

### Pitfall 4: Race Condition on Double-Trigger

**What goes wrong:** User double-clicks trigger button; two simultaneous requests both pass the permission check and both trigger GitLab.

**Why it happens:** PIPE-04 requires button disabling while in-flight, but that is frontend-only. Backend has no guard.

**How to avoid:** Frontend disables button immediately on click and re-enables after response (loading state). For v1 this is sufficient — the CONTEXT.md requirement is "trigger button disabled while action is in-flight." No server-side lock needed unless explicitly requested.

### Pitfall 5: Admin Route Accessible Without Server-Side Check

**What goes wrong:** Frontend `AdminRoute` component hides `/admin` from non-admins in the UI, but the API routes `/api/admin/*` are not protected.

**Why it happens:** Forgetting to add `{ preHandler: requireAdmin }` to every admin route.

**How to avoid:** Use a Fastify plugin-level `preHandler` that applies to all routes registered under that plugin, rather than per-route decoration:

```typescript
// backend/src/routes/admin/index.ts
export async function adminRoutes(fastify: FastifyInstance): Promise<void> {
  // Apply requireAdmin to ALL routes in this plugin
  fastify.addHook('preHandler', requireAdmin);

  await fastify.register(actionAdminRoutes);
  await fastify.register(userAdminRoutes);
  await fastify.register(permissionRoutes);
  await fastify.register(auditLogRoutes);
}
```

### Pitfall 6: Infinite Scroll State Desync

**What goes wrong:** Admin filters the audit log, but the infinite scroll cursor still points to a previous unfiltered position — results are wrong.

**Why it happens:** Filter change must reset cursor and items array to empty.

**How to avoid:** In the React component, `useEffect` that watches filter values must reset `cursor = null` and `items = []` before re-fetching.

## Code Examples

Verified patterns from official sources:

### GitLab: Trigger Scheduled Pipeline
```
POST /api/v4/projects/{id}/pipeline_schedules/{pipeline_schedule_id}/play
Header: PRIVATE-TOKEN: <token>
Response: 201 Created (no body — just status)
```
Source: https://docs.gitlab.com/ee/api/pipeline_schedules.html

### GitLab: Create Pipeline (first step for manual job)
```
POST /api/v4/projects/{id}/pipeline
Header: PRIVATE-TOKEN: <token>
Body: { "ref": "main" }
Response: { "id": 12345, "status": "pending", ... }
```
Source: https://docs.gitlab.com/ee/api/pipelines.html

### GitLab: List Pipeline Jobs (filtered to manual)
```
GET /api/v4/projects/{id}/pipelines/{pipeline_id}/jobs?scope=manual
Header: PRIVATE-TOKEN: <token>
Response: [{ "id": 456, "name": "deploy", "status": "manual", ... }]
```
Source: https://docs.gitlab.com/ee/api/jobs.html

### GitLab: Play Manual Job
```
POST /api/v4/projects/{id}/jobs/{job_id}/play
Header: PRIVATE-TOKEN: <token>
Response: { "id": 456, "status": "pending", ... }
```
Source: https://docs.gitlab.com/ee/api/jobs.html

### GitLab: List Projects (for admin search)
```
GET /api/v4/projects?search=foo&per_page=20&order_by=name
Header: PRIVATE-TOKEN: <token>
Response: [{ "id": 1, "name": "MyProject", "path": "my-project", "namespace": { "full_path": "group/sub" } }]
```
Source: https://docs.gitlab.com/ee/api/projects.html

### GitLab: List Pipeline Schedules for Project
```
GET /api/v4/projects/{id}/pipeline_schedules
Header: PRIVATE-TOKEN: <token>
Response: [{ "id": 13, "description": "Daily Deploy", "ref": "main", "active": true, ... }]
```
Source: https://docs.gitlab.com/ee/api/pipeline_schedules.html

### Drizzle: Insert with returning (for action CRUD)
```typescript
// Create action and get back the ID
const [newAction] = db
  .insert(actions)
  .values({ name, description, type, gitlab_project_id, gitlab_ref, gitlab_job_name, pipeline_schedule_id })
  .returning()
  .all();
```

### Drizzle: Upsert permission (insert or ignore)
```typescript
// Grant permission — ignore if already exists
db.insert(userActionPermissions)
  .values({ user_id: userId, action_id: actionId })
  .onConflictDoNothing()
  .run();
```

### Drizzle: Delete permission (revoke)
```typescript
db.delete(userActionPermissions)
  .where(
    and(
      eq(userActionPermissions.user_id, userId),
      eq(userActionPermissions.action_id, actionId)
    )
  )
  .run();
```

### Relative timestamp utility (frontend, no library)
```typescript
// frontend/src/lib/relative-time.ts
export function relativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (diff < 60_000) return rtf.format(-Math.round(diff / 1000), 'second');
  if (diff < 3_600_000) return rtf.format(-Math.round(diff / 60_000), 'minute');
  if (diff < 86_400_000) return rtf.format(-Math.round(diff / 3_600_000), 'hour');
  return rtf.format(-Math.round(diff / 86_400_000), 'day');
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `node-fetch` / `axios` for server HTTP | Native `fetch` (built-in) | Node 18+ (stable Node 21+) | No dependency, same API |
| OFFSET-based pagination | Cursor (keyset) pagination | Standard for infinite scroll | No table-scan degradation |

**Deprecated/outdated:**
- `node-fetch` v2/v3: Not needed. Node 23 has `globalThis.fetch` built in. Confirmed: Node version in use is v23.11.0.

## Open Questions

1. **Manual Job Trigger — Pipeline Polling**
   - What we know: Creating a pipeline is instant, but manual jobs appear as `manual` status in the jobs list only after the pipeline initializes (a few seconds).
   - What's unclear: Do we need to poll for the job to appear, or is it immediate in the API response? Response timing may vary.
   - Recommendation: For v1, attempt the jobs list immediately after pipeline creation. If the named job is not found, return an error with `{ error: 'manual job not ready — retry' }`. The frontend can show a "Triggering..." state and retry once after 2 seconds. Do not implement long-polling server-side for Phase 3.

2. **GitLab API Rate Limiting**
   - What we know: GitLab has rate limits; specifics vary by instance (self-hosted vs. GitLab.com).
   - What's unclear: Whether the admin project search will hit rate limits during rapid autocomplete typing.
   - Recommendation: Debounce the project search input (300ms) on the frontend. No server-side rate limiting needed for Phase 3 at this app's scale (15-50 users).

3. **is_active vs. hard delete for actions**
   - What we know: Users get soft delete per CONTEXT.md. Actions schema has no `is_active` yet.
   - What's unclear: Should admin deleting an action hard-delete or soft-delete? The CONTEXT.md says "delete action configurations" (ADMN-01) without specifying.
   - Recommendation: Hard delete for actions (simple, and action audit log entries reference action name as a JSON string — not FK dependent). Soft delete only for users as specified.

## Validation Architecture

> nyquist_validation is NOT set in `.planning/config.json` (no `workflow.nyquist_validation` key) — skipping this section.

## Sources

### Primary (HIGH confidence)
- GitLab Pipeline Schedules API — https://docs.gitlab.com/ee/api/pipeline_schedules.html — trigger endpoint, list endpoint, response format
- GitLab Jobs API — https://docs.gitlab.com/ee/api/jobs.html — play manual job endpoint, scope=manual filter
- GitLab Projects API — https://docs.gitlab.com/ee/api/projects.html — search params, response structure
- GitLab Pipelines API — https://docs.gitlab.com/ee/api/pipelines.html — create pipeline endpoint, status values
- Codebase direct read — schema.ts, server.ts, auth.ts, require-auth.ts, config/index.ts, package.json — all patterns verified against actual code

### Secondary (MEDIUM confidence)
- Node.js v23 built-in fetch — confirmed via `node --version` returning v23.11.0; native fetch is stable in Node 18+

### Tertiary (LOW confidence)
- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries already in use in codebase; verified via package.json reads
- Architecture: HIGH — patterns derived from existing codebase patterns and official GitLab API docs
- GitLab API endpoints: HIGH — verified directly from official GitLab docs
- Manual job trigger flow: MEDIUM — multi-step flow is logically derived from API docs; polling timing is empirical

**Research date:** 2026-03-01
**Valid until:** 2026-04-01 (stable GitLab API; no fast-moving dependencies)
