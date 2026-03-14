# Phase 12: Storage Overview Dashboard - Context

**Gathered:** 2026-03-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin page at `/admin/monitoring` showing a complete storage health overview. Reads from cached scan data in `useInstanceHealthStore` without triggering new API scans. Covers donut chart (storage by type), top-projects ranking (stacked bar + list), Sidekiq status panel, and cleanup summary stub. No new backend endpoints — all data comes from existing Phase 10/11 infrastructure.

</domain>

<decisions>
## Implementation Decisions

### Donut chart
- Pure SVG donut — no charting library dependency
- Legend beside chart with color-coded dots, type name, and size (e.g. `● Artifacts  12.3 GB`)
- Center shows total storage used (e.g. "28.4 GB" with small "Total Used" label)
- Segments below 2% threshold grouped into a single "Other" slice; legend still shows all categories but tiny ones are visually merged
- When a storage limit is configured (via env var): donut gains a light grey/muted "Free" segment showing remaining capacity, center shows "used / limit" (e.g. "42.5 / 100 GB")
- When no limit configured: no Free segment, center shows total used only
- Color-coding follows Phase 11 absolute thresholds (green <50GB, amber 50-100GB, red >=100GB) when no limit is set; uses percentage thresholds via `getStorageStatus()` when limit is configured

### Top projects bar chart
- Single iPhone Storage-style stacked bar showing total storage split across projects
- Top 10 projects shown as individual colored segments; remaining projects aggregated into an "Other" segment
- Ranked list below the stacked bar with project name + artifact size; each item clickable to navigate to Artifact Explorer (Phase 13)
- Cross-highlight on hover: hovering a bar segment highlights the corresponding project row, and vice versa; tooltip shows project name + size
- Bar orientation responds to viewport aspect ratio via CSS `@media (min-aspect-ratio: 1/1)`:
  - Landscape (wider > taller): vertical bar (bars go upward)
  - Portrait (taller > wider): horizontal bar (bars go rightward)
- Store's `buildStorageSnapshot()` needs expansion from top 3 to top 10

### Budget utilization (STOR-03)
- Storage limit configured via `STORAGE_LIMIT_GB` environment variable in docker-compose.yml
- When set: donut shows "Free" segment (light grey/muted), center shows "used / limit", color thresholds switch to percentage-based via `getStorageStatus(percent)`
- When unset (absent or 0): no Free segment, absolute byte thresholds apply, center shows total only
- No separate progress bar or gauge — budget info lives entirely within the donut chart

### Sidekiq status panel (STOR-04)
- Reads from same `useInstanceHealthStore.sidekiq` data as Health Bar — no new polling
- Shows worker count (busy/concurrency), queue backlog, and latency
- Same color-coded status as Health Bar's SidekiqDot

### Cleanup summary (STOR-05)
- Shows active cleanup status from `useInstanceHealthStore.activeCleanup` when a cleanup is in progress (project name, started by, elapsed time)
- When no cleanup active: "No cleanup history yet" muted message
- Full cleanup history list deferred to Phase 15 (IndexedDB)

### Page layout & navigation
- Admin layout sub-route at `/admin/monitoring` — inside existing AdminLayout, consistent with users/actions/audit-log pages
- Full-height stacked sections (donut, top projects, Sidekiq, cleanup summary)
- Responsive to viewport aspect ratio via CSS aspect-ratio media query:
  - Landscape: sections fill height, top projects stacked bar is vertical
  - Portrait: sections fill width, top projects stacked bar is horizontal
- Stacks to single column on mobile

### Claude's Discretion
- SVG donut implementation details (stroke-dasharray approach vs path arcs)
- Exact color palette for storage type segments
- Card styling and spacing within the layout
- Cross-highlight animation/transition details
- Responsive breakpoints for mobile stacking
- Sidekiq panel layout within the page
- "Other" segment color choice

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `useInstanceHealthStore` (frontend/src/stores/useInstanceHealthStore.ts): Zustand store with cached `storage` (StorageSnapshot) and `sidekiq` (SidekiqSnapshot) — dashboard reads directly from this, no new fetches
- `buildStorageSnapshot()` (frontend/src/stores/health-helpers.ts): Computes `byType`, `topProjects` (currently top 3 — expand to 10), `totalBytes` — foundation for donut and bar chart data
- `getStorageStatus(percent)` (frontend/src/stores/health-helpers.ts): Percentage-based health status — use when storage limit is configured
- `getAbsoluteStorageStatus(totalBytes)` (frontend/src/stores/health-helpers.ts): Absolute byte thresholds — use when no limit configured
- `formatBytes()` (frontend/src/lib/format-bytes.ts): Human-readable byte formatting — reuse for all size displays
- `HealthBarExpanded` (frontend/src/components/health-bar/HealthBarExpanded.tsx): Already renders storage-by-type horizontal bars and top 3 projects — dashboard is the richer, full-page version
- `TYPE_LABELS` map in HealthBarExpanded: Maps storage type keys to display names — extract for reuse
- `AdminLayout` (frontend/src/pages/admin/AdminLayout.tsx): Existing admin page wrapper with sidebar/header

### Established Patterns
- Zustand individual selectors: `useInstanceHealthStore((s) => s.storage)` — avoid object selectors per Phase 11 decision
- Tailwind CSS v4 utility classes for all styling
- shadcn/ui component library available for cards/buttons
- Lucide icons throughout the app
- Admin routes grouped under `/admin/*` with requireAdmin middleware

### Integration Points
- `AdminLayout` / router: Register new `/admin/monitoring` route with MonitoringPage component
- `StorageGauge` click handler: Already navigates to `/admin/monitoring` — route just needs to exist
- `health-helpers.ts`: Expand `buildStorageSnapshot()` to compute top 10 instead of top 3
- Backend: `STORAGE_LIMIT_GB` env var needs to be read and exposed via an endpoint or config response

</code_context>

<specifics>
## Specific Ideas

- Top projects stacked bar inspired by iPhone Storage bar — single bar showing split across projects, with "Other" for smaller projects
- Cross-highlight between bar segments and project list for visual connection
- Donut chart should integrate budget utilization as a "Free" segment rather than a separate UI element
- Aspect-ratio responsive: bar orientation flips based on viewport proportions (landscape=vertical, portrait=horizontal)

</specifics>

<deferred>
## Deferred Ideas

- Full cleanup history list with status badges — Phase 15 (IndexedDB)
- Per-project storage type breakdown in the ranked list — future admin monitoring enhancement
- Admin UI setting for storage limit (currently env var only) — consider for future

</deferred>

---

*Phase: 12-storage-overview-dashboard*
*Context gathered: 2026-03-14*
