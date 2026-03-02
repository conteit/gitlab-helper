# Phase 3: Pipeline Proxy and Admin - Context

**Gathered:** 2026-03-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin can configure every GitLab action in the app UI, assign permissions to users, and view the audit trail. Users can trigger only the actions they are permitted to, with every trigger proxied through the server-side token and recorded in the audit log. Two action types: scheduled pipeline and manual job.

</domain>

<decisions>
## Implementation Decisions

### Action configuration form
- GitLab project selection via search/autocomplete — app fetches project list from GitLab API using the server-side token
- After selecting a project, auto-discover available pipeline schedules and manual jobs from GitLab API so admin picks from a list
- Manual entry fallback when GitLab API doesn't return what's needed
- Test-trigger button on the action form — fires the action against GitLab so admin can verify it works before making it available
- Action list shows usage stats: last triggered time, trigger count, and last status — helps admin spot unused or broken actions

### Permission management UX
- Both action-centric and user-centric permission views — admin can manage permissions from either the action page (toggle users) or the user page (toggle actions)
- Bulk controls: "Select all" / "Deselect all" buttons for quick operations (useful when onboarding a new user)
- Soft delete / deactivate for users — disable account but keep record, audit trail stays clean, user can be re-enabled

### Audit log presentation
- Infinite scroll pagination
- Filters: user, action type, and date range (per ADMN-05 requirement)
- Relative timestamps with absolute on hover (GitHub-style "5 min ago")

### Admin navigation & layout
- "Admin" link in the header, visible only to admin users — completely hidden from non-admins
- Admin area at /admin with left sidebar for sub-navigation: Actions, Users, Audit Log
- Subtle visual indicator (badge or accent) to signal admin area — not jarring

### Claude's Discretion
- Permission toggle save behavior (auto-save on toggle vs explicit save button)
- Audit log detail level inline (compact one-liner with expand vs full detail)
- Loading skeletons and error states for GitLab API calls
- Exact admin sidebar styling and visual accent treatment
- Form validation UX details

</decisions>

<specifics>
## Specific Ideas

No specific product references — open to standard approaches for admin UIs.

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `actions` table (schema.ts): Already defined with name, description, type enum, gitlab_project_id, gitlab_ref, gitlab_job_name, pipeline_schedule_id
- `userActionPermissions` table: Join table with user_id + action_id composite primary key — ready for permission CRUD
- `auditLog` table: user_id, action, detail (JSON string) — established pattern for audit logging
- `requireAuth` middleware: Session-based auth check, already used by auth routes
- `loadGitLabToken()`: Reads token from Docker secret — server-side only, ready for proxy use
- `AuthContext` + `useAuth()`: Frontend auth state with user.is_admin flag available for conditional rendering
- `AppLayout`: Sticky header with max-w-7xl container, Outlet for nested routes — admin routes will nest here
- Lucide icons: Already used across the app for consistent iconography

### Established Patterns
- Fastify plugin pattern: Routes registered as async plugins with options (see authRoutes)
- Drizzle ORM: Direct query builder, no repository abstraction — keep this pattern
- Zod validation: Config schema uses Zod — use for request body validation in new routes
- Session fields: request.session.is_admin available for admin route guards
- Audit logging: Insert into auditLog with action string + JSON detail — extend for trigger events
- React Router data router: createBrowserRouter with nested routes and Outlet

### Integration Points
- Backend: New route files under backend/src/routes/ (actions.ts, admin.ts)
- Backend: New middleware for admin-only routes (requireAdmin)
- Backend: GitLab API client module for proxy calls
- Frontend: New admin pages under frontend/src/pages/admin/
- Frontend: Admin route group in App.tsx under PrivateRoute
- Frontend: Admin link in AppLayout header or UserMenu (conditional on is_admin)
- Config: May need GitLab base URL in config.yaml (currently only token is configured)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 03-pipeline-proxy-and-admin*
*Context gathered: 2026-03-01*
