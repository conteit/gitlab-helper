# Phase 16: Configuration & Backend Foundation - Research

**Researched:** 2026-03-27
**Domain:** Fastify plugin architecture, Drizzle ORM migrations, GitLab Issues API
**Confidence:** HIGH

## Summary

Phase 16 builds the database schema, backend API surface, and service layer needed by subsequent phases. All configuration lives in SQLite (not config.yaml). The phase introduces three new backend concerns: MR monitoring settings storage, the GitLabClient.put() method, and the /api/mr plugin with MrService and DependencyDashboardService.

The project already has all necessary infrastructure: custom SQL migration runner, Drizzle ORM with better-sqlite3, Fastify plugin architecture with requireAuth/requireAdmin middleware, and audit_log table. This phase adds to that foundation rather than introducing new infrastructure patterns.

The DependencyDashboard write path is the most critical operation: it must re-read the issue body immediately before PUT, hold a per-issue in-memory lock, enforce a 900K char ceiling, and write an audit log entry. The GitLab Issues API uses PUT to `/api/v4/projects/:id/issues/:issue_iid` with a `description` field (max 1,048,576 chars from GitLab's side; the app enforces 900K).

**Primary recommendation:** Follow the exact patterns already established in this codebase — custom SQL migrations in `backend/src/db/migrations/`, Drizzle schema additions in `schema.ts`, Fastify plugin with opts injection, Zod validation on route input. No new libraries required.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### Configuration storage
- All MR monitoring settings stored in SQLite database, managed via admin UI (NOT config.yaml)
- Dedicated "MR Monitoring" admin page with form for all CONF-01 through CONF-04 fields
- `mr_monitoring.enabled` access flag also lives in DB (not config.yaml) — consistent with the rest
- Feature disabled by default; admin must explicitly configure and enable it — no guessing at defaults

#### Monitored projects
- Default: auto-derive from projects already referenced by configured actions (reuse existing projects table data)
- Admin can add additional projects on top of action-referenced ones via GitLab search/picker (reuse existing project discovery pattern)
- Additive only — no exclusion mechanism for action-referenced projects
- Extra projects are stored in the settings DB alongside other MR monitoring config

#### Dependency Dashboard issue identification
- Auto-discover: when admin adds a project in the MR monitoring settings UI, search GitLab for issue titled "Dependency Dashboard" and pre-fill the IID
- Admin can accept the discovered IID or override with a custom one
- If no Dependency Dashboard issue found, the field stays empty — project is still monitored for MRs but Renovate Dashboard panel is hidden for that project
- MR classification (Renovate vs standard) still works via username matching regardless of dashboard issue presence

#### Renovate trigger action
- Global default trigger action configurable in MR monitoring settings
- Each monitored project can optionally override with a different action (or "none" to disable trigger for that project)
- Trigger reuses existing action mechanism — no separate trigger infrastructure
- Audit: no duplicate logging; existing action trigger audit pipeline is sufficient

#### Force-unlock audit
- Force-unlock logged to existing audit_log table with action type `dependency_dashboard_unlock`
- Detail level: who, when, action type, project, MR IIDs unlocked, dashboard issue IID — no full before/after text diff
- Force-unlock available to any authenticated user when mr_monitoring is enabled (not admin-only)

### Claude's Discretion
- Database schema design for settings storage (key-value table vs structured table)
- GitLabClient.put() implementation details
- MrService and DependencyDashboardService internal architecture
- API route structure within /api/mr plugin
- Polling offset strategy relative to pipeline poller

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CONF-01 | Admin can configure Renovate bot username(s) for MR classification | `mr_monitoring_settings` table; admin PUT endpoint; Zod array-of-strings validation |
| CONF-02 | Admin can configure JIRA base URL for ticket linking | Single text field in `mr_monitoring_settings`; stored alongside other settings |
| CONF-03 | Admin can configure which projects to monitor for MRs | `mr_monitored_projects` table; project picker reuses existing `/api/admin/gitlab/projects` proxy; Dependency Dashboard IID stored per-project |
| CONF-04 | Admin can configure the Renovate trigger action to display on the MR view | Global default action_id + per-project override; FK to existing `actions` table |
| ACCS-01 | Non-admin users can access MR Monitoring view when enabled via configurable setting | `mr_monitoring.enabled` DB flag; new `requireMrMonitoring` middleware checks the flag; admin bypasses check |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Fastify | ^5.7.4 | HTTP server / plugin architecture | Already in use |
| Drizzle ORM | ^0.45.1 | SQLite query builder + schema | Already in use |
| better-sqlite3 | ^12.6.2 | SQLite driver | Already in use |
| Zod | ^4.3.6 | Runtime input validation | Already in use |
| Vitest | ^3.2.4 | Unit test framework | Already in use |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| drizzle-kit | ^0.31.9 | Schema generation tooling | Not used for migrations here — project uses custom SQL runner |

**No new dependencies required for this phase.**

**Installation:** N/A — all dependencies already present

## Architecture Patterns

### Recommended Project Structure
```
backend/src/
├── db/
│   ├── migrations/
│   │   └── 0006_phase16_mr_monitoring.sql   # new
│   └── schema.ts                            # add new tables
├── gitlab/
│   └── client.ts                            # add put() method
├── routes/
│   ├── admin/
│   │   ├── index.ts                         # register mr-settings sub-plugin
│   │   └── mr-settings.ts                   # new: CRUD for mr monitoring config
│   └── mr/
│       └── index.ts                         # new: /api/mr plugin
├── services/
│   ├── mr-service.ts                        # new: GitLab MR list fetcher
│   └── dependency-dashboard-service.ts      # new: issue read/write + lock
└── middleware/
    └── require-mr-monitoring.ts             # new: gate on enabled flag
```

### Pattern 1: Custom SQL Migration
**What:** New SQL file in `backend/src/db/migrations/` following `NNNN_name.sql` naming. The existing `runMigrations()` applies them in lexicographic order and tracks in `_migrations` table.
**When to use:** Every schema change.
**Example:**
```sql
-- Migration: 0006_phase16_mr_monitoring
CREATE TABLE IF NOT EXISTS mr_monitoring_settings (
  id                        INTEGER PRIMARY KEY CHECK (id = 1), -- singleton row
  enabled                   INTEGER NOT NULL DEFAULT 0,
  renovate_bot_usernames    TEXT    NOT NULL DEFAULT '[]',       -- JSON array of strings
  jira_base_url             TEXT,
  default_trigger_action_id INTEGER REFERENCES actions(id) ON DELETE SET NULL,
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Seed the singleton row so reads never need INSERT-or-ignore logic
INSERT OR IGNORE INTO mr_monitoring_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS mr_monitored_projects (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  gitlab_project_id        INTEGER NOT NULL UNIQUE,
  gitlab_project_name      TEXT,
  dependency_dashboard_iid INTEGER,          -- nullable: missing = no Renovate panel
  trigger_action_id        INTEGER REFERENCES actions(id) ON DELETE SET NULL, -- null = use global default, -1 sentinel = disabled
  added_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
```

### Pattern 2: Drizzle Schema Addition
**What:** Mirror new SQL tables in `backend/src/db/schema.ts` using `sqliteTable`. Drizzle is used only as a query-builder here — migrations are raw SQL.
**When to use:** Every new table that needs typed ORM queries.
**Example:**
```typescript
// Source: existing schema.ts pattern
export const mrMonitoringSettings = sqliteTable('mr_monitoring_settings', {
  id: integer('id').primaryKey(),
  enabled: integer('enabled').notNull().default(0),
  renovate_bot_usernames: text('renovate_bot_usernames').notNull().default('[]'),
  jira_base_url: text('jira_base_url'),
  default_trigger_action_id: integer('default_trigger_action_id').references(() => actions.id),
  updated_at: text('updated_at').notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});

export const mrMonitoredProjects = sqliteTable('mr_monitored_projects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  gitlab_project_id: integer('gitlab_project_id').notNull().unique(),
  gitlab_project_name: text('gitlab_project_name'),
  dependency_dashboard_iid: integer('dependency_dashboard_iid'),
  trigger_action_id: integer('trigger_action_id').references(() => actions.id),
  added_at: text('added_at').notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`),
});
```

### Pattern 3: Fastify Plugin Registration
**What:** New plugins are registered in `adminRoutes` (admin-only) or directly in `buildServer` (mixed-auth). Plugin receives dependencies via `opts` parameter.
**When to use:** Every new route group.
**Example:**
```typescript
// In routes/admin/index.ts — add to adminRoutes()
await fastify.register(mrSettingsAdminRoutes, {
  prefix: '/mr-settings',
  gitLabClient: opts.gitLabClient,
});
```

```typescript
// In server.ts — register non-admin /api/mr alongside /api/monitoring
await fastify.register(mrRoutes, {
  prefix: '/api/mr',
  gitLabClient,
  mrService,
  dependencyDashboardService,
});
```

### Pattern 4: requireMrMonitoring Middleware
**What:** A new preHandler hook that reads `mr_monitoring_settings.enabled` from DB. Admins bypass it (always allowed). Non-admins get 403 when feature is disabled.
**When to use:** All routes under `/api/mr` plugin.
**Example:**
```typescript
export async function requireMrMonitoring(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent) return;

  // Admins always have access
  if (request.session.is_admin) return;

  const settings = db.select().from(mrMonitoringSettings).where(eq(mrMonitoringSettings.id, 1)).get();
  if (!settings?.enabled) {
    return reply.status(403).send({ error: 'MR Monitoring is not enabled' });
  }
}
```

### Pattern 5: GitLabClient.put()
**What:** Add `put<T>(path, body)` method to `GitLabClient` matching the existing `post()` shape exactly.
**Example:**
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

### Pattern 6: DependencyDashboardService write lock
**What:** Per-issue in-memory `Map<number, Promise<void>>` serializes concurrent writes to the same issue. Prevents interleaving reads/writes.
**When to use:** `PUT /api/mr/dependency-dashboard` handler.
**Example:**
```typescript
// Single write lock per issue IID
const writeLocks = new Map<number, Promise<void>>();

