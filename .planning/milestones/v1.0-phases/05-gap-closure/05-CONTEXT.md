# Phase 5: Gap Closure - Context

**Gathered:** 2026-03-02
**Status:** Ready for planning

<domain>
## Phase Boundary

Close all gaps identified by milestone audit: action category fields for dashboard grouping, PWA offline fallback, SSE per-user permission filtering, admin password reset UI, relativeTime import dedup, and minor UI fixes (active/inactive badge readability, permission panel layout improvements).

</domain>

<decisions>
## Implementation Decisions

### Action Category Field
- Upgrade the existing text input (AdminActionFormPage.tsx line 501-515) to a searchable combobox
- Suggestions auto-discovered from existing categories across all actions (query distinct categories from DB)
- Admin can type a new category or select from existing ones
- Category is optional — actions without a category appear in the "Other" group on dashboard
- "Other" group appears at bottom when grouping by category, named groups alphabetical above it

### GitLab Project Name
- Auto-populate `gitlab_project_name` from the GitLab API response when a project is selected in the ProjectSearch dropdown
- User never sees or edits this field directly — it's stored silently from the API data
- No new form control needed

### Dashboard Grouping
- Current grouping implementation (ActionGroup collapsible sections, DashboardControls with Flat/Project/Category modes) is fine as-is
- No changes to dashboard grouping behavior — just need actions to have categories populated

### Password Reset Flow
- Inline "Reset password" button per user row on AdminUsersPage (consistent with existing toggles)
- Clicking opens a confirmation dialog with:
  - Password input field where admin types the new password
  - "Generate" button that auto-generates a random password AND copies it to clipboard
  - If clipboard copy fails, display the generated password visibly so admin can copy-paste manually
- `must_change_password` flag always set automatically on every admin password reset — no toggle
- Backend needs new endpoint for password reset (doesn't exist yet)

### SSE Permission Filtering
- Load user's permitted action IDs when they connect to the SSE stream
- Only send status updates for actions the user has permission for
- Admins receive all updates (implicit access to everything)
- Live update: when admin changes a user's permissions while connected, push a 'permissions-changed' event to trigger filter refresh (not just reconnect)

### Permission Panel UX Improvements
- Add permission panel on AdminActionsPage too (action-side assignment) — expand an action to see/toggle which users have access
- Mirrors the existing PermissionPanel concept from AdminUsersPage but inverted (shows users instead of actions)
- Show all users (including inactive, but grayed out) — allows pre-assigning before reactivation
- Rework the panel layout: fix alignments and proportions for better visual presentation
- Add search/filter within the panel (search among actions on user page, search among users on action page) for faster operations at scale
- Permission count in table rows updates immediately as checkboxes are toggled

### Active/Inactive Badge (AdminUsersPage)
- Replace current low-contrast badge with higher-contrast colors
- Solid green for active, solid red/gray for inactive with white text
- Keep the badge shape, just improve color contrast for readability

### PWA Offline Fallback
- Fix `navigateFallback` in vite.config.ts to properly serve offline.html when offline
- Offline page already exists at frontend/public/offline.html

### relativeTime Dedup
- AdminActionsPage (lines 20-36) should import `relativeTime` from shared `src/lib/relative-time.ts`
- Remove the local duplicate implementation
- Consider using `useRelativeTime` hook if live-updating timestamps are desired

### Claude's Discretion
- Exact combobox component implementation (headless UI, custom, etc.)
- Generated password length and complexity rules
- SSE permission cache invalidation strategy details
- Permission panel layout specifics (spacing, proportions)
- Offline fallback Workbox configuration details

</decisions>

<specifics>
## Specific Ideas

- Category combobox should work like the existing ProjectSearch pattern — type to search, select from results, or create new
- Password generate button should prioritize clipboard copy, fall back to visible display — admin needs to share the password easily
- Permission panel search should be a simple text filter above the checkbox list, not a separate page

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `ProjectSearch` component (AdminActionFormPage.tsx lines 61-235): Pattern for searchable dropdown with debounce — can inform category combobox design
- `PermissionPanel` component (AdminUsersPage.tsx lines 77-252): Expandable checkbox panel with select all/deselect all — base for action-side panel
- `ActionGroup` component (ActionGroup.tsx): Collapsible groups with count badges and localStorage persistence
- `DashboardControls` component: Already has Flat/Project/Category group-by modes
- `relativeTime` utility (src/lib/relative-time.ts): Shared utility to replace AdminActionsPage duplicate
- `useRelativeTime` hook: React wrapper with live-updating intervals

### Established Patterns
- Admin pages use inline controls (toggles for is_admin/is_active on user rows)
- Permission CRUD via `/api/admin/permissions` endpoints with idempotent grant/revoke
- SSE clients tracked in global `sseClients` map keyed by userId
- Form state managed with local useState in admin form pages
- localStorage for UI preference persistence (dashboard-preferences, group-state)

### Integration Points
- `broadcastStatusUpdate` in pipeline-poller.ts needs permission-aware filtering
- AdminActionsPage needs PermissionPanel integration (currently only on AdminUsersPage)
- AdminActionFormPage category field (line 501-515) needs combobox upgrade
- New backend endpoint needed: POST `/api/admin/users/:id/password-reset`
- vite.config.ts navigateFallback config (line 32) needs offline.html routing

</code_context>

<deferred>
## Deferred Ideas

- **Distributable deployment bundle**: Create a build script that produces a ZIP/installer for deploying to target machines. Script should handle image tag configuration, folder/config preparation, docker compose/stack bootstrap, nginx port selection, and optional config parameter prompts. Nice-to-have: command to update GITLAB_API_TOKEN for rotation. — Separate phase (deployment/distribution)

</deferred>

---

*Phase: 05-gap-closure*
*Context gathered: 2026-03-02*
