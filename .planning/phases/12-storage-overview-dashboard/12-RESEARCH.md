# Phase 12: Storage Overview Dashboard - Research

**Researched:** 2026-03-14
**Domain:** React/TypeScript frontend — SVG data visualisation, Zustand state consumption, admin routing
**Confidence:** HIGH

## Summary

Phase 12 is a pure frontend concern. The backend infrastructure (storage scanner, Sidekiq monitor, health store polling) is fully operational from Phases 10 and 11. The dashboard page reads from `useInstanceHealthStore` — a Zustand store that is already populated — and renders four visual sections: a donut chart (storage by type), a stacked project bar (top 10), a Sidekiq status panel, and a cleanup summary stub.

The only backend touch-point is exposing `STORAGE_LIMIT_GB` from the environment. The store, helper functions (`buildStorageSnapshot`, `getStorageStatus`, `getAbsoluteStorageStatus`, `formatBytes`), and `TYPE_LABELS` constants all exist and can be re-used directly. The two concrete code changes to existing files are: (1) expand `buildStorageSnapshot()` in `health-helpers.ts` from top-3 to top-10, and (2) register the `/admin/monitoring` route plus a "Storage & Monitoring" nav item in `App.tsx` and `AdminLayout.tsx`.

All charting is done with hand-rolled SVG (no charting library — locked decision). The donut uses `stroke-dasharray / stroke-dashoffset` on `<circle>` elements (the simpler approach vs arc paths for a donut). The stacked bar is a single `<div>` with flex-proportional child `<div>` segments, styled with Tailwind.

**Primary recommendation:** Implement the page as a single `AdminMonitoringPage` component composed of four focused sub-components (`StorageDonut`, `TopProjectsBar`, `SidekiqPanel`, `CleanupSummary`), plus a thin backend config endpoint for `STORAGE_LIMIT_GB`.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **Donut chart:** Pure SVG donut — no charting library dependency
- **Donut legend:** Color-coded dots, type name, and size (e.g. `● Artifacts  12.3 GB`) beside the chart
- **Donut center:** Shows total storage used ("28.4 GB" + "Total Used" label); with limit shows "used / limit" (e.g. "42.5 / 100 GB")
- **Small-segment threshold:** Segments below 2% grouped into "Other" slice; legend still lists all categories but tiny ones are visually merged
- **Budget utilization (STOR-03):** When limit configured — donut gains light grey "Free" segment, center shows "used / limit", percentage thresholds via `getStorageStatus()`. When no limit — no Free segment, absolute byte thresholds, center shows total only
- **No separate budget indicator:** Budget info lives entirely within the donut chart (no progress bar or gauge)
- **Top projects bar:** Single iPhone Storage-style stacked bar — single bar showing total split across projects; top 10 as individual colored segments; remainder as "Other" segment
- **Ranked list:** Below the stacked bar — project name + artifact size; each item clickable to navigate to Artifact Explorer (Phase 13)
- **Cross-highlight:** Hovering a bar segment highlights the corresponding row and vice versa; tooltip shows project name + size
- **Bar orientation:** CSS `@media (min-aspect-ratio: 1/1)` — landscape = vertical bar (bars go upward), portrait = horizontal bar (bars go rightward)
- **`buildStorageSnapshot()` expansion:** Must expand from top 3 to top 10 in `health-helpers.ts`
- **Storage limit source:** `STORAGE_LIMIT_GB` environment variable in docker-compose.yml
- **Sidekiq panel (STOR-04):** Reads from `useInstanceHealthStore.sidekiq` — same data as Health Bar's SidekiqDot, no new polling. Shows worker count (busy/concurrency), queue backlog, latency. Same color-coded status as `SidekiqDot`
- **Cleanup summary (STOR-05):** Shows active cleanup from `useInstanceHealthStore.activeCleanup` when in progress (project name, started by, elapsed time). When no cleanup active: "No cleanup history yet" muted message
- **Page layout:** Admin layout sub-route at `/admin/monitoring` — inside existing `AdminLayout`
- **Responsive layout:** Full-height stacked sections; landscape = fill height with vertical stacked bar; portrait = fill width with horizontal stacked bar; stacks to single column on mobile
- **Data source:** All data from `useInstanceHealthStore` — no new fetches, no new backend endpoints (except config endpoint for `STORAGE_LIMIT_GB`)
- **Zustand selectors:** Individual selectors (not object selectors) per Phase 11 decision