async function withIssueLock<T>(issueIid: number, fn: () => Promise<T>): Promise<T> {
  const prev = writeLocks.get(issueIid) ?? Promise.resolve();
  let resolve!: () => void;
  const next = new Promise<void>((r) => { resolve = r; });
  writeLocks.set(issueIid, next);
  try {
    await prev;
    return await fn();
  } finally {
    resolve();
    if (writeLocks.get(issueIid) === next) writeLocks.delete(issueIid);
  }
}
```

### Pattern 7: Singleton row settings table (Recommended schema approach)
**What:** `mr_monitoring_settings` is a singleton table (CHECK id = 1, seeded at migration time). Structured columns rather than key-value pairs give type safety, allow FK references (e.g., to actions), and match the Drizzle ORM model well.
**Why over key-value:** No JSON parsing at query time, proper FK constraints, typed Drizzle selects.

### Anti-Patterns to Avoid
- **Reading settings per-request without caching:** The settings row is read on every middleware invocation. Use a lightweight in-process cache (invalidated on admin PUT) to avoid hot DB path. Or accept the DB read — WAL mode + busy_timeout makes it cheap.
- **Using frontend-supplied issue body as base for PUT:** The CONTEXT.md explicitly forbids this. Always re-read from GitLab immediately before writing.
- **Calling the DependencyDashboard PUT without the write lock:** Concurrent requests could interleave read/modify/write cycles, corrupting checkbox state.
- **Storing renovate_bot_usernames as separate table rows:** JSON text column in the singleton row is simpler and sufficient; a separate table adds join complexity for a small list.
- **Registering /api/mr under adminRoutes:** The /api/mr plugin is user-facing (requireMrMonitoring, not requireAdmin). Register it in `buildServer` alongside `/api/actions` and `/api/monitoring`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Migration tracking | Custom versioning scheme | Existing `runMigrations()` + `_migrations` table | Already implemented, sequential SQL files |
| Request validation | Manual if/else type checks | Zod `safeParse()` | Already used everywhere; consistent error format |
| Admin auth guard | Custom session check | `requireAdmin` middleware | Already tested, handles must_change_password edge case |
| Auth guard | Custom session check | `requireAuth` middleware | Same |
| SQLite query builder | Raw template string SQL | Drizzle ORM | Type safety, prevents injection |
| Issue size limit guard | Custom length check | Simple `body.length > 900_000` check + early-return 422 | Not complex, just must be present |

**Key insight:** This codebase already solves auth, DB access, migrations, and validation. Phase 16 composes those pieces into new routes and services.

## Common Pitfalls

### Pitfall 1: Monitored projects list — action-derived vs explicit
**What goes wrong:** The MR summary response silently omits action-referenced projects because only `mr_monitored_projects` table is queried.
**Why it happens:** The data model splits "auto-derived from actions" and "explicitly added" projects. Only explicitly added ones live in `mr_monitored_projects`.
**How to avoid:** `MrService.getMonitoredProjectIds()` must UNION: `SELECT DISTINCT gitlab_project_id FROM actions` + `SELECT gitlab_project_id FROM mr_monitored_projects`. De-duplicate before fetching MRs.
**Warning signs:** MR summary returns empty when projects exist in actions table but none in `mr_monitored_projects`.

### Pitfall 2: Dependency Dashboard write — stale body base
**What goes wrong:** Two concurrent users unlock different MRs; the second PUT overwrites the first because both read the same base body.
**Why it happens:** No serialization of reads/writes.
**How to avoid:** Per-issue write lock (Pattern 6 above). Always re-read body inside the lock, not before acquiring it.
**Warning signs:** Unlocked MRs re-appear as locked after a concurrent operation.

### Pitfall 3: renovate_bot_usernames JSON storage
**What goes wrong:** Storing `["renovate-bot"]` as a JSON string but forgetting to parse on read; code does string comparison against the raw JSON.
**Why it happens:** SQLite stores text; Drizzle returns the raw string.
**How to avoid:** Always `JSON.parse(settings.renovate_bot_usernames)` on read. Validate on write with `z.array(z.string())` Zod schema.
**Warning signs:** MR classification puts all MRs in "standard" bucket even when username matches.

### Pitfall 4: trigger_action_id null ambiguity
**What goes wrong:** `null` for trigger_action_id means "use global default", but the global default itself can also be null. The MR summary response then has no trigger action — correct behavior — but no explicit signal to the frontend.
**Why it happens:** Two levels of nullable FK.
**How to avoid:** MrService resolves the effective trigger action at query time: project-level override if set, else global default if set, else null. Return the resolved action ID (or null) in the API response so the frontend doesn't need to replicate resolution logic.
**Warning signs:** Frontend shows no trigger button when global default is set but project override is null.

### Pitfall 5: 900K char ceiling vs GitLab's 1,048,576 limit
**What goes wrong:** Using GitLab's limit (1,048,576) rather than the decided ceiling (900,000).
**Why it happens:** GitLab API docs show 1,048,576; code comments may reference this.
**How to avoid:** The app enforces 900K as decided in CONTEXT.md (accumulated context section). Return HTTP 422 with a clear message before calling GitLab.
**Warning signs:** Extremely large Dependency Dashboard bodies get written then fail on re-read.

### Pitfall 6: Migration file ordering
**What goes wrong:** New migration named `0006_phase16_mr_monitoring.sql` runs before `0005_phase4.sql` if names don't sort correctly.
**Why it happens:** `runMigrations()` uses lexicographic sort on filenames.
**How to avoid:** Verify that `'0006_...' > '0005_...'` in lexicographic order (it does — confirmed by existing naming pattern). Use zero-padded 4-digit prefix.
**Warning signs:** Server fails to start with FK constraint error because `actions` table doesn't exist yet.

## Code Examples

### GET /api/mr/summary — aggregate response shape
```typescript
// Source: based on REQUIREMENTS.md MRMON-01, MRMON-05
interface MrSummaryResponse {
  success: boolean;
  data: {
    projects: Array<{
      projectId: number;
      projectName: string;
      totalMrCount: number;
      renovateMrCount: number;
      standardMrCount: number;
      dependencyDashboardIid: number | null; // null = no Renovate panel
      effectiveTriggerActionId: number | null;
    }>;
    lastFetchedAt: string; // ISO-8601
  };
}
```

### GET /api/mr/projects/:id/mrs — per-project MR list shape
```typescript
// Source: based on GitLab MR API response fields relevant to phase 17/18
interface ProjectMrsResponse {
  success: boolean;
  data: {
    projectId: number;
    mrs: Array<{
      iid: number;
      title: string;
      webUrl: string;
      state: string;
      draft: boolean;
      authorUsername: string;
      isRenovate: boolean;
      detailedMergeStatus: string; // GitLab field: mergeable, blocked, etc.
      headPipeline: { status: string } | null;
      createdAt: string;
      updatedAt: string;
    }>;
  };
}
```

### PUT /api/mr/dependency-dashboard — request/response
```typescript
// Request body
interface UnlockRequest {
  projectId: number;
  issueIid: number;
  mrIidsToUnlock: number[]; // MR IIDs to tick in the "Rate-Limited" section
}

