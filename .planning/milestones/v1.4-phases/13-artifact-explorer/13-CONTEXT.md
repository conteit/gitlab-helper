# Phase 13: Artifact Explorer - Context

**Gathered:** 2026-03-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Per-project artifact browsing with filtering, virtual-scrolled table, selection, cleanup preview, and CSV export. Admins select a project, see all its job artifacts loaded via paginated REST, filter and select for cleanup (with locked artifacts excluded), preview the space impact, and export the selection as CSV. Start Cleanup button is wired to a stub modal — real cleanup execution is Phase 14.

</domain>

<decisions>
## Implementation Decisions

### Project selection
- Searchable combobox (shadcn/ui Combobox) at the top of the page
- Dropdown populated from cached project list in `useInstanceHealthStore`
- Auto-selected when navigating from TopProjectsBar click via URL param (e.g. `/admin/monitoring/artifacts?project=123`)
- Shows project name + artifact size in dropdown items

### Data loading
- Backend paginates GitLab REST API: `GET /projects/:id/jobs?per_page=100` with keyset pagination
- New backend endpoint: `GET /api/admin/monitoring/artifacts/:projectId`
- Streaming progress bar in frontend: "Scanning artifacts… 300/1,247 jobs loaded" — table populates incrementally as pages arrive
- Filters apply to loaded data immediately (client-side)

### Session caching
- Fetched job/artifact data cached in a dedicated Zustand store per project
- Switching back to a previously loaded project shows cached data instantly
- Manual refresh button to refetch a project's artifact data

### Table layout
- One row per job — artifact files accessible via expandable row detail
- Compact 6 columns: Checkbox | Job Name | Ref/branch | Age (relative) | File count | Total size
- Pipeline ID and created date available in expandable row or tooltip
- Selection operates at the job level (delete all artifacts for that job)

### Locked artifacts
- Client-side heuristic: for each unique (ref, job_name) pair, the most recent job with `status === 'success'` is marked locked
- Locked rows are visually greyed out with a lock icon
- Tooltip explains: "Protected — most recent successful artifact for this ref"
- Locked rows cannot be selected (checkbox disabled)

### Virtual scrolling
- `@tanstack/react-virtual` library (~3KB gzipped)
- Renders only visible rows — handles 10,000+ rows smoothly
- No full table framework dependency

### Filter design
- Inline filter bar above the table: horizontal row of dropdown selects
- Filters: Age, Size, Type, Branch/Ref, Status — all in one row with Reset button
- Age presets: All, > 7 days, > 30 days, > 90 days, > 180 days, > 1 year (no custom date picker)
- Instant apply on dropdown change — client-side on cached data, no delay
- Reset button clears all filters back to "All"

### Bulk selection
- "Select all matching" checkbox in toolbar between filters and table
- Selects all non-locked rows matching current filters
- Count + size update instantly: "Selected: 892 · 2.8 GB"
- Unchecking deselects all
- Individual row checkboxes also available

### Cleanup preview panel
- Sticky bottom bar positioned above the Health Bar
- Appears (slides up, 200ms ease) when first artifact is selected
- Disappears (slides down) when selection count reaches 0
- Shows: current total size, size of selection, predicted size after deletion, artifact count
- Buttons: Export CSV + Start Cleanup

### CSV export
- Per-job CSV rows: Job ID, Job Name, Pipeline Ref, Status, Created Date, Artifact Count, Total Size (bytes), Total Size (human-readable)
- Filename: `{project-name}-artifacts-{date}.csv`
- Exports only selected artifacts
- CSV is a stopgap — will be replaced by audit log export in a future phase

### Start Cleanup button
- Wired to a stub modal: "Cleanup execution available in a future update"
- Phase 14 replaces the stub with the real confirmation modal, SSE progress view, and verification view

### Claude's Discretion
- Combobox styling and search implementation details
- Streaming mechanism for progressive loading (SSE vs chunked response vs polling)
- Exact expandable row layout for artifact file details
- Size filter presets (e.g., > 1 MB, > 10 MB, > 100 MB)
- Type and Status filter option values
- Preview panel animation and transition details
- Table sorting behavior (default sort, sortable columns)
- Empty state when a project has no artifacts
- Responsive layout for mobile

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `useInstanceHealthStore` (frontend/src/stores/useInstanceHealthStore.ts): Cached `storage.topProjects` for project combobox population
- `TopProjectsBar` (frontend/src/components/monitoring/TopProjectsBar.tsx): Already has click-to-navigate wiring — needs to target artifact explorer route
- `formatBytes()` (frontend/src/lib/format-bytes.ts): Human-readable byte formatting for all size displays
- `GitLabClient.get()` (backend/src/gitlab/client.ts): REST client with pagination support — extend for jobs endpoint
- `intToGid()` (backend/src/gitlab/gid.ts): GID helper for artifact IDs when passing to cleanup (Phase 14)
- `StorageScanner.getProjectStats()` (backend/src/services/storage-scanner.ts): Per-project stats already available
- `AdminMonitoringPage` (frontend/src/pages/admin/AdminMonitoringPage.tsx): Parent page — artifact explorer integrates as sub-route or section
- shadcn/ui Combobox: Available in the component library for searchable dropdown

### Established Patterns
- Individual Zustand selectors to avoid re-renders (Phase 11 decision)
- Purpose-built backend routes — frontend never sees GitLab API directly (Phase 10 decision)
- Fastify type-safe route definitions with generics
- Tailwind CSS v4 utility classes for all styling
- Lucide icons throughout the app
- Admin routes under `/api/admin/monitoring/*` with requireAdmin middleware

### Integration Points
- Router: New route at `/admin/monitoring/artifacts` (or sub-route of existing monitoring page)
- `TopProjectsBar`: Update click handler to navigate to artifact explorer with project ID param
- `HealthBarExpanded`: Project rows already clickable — wire to artifact explorer
- Backend `monitoring.ts`: Add artifact listing endpoint
- Cleanup preview → Phase 14: Start Cleanup button interface must match Phase 14's expected input (projectId, projectName, artifactIds[])

</code_context>

<specifics>
## Specific Ideas

- Spec wireframe (gitlab-monitoring-spec.md §2.2.2) is the primary visual reference for layout
- Loading experience should show progress: "Scanning artifacts… 300/1,247 jobs loaded" with a progress bar
- Lock detection matches GitLab's default behavior (most recent successful pipeline per ref is protected)
- CSV export is explicitly a stopgap for audit trail purposes

</specifics>

<deferred>
## Deferred Ideas

- Audit log tracking of deleted artifacts with search capability — future phase (will replace CSV export once built)
- CSV export from audit log view — future enhancement to complement audit tracking
- Non-admin scoped artifact explorer (from Phase 11 deferred) — user can only see projects from their permitted actions

</deferred>

---

*Phase: 13-artifact-explorer*
*Context gathered: 2026-03-14*