### Claude's Discretion
- SVG donut implementation details (stroke-dasharray approach vs path arcs)
- Exact color palette for storage type segments
- Card styling and spacing within the layout
- Cross-highlight animation/transition details
- Responsive breakpoints for mobile stacking
- Sidekiq panel layout within the page
- "Other" segment color choice

### Deferred Ideas (OUT OF SCOPE)
- Full cleanup history list with status badges — Phase 15 (IndexedDB)
- Per-project storage type breakdown in the ranked list
- Admin UI setting for storage limit (currently env var only)
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| STOR-01 | Admin can view a storage overview dashboard with donut chart showing storage breakdown by type | `buildStorageSnapshot().byType` provides the data; SVG donut renders it; `TYPE_LABELS` already exists for display names |
| STOR-02 | Admin can view top 10 projects ranked by artifact size as clickable stacked bar chart navigating to Artifact Explorer | `buildStorageSnapshot().topProjects` needs expansion to 10; stacked bar with cross-highlight; `useNavigate` to `/admin/artifacts?project=id` |
| STOR-03 | Admin can see storage budget utilization (used vs configured limit) when a storage limit is configured | `STORAGE_LIMIT_GB` env var → backend config endpoint → frontend reads `storageLimitBytes`; donut conditionally adds "Free" segment and switches threshold function |
| STOR-04 | Admin can see Sidekiq status panel with worker count, queue backlog, and latency | `useInstanceHealthStore((s) => s.sidekiq)` already populated; re-use display pattern from `HealthBarExpanded` |
| STOR-05 | Admin can see recent cleanup operations summary with links to full history | `useInstanceHealthStore((s) => s.activeCleanup)` for in-progress; "No cleanup history yet" message when null; history link deferred to Phase 15 |
</phase_requirements>

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| React | 19.2 | Component framework | Project standard |
| TypeScript | ~5.9.3 | Type safety | Project standard |
| Zustand | ^5.0.11 | State store | Already used for `useInstanceHealthStore` |
| Tailwind CSS v4 | ^4.2.1 | Utility styling | Project standard — v4 (no config file, CSS-first) |
| react-router | ^7.13.1 | Routing / navigation | Already wired in `App.tsx` |
| Lucide React | ^0.575.0 | Icons | Project standard |
| shadcn/ui | (already installed via class-variance-authority + clsx) | Card/layout components | Available per CONTEXT.md |

### No New Dependencies
This phase adds zero new npm dependencies. All charting is hand-rolled SVG. All data comes from the existing store.

### Supporting (existing utilities to reuse)
| Utility | File | Purpose |
|---------|------|---------|
| `formatBytes` | `frontend/src/lib/format-bytes.ts` | Human-readable byte labels on chart and list |
| `TYPE_LABELS` | `frontend/src/components/health-bar/HealthBarExpanded.tsx` | Extract to shared location or inline copy |
| `getStorageStatus` | `frontend/src/stores/health-helpers.ts` | Percentage-based status when limit is set |
| `getAbsoluteStorageStatus` | `frontend/src/stores/health-helpers.ts` | Absolute-byte status when no limit |

### Installation
No new packages. No `npm install` needed.

---

## Architecture Patterns