// Response
interface UnlockResponse {
  success: boolean;
  data: { unlockedCount: number };
}
```

### GitLab Issues API — update issue description
```
PUT /api/v4/projects/:id/issues/:issue_iid
Body: { "description": "<updated markdown body>" }
Response: full issue object including updated description
Max description length (GitLab): 1,048,576 chars
App-enforced ceiling: 900,000 chars
```

### Audit log entry for dependency_dashboard_unlock
```typescript
// Source: established pattern in routes/admin/actions.ts
db.insert(auditLog).values({
  user_id: request.session.user_id,
  action: 'dependency_dashboard_unlock',
  detail: JSON.stringify({
    project_id: body.projectId,
    issue_iid: body.issueIid,
    mr_iids_unlocked: body.mrIidsToUnlock,
  }),
}).run();
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Config in YAML only | DB-stored runtime config for feature flags | This phase | Admin can toggle without restart |
| Client only has GET/POST/DELETE/graphql | Add PUT for issue body writes | This phase | DependencyDashboard unlock enabled |

**Deprecated/outdated:**
- None in this phase — all patterns are extensions of current architecture.

## Open Questions

1. **Settings read caching for requireMrMonitoring middleware**
   - What we know: The middleware reads `mr_monitoring_settings` on every non-admin /api/mr request. SQLite WAL + busy_timeout makes individual reads cheap (<1ms).
   - What's unclear: Whether to add an in-process singleton cache (e.g., cached for 5s) to avoid repeated DB reads under load.
   - Recommendation: Start without caching. The DB read is a single-row primary key lookup under WAL — it's fast enough. Add caching only if profiling shows it as a hotspot. Invalidate cache in the admin settings PUT handler if/when cache is added.

