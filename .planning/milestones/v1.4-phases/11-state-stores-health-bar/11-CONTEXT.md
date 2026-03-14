# Phase 11: State Stores & Health Bar - Context

**Gathered:** 2026-03-13
**Status:** Ready for planning

<domain>
## Phase Boundary

Zustand stores with centralised polling lifecycle and a persistent ambient Health Bar visible to all users. Admins see full bar (storage, Sidekiq, cleanup, expand); non-admins see a compact bar with storage gauge and scoped cleanup button. All polling timers must follow centralised lifecycle to prevent CPU exhaustion (two prior production incidents from unmanaged timers).

</domain>

<decisions>
## Implementation Decisions

### Health Bar positioning
- Fixed above footer, always visible on every page — does not scroll with content
- AppLayout structure becomes: header → main → HealthBar (fixed) → footer
- Main content area needs bottom padding to account for the fixed bar height (~48-56px)

### Expand/collapse behavior
- Expanded panel overlays upward over main content — no layout shift, no content push
- Click outside the expanded panel or press Escape to collapse
- Only admins see the expand toggle; non-admins get collapsed-only bar

### Navigation from bar
- Storage gauge click navigates to `/admin/monitoring` (Storage Overview — Phase 12) for admin users only
- Non-admin users: storage gauge is not clickable (no navigation target)
- Phase 12 route should have a placeholder until that phase is built

### Role-scoped visibility
- **All users** see the Health Bar with instance-wide storage gauge (full instance storage, not per-user)
- **Non-admins** see: storage gauge + cleanup button scoped to projects from their permitted actions. No Sidekiq info, no expand toggle, collapsed-only
- **Admins** see: full bar with storage gauge, Sidekiq health summary + status dot, cleanup button (all projects), expand toggle with detailed breakdown (storage by type, top 3 projects, Sidekiq queue detail, active cleanup operations)

### User-scoped cleanup
- Non-admin cleanup button shows cleanup options scoped to projects associated with the user's permitted actions only
- Claude's discretion on whether this opens an inline popover or navigates to a scoped explorer view
- Admin cleanup button provides access to all projects and navigates to the full admin monitoring section

### Loading states
- Skeleton shimmer on initial load — bar renders immediately with pulse animation placeholders for gauge and text
- "Last scanned: Xm ago" timestamp always visible in collapsed bar (not hover-only)
- Manual refresh button with spinning icon animation during scan — no toast, gauge and timestamp update in-place when done

### Error states
- When GitLab is unreachable: bar stays visible with grey gauge, "Unavailable" text, and manual retry button
- Non-intrusive — does not block the app or show modal errors
- Polling continues on schedule; retry button triggers immediate attempt

### Claude's Discretion
- Zustand store shape, number of stores, and internal architecture
- Polling start/stop lifecycle implementation (must be centralised — non-negotiable constraint, but approach is flexible)
- Exact bar height and responsive behavior
- Expanded panel layout and content arrangement
- Non-admin cleanup UX (popover vs navigation)
- Animation/transition details for expand/collapse
- Sidekiq status dot color thresholds

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `AppLayout.tsx` (frontend/src/components/layout/AppLayout.tsx): Current header → main → footer structure — Health Bar slots between main and footer
- `AppFooter.tsx` (frontend/src/components/layout/AppFooter.tsx): Thin version display component — stays below Health Bar
- `AuthContext` (frontend/src/context/AuthContext.tsx): Provides `user.is_admin` flag for role-based rendering
- `useActionStream.ts` (frontend/src/hooks/useActionStream.ts): Existing SSE pattern — template for cleanup progress streaming
- `useRelativeTime.ts` (frontend/src/hooks/useRelativeTime.ts): Relative time formatting — reuse for "last scanned" display

### Established Patterns
- React Context for auth state (`useAuth()`) — first Zustand adoption will be for monitoring stores
- No existing `stores/` directory — needs to be created
- No frontend polling patterns exist — all real-time is SSE-based currently
- Lucide icons used throughout (LogOut, Shield in layout) — use for refresh, expand, cleanup icons
- Tailwind CSS v4 for styling — all existing components use utility classes
- shadcn/ui component library available

### Integration Points
- `AppLayout.tsx`: Add HealthBar component between `<main>` and `<AppFooter />`
- `server.ts` / monitoring plugin: Backend endpoints already built in Phase 10 (`/api/admin/monitoring/*`)
- Router: Need placeholder route at `/admin/monitoring` for storage gauge navigation target
- User permissions: Need to resolve which projects a non-admin user has access to (from their action permissions) to scope cleanup

</code_context>

<specifics>
## Specific Ideas

- Bar should feel like a VS Code / Slack status bar — ambient, always there, not demanding attention
- Storage gauge is color-coded: green (< 60%), amber (60-80%), red (> 80%) — matches spec
- Sidekiq status dot follows same green/amber/red pattern for admins

</specifics>

<deferred>
## Deferred Ideas

- Non-admin scoped cleanup execution flow — the cleanup button UX for non-admins needs Phase 13 (Artifact Explorer) and Phase 14 (Cleanup Execution) to be functional. Phase 11 can wire the button but the actual cleanup flow depends on later phases.

</deferred>

---

*Phase: 11-state-stores-health-bar*
*Context gathered: 2026-03-13*