### Recommended File Structure
```
frontend/src/
├── pages/admin/
│   └── AdminMonitoringPage.tsx        # Top-level page — composes the four panels
├── components/monitoring/             # New directory
│   ├── StorageDonut.tsx               # SVG donut chart + legend
│   ├── TopProjectsBar.tsx             # Stacked bar + ranked list + cross-highlight
│   ├── SidekiqPanel.tsx               # Sidekiq status re-display
│   └── CleanupSummary.tsx             # Active cleanup / "No history" stub
└── stores/
    └── health-helpers.ts              # MODIFY: top 3 → top 10 in buildStorageSnapshot()
backend/src/routes/
└── monitoring-summary.ts              # MODIFY: or add new endpoint for STORAGE_LIMIT_GB config
```

**`App.tsx`** — add `/admin/monitoring` route entry.
**`AdminLayout.tsx`** — add "Storage & Monitoring" nav item with appropriate Lucide icon (e.g. `HardDrive`).

### Pattern 1: Zustand Individual Selectors
**What:** Each piece of data selected with its own `useInstanceHealthStore((s) => s.field)` call.
**When to use:** Always — established in Phase 11 to avoid Zustand v5 object-selector re-render bug.
**Example:**
```typescript
// CORRECT — individual selectors
const storage = useInstanceHealthStore((s) => s.storage)
const sidekiq = useInstanceHealthStore((s) => s.sidekiq)
const activeCleanup = useInstanceHealthStore((s) => s.activeCleanup)

// WRONG — object selector causes unnecessary re-renders in Zustand v5
const { storage, sidekiq } = useInstanceHealthStore((s) => ({ storage: s.storage, sidekiq: s.sidekiq }))
```

### Pattern 2: SVG Donut via stroke-dasharray
**What:** Each type segment is a `<circle>` with `stroke-dasharray` and `stroke-dashoffset` computed from its proportion of the circumference.
**When to use:** All donut chart segments. Simpler than arc-path SVG for uniform-radius donuts.
**Example:**
```typescript
// r = donut radius, stroke-width controls ring thickness
const CIRCUMFERENCE = 2 * Math.PI * r
// For a segment covering `fraction` of the circle:
//   dasharray  = [fraction * CIRCUMFERENCE, (1 - fraction) * CIRCUMFERENCE]
//   dashoffset = -cumulativeOffset  (rotate to start position)
// viewBox="0 0 200 200", cx=100, cy=100, r=70, strokeWidth=28

function computeSegments(byType: Record<string, number>, totalBytes: number, limitBytes?: number) {
  // 1. Merge entries < 2% into "other"
  // 2. Compute cumulative dashoffset for each segment
  // 3. Optionally append "Free" segment if limitBytes > totalBytes
}
```
**Key SVG attributes:**
- `fill="none"` on each circle
- `stroke` = segment color
- `strokeWidth` = ring thickness (controls donut hole size)
- `strokeDasharray` = `${segmentLength} ${circumference - segmentLength}`
- `strokeDashoffset` = `-cumulativeLength` (start at top: initial offset = `circumference / 4`)
- `transform="rotate(-90, cx, cy)"` or adjust initial offset to start at 12 o'clock

### Pattern 3: Stacked Bar via Flex-Proportional Divs
**What:** A single `<div className="flex ...">` whose children have `width` (horizontal) or `height` (vertical) computed as a percentage of the total.
**When to use:** The iPhone Storage-style bar. No SVG needed.
**Example:**
```typescript
// totalArtifactBytes = sum of all topProjects artifactBytes + otherBytes
// Each segment:
<div
  style={{ width: `${(project.artifactBytes / totalArtifactBytes) * 100}%` }}
  className="h-full transition-opacity"
  onMouseEnter={() => setHighlighted(project.id)}
  onMouseLeave={() => setHighlighted(null)}
  title={`${project.name}: ${formatBytes(project.artifactBytes)}`}
/>
```
**Orientation via CSS media query:**
```css
/* In a <style> block or Tailwind arbitrary variant */
@media (min-aspect-ratio: 1/1) {
  .storage-bar { flex-direction: column-reverse; width: 24px; height: 200px; }
}
```
Or use Tailwind's arbitrary media query support: `[@media(min-aspect-ratio:1/1)]:flex-col-reverse`.

