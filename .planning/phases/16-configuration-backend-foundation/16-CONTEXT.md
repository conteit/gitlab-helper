# Phase 16: Configuration & Backend Foundation - Context

**Gathered:** 2026-03-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Config schema, access control, GitLabClient.put(), MrService, DependencyDashboardService, and /api/mr plugin. Admins can configure MR monitoring settings and non-admin access, with the full backend API surface in place for MR data fetching, Renovate Dashboard parsing, and force-unlock write operations.

</domain>

<decisions>
## Implementation Decisions

### Configuration storage
- All MR monitoring settings stored in SQLite database, managed via admin UI (NOT config.yaml)
- Dedicated "MR Monitoring" admin page with form for all CONF-01 through CONF-04 fields
- `mr_monitoring.enabled` access flag also lives in DB (not config.yaml) — consistent with the rest
- Feature disabled by default; admin must explicitly configure and enable it — no guessing at defaults

### Monitored projects
- Default: auto-derive from projects already referenced by configured actions (reuse existing projects table data)
- Admin can add additional projects on top of action-referenced ones via GitLab search/picker (reuse existing project discovery pattern)
- Additive only — no exclusion mechanism for action-referenced projects
- Extra projects are stored in the settings DB alongside other MR monitoring config

### Dependency Dashboard issue identification
- Auto-discover: when admin adds a project in the MR monitoring settings UI, search GitLab for issue titled "Dependency Dashboard" and pre-fill the IID
- Admin can accept the discovered IID or override with a custom one
- If no Dependency Dashboard issue found, the field stays empty — project is still monitored for MRs but Renovate Dashboard panel is hidden for that project
- MR classification (Renovate vs standard) still works via username matching regardless of dashboard issue presence

### Renovate trigger action
- Global default trigger action configurable in MR monitoring settings
- Each monitored project can optionally override with a different action (or "none" to disable trigger for that project)
- Trigger reuses existing action mechanism — no separate trigger infrastructure
- Audit: no duplicate logging; existing action trigger audit pipeline is sufficient

### Force-unlock audit
- Force-unlock logged to existing audit_log table with action type `dependency_dashboard_unlock`
- Detail level: who, when, action type, project, MR IIDs unlocked, dashboard issue IID — no full before/after text diff
- Force-unlock available to any authenticated user when mr_monitoring is enabled (not admin-only)

### Claude's Discretion
- Database schema design for settings storage (key-value table vs structured table)
- GitLabClient.put() implementation details
- MrService and DependencyDashboardService internal architecture
- API route structure within /api/mr plugin
- Polling offset strategy relative to pipeline poller

</decisions>

<specifics>
## Specific Ideas

- Renovate trigger action should support different cycles per project group (e.g., different macro projects with different Renovate instances)
- Project discovery should reuse the same GitLab search/picker pattern already used in action configuration — consistent admin UX
- The "Dependency Dashboard" title search should be a simple issue search on the settings page, not an automatic background poll

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/src/config/schema.ts`: Zod-based config validation — pattern for schema design, though MR settings go to DB not YAML
- `backend/src/gitlab/client.ts`: GitLabClient with get/post/delete/graphql — needs `put()` added for Dashboard checkbox editing
- `backend/src/routes/monitoring-summary.ts`: Non-admin accessible route pattern using `requireAuth` hook — model for /api/mr routes
- `backend/src/routes/admin/`: Admin route patterns — model for MR monitoring settings endpoints
- Existing project discovery flow in action configuration — reusable for adding monitored projects

### Established Patterns
- Fastify plugin architecture for route registration
- `requireAuth` middleware for non-admin routes, `requireAdmin` for admin routes
- SQLite + Drizzle ORM for data storage
- Audit logging via existing audit_log table with action types

### Integration Points
- New `/api/mr` Fastify plugin alongside existing route plugins
- New admin routes under `/api/admin/mr-settings` (or similar) for configuration CRUD
- Settings stored in new DB table(s) via Drizzle migration
- GitLabClient.put() method addition for issue body updates

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 16-configuration-backend-foundation*
*Context gathered: 2026-03-27*
