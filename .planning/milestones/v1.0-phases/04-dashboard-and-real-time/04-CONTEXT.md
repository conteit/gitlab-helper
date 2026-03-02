# Phase 4: Dashboard and Real-Time - Context

**Gathered:** 2026-03-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Card-based dashboard showing each user's permitted actions with live pipeline status via SSE, mobile-responsive layout, and PWA installability. Users can trigger actions and see real-time status updates. Creating/editing actions and managing permissions are handled in earlier phases.

</domain>

<decisions>
## Implementation Decisions

### Action card design
- Two density modes: **compact** (name, status, trigger button) and **standard** (name, description, status, last triggered time + who, trigger button, GitLab link)
- Default to standard; user can toggle between modes
- In standard mode, card includes a link to the GitLab pipeline/scheduled pipeline page (opens in new tab) so users can check details
- Status displayed as an **ambient full-width bar** (top or bottom of card) — clear and minimal, not invasive, not mimicking GitLab/GitHub visual language
- When action is in-flight: whole card gets a **subtle pulse animation** (e.g., animated border or background pulse), status bar shifts to running color
- On failure: card does a **brief shake animation** to draw attention without being obnoxious

### Project grouping
- User-switchable grouping: **by GitLab project**, **by admin-defined category**, or **flat (no grouping)**
- Admin-defined categories require a new field on the actions table
- Collapsed/expanded state of groups **persists in localStorage**
- Groups with a single action are **flattened** (no group header shown)
- Actions within a group are **user-sortable**: by name, last triggered, or status

### Real-time updates
- Backend **periodically polls GitLab** for pipeline status and pushes updates via SSE — catches status changes from outside the app
- SSE stream is per-user and permission-filtered (per success criteria)
- Status transitions use **smooth fade** (~300ms cross-fade) — subtle, draws the eye without jarring
- Failure transitions get a **brief shake animation** on the card

### Connection handling
- Claude's discretion on how to communicate SSE connection drops (banner vs per-card staleness vs hybrid)

### PWA behavior
- Install prompt shown **after first trigger** — user has proven engagement
- Offline state: **simple offline page** ("You're offline" message with app icon) — no stale data shown
- Service worker caches static assets only, never API responses (per success criteria)

### Mobile layout
- **Responsive grid**: 1 column on phone, 2 on tablet, 3 on desktop
- Large tap targets on all interactive elements (per success criteria)

### Claude's Discretion
- Trigger button placement on card (bottom-right vs full-width, may vary by density mode)
- SSE connection-drop communication approach
- PWA icon and splash screen (custom icon vs defaults — pick what's reasonable for v1)
- Exact animation timings and easing
- Polling interval for GitLab status checks
- Status bar color palette for running/success/failed states

</decisions>

<specifics>
## Specific Ideas

- Status display should feel ambient — "clear, minimal, and not invasive" — avoid coupling to GitLab or GitHub visual styles that would need updating when they change
- GitLab link on standard cards lets users drill into pipeline details without the app needing to implement log streaming (explicitly out of scope per requirements)
- Card density toggle gives power users a compact view while keeping standard mode informative by default

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `AuthContext` (frontend/src/context/AuthContext.tsx): Provides user session info including permissions — dashboard will use this for user identity
- `AppLayout` (frontend/src/components/layout/AppLayout.tsx): Sticky header, max-w-7xl container, Tailwind utilities — dashboard renders inside this layout via Outlet
- `DashboardPage` (frontend/src/pages/DashboardPage.tsx): Current placeholder with empty state — will be replaced with full card dashboard
- Lucide icons already in use — consistent icon library for card elements
- `relative-time.ts` (frontend/src/lib/relative-time.ts): Time formatting utility for "last triggered" display

### Established Patterns
- Tailwind CSS for all styling — no component library, utility-first approach
- React Router with layout nesting (AppLayout > DashboardPage)
- Fastify backend with route modules (backend/src/routes/)
- Drizzle ORM with SQLite — schema in backend/src/db/schema.ts
- Session-based auth with requireAuth middleware

### Integration Points
- `GET /api/actions` already returns permitted actions with last_status, last_triggered_at, last_triggered_by — dashboard consumes this
- `POST /api/actions/:id/trigger` handles triggering with permission checks and audit logging
- Actions table has `last_status` field — backend will update this from GitLab polling
- New SSE endpoint needed (e.g., `GET /api/actions/stream`) — per-user, permission-filtered
- New `category` field needed on actions table for admin-defined categories
- Service worker and manifest.json files needed for PWA (new files, not modifying existing)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 04-dashboard-and-real-time*
*Context gathered: 2026-03-01*