### Pattern 4: Cross-Highlight via Shared State
**What:** A single `highlightedId: number | null` state in the `TopProjectsBar` component. Setting it on hover of a bar segment or list row triggers a visual change in both.
**When to use:** The cross-highlight between bar segments and project list rows.
**Example:**
```typescript
const [highlightedId, setHighlightedId] = useState<number | null>(null)

// On bar segment AND on list row:
onMouseEnter={() => setHighlightedId(project.id)}
onMouseLeave={() => setHighlightedId(null)}

// Apply highlight:
className={`transition-opacity ${highlightedId !== null && highlightedId !== project.id ? 'opacity-40' : 'opacity-100'}`}
```

### Pattern 5: Backend Config Endpoint for STORAGE_LIMIT_GB
**What:** A new GET endpoint (e.g., `GET /api/admin/monitoring/config`) that returns `{ storageLimitBytes: number | null }`.
**When to use:** Frontend reads this once on mount to determine whether to show the "Free" segment and switch threshold logic.
**Implementation:**
```typescript
// backend: reads process.env.STORAGE_LIMIT_GB
const limitGB = parseInt(process.env.STORAGE_LIMIT_GB ?? '0', 10)
const storageLimitBytes = limitGB > 0 ? limitGB * 1024 * 1024 * 1024 : null
return reply.send({ success: true, data: { storageLimitBytes } })
```
**Frontend fetch:** One-time `useEffect` on `AdminMonitoringPage` mount, stored in local `useState`. Not part of the polling store — config is static per deploy.

### Anti-Patterns to Avoid
- **Object selectors in Zustand v5:** `useInstanceHealthStore((s) => ({ a: s.a, b: s.b }))` — causes re-renders on every store update regardless of whether a or b changed.
- **SVG arc paths for the donut:** More complex than needed; `stroke-dasharray` on `<circle>` achieves the same result with less code.
- **Adding a charting library:** Locked decision — no Recharts, Chart.js, Victory, etc.
- **New polling or fetches for display data:** All store data is already populated by Phase 11 polling; the dashboard is read-only from the store.
- **Inline TYPE_LABELS duplication:** Extract `TYPE_LABELS` from `HealthBarExpanded.tsx` to a shared location (or import directly) rather than duplicating the object.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Byte formatting | Custom formatter | `formatBytes()` from `lib/format-bytes.ts` | Already exists, tested |
| Health status color logic | Re-implement thresholds | `getStorageStatus()` / `getAbsoluteStorageStatus()` from `health-helpers.ts` | Already exists, tested |
| Sidekiq data aggregation | Re-aggregate from raw API | `useInstanceHealthStore((s) => s.sidekiq)` | Already computed by `buildSidekiqSnapshot` |
| Storage type labels | Hardcode strings | `TYPE_LABELS` from `HealthBarExpanded.tsx` (extract or import) | Consistent naming across app |
| Top projects data | Re-fetch from backend | `useInstanceHealthStore((s) => s.storage?.topProjects)` after expanding to 10 | Already populated by existing polling |

---

## Common Pitfalls

### Pitfall 1: SVG Donut — Starting Angle
**What goes wrong:** Donut starts at the 3 o'clock position (SVG default) instead of 12 o'clock.
**Why it happens:** `strokeDashoffset` with no rotation starts from the rightmost point.
**How to avoid:** Apply `transform="rotate(-90 100 100)"` on the `<g>` wrapping all circles, or start the cumulative offset at `circumference / 4` to shift the starting point to 12 o'clock.

### Pitfall 2: Donut — Zero-Byte Types Rendering as Hairline Segments
**What goes wrong:** Types with 0 bytes still render a tiny `<circle>` that clips adjacent segments.
**Why it happens:** `strokeDasharray="0 circumference"` renders as a point, not as nothing.
**How to avoid:** Filter out types where `bytes === 0` before computing segments.