2. **Polling offset strategy for MR poller (Claude's Discretion)**
   - What we know: The 2-minute MR poll interval must be offset from the 30s pipeline poller (from STATE.md accumulated context).
   - What's unclear: Phase 16 only builds the backend API surface; the MR poller is not started until the phase where the data is consumed. This phase may not need to start any poll at all.
   - Recommendation: Phase 16 does NOT start the MR poller. `MrService` is stateless (no poll timer). Polling can be introduced in Phase 17 or 18 when the frontend needs fresh data.

3. **`mr_monitored_projects` sentinel value for "disable trigger"**
   - What we know: Per-project trigger override can be "none" to disable trigger for that project. A null FK means "use global default".
   - What's unclear: How to represent "explicitly disabled" vs "use global default" in the FK column (both would be null).
   - Recommendation: Use a sentinel approach in the API layer rather than the DB. Store a boolean flag `trigger_disabled INTEGER NOT NULL DEFAULT 0` alongside the nullable FK. When `trigger_disabled = 1`, return `effectiveTriggerActionId: null` regardless of the FK. When `trigger_disabled = 0` and FK is null, fall through to global default.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 3.x |
| Config file | None detected — uses default Vitest config via `package.json` scripts |
| Quick run command | `cd backend && npm test` |
| Full suite command | `cd backend && npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CONF-01 | Renovate bot usernames stored/retrieved correctly (JSON roundtrip) | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ Wave 0 |
| CONF-02 | JIRA base URL stored/retrieved; null when unset | unit | `cd backend && npx vitest run src/routes/admin/mr-settings.test.ts` | ❌ Wave 0 |
| CONF-03 | Monitored projects = UNION(action projects, explicit projects) | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ Wave 0 |
| CONF-04 | Effective trigger action resolves: project override > global default > null | unit | `cd backend && npx vitest run src/services/mr-service.test.ts` | ❌ Wave 0 |
| ACCS-01 | requireMrMonitoring: blocks non-admin when disabled; allows when enabled; always allows admin | unit | `cd backend && npx vitest run src/middleware/require-mr-monitoring.test.ts` | ❌ Wave 0 |
| (write safety) | DependencyDashboard PUT re-reads body before write; respects 900K ceiling | unit | `cd backend && npx vitest run src/services/dependency-dashboard-service.test.ts` | ❌ Wave 0 |
| (write safety) | GitLabClient.put() sends correct method/headers | unit | `cd backend && npx vitest run src/gitlab/client.test.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `cd backend && npm test`
- **Per wave merge:** `cd backend && npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `backend/src/services/mr-service.test.ts` — covers CONF-01, CONF-03, CONF-04
- [ ] `backend/src/services/dependency-dashboard-service.test.ts` — covers write safety, 900K ceiling, lock behavior
- [ ] `backend/src/routes/admin/mr-settings.test.ts` — covers CONF-02 and settings CRUD
- [ ] `backend/src/middleware/require-mr-monitoring.test.ts` — covers ACCS-01
- [ ] `backend/src/gitlab/client.test.ts` — covers put() method (GET/POST/DELETE already untested; add put() here)

## Sources

### Primary (HIGH confidence)
- Codebase read: `backend/src/gitlab/client.ts` — confirmed GET/POST/DELETE/graphql shape; put() will mirror post()
- Codebase read: `backend/src/db/schema.ts` — confirmed Drizzle table definitions and sql`` default pattern
- Codebase read: `backend/src/db/migrate.ts` — confirmed custom SQL migration runner, lexicographic sort
- Codebase read: `backend/src/routes/admin/index.ts` — confirmed Fastify plugin registration pattern with requireAdmin hook
- Codebase read: `backend/src/routes/monitoring-summary.ts` — confirmed requireAuth (non-admin) plugin pattern
- Codebase read: `backend/src/middleware/require-auth.ts` + `require-admin.ts` — confirmed middleware chain
- Codebase read: `backend/src/routes/admin/actions.ts` — confirmed audit log insert pattern
- Codebase read: `backend/src/server.ts` — confirmed plugin registration in buildServer
- Official GitLab API docs (fetched 2026-03-27): PUT `/api/v4/projects/:id/issues/:issue_iid`, description max 1,048,576 chars

### Secondary (MEDIUM confidence)
- `.planning/phases/16-configuration-backend-foundation/16-CONTEXT.md` — locked decisions including 900K ceiling, singleton row for settings, audit action type

### Tertiary (LOW confidence)
- None

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — entire stack read from codebase directly
- Architecture: HIGH — patterns derived from existing code, no inference needed
- Pitfalls: HIGH for write-safety pitfalls (explicit in CONTEXT.md); MEDIUM for trigger_action_id sentinel (design decision under Claude's Discretion)
- GitLab API: HIGH — verified from official docs

**Research date:** 2026-03-27
**Valid until:** 2026-04-27 (stable codebase, GitLab API stable)