### Pitfall 3: Stacked Bar — Rounding Errors Adding to >100%
**What goes wrong:** Percentage widths sum to 100.0001%, causing a tiny overflow pixel.
**Why it happens:** Floating-point division of many segments.
**How to avoid:** Compute widths as percentages and give the "Other" or last segment `flex: 1` (taking remaining space) instead of an explicit percentage.

### Pitfall 4: Cross-Highlight — Highlight State on Mouse Leave Not Firing
**What goes wrong:** Hovering from one bar segment directly to an adjacent one briefly shows all items de-highlighted.
**Why it happens:** `mouseleave` fires before `mouseenter` of the next element.
**How to avoid:** Manage `highlightedId` in the parent (`TopProjectsBar`), not per-segment. This is already the recommended pattern — no separate effect needed.

### Pitfall 5: STORAGE_LIMIT_GB env var — Not Available in docker-compose.yml
**What goes wrong:** The env var is set in the host environment but not passed into the backend container.
**Why it happens:** docker-compose env_file / environment keys must explicitly list each var.
**How to avoid:** Add `STORAGE_LIMIT_GB` to `docker-compose.yml` under `backend.environment` with a default of `""`. Document it in config examples.

### Pitfall 6: buildStorageSnapshot top-3 → top-10 Change Breaks Existing Tests
**What goes wrong:** The test at line 132 of `health-helpers.test.ts` asserts `snapshot.topProjects` has length 3 when 4 projects are given.
**Why it happens:** Test was written for the top-3 contract.
**How to avoid:** Update the test to provide ≥11 projects and assert length 10, or add a separate test for the top-10 case. The existing test with 4 projects should now assert all 4 are returned (since 4 < 10).

### Pitfall 7: Aspect-Ratio Media Query — Browser Support
**What goes wrong:** `@media (min-aspect-ratio: 1/1)` not working in older browsers.
**Why it happens:** The `aspect-ratio` media feature is widely supported (all modern browsers since ~2020), but the Tailwind v4 arbitrary media variant syntax needs testing.
**How to avoid:** Use Tailwind's `[@media(min-aspect-ratio:1/1)]:` prefix or a plain `<style>` block with the CSS media query. Both approaches work in the project's target environments (Docker-hosted, modern browser assumed). Confidence: HIGH.

---

## Code Examples

### StorageDonut — stroke-dasharray computation skeleton
```typescript
// Source: MDN SVG stroke-dasharray pattern
const R = 70
const CX = 100
const CY = 100
const STROKE_WIDTH = 28
const CIRCUMFERENCE = 2 * Math.PI * R

interface DonutSegment {
  key: string
  label: string
  bytes: number
  color: string
  dashArray: string
  dashOffset: number
}

function computeDonutSegments(
  byType: Record<string, number>,
  totalBytes: number,
  limitBytes: number | null
): DonutSegment[] {
  const TWO_PERCENT = totalBytes * 0.02
  let otherBytes = 0
  const mainEntries: Array<[string, number]> = []

  for (const [key, bytes] of Object.entries(byType)) {
    if (bytes === 0) continue
    if (bytes < TWO_PERCENT) {
      otherBytes += bytes
    } else {
      mainEntries.push([key, bytes])
    }
  }
  if (otherBytes > 0) mainEntries.push(['other', otherBytes])

  // Optionally add Free segment
  const displayTotal = limitBytes && limitBytes > totalBytes ? limitBytes : totalBytes
  if (limitBytes && limitBytes > totalBytes) {
    mainEntries.push(['free', limitBytes - totalBytes])
  }

  let cumulativeLength = 0
  // Start at 12 o'clock: initial offset = CIRCUMFERENCE / 4
  const START_OFFSET = CIRCUMFERENCE / 4

  return mainEntries.map(([key, bytes]) => {
    const segmentLength = (bytes / displayTotal) * CIRCUMFERENCE
    const dashOffset = -(cumulativeLength - START_OFFSET)
    cumulativeLength += segmentLength
    return {
      key,
      label: TYPE_LABELS[key] ?? key,
      bytes,
      color: SEGMENT_COLORS[key] ?? '#94a3b8',
      dashArray: `${segmentLength} ${CIRCUMFERENCE - segmentLength}`,
      dashOffset,
    }
  })
}
```

### buildStorageSnapshot — top-3 to top-10 change
```typescript
// In health-helpers.ts — change .slice(0, 3) to .slice(0, 10)
const topProjects = [...projects]
  .sort((a, b) => b.statistics.job_artifacts_size - a.statistics.job_artifacts_size)
  .slice(0, 10)   // was: .slice(0, 3)
  .map((p) => ({
    id: p.id,
    name: p.name,
    artifactBytes: p.statistics.job_artifacts_size,
  }))
```

### App.tsx — adding the route
```typescript
// Add import
import { AdminMonitoringPage } from './pages/admin/AdminMonitoringPage'

// Add inside AdminLayout children:
{
  path: '/admin/monitoring',
  element: <AdminMonitoringPage />,
},
```

### AdminLayout.tsx — adding the nav item
```typescript
import { Zap, Users, ScrollText, HardDrive, Menu, X, Shield } from 'lucide-react'

const navItems = [
  { label: 'Actions', href: '/admin', icon: Zap, end: true },
  { label: 'Users', href: '/admin/users', icon: Users, end: false },
  { label: 'Audit Log', href: '/admin/audit-log', icon: ScrollText, end: false },
  { label: 'Storage', href: '/admin/monitoring', icon: HardDrive, end: false },
]
```

### Sidekiq panel — reuse STATUS_COLOR pattern from HealthBarExpanded
```typescript
// Same color map as HealthBarExpanded.tsx
const STATUS_COLOR: Record<string, string> = {
  green: 'text-emerald-500',
  amber: 'text-amber-500',
  red: 'text-red-500',
  unavailable: 'text-muted-foreground',
  loading: 'text-muted-foreground',
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Object selector in Zustand | Individual selectors per field | Phase 11 | Prevents stale-closure re-renders in Zustand v5 |
| Top 3 projects in snapshot | Top 10 (Phase 12 change) | Phase 12 | Requires 1-line change in `buildStorageSnapshot` and test update |
| Module-level timer outside state | Established pattern | Phase 11 | Not relevant to Phase 12 (no new polling) |

---

## Open Questions

1. **Where should `TYPE_LABELS` live?**
   - What we know: Currently defined in `HealthBarExpanded.tsx` as a module-level constant.
   - What's unclear: Whether to extract it to `health-helpers.ts` (co-located with types) or a new `storage-labels.ts` util, or simply import from `HealthBarExpanded.tsx`.
   - Recommendation: Move to `health-helpers.ts` during Phase 12 — it belongs with the type definitions and will be needed by both `HealthBarExpanded` and the new monitoring components.

2. **How should `storageLimitBytes` reach the frontend?**
   - What we know: The CONTEXT.md specifies `STORAGE_LIMIT_GB` as an env var. The frontend needs to know this value to conditionally render the "Free" segment.
   - What's unclear: Whether to add a dedicated `GET /api/admin/monitoring/config` endpoint, or piggyback on an existing endpoint.
   - Recommendation: Add a lightweight `GET /api/admin/monitoring/config` endpoint returning `{ storageLimitBytes: number | null }`. Fetch once on `AdminMonitoringPage` mount. This keeps the config separate from live metrics.

3. **Artifact Explorer route for STOR-02 click-through**
   - What we know: Clicking a project row navigates to "Artifact Explorer pre-filtered to that project" (Phase 13).
   - What's unclear: The exact URL shape for the Artifact Explorer (defined in Phase 13).
   - Recommendation: Navigate to `/admin/artifacts?projectId={id}` as a placeholder — Phase 13 will define the exact route and this is a one-line change.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^3.2.4 |
| Config file | `frontend/vitest.config.ts` (jsdom environment) |
| Quick run command | `cd /Users/conteit/Code/gitlab-helper/frontend && npx vitest run src/stores/health-helpers.test.ts` |
| Full suite command | `cd /Users/conteit/Code/gitlab-helper/frontend && npx vitest run` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| STOR-01 | `buildStorageSnapshot` produces correct `byType` segments for donut | unit | `npx vitest run src/stores/health-helpers.test.ts` | ✅ (existing tests cover byType) |
| STOR-01 | Donut segment computation: <2% threshold merges into "Other" | unit | `npx vitest run src/components/monitoring/StorageDonut.test.ts` | ❌ Wave 0 |
| STOR-01 | Donut "Free" segment appears when limitBytes is set | unit | `npx vitest run src/components/monitoring/StorageDonut.test.ts` | ❌ Wave 0 |
| STOR-02 | `buildStorageSnapshot` now returns top 10 (not 3) | unit | `npx vitest run src/stores/health-helpers.test.ts` | ⚠️ Existing test needs update |
| STOR-03 | `getStorageStatus` used when limit set; `getAbsoluteStorageStatus` when no limit | unit | `npx vitest run src/stores/health-helpers.test.ts` | ✅ (helper tests exist) |
| STOR-04 | Sidekiq panel renders correct values from snapshot | unit | `npx vitest run src/components/monitoring/SidekiqPanel.test.ts` | ❌ Wave 0 |
| STOR-05 | Cleanup summary shows active cleanup data; shows stub when null | unit | `npx vitest run src/components/monitoring/CleanupSummary.test.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npx vitest run src/stores/health-helpers.test.ts`
- **Per wave merge:** `npx vitest run`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `frontend/src/components/monitoring/StorageDonut.test.ts` — covers STOR-01, STOR-03 donut segment logic
- [ ] `frontend/src/components/monitoring/SidekiqPanel.test.ts` — covers STOR-04 panel rendering
- [ ] `frontend/src/components/monitoring/CleanupSummary.test.ts` — covers STOR-05 active/idle states
- [ ] Update `frontend/src/stores/health-helpers.test.ts` line 132 — top-3 assertion → top-10 for STOR-02

*(No new framework installation needed — Vitest and jsdom are already configured)*

---

## Sources

### Primary (HIGH confidence)
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/src/stores/health-helpers.ts` — confirmed existing helper functions, types, and top-3 limit
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/src/stores/useInstanceHealthStore.ts` — confirmed store shape, selectors, polling lifecycle
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/src/components/health-bar/HealthBarExpanded.tsx` — confirmed `TYPE_LABELS`, `STATUS_COLOR`, rendering patterns
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/src/pages/admin/AdminLayout.tsx` — confirmed navItems structure and `<Outlet>` routing pattern
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/src/App.tsx` — confirmed router structure and how to add admin sub-routes
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/vite.config.ts` and `vitest.config.ts` — confirmed test framework
- Direct code read of `/Users/conteit/Code/gitlab-helper/frontend/package.json` — confirmed dependency versions
- Direct code read of `/Users/conteit/Code/gitlab-helper/backend/src/config/schema.ts` — confirmed no `STORAGE_LIMIT_GB` in current schema (needs adding)
- Direct code read of `/Users/conteit/Code/gitlab-helper/docker-compose.yml` — confirmed no `STORAGE_LIMIT_GB` environment key (needs adding)
- Direct code read of `/Users/conteit/Code/gitlab-helper/.planning/phases/12-storage-overview-dashboard/12-CONTEXT.md` — locked decisions and discretion areas

### Secondary (MEDIUM confidence)
- MDN SVG stroke-dasharray pattern for donut charts — standard technique, widely documented

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all dependencies confirmed from package.json and existing files
- Architecture: HIGH — all integration points traced through actual source code
- Pitfalls: HIGH — confirmed from existing code patterns (e.g., top-3 test assertion, selector pattern)
- Validation: HIGH — vitest config confirmed, existing test file examined

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (stable stack, 30-day window)
